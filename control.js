'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const hashKey=key=>crypto.createHash('sha256').update(key).digest('hex');
const {setting,equal,json,body,secret,writeAtomic,plans}=require('./common');
const file=path.resolve(setting('MEDFLOW_DATA',path.join(__dirname,'data','registry.json')));
let state={clinics:[],audit:[]};if(fs.existsSync(file))state=JSON.parse(fs.readFileSync(file,'utf8'));
state.leads ||= []; state.tickets ||= []; state.recoveries ||= [];
const recoveryAttempts=new Map();
const now=()=>new Date().toISOString();
const categories=['Acesso e senha','Erro ou indisponibilidade','Agenda e pacientes','Financeiro','Planos e assinatura','WhatsApp e automações','Dúvidas e sugestões','Outros'];
const audiences=['Para mim / consultório individual','Para minha clínica','Para uma rede de clínicas','Para outra organização'];
const ticketStatuses=['Aberto','Em atendimento','Resolvido'];
const trialExpired=c=>!!c.trialEndsAt&&!c.trialActivatedAt&&Date.parse(c.trialEndsAt)<=Date.now();
const awaitingApproval=c=>!!c.trialRequestedAt&&!c.trialEndsAt;
const statusOf=c=>c.status==='Suspensa'?'Suspensa':c.status==='Pendente'||awaitingApproval(c)?'Pendente':trialExpired(c)?'Expirada':'Ativa';
const publicTicket=({clinicId,clinicName,...rest})=>rest;
const validId=s=>typeof s==='string'&&/^[a-f0-9]{32,64}$/.test(s);
const validPlan=p=>Object.hasOwn(plans,p);
const clean=(s,max=80)=>typeof s==='string'?s.trim().slice(0,max):'';
const number=n=>Number.isInteger(n)&&n>=0&&n<=100000?n:0;
const view=({keyHash,...safe})=>({...safe,accessStatus:statusOf(safe)});
const persist=()=>writeAtomic(file,state);
function audit(action,clinic){state.audit.unshift({time:new Date().toISOString(),action,clinic:clinic.name,id:clinic.id});state.audit=state.audit.slice(0,1000)}
const fail=(res,status,error)=>json(res,status,{error});
async function save(table,row){
 const r=await fetch(new URL('/rest/v1/'+table,setting('SUPABASE_URL','')),{method:'POST',headers:{apikey:setting('SUPABASE_PUBLISHABLE_KEY',''),'Content-Type':'application/json',Prefer:'return=minimal'},body:JSON.stringify(row),signal:AbortSignal.timeout(4000)});
 if(!r.ok)throw new Error('Supabase '+table+' respondeu '+r.status);
}
async function control(req,res,route){
 if(route==='/api/health'&&req.method==='GET')return json(res,200,{status:'online',service:'efraimmed SaaS',uptime:Math.floor(process.uptime()),version:'2.26.0',time:new Date().toISOString()});
 if(route==='/api/client/sync'&&req.method==='POST'){
   const b=await body(req);if(!b||!validId(b.id)||!validId(b.key)||!clean(b.name)||!validPlan(b.plan))return fail(res,400,'Identificação inválida.');
   let c=state.clinics.find(x=>x.id===b.id);
   if(c&&!equal(c.keyHash,hashKey(b.key)))return fail(res,403,'Chave da clínica inválida.');
   if(!c&&b.subscriptionPlan!==undefined)return fail(res,404,'Clínica não encontrada.');
   if(!c&&b.registration!==undefined){const r=b.registration,name=clean(r?.name,80),email=clean(r?.email,254).toLowerCase(),phone=clean(r?.phone,15);if(b.trial!==true||!name||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||!/^\d{10,15}$/.test(phone)||r?.consent!==true||r?.plan!==b.plan)return fail(res,400,'Dados de cadastro inválidos.');}
   if(!c){if(state.clinics.length>=10000)return fail(res,503,'Limite de clínicas de teste atingido.');c={id:b.id,keyHash:hashKey(b.key),name:clean(b.name),plan:b.plan,status:b.trial===true?'Pendente':'Ativa',created:now(),requestedPlan:null,...(b.trial===true?{trialRequestedAt:now(),trialEndsAt:null}:{})};if(b.registration){c.registration={name:clean(b.registration.name,80),email:clean(b.registration.email,254).toLowerCase(),phone:clean(b.registration.phone,15),plan:b.plan,consent:true}}state.clinics.push(c);audit(b.trial===true?'Cadastro recebido — aguardando validação':'Clínica registrada',c)}
   if(b.subscriptionPlan!==undefined){if(!validPlan(b.subscriptionPlan)||statusOf(c)!=='Expirada')return fail(res,409,'A assinatura deve ser solicitada após o término do teste.');if(c.subscriptionRequest?.plan!==b.subscriptionPlan){c.subscriptionRequest={plan:b.subscriptionPlan,created:now()};audit('Solicitação de assinatura: '+b.subscriptionPlan,c)}}
   c.name=clean(b.name);c.units=number(b.units);c.staff=number(b.staff);c.lastSeen=new Date().toISOString();
   if(validPlan(b.requestedPlan)&&b.requestedPlan!==c.plan&&b.requestedPlan!==c.requestedPlan){c.requestedPlan=b.requestedPlan;audit('Solicitação de plano: '+c.requestedPlan,c)}
   persist();return json(res,200,{status:statusOf(c),plan:c.plan,requestedPlan:c.requestedPlan,trialEndsAt:c.trialActivatedAt?null:c.trialEndsAt||null,subscriptionRequest:c.subscriptionRequest||null,serverNow:now()});
 }
 if(route==='/api/public/lead'&&req.method==='POST'){
   const b=await body(req);const first=clean(b?.first,80),last=clean(b?.last,80),email=clean(b?.email,254).toLowerCase(),phone=clean(b?.phone,15),audience=b?.audience;
   if(!first||!last||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||!/^\d{10,15}$/.test(phone)||!audiences.includes(audience)||b?.consent!==true)return fail(res,400,'Confira os campos e autorize o contato.');
   await save('leads',{first_name:first,last_name:last,email,phone,audience,plan:validPlan(b.plan)?b.plan:null,intent:b.intent==='trial'?'trial':'contact',consent:true});
   return json(res,201,{ok:true});
 }
 if(route==='/api/public/recovery'&&req.method==='POST'){
   const b=await body(req),email=clean(b?.email,254).toLowerCase(),name=clean(b?.name,80),clinicName=clean(b?.clinic,100),phone=clean(b?.phone,15),message=clean(b?.message,1000);
   if(!name||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||(phone&&!/^\d{10,15}$/.test(phone))||b?.consent!==true)return fail(res,400,'Confira os campos e autorize o contato.');
   const time=Date.now(),ip=req.socket.remoteAddress||'local';
   for(const [k,v] of recoveryAttempts)if(v.until<=time)recoveryAttempts.delete(k);
   const rate=recoveryAttempts.get(ip)||{count:0,until:time+600000};
   if(rate.count>=5)return fail(res,429,'Muitas solicitações. Aguarde alguns minutos e tente novamente.');
   rate.count++;recoveryAttempts.set(ip,rate);
   await save('recovery_requests',{name,email,clinic_name:clinicName,phone,message,consent:true});
   return json(res,201,{ok:true});
 }
 if(route==='/api/client/support'&&req.method==='POST'){
   const b=await body(req),c=state.clinics.find(x=>x.id===b?.id);
   if(!c||!validId(b?.key)||!equal(c.keyHash,hashKey(b.key)))return fail(res,403,'Identificação inválida.');
   if(awaitingApproval(c)||statusOf(c)==='Pendente')return fail(res,403,'Acesso aguardando validação.');
   if(trialExpired(c))return fail(res,403,'Teste encerrado. Contrate um plano para continuar.');
   if(b.action==='list')return json(res,200,{tickets:state.tickets.filter(t=>t.clinicId===c.id).map(publicTicket)});
   const subject=clean(b.subject,120),message=clean(b.message,1500);
   if(b.action!=='create'||!categories.includes(b.category)||!subject||!message)return fail(res,400,'Preencha categoria, assunto e descrição.');
   if(state.tickets.length>=10000)return fail(res,503,'Limite de chamados atingido.');
   const t={id:crypto.randomUUID(),clinicId:c.id,clinicName:c.name,category:b.category,subject,message,status:'Aberto',created:now(),updated:now(),reply:''};
   state.tickets.unshift(t);audit('Chamado de suporte aberto',c);persist();return json(res,201,{ticket:publicTicket(t)});
 }
 if(!route.startsWith('/api/control/'))return fail(res,404,'Rota inexistente.');
 if(!equal(req.headers.authorization||'','Bearer '+secret))return fail(res,401,'Não autorizado.');
 if(route==='/api/control/overview'&&req.method==='GET')return json(res,200,{clinics:state.clinics.map(view),audit:state.audit,plans,leads:state.leads,tickets:state.tickets,recoveries:state.recoveries});
 if(route==='/api/control/clinic'&&req.method==='PATCH'){
   const b=await body(req);if(!b||!validId(b.id))return fail(res,400,'Identificação inválida.');
   const c=state.clinics.find(x=>x.id===b.id);if(!c)return fail(res,404,'Clínica não encontrada.');
   if(b.status!==undefined&&!['Ativa','Suspensa',...(awaitingApproval(c)?['Pendente']:[])].includes(b.status)||b.plan!==undefined&&!validPlan(b.plan))return fail(res,400,'Alteração inválida.');
   if(b.activateTrial===true)return fail(res,400,'Use a confirmação de contratação após o recebimento do pagamento.');
   if(b.confirmSubscription===true&&(!trialExpired(c)||!c.subscriptionRequest||b.subscriptionPlan!==c.subscriptionRequest.plan||b.status==='Suspensa'))return fail(res,400,'Não há solicitação de assinatura válida para confirmar.');
   if(b.status==='Ativa'&&awaitingApproval(c)){c.approvedAt=now();c.trialEndsAt=new Date(Date.now()+7*86400000).toISOString();audit('Acesso aprovado — teste de 7 dias iniciado',c)}
   if(b.status&&b.status!==c.status){c.status=b.status;audit('Status alterado: '+c.status,c)}
   if(b.plan&&b.plan!==c.plan){c.plan=b.plan;c.requestedPlan=null;audit('Plano alterado: '+c.plan,c)}
   if(b.confirmSubscription===true){c.plan=c.subscriptionRequest.plan;c.trialActivatedAt=now();c.subscriptionConfirmedAt=c.trialActivatedAt;c.status='Ativa';c.subscriptionRequest=null;c.requestedPlan=null;audit('Contratação confirmada pela administração: '+c.plan,c)}
   if(b.dismissRequest===true&&c.requestedPlan){c.requestedPlan=null;audit('Solicitação encerrada',c)}
   persist();return json(res,200,{clinic:view(c)});
 }
 if(route==='/api/control/ticket'&&req.method==='PATCH'){
   const b=await body(req),t=state.tickets.find(x=>x.id===b?.id);
   if(!t)return fail(res,404,'Chamado não encontrado.');
   if(!ticketStatuses.includes(b.status)||typeof b.reply!=='string'||b.reply.length>1500)return fail(res,400,'Alteração inválida.');
   t.status=b.status;t.reply=clean(b.reply,1500);t.updated=now();persist();return json(res,200,{ticket:t});
 }
 if(route==='/api/control/recovery'&&req.method==='PATCH'){
   const b=await body(req),r=state.recoveries.find(x=>x.id===b?.id);
   if(!r)return fail(res,404,'Solicitação não encontrada.');
   if(!['Novo','Em atendimento','Concluído'].includes(b.status)||typeof b.note!=='string'||b.note.length>1500)return fail(res,400,'Alteração inválida.');
   r.status=b.status;r.note=clean(b.note,1500);r.updated=now();persist();return json(res,200,{recovery:r});
 }
 if(route==='/api/control/lead'&&req.method==='PATCH'){
   const b=await body(req),l=state.leads.find(x=>x.id===b?.id);
   if(!l)return fail(res,404,'Contato não encontrado.');
   if(!['Novo','Em contato','Concluído'].includes(b.status))return fail(res,400,'Status inválido.');
   l.status=b.status;persist();return json(res,200,{lead:l});
 }
 return fail(res,405,'Método ou rota inválida.');
}
module.exports=control;
