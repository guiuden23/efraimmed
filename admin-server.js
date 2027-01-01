'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {setting,equal,random,json,body,secret,requireSecret}=require('./common');
requireSecret();
const adminAccount=require('./admin-profile');
const target=new URL(setting('SAAS_URL','http://127.0.0.1:3000'));
if(!['http:','https:'].includes(target.protocol)||target.username||target.password)throw Error('SAAS_URL inválida');
const host=setting('ADMIN_HOST','127.0.0.1'),port=Number(setting('ADMIN_PORT',3001)),secure=setting('ADMIN_COOKIE_SECURE','false')==='true';
const sessions=new Map(), attempts=new Map(), profileAttempts=new Map(),ttl=8*60*60*1000;
function session(req){const id=(req.headers.cookie||'').match(/(?:^|;\s*)mf_admin=([a-f0-9]{64})(?:;|$)/)?.[1],s=sessions.get(id);if(!s||s.exp<Date.now()){sessions.delete(id);return null}return {id,...s}}
function cookie(id,age){return 'mf_admin='+id+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+(secure?'; Secure':'')}
async function proxy(route,method='GET',payload){const response=await fetch(new URL(route,target),{method,headers:{Authorization:'Bearer '+secret,...(payload?{'Content-Type':'application/json'}:{})},body:payload?JSON.stringify(payload):undefined,signal:AbortSignal.timeout(4000),redirect:'error'});return {status:response.status,data:await response.json()}}
const assets={'/':'index.html','/style.css':'style.css','/app.js':'app.js','/favicon.svg':'favicon.svg','/favicon.ico':'favicon.ico'};
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.svg':'image/svg+xml','.ico':'image/x-icon'};
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Frame-Options','DENY');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");res.setHeader('Cache-Control','no-store');
 try{
 const route=new URL(req.url,'http://localhost').pathname;
 if(req.method==='GET'&&assets[route]){const f=assets[route];res.writeHead(200,{'Content-Type':types[path.extname(f)]});return res.end(fs.readFileSync(path.join(__dirname,'admin',f)))}
 if(route==='/api/login'&&req.method==='POST'){
 const ip=req.socket.remoteAddress,now=Date.now(),a=attempts.get(ip)||{count:0,until:now+60000};if(a.until<now){a.count=0;a.until=now+60000}if(a.count>=8)return json(res,429,{error:'Aguarde um minuto e tente novamente.'});
 const b=await body(req);if(!b||typeof b.user!=='string'||!equal(b.user,adminAccount.publicProfile().username)||!adminAccount.verify(b.password)){a.count++;attempts.set(ip,a);return json(res,401,{error:'Credenciais inválidas.'})}
 attempts.delete(ip);const prior=session(req);if(prior)sessions.delete(prior.id);const id=random(),csrf=random();sessions.set(id,{csrf,exp:now+ttl});res.setHeader('Set-Cookie',cookie(id,ttl/1000));return json(res,200,{csrf,user:adminAccount.publicProfile().username,profile:adminAccount.publicProfile()});
 }
 const s=session(req);if(!s)return json(res,401,{error:'Sessão necessária.'});
 if(req.method!=='GET'&&!equal(req.headers['x-csrf-token']||'',s.csrf))return json(res,403,{error:'Token de sessão inválido.'});
 if(route==='/api/session'&&req.method==='GET')return json(res,200,{csrf:s.csrf,user:adminAccount.publicProfile().username,profile:adminAccount.publicProfile()});
 if(route==='/api/profile'&&req.method==='GET')return json(res,200,{profile:adminAccount.publicProfile()});
 if((route==='/api/profile'&&req.method==='PATCH')||(route==='/api/password'&&req.method==='PATCH')){
   const b=await body(req),ip=req.socket.remoteAddress||'local',time=Date.now(),limit=profileAttempts.get(ip)||{count:0,until:time+60000};
   if(limit.until<=time){limit.count=0;limit.until=time+60000}
   if(limit.count>=8)return json(res,429,{error:'Muitas tentativas. Aguarde um minuto.'});
   if(!adminAccount.verify(b?.currentPassword)){limit.count++;profileAttempts.set(ip,limit);return json(res,403,{error:'Senha atual incorreta.'})}
   profileAttempts.delete(ip);
   if(route==='/api/profile'){const old=adminAccount.publicProfile().username,error=adminAccount.updateProfile(b,b.currentPassword);if(error)return json(res,400,{error});if(old!==adminAccount.publicProfile().username){for(const k of sessions.keys())if(k!==s.id)sessions.delete(k)}return json(res,200,{profile:adminAccount.publicProfile()})}
   const error=adminAccount.changePassword(b.newPassword,b.confirmPassword);if(error)return json(res,400,{error});
   sessions.clear();res.setHeader('Set-Cookie',cookie('',0));return json(res,200,{ok:true});
 }
 if(route==='/api/logout'&&req.method==='POST'){sessions.delete(s.id);res.setHeader('Set-Cookie',cookie('',0));return json(res,200,{ok:true})}
 if(route==='/api/overview'&&req.method==='GET'){
 const start=Date.now();let health,overview;
 try{const h=await proxy('/api/health');health={...h.data,status:h.status===200?'online':'offline',latency:Date.now()-start}}catch{health={status:'offline',latency:null}}
 try{const o=await proxy('/api/control/overview');overview=o.status===200?o.data:null;if(!overview)health.controlError='API central recusou a conexão.'}catch{health.controlError='API central indisponível.'}
 return json(res,200,{health,overview,target:target.origin,checkedAt:new Date().toISOString()});
 }
 if(['/api/clinic','/api/ticket','/api/lead','/api/recovery'].includes(route)&&req.method==='PATCH'){const b=await body(req);const r=await proxy(route.replace('/api/','/api/control/'),'PATCH',b);return json(res,r.status,r.data)}
 return json(res,404,{error:'Rota não encontrada.'});
 }catch(e){console.error(e.message);if(!res.headersSent)json(res,e.status||502,{error:e.status?e.message:'Não foi possível concluir a operação.'})}
});
setInterval(()=>{const now=Date.now();for(const [k,v] of sessions)if(v.exp<now)sessions.delete(k);for(const [k,v] of attempts)if(v.until<now)attempts.delete(k);for(const [k,v] of profileAttempts)if(v.until<now)profileAttempts.delete(k)},60000).unref();
server.listen(port,host,()=>console.log('efraimmed Admin: http://'+host+':'+port+' | SaaS: '+target.origin));
