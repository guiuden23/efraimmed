import { createClient } from "npm:@supabase/supabase-js@2.121.0";
const officialOrigin = "https://efraimmed.vercel.app";
const allowed = new Set([officialOrigin,"http://localhost:3000","http://127.0.0.1:3000"]);
const graphVersion = "v27.0";
const templateKeys = ["confirmation","reminder","return","administrative"] as const;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const idFormat = /^[0-9]{5,30}$/;
const templateFormat = /^[a-z0-9_]{1,100}$/;
function json(data: unknown, status: number, origin: string|null){
 const headers:Record<string,string>={"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
 if(origin&&allowed.has(origin))headers["Access-Control-Allow-Origin"]=origin;
 return new Response(JSON.stringify(data),{status,headers});
}
class SafeError extends Error {}
async function graph(path:string,token:string,body?:unknown){
 const res=await fetch("https://graph.facebook.com/"+graphVersion+"/"+path,{
   method:body?"POST":"GET",headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},
   ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000),redirect:"error"
 });
 let data;
 try{data=await res.json()}catch{throw new Error("Resposta inválida da Meta")}
 return {res,data};
}
async function pages(path:string,token:string){
 const rows:any[]=[];let after="";
 for(let i=0;i<5;i++){
  const {res,data}=await graph(path+(after?"&after="+encodeURIComponent(after):""),token);
  if(!res.ok||!Array.isArray(data?.data))throw new SafeError("Não foi possível validar a conta na Meta. Verifique o token e as permissões.");
  rows.push(...data.data);
  if(!data?.paging?.next)break;
  after=String(data?.paging?.cursors?.after||"");if(!after)break;
 }
 return rows;
}
function validTemplate(t:any,name:string,language:string){
 return t?.name===name && t?.status==="APPROVED" && t?.language===language && t?.category==="UTILITY" &&
 Array.isArray(t.components) && t.components.some((x:any)=>x.type==="BODY") &&
 t.components.every((x:any)=>["BODY","FOOTER"].includes(x.type)&&typeof x.text==="string"&&!x.text.includes("{{"));
}
Deno.serve(async req=>{
 const origin=req.headers.get("origin");
 if(origin&&!allowed.has(origin))return json({ok:false,error:"Origem não permitida"},403,origin);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:json({},200,origin).headers});
 if(req.method!=="POST")return json({ok:false,error:"Método inválido"},405,origin);
 try{
  const auth=req.headers.get("authorization")||"";
  if(!auth.startsWith("Bearer "))return json({ok:false,error:"Entre na sua conta."},401,origin);
  const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),roleKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!anon||!roleKey)throw new Error("Configuração interna indisponível");
  const client=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:authData,error:authErr}=await client.auth.getUser(auth.slice(7));
  if(authErr||!authData.user||authData.user.is_anonymous||!authData.user.email_confirmed_at)return json({ok:false,error:"Sessão inválida."},401,origin);
  const actor=authData.user.id;
  const service=createClient(url,roleKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:m,error:membershipError}=await service.from("memberships").select("clinic_id,role,clinics(status,plan,subscription_confirmed_at,trial_ends_at,whatsapp_addon_active,archived_at)").eq("user_id",actor).maybeSingle();
  const clinic:any=m?.clinics;
  if(membershipError||!m||!["Gestor","Recepção"].includes(m.role)||clinic?.status!=="Ativa"||clinic?.archived_at||(!["Profissional","Clínica Pro","Enterprise"].includes(clinic?.plan)&&clinic?.whatsapp_addon_active!==true)||(!clinic.subscription_confirmed_at&&(!clinic.trial_ends_at||Date.parse(clinic.trial_ends_at)<=Date.now())))return json({ok:false,error:"WhatsApp indisponível para esta clínica ou perfil."},403,origin);
  const clinicId=m.clinic_id;
  const raw=await req.text();
  if(raw.length>16000)return json({ok:false,error:"Requisição muito grande."},413,origin);
  let b;try{b=JSON.parse(raw)}catch{return json({ok:false,error:"JSON inválido."},400,origin)}
  if(!b||typeof b!=="object")return json({ok:false,error:"Requisição inválida."},400,origin);
  const ctx={p_actor:actor,p_clinic:clinicId};
  const rpc=async(name:string,args:any)=>{const {data,error}=await service.rpc(name,args);if(error)throw new SafeError(name==="wa_dispatch_reserve"&&error.code==="P0001"?error.message:"Não foi possível concluir a operação. Confira a conexão e as permissões.");return data};
  if(b.action==="status")return json({ok:true,...await rpc("wa_config_get",ctx),manager:m.role==="Gestor"},200,origin);
  if(b.action==="connect"){
   if(m.role!=="Gestor")return json({ok:false,error:"Somente o gestor pode configurar a conexão."},403,origin);
   const phoneId=String(b.phoneNumberId||"").trim(),wabaId=String(b.wabaId||"").trim(),token=String(b.token||"").trim(),language=String(b.language||"pt_BR");
   if(!idFormat.test(phoneId)||!idFormat.test(wabaId)||token.length<20||token.length>4096||!(/^[a-z]{2}(_[A-Z]{2})?$/.test(language)))throw new SafeError("Informe o ID do número, ID da conta e token válidos.");
   const templates:Record<string,string>={};for(const key of templateKeys){const value=String(b.templates?.[key]||"").trim();if(value){if(!templateFormat.test(value))throw new SafeError("Nome de modelo inválido.");templates[key]=value}}
   if(!Object.keys(templates).length)throw new SafeError("Informe ao menos um modelo de mensagem.");
   const phones=await pages(wabaId+"/phone_numbers?fields=id,display_phone_number&limit=100",token);
   const sender=phones.find(p=>String(p.id)===phoneId);
   if(!sender)throw new SafeError("O número informado não pertence à conta WhatsApp Business indicada.");
   const available=await pages(wabaId+"/message_templates?fields=name,status,language,category,components&limit=100",token);
   for(const value of Object.values(templates))if(!available.some(t=>validTemplate(t,value,language)))throw new SafeError("Modelo não encontrado, não aprovado ou incompatível: "+value+". Use Utility com texto fixo, sem variáveis, botões ou mídia.");
   const data=await rpc("wa_config_save",{...ctx,p_phone_id:phoneId,p_waba_id:wabaId,p_display_phone:String(sender.display_phone_number||"").slice(0,60),p_token:token,p_language:language,p_templates:templates});
   return json({ok:true,...data,manager:true},200,origin);
  }
  if(b.action==="disconnect"){
   if(m.role!=="Gestor")return json({ok:false,error:"Somente o gestor pode desconectar."},403,origin);
   await rpc("wa_config_disconnect",ctx);return json({ok:true,connected:false,manager:true},200,origin);
  }
  if(b.action==="send"){
   if(typeof b.messageId!=="string"||!uuid.test(b.messageId))throw new SafeError("Mensagem inválida.");
   const job=await rpc("wa_dispatch_reserve",{...ctx,p_message:b.messageId});
   let status="Resultado incerto",metaId=null;
   try{
    const {res,data}=await graph(job.phoneNumberId+"/messages",job.token,{messaging_product:"whatsapp",recipient_type:"individual",to:job.recipient,type:"template",template:{name:job.template,language:{code:job.language}}});
    if(res.ok&&typeof data?.messages?.[0]?.id==="string"){status="Aceita pela Meta";metaId=data.messages[0].id}
    else if(res.status>=400&&res.status<500){status="Falhou";}
   }catch{/* no automatic retry after uncertain network result */}
   try{await rpc("wa_dispatch_finish",{p_clinic:clinicId,p_message:b.messageId,p_status:status,p_meta_id:metaId})}catch{return json({ok:false,error:"Resultado não registrado. Não reenvie automaticamente; verifique na Meta."},200,origin)}
   return json({ok:status==="Aceita pela Meta",status,error:status==="Falhou"?"A Meta recusou o envio. Verifique a conta, modelo e destinatário.":status==="Resultado incerto"?"Resultado incerto. Consulte a Meta antes de novo envio.":undefined},200,origin);
  }
  return json({ok:false,error:"Ação inválida."},400,origin);
 }catch(e){return json({ok:false,error:e instanceof SafeError?e.message:"Não foi possível concluir a operação de WhatsApp."},200,origin)}
});

