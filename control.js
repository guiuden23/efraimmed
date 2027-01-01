'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const hashKey=key=>crypto.createHash('sha256').update(key).digest('hex');
const {setting,equal,json,body,secret,writeAtomic,plans}=require('./common');
const db=require('./db');

const file=path.resolve(setting('MEDFLOW_DATA',path.join(__dirname,'data','registry.json')));
let state={clinics:[],audit:[],leads:[],tickets:[],recoveries:[]};
if(!db.enabled() && fs.existsSync(file)){try{state=JSON.parse(fs.readFileSync(file,'utf8'))}catch{}}
state.clinics||=[];state.audit||=[];state.leads||=[];state.tickets||=[];state.recoveries||=[];
const recoveryAttempts=new Map();
const now=()=>new Date().toISOString();
const categories=['Acesso e senha','Erro ou indisponibilidade','Agenda e pacientes','Financeiro','Planos e assinatura','WhatsApp e automações','Dúvidas e sugestões','Outros'];
const audiences=['Para mim / consultório individual','Para minha clínica','Para uma rede de clínicas','Para outra organização'];
const ticketStatuses=['Aberto','Em atendimento','Resolvido'];
const trialExpired=c=>!!c.trialEndsAt&&!c.trialActivatedAt&&Date.parse(c.trialEndsAt)<=Date.now();
const awaitingApproval=c=>!!c.trialRequestedAt&&!c.trialEndsAt;
const statusOf=c=>c.status==='Suspensa'?'Suspensa':c.status==='Pendente'||awaitingApproval(c)?'Pendente':trialExpired(c)?'Expirada':'Ativa';
const publicTicket=({clinicId,clinicName,keyHash,registration,...rest})=>rest;
const validId=s=>typeof s==='string'&&/^[a-f0-9]{32,64}$/.test(s);
const validPlan=p=>Object.hasOwn(plans,p);
const clean=(s,max=80)=>typeof s==='string'?s.trim().slice(0,max):'';
const number=n=>Number.isInteger(n)&&n>=0&&n<=100000?n:0;
const fail=(res,status,error)=>json(res,status,{error});
const persist=()=>{if(!db.enabled())writeAtomic(file,state)};
const iso=s=>s?new Date(s).toISOString():null;

function clinicRow(c){
  return {id:c.id,key_hash:c.keyHash,name:c.name,plan:c.plan,status:c.status,created_at:c.created||now(),approved_at:c.approvedAt||null,trial_requested_at:c.trialRequestedAt||null,trial_ends_at:c.trialEndsAt||null,trial_activated_at:c.trialActivatedAt||null,requested_plan:c.requestedPlan||null,subscription_request:c.subscriptionRequest||null,subscription_confirmed_at:c.subscriptionConfirmedAt||null,units:number(c.units),staff:number(c.staff),last_seen_at:c.lastSeen||null,registration:c.registration||null};
}
function clinicFrom(r){
  if(!r) return null;
  return {id:r.id,keyHash:r.key_hash,name:r.name,plan:r.plan,status:r.status,created:r.created_at,approvedAt:r.approved_at||undefined,trialRequestedAt:r.trial_requested_at||undefined,trialEndsAt:r.trial_ends_at||null,trialActivatedAt:r.trial_activated_at||null,requestedPlan:r.requested_plan||null,subscriptionRequest:r.subscription_request||null,subscriptionConfirmedAt:r.subscription_confirmed_at||undefined,units:r.units||0,staff:r.staff||0,lastSeen:r.last_seen_at||undefined,registration:r.registration||undefined};
}
function view(c){const {keyHash,...safe}=c;return {...safe,accessStatus:statusOf(c)};}

async function audit(action,clinic){
  const entry={time:now(),action,clinic:clinic.name,id:clinic.id};
  if(db.enabled()) await db.insert('audit_logs',{occurred_at:entry.time,action,clinic_name:clinic.name,clinic_id:clinic.id}).catch(()=>{});
  else {state.audit.unshift(entry);state.audit=state.audit.slice(0,1000)}
}

async function getClinic(id){
  if(db.enabled()) return clinicFrom(await db.getBy('clinics',{id}));
  return state.clinics.find(x=>x.id===id)||null;
}
async function putClinic(c, existed){
  if(db.enabled()){
    if(existed) await db.patch('clinics',{id:c.id},clinicRow(c));
    else await db.insert('clinics',clinicRow(c));
  } else {
    if(!existed) state.clinics.push(c);
    persist();
  }
}

async function createLead(lead){
  if(db.enabled()) return await db.insert('leads',{id:lead.id,first_name:lead.first,last_name:lead.last,email:lead.email,phone:lead.phone,audience:lead.audience,plan:lead.plan,intent:lead.intent,status:lead.status,created_at:lead.created,consent:true});
  state.leads.unshift(lead);persist();return lead;
}
async function createRecovery(r){
  if(db.enabled()) return await db.insert('password_recoveries',{id:r.id,email:r.email,name:r.name,clinic:r.clinic,phone:r.phone,message:r.message,status:r.status,note:r.note||'',created_at:r.created,updated_at:r.updated,consent:true});
  state.recoveries.unshift(r);persist();return r;
}
async function createTicket(t){
  if(db.enabled()) return await db.insert('support_tickets',{id:t.id,clinic_id:t.clinicId,clinic_name:t.clinicName,category:t.category,subject:t.subject,message:t.message,status:t.status,reply:t.reply||'',created_at:t.created,updated_at:t.updated});
  state.tickets.unshift(t);persist();return t;
}
async function listTicketsFor(clinicId){
  if(db.enabled()) return (await db.list('support_tickets',{select:'*',order:'created_at.desc',filters:[['clinic_id','eq.'+clinicId]]})).map(t=>({id:t.id,clinicId:t.clinic_id,clinicName:t.clinic_name,category:t.category,subject:t.subject,message:t.message,status:t.status,created:t.created_at,updated:t.updated_at,reply:t.reply||''}));
  return state.tickets.filter(t=>t.clinicId===clinicId);
}
async function getTicket(id){
  if(db.enabled()){const t=await db.getBy('support_tickets',{id});return t?{id:t.id,clinicId:t.clinic_id,clinicName:t.clinic_name,category:t.category,subject:t.subject,message:t.message,status:t.status,created:t.created_at,updated:t.updated_at,reply:t.reply||''}:null}
  return state.tickets.find(x=>x.id===id)||null;
}
async function saveTicket(t){
  if(db.enabled()) await db.patch('support_tickets',{id:t.id},{status:t.status,reply:t.reply||'',updated_at:t.updated});
  else persist();
}
async function getRecovery(id){
  if(db.enabled()){const r=await db.getBy('password_recoveries',{id});return r?{id:r.id,email:r.email,name:r.name,clinic:r.clinic,phone:r.phone,message:r.message,status:r.status,note:r.note||'',created:r.created_at,updated:r.updated_at}:null}
  return state.recoveries.find(x=>x.id===id)||null;
}
async function saveRecovery(r){
  if(db.enabled()) await db.patch('password_recoveries',{id:r.id},{status:r.status,note:r.note||'',updated_at:r.updated});
  else persist();
}
async function getLead(id){
  if(db.enabled()){const l=await db.getBy('leads',{id});return l?{id:l.id,first:l.first_name,last:l.last_name,email:l.email,phone:l.phone,audience:l.audience,plan:l.plan,intent:l.intent,status:l.status,created:l.created_at}:null}
  return state.leads.find(x=>x.id===id)||null;
}
async function saveLead(l){
  if(db.enabled()) await db.patch('leads',{id:l.id},{status:l.status});
  else persist();
}
async function count(table){
  if(db.enabled()){const rows=await db.list(table,{select:'id',limit:10001});return rows.length}
  return (state[table]||[]).length;
}

async function rateLimit(ip){
  const limit=5, windowMs=600000;
  if(!db.enabled()){
    const time=Date.now();
    for(const [k,v] of recoveryAttempts)if(v.until<=time)recoveryAttempts.delete(k);
    const rate=recoveryAttempts.get(ip)||{count:0,until:time+windowMs};
    if(rate.count>=limit) return false;
    rate.count++;recoveryAttempts.set(ip,rate);return true;
  }
  const since=new Date(Date.now()-windowMs).toISOString();
  const rows=await db.list('rate_limits',{select:'id',filters:[['ip','eq.'+ip],['action','eq.recovery'],['created_at','gte.'+since]],limit:limit+1});
  if((rows||[]).length>=limit) return false;
  await db.insert('rate_limits',{ip,action:'recovery',created_at:now()}).catch(()=>{});
  return true;
}

async function overview(){
  if(!db.enabled()) return {clinics:state.clinics.map(view),audit:state.audit,plans,leads:state.leads,tickets:state.tickets,recoveries:state.recoveries};
  const [clinics,audit,leads,tickets,recoveries]=await Promise.all([
    db.list('clinics',{select:'*',order:'created_at.desc',limit:2000}),
    db.list('audit_logs',{select:'*',order:'occurred_at.desc',limit:1000}),
    db.list('leads',{select:'*',order:'created_at.desc',limit:2000}),
    db.list('support_tickets',{select:'*',order:'created_at.desc',limit:2000}),
    db.list('password_recoveries',{select:'*',order:'created_at.desc',limit:2000})
  ]);
  return {
    clinics:(clinics||[]).map(r=>view(clinicFrom(r))),
    audit:(audit||[]).map(a=>({time:a.occurred_at,action:a.action,clinic:a.clinic_name,id:a.clinic_id})),
    plans,
    leads:(leads||[]).map(l=>({id:l.id,first:l.first_name,last:l.last_name,email:l.email,phone:l.phone,audience:l.audience,plan:l.plan,intent:l.intent,status:l.status,created:l.created_at})),
    tickets:(tickets||[]).map(t=>({id:t.id,clinicId:t.clinic_id,clinicName:t.clinic_name,category:t.category,subject:t.subject,message:t.message,status:t.status,created:t.created_at,updated:t.updated_at,reply:t.reply||''})),
    recoveries:(recoveries||[]).map(r=>({id:r.id,email:r.email,name:r.name,clinic:r.clinic,phone:r.phone,message:r.message,status:r.status,note:r.note||'',created:r.created_at,updated:r.updated_at}))
  };
}

async function control(req,res,route){
 if(route==='/api/health'&&req.method==='GET')return json(res,200,{status:'online',service:'efraimmed SaaS',uptime:Math.floor(process.uptime()),version:'2.26.0',time:now(),db:db.enabled()});
 if(route==='/api/client/sync'&&req.method==='POST'){
   const b=await body(req);if(!b||!validId(b.id)||!validId(b.key)||!clean(b.name)||!validPlan(b.plan))return fail(res,400,'Identificação inválida.');
   let c=await getClinic(b.id); const existed=!!c;
   if(c&&!equal(c.keyHash,hashKey(b.key)))return fail(res,403,'Chave da clínica inválida.');
   if(!c&&b.subscriptionPlan!==undefined)return fail(res,404,'Clínica não encontrada.');
   if(!c&&b.registration!==undefined){const r=b.registration,name=clean(r?.name,80),email=clean(r?.email,254).toLowerCase(),phone=clean(r?.phone,15);if(b.trial!==true||!name||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||!/^\d{10,15}$/.test(phone)||r?.consent!==true||r?.plan!==b.plan)return fail(res,400,'Dados de cadastro inválidos.');}
   if(!c){
     const total=db.enabled()?await count('clinics'):state.clinics.length;
     if(total>=10000)return fail(res,503,'Limite de clínicas de teste atingido.');
     c={id:b.id,keyHash:hashKey(b.key),name:clean(b.name),plan:b.plan,status:b.trial===true?'Pendente':'Ativa',created:now(),requestedPlan:null,...(b.trial===true?{trialRequestedAt:now(),trialEndsAt:null}:{})};
     if(b.registration){c.registration={name:clean(b.registration.name,80),email:clean(b.registration.email,254).toLowerCase(),phone:clean(b.registration.phone,15),plan:b.plan,consent:true}}
     await putClinic(c,false); await audit(b.trial===true?'Cadastro recebido — aguardando validação':'Clínica registrada',c);
   }
   if(b.subscriptionPlan!==undefined){if(!validPlan(b.subscriptionPlan)||statusOf(c)!=='Expirada')return fail(res,409,'A assinatura deve ser solicitada após o término do teste.');if(c.subscriptionRequest?.plan!==b.subscriptionPlan){c.subscriptionRequest={plan:b.subscriptionPlan,created:now()};await audit('Solicitação de assinatura: '+b.subscriptionPlan,c)}}
   c.name=clean(b.name);c.units=number(b.units);c.staff=number(b.staff);c.lastSeen=now();
   if(validPlan(b.requestedPlan)&&b.requestedPlan!==c.plan&&b.requestedPlan!==c.requestedPlan){c.requestedPlan=b.requestedPlan;await audit('Solicitação de plano: '+c.requestedPlan,c)}
   await putClinic(c,true); return json(res,200,{status:statusOf(c),plan:c.plan,requestedPlan:c.requestedPlan,trialEndsAt:c.trialActivatedAt?null:c.trialEndsAt||null,subscriptionRequest:c.subscriptionRequest||null,serverNow:now()});
 }
 if(route==='/api/public/lead'&&req.method==='POST'){
   const b=await body(req);const first=clean(b?.first,80),last=clean(b?.last,80),email=clean(b?.email,254).toLowerCase(),phone=clean(b?.phone,15),audience=b?.audience;
   if(!first||!last||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||!/^\d{10,15}$/.test(phone)||!audiences.includes(audience)||b?.consent!==true)return fail(res,400,'Confira os campos e autorize o contato.');
   const total=db.enabled()?await count('leads'):state.leads.length; if(total>=10000) return fail(res,503,'Limite de solicitações atingido.');
   const lead={id:crypto.randomUUID(),first,last,email,phone,audience,plan:validPlan(b.plan)?b.plan:null,intent:b.intent==='trial'?'trial':'contact',created:now(),status:'Novo'};
   await createLead(lead); return json(res,201,{id:lead.id});
 }
 if(route==='/api/public/recovery'&&req.method==='POST'){
   const b=await body(req),email=clean(b?.email,254).toLowerCase(),name=clean(b?.name,80),clinicName=clean(b?.clinic,100),phone=clean(b?.phone,15),message=clean(b?.message,1000);
   if(!name||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||(phone&&!/^\d{10,15}$/.test(phone))||b?.consent!==true)return fail(res,400,'Confira os campos e autorize o contato.');
   const ip=req.socket.remoteAddress||'local'; if(!(await rateLimit(ip))) return fail(res,429,'Muitas solicitações. Aguarde alguns minutos e tente novamente.');
   const total=db.enabled()?await count('password_recoveries'):state.recoveries.length; if(total>=10000) return fail(res,503,'Limite de solicitações atingido.');
   const r={id:crypto.randomUUID(),email,name,clinic:clinicName,phone,message,created:now(),updated:now(),status:'Novo',note:''};
   await createRecovery(r); return json(res,201,{id:r.id});
 }
 if(route==='/api/client/support'&&req.method==='POST'){
   const b=await body(req),c=await getClinic(b?.id);
   if(!c||!validId(b?.key)||!equal(c.keyHash,hashKey(b.key)))return fail(res,403,'Identificação inválida.');
   if(awaitingApproval(c)||statusOf(c)==='Pendente')return fail(res,403,'Acesso aguardando validação.');
   if(trialExpired(c))return fail(res,403,'Teste encerrado. Contrate um plano para continuar.');
   if(b.action==='list')return json(res,200,{tickets:(await listTicketsFor(c.id)).map(publicTicket)});
   const subject=clean(b.subject,120),message=clean(b.message,1500);
   if(b.action!=='create'||!categories.includes(b.category)||!subject||!message)return fail(res,400,'Preencha categoria, assunto e descrição.');
   const total=db.enabled()?await count('support_tickets'):state.tickets.length; if(total>=10000) return fail(res,503,'Limite de chamados atingido.');
   const t={id:crypto.randomUUID(),clinicId:c.id,clinicName:c.name,category:b.category,subject,message,status:'Aberto',created:now(),updated:now(),reply:''};
   await createTicket(t); await audit('Chamado de suporte aberto',c); return json(res,201,{ticket:publicTicket(t)});
 }
 if(!route.startsWith('/api/control/'))return fail(res,404,'Rota inexistente.');
 if(!equal(req.headers.authorization||'','Bearer '+secret))return fail(res,401,'Não autorizado.');
 if(route==='/api/control/overview'&&req.method==='GET')return json(res,200,await overview());
 if(route==='/api/control/clinic'&&req.method==='PATCH'){
   const b=await body(req);if(!b||!validId(b.id))return fail(res,400,'Identificação inválida.');
   const c=await getClinic(b.id);if(!c)return fail(res,404,'Clínica não encontrada.');
   if(b.status!==undefined&&!['Ativa','Suspensa',...(awaitingApproval(c)?['Pendente']:[])].includes(b.status)||b.plan!==undefined&&!validPlan(b.plan))return fail(res,400,'Alteração inválida.');
   if(b.activateTrial===true)return fail(res,400,'Use a confirmação de contratação após o recebimento do pagamento.');
   if(b.confirmSubscription===true&&(!trialExpired(c)||!c.subscriptionRequest||b.subscriptionPlan!==c.subscriptionRequest.plan||b.status==='Suspensa'))return fail(res,400,'Não há solicitação de assinatura válida para confirmar.');
   if(b.status==='Ativa'&&awaitingApproval(c)){c.approvedAt=now();c.trialEndsAt=new Date(Date.now()+7*86400000).toISOString();await audit('Acesso aprovado — teste de 7 dias iniciado',c)}
   if(b.status&&b.status!==c.status){c.status=b.status;await audit('Status alterado: '+c.status,c)}
   if(b.plan&&b.plan!==c.plan){c.plan=b.plan;c.requestedPlan=null;await audit('Plano alterado: '+c.plan,c)}
   if(b.confirmSubscription===true){c.plan=c.subscriptionRequest.plan;c.trialActivatedAt=now();c.subscriptionConfirmedAt=c.trialActivatedAt;c.status='Ativa';c.subscriptionRequest=null;c.requestedPlan=null;await audit('Contratação confirmada pela administração: '+c.plan,c)}
   if(b.dismissRequest===true&&c.requestedPlan){c.requestedPlan=null;await audit('Solicitação encerrada',c)}
   await putClinic(c,true); return json(res,200,{clinic:view(c)});
 }
 if(route==='/api/control/ticket'&&req.method==='PATCH'){
   const b=await body(req),t=await getTicket(b?.id);
   if(!t)return fail(res,404,'Chamado não encontrado.');
   if(!ticketStatuses.includes(b.status)||typeof b.reply!=='string'||b.reply.length>1500)return fail(res,400,'Alteração inválida.');
   t.status=b.status;t.reply=clean(b.reply,1500);t.updated=now();await saveTicket(t);return json(res,200,{ticket:t});
 }
 if(route==='/api/control/recovery'&&req.method==='PATCH'){
   const b=await body(req),r=await getRecovery(b?.id);
   if(!r)return fail(res,404,'Solicitação não encontrada.');
   if(!['Novo','Em atendimento','Concluído'].includes(b.status)||typeof b.note!=='string'||b.note.length>1500)return fail(res,400,'Alteração inválida.');
   r.status=b.status;r.note=clean(b.note,1500);r.updated=now();await saveRecovery(r);return json(res,200,{recovery:r});
 }
 if(route==='/api/control/lead'&&req.method==='PATCH'){
   const b=await body(req),l=await getLead(b?.id);
   if(!l)return fail(res,404,'Contato não encontrado.');
   if(!['Novo','Em contato','Concluído'].includes(b.status))return fail(res,400,'Status inválido.');
   l.status=b.status;await saveLead(l);return json(res,200,{lead:l});
 }
 return fail(res,405,'Método ou rota inválida.');
}
module.exports=control;
