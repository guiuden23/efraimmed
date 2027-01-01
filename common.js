'use strict';
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const config=(()=>{try{return JSON.parse(fs.readFileSync(path.join(__dirname,'.medflow-config.json'),'utf8'))}catch(e){if(e.code==='ENOENT')return {};throw e}})();
const setting=(key, fallback)=>process.env[key]||config[key]||fallback;
const equal=(a,b)=>{const x=crypto.createHash('sha256').update(String(a)).digest(), y=crypto.createHash('sha256').update(String(b)).digest();return crypto.timingSafeEqual(x,y)};
const random=()=>crypto.randomBytes(32).toString('hex');
function json(res,code,body){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body))}
async function body(req){if(!String(req.headers['content-type']).startsWith('application/json'))throw Object.assign(new Error('JSON obrigatório'),{status:415});let chunks=[],size=0;for await(const c of req){size+=c.length;if(size>16384)throw Object.assign(new Error('Corpo muito grande'),{status:413});chunks.push(c)}try{return JSON.parse(Buffer.concat(chunks).toString())}catch{throw Object.assign(new Error('JSON inválido'),{status:400})}}
const secret=setting('CONTROL_TOKEN','');
function requireSecret(){if(secret.length<32){console.error('Execute npm run setup ou defina CONTROL_TOKEN (mínimo 32 caracteres).');process.exit(1)}}
function writeAtomic(file,data){fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});fs.writeFileSync(file+'.tmp',JSON.stringify(data,null,2),{mode:0o600});fs.renameSync(file+'.tmp',file)}
const plans={Essencial:199,Profissional:499,'Clínica Pro':999,Enterprise:2499};
module.exports={setting,equal,random,json,body,secret,requireSecret,writeAtomic,plans};
