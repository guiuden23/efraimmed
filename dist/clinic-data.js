(()=>{
'use strict';
const D=window.Efraim;
const maps={
 units:['units',{id:'id',name:'name',address:'address'}],
 staff:['staff',{id:'id',unit:'unit_id',name:'name',role:'role',specialty:'specialty',active:'active'}],
 patients:['patients',{id:'id',unit:'unit_id',name:'name',consent:'consent',waPhone:'whatsapp_phone',waOptIn:'whatsapp_opt_in',returnDate:'return_date',created:'created_at'}],
 appointments:['appointments',{id:'id',unit:'unit_id',patient:'patient_id',doctor:'doctor_id',date:'date',time:'time',status:'status',type:'type',value:'value'}],
 blocks:['blocks',{id:'id',unit:'unit_id',doctor:'doctor_id',date:'date',time:'time',reason:'reason'}],
 finance:['finance_entries',{id:'id',unit:'unit_id',appt:'appointment_id',date:'date',description:'description',type:'type',value:'value',status:'status'}],
 messages:['messages',{id:'id',unit:'unit_id',patient:'patient_id',appt:'appointment_id',type:'type',text:'text',date:'date',status:'status',waStatus:'whatsapp_status'}],
 automations:['automations',{id:'key',name:'name',when:'trigger_when',enabled:'enabled'}],
 handoffs:['handoffs',{id:'id',type:'type',status:'status',date:'date'}],
};
function toLocal(row,map){let o=Object.fromEntries(Object.entries(map).map(([k,v])=>[k,row[v]]));if(o.time)o.time=o.time.slice(0,5);if(o.value!=null)o.value=Number(o.value);return o}
function toRow(o,map,id){let r={clinic_id:id};for(const [k,v] of Object.entries(map))if(o[k]!==undefined&&k!=='waStatus')r[v]=['return_date','appointment_id','whatsapp_phone'].includes(v)?o[k]||null:o[k];return r}
let baseline=null;
async function membership(u){return D.result(D.sb.from('memberships').select('clinic_id,role,staff_id,clinics(*)').eq('user_id',u.id).maybeSingle())}
async function me(){const u=await D.user();if(!u)return null;let m=await membership(u);if(!m&&u.user_metadata?.clinic_name&&!await D.isAdmin(u)){await D.result(D.sb.rpc('create_clinic',{clinic_name:u.user_metadata.clinic_name,clinic_plan:u.user_metadata.clinic_plan,clinic_phone:u.user_metadata.clinic_phone}));m=await membership(u)}return {u,m,admin:await D.isAdmin(u)}}
function state(c){return {status:c.archived_at?'Excluída':c.status==='Ativa'&&!c.subscription_confirmed_at&&(!c.trial_ends_at||Date.parse(c.trial_ends_at)<=Date.now())?'Expirada':c.status,plan:c.plan,requestedPlan:c.requested_plan,trialEndsAt:c.subscription_confirmed_at?null:c.trial_ends_at,subscriptionRequest:c.subscription_request_plan?{plan:c.subscription_request_plan}:null,clockOffset:0,syncedAt:Date.now()}}
async function load(m){const c=m.clinics,id=c.id,o={id,name:c.name,plan:c.plan,audit:[]};const active=state(c).status==='Ativa';for(const k of Object.keys(maps))o[k]=[];if(active){const all=await Promise.all(Object.entries(maps).filter(([k])=>c.plan!=='Essencial'||!['finance','messages','automations','handoffs'].includes(k)).map(async ([k,[t,map]])=>[k,(await D.result(D.sb.from(t).select('*').eq('clinic_id',id))).map(r=>toLocal(r,map))]));Object.assign(o,Object.fromEntries(all));}baseline=structuredClone(o);return o}
async function persist(c,role,msg){if(!baseline||baseline.id!==c.id)throw Error('Sessão da clínica inválida.');const old=baseline;for(const a of old.appointments)if(!c.appointments.some(x=>x.id===a.id)&&old.finance.some(f=>f.appt===a.id))throw Error('Consulta com lançamento financeiro deve ser cancelada, não excluída.');const keys=Object.keys(maps);for(const k of keys.slice().reverse()){const [t,map]=maps[k];for(const row of old[k])if(!c[k].some(x=>x.id===row.id)){await D.result(D.sb.from(t).delete().eq('clinic_id',c.id).eq(map.id,row.id).select(map.id).single())}}
 for(const k of keys){const [t,map]=maps[k];for(const row of c[k]){const prev=old[k].find(x=>x.id===row.id);if(k==='finance'&&row.appt&&!prev)continue;const r=toRow(row,map,c.id);if(!prev){await D.result(D.sb.from(t).insert(r).select(map.id).single());continue}const prior=toRow(prev,map,c.id),patch=Object.fromEntries(Object.entries(r).filter(([key,v])=>key!==map.id&&key!=='clinic_id'&&JSON.stringify(v)!==JSON.stringify(prior[key])));if(Object.keys(patch).length)await D.result(D.sb.from(t).update(patch).eq('clinic_id',c.id).eq(map.id,row.id).select(map.id).single())}}
 if(role==='Gestor'&&c.name!==old.name)await D.result(D.sb.from('clinics').update({name:c.name}).eq('id',c.id).select('id').single());if(msg)await D.result(D.sb.from('activity_log').insert({clinic_id:c.id,text:msg.slice(0,300)}));baseline=structuredClone(c)}
async function requestRegistration({name,clinicName,email,phone,plan,password}){const version=await D.result(D.sb.rpc('registration_flow_version'));if(version!==229)throw Error('Cadastro temporariamente indisponível. Entre em contato com a equipe.');let data;try{data=await D.result(D.sb.auth.signUp({email,password,options:{data:{name,clinic_name:clinicName,clinic_plan:plan,clinic_phone:phone,clinic_signup_v229:true,clinic_consent:true},emailRedirectTo:'https://efraimmed.vercel.app/#login'}}))}catch(e){if(/already registered|already exists|user_already_exists|email_exists/i.test(e.message))throw Error('Não foi possível concluir a solicitação. Se já possui conta, entre ou recupere sua senha.');throw e}if(!data.user||!Array.isArray(data.user.identities)||!data.user.identities.length)throw Error('Não foi possível concluir a solicitação. Se já possui conta, entre ou recupere sua senha.');return data;}
window.ClinicData={me,load,state,persist,membership,requestRegistration};

})();

