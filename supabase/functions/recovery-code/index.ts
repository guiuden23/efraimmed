import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const origin='https://efraimmed.vercel.app';
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
const respond=(body:object,status=200)=>new Response(JSON.stringify(body),{status,headers});
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return respond({ok:false},405);
 try{
  const {email,code}=await req.json();
  if(typeof email!=='string'||typeof code!=='string'||email.length>254||code.length>64)return respond({ok:false});
  const normalized=code.toUpperCase().replace(/[\s-]/g,'');
  if(!/^[A-F0-9]{24}$/.test(normalized))return respond({ok:false});
  const service=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{autoRefreshToken:false,persistSession:false}});
  const {data:account,error:claimError}=await service.rpc('consume_recovery_code_v237',{p_email:email.trim(),p_code:normalized});
  if(claimError||!account?.email||!account?.userId)return respond({ok:false});
  // A native Supabase recovery session is issued only after consuming the
  // short-lived, email-bound code. The password is never handled here.
  const {data,error}=await service.auth.admin.generateLink({type:'recovery',email:account.email,options:{redirectTo:origin}});
  if(error||data?.user?.id!==account.userId||!data?.properties?.hashed_token)return respond({ok:false});
  return respond({ok:true,tokenHash:data.properties.hashed_token});
 }catch{return respond({ok:false});}
});
