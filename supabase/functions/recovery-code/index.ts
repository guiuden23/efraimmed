import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
const origin='https://efraimmed.vercel.app';
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
const respond=(body:object,status=200)=>new Response(JSON.stringify(body),{status,headers});
const fail=(reason:string)=>respond({ok:false,reason});
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return respond({ok:false},405);
 let service:ReturnType<typeof createClient>|null=null;
 let auth:ReturnType<typeof createClient>|null=null;
 let claim:{userId:string,claimId:string,email:string}|null=null;
 let consumed=false;
 try{
  const {email,code,exchangeVersion}=await req.json();
  if(exchangeVersion!==243)return fail('CLIENT_OUTDATED');
  if(typeof email!=='string'||typeof code!=='string'||email.length>254||code.length>120)return fail('INVALID_CODE');
  const normalized=code.normalize('NFKC').toUpperCase().replace(/[\s\u200B-\u200D\uFEFF\u2010-\u2015-]/g,'');
  if(!/^[A-F0-9]{24}$/.test(normalized))return fail('INVALID_FORMAT');
  const url=Deno.env.get('SUPABASE_URL')!;
  const opts={auth:{autoRefreshToken:false,persistSession:false}};
  service=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,opts);
  const {data:reserved,error:claimError}=await service.rpc('reserve_recovery_code_v243',{p_email:email.trim().toLowerCase(),p_code:normalized});
  if(claimError){console.warn('recovery-code: reservation failed',claimError.code);return fail('SERVICE_UNAVAILABLE');}
  if(!reserved?.ok)return fail(reserved?.reason||'INVALID_CODE');
  claim=reserved;
  // Issue and verify the native recovery credential on the server, using a
  // separate public Auth client. Do not consume the recovery code on error.
  const {data,error}=await service.auth.admin.generateLink({type:'recovery',email:claim.email,options:{redirectTo:origin}});
  if(error||data?.user?.id!==claim.userId||!data?.properties?.hashed_token){console.warn('recovery-code: native recovery issue failed',error?.code||'unexpected_response');return fail('AUTH_TEMPORARY');}
  auth=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,opts);
  const {data:verified,error:verifyError}=await auth.auth.verifyOtp({token_hash:data.properties.hashed_token,type:'recovery'});
  if(verifyError||verified?.user?.id!==claim.userId||!verified?.session?.access_token||!verified?.session?.refresh_token){console.warn('recovery-code: native verification failed',verifyError?.code||'unexpected_response');return fail('AUTH_TEMPORARY');}
  const {data:finished,error:finishError}=await service.rpc('finish_recovery_code_v243',{p_user_id:claim.userId,p_claim_id:claim.claimId,p_success:true});
  if(finishError||finished!==true){console.warn('recovery-code: completion failed',finishError?.code||'reservation_invalid');return fail('AUTH_TEMPORARY');}
  consumed=true;
  return respond({ok:true,accessToken:verified.session.access_token,refreshToken:verified.session.refresh_token});
 }catch{console.warn('recovery-code: unexpected failure');return fail('SERVICE_UNAVAILABLE');}
 finally{
  if(claim&&!consumed){
   try{await service?.rpc('finish_recovery_code_v243',{p_user_id:claim.userId,p_claim_id:claim.claimId,p_success:false});}catch{}
   try{await auth?.auth.signOut({scope:'local'});}catch{}
  }
 }
});
