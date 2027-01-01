'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('Admin: validação explícita de cadastro e link de WhatsApp',async()=>{
 const nodes=new Map(),events={},requests=[];
 const get=id=>{if(!nodes.has(id))nodes.set(id,{innerHTML:'',textContent:''});return nodes.get(id)};
 const ctx=vm.createContext({console,document:{getElementById:get,addEventListener:(n,f)=>events[n]=f},FormData:function(f){return Object.entries(f.values)},setInterval(){},setTimeout(){},clearTimeout(){},fetch:async(url,opts)=>{requests.push({url,opts});if(url==='/api/session')throw Error('Sem sessão');return {ok:true,json:async()=>({})}}});
 const run=s=>vm.runInContext(s,ctx);run(fs.readFileSync('admin/app.js','utf8'));
 run(`snapshot={overview:{plans:{Essencial:199,Profissional:499},clinics:[{id:'abc',name:'Clínica Teste',status:'Pendente',accessStatus:'Pendente',plan:'Essencial',created:'2026-12-31T00:00:00Z',lastSeen:'2026-12-31T00:00:00Z',trialRequestedAt:'2026-12-31T00:00:00Z',trialEndsAt:null,registration:{name:'Gestor Teste',email:'gestor@example.com',phone:'21999999999',plan:'Essencial',consent:true}}]}};edit('abc')`);
 const html=get('dialog').innerHTML;assert.match(html,/Aprovar acesso/);assert.match(html,/Falar pelo WhatsApp/);assert.match(html,/https:\/\/wa\.me\/5521999999999\?text=/);assert.match(html,/<option selected>Pendente/);assert.match(html,/gestor@example.com/);
 const form={id:'edit',values:{plan:'Essencial',status:'Pendente'},querySelector:()=>({disabled:false})};
 await events.submit({target:form,submitter:{name:'',disabled:false},preventDefault(){}});
 assert.equal(JSON.parse(requests.at(-1).opts.body).status,'Pendente');
 run("edit('abc')");
 await events.submit({target:form,submitter:{name:'approve',disabled:false},preventDefault(){}});
 assert.equal(JSON.parse(requests.at(-1).opts.body).status,'Ativa');
 run("snapshot.overview.clinics[0].status='Ativa';snapshot.overview.clinics[0].accessStatus='Expirada';snapshot.overview.clinics[0].trialEndsAt='2026-12-31T00:00:00Z';snapshot.overview.clinics[0].subscriptionRequest={plan:'Essencial'};edit('abc')");
 assert.match(get('dialog').innerHTML,/Confirmar contratação/);assert.match(get('dialog').innerHTML,/Confirmo que a contratação foi paga/);assert.doesNotMatch(get('dialog').innerHTML,/activateTrial/);
 const count=requests.length;await events.submit({target:form,submitter:{name:'confirmSubscription',disabled:false},preventDefault(){}});assert.equal(requests.length,count);
 form.values.paymentConfirmed='on';await events.submit({target:form,submitter:{name:'confirmSubscription',disabled:false},preventDefault(){}});const paid=JSON.parse(requests.at(-1).opts.body);assert.equal(paid.confirmSubscription,true);assert.equal(paid.subscriptionPlan,'Essencial');
});

test('Configurações do Admin: editar perfil e alterar senha',async()=>{
 const nodes=new Map(),events={},requests=[],get=id=>{if(!nodes.has(id))nodes.set(id,{innerHTML:'',textContent:''});return nodes.get(id)};
 const saved={username:'gestor.admin',name:'Gestor efraimmed',email:'gestor@example.com'};
 const ctx=vm.createContext({console,document:{getElementById:get,addEventListener:(n,f)=>events[n]=f},FormData:function(f){return Object.entries(f.values)},setInterval(){},setTimeout(){},clearTimeout(){},fetch:async(url,opts)=>{requests.push({url,opts});if(url==='/api/session')throw Error('Sem sessão');return {ok:true,json:async()=>url==='/api/profile'?{profile:saved}:{ok:true}}}});
 const run=s=>vm.runInContext(s,ctx);run(fs.readFileSync('admin/app.js','utf8'));run("page='settings';shell()");
 assert.match(get('app').innerHTML,/Configurações/);assert.match(get('app').innerHTML,/Salvar perfil/);assert.match(get('app').innerHTML,/Repetir nova senha/);
 const error={textContent:''},form={id:'profile-form',values:{...saved,currentPassword:'senha-teste-123'},querySelector:()=>error};
 await events.submit({target:form,submitter:{disabled:false},preventDefault(){}});assert.equal(requests.at(-1).url,'/api/profile');assert.match(get('app').innerHTML,/Gestor efraimmed/);
 form.id='password-form';form.values={currentPassword:'senha-teste-123',newPassword:'nova-senha-teste-123',confirmPassword:'diferente'};
 const before=requests.length;await events.submit({target:form,submitter:{disabled:false},preventDefault(){}});assert.equal(requests.length,before);assert.match(error.textContent,/não coincidem/);
 form.values.confirmPassword=form.values.newPassword;await events.submit({target:form,submitter:{disabled:false},preventDefault(){}});assert.equal(requests.at(-1).url,'/api/password');assert.match(get('app').innerHTML,/Acesso administrativo/);assert.match(get('app').innerHTML,/value="gestor.admin"/);
});
