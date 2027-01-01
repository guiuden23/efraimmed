'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {setting,equal,writeAtomic}=require('./common');
const file=path.resolve(setting('ADMIN_PROFILE_FILE',path.join(__dirname,'.medflow-admin.json')));
const initialPassword=setting('ADMIN_PASSWORD','');
const initialUsername=setting('ADMIN_USER','admin');
let record=null;
if(fs.existsSync(file)){
 record=JSON.parse(fs.readFileSync(file,'utf8'));
 if(!record||typeof record.username!=='string'||typeof record.name!=='string'||typeof record.email!=='string'||!/^[a-f0-9]{32}$/.test(record.salt)||!/^[a-f0-9]{128}$/.test(record.passwordHash))throw Error('Arquivo de perfil administrativo inválido. Restaure o backup.');
}else if(initialPassword.length<12){throw Error('Defina ADMIN_PASSWORD (mínimo 12 caracteres) ou execute npm run setup.')}
const publicProfile=()=>record?{username:record.username,name:record.name,email:record.email}:{username:initialUsername,name:'Administrador',email:''};
const safePassword=p=>typeof p==='string'&&p.length>0&&p.length<=256;
function verify(p){if(!safePassword(p))return false;if(!record)return equal(p,initialPassword);return crypto.timingSafeEqual(crypto.scryptSync(p,Buffer.from(record.salt,'hex'),64),Buffer.from(record.passwordHash,'hex'))}
function hash(p){const salt=crypto.randomBytes(16);return {salt:salt.toString('hex'),passwordHash:crypto.scryptSync(p,salt,64).toString('hex')}}
function persist(next){writeAtomic(file,next);record=next}
function updateProfile(p,current){const username=typeof p.username==='string'?p.username.trim():'',name=typeof p.name==='string'?p.name.trim():'',email=typeof p.email==='string'?p.email.trim().toLowerCase():'';
 if(!/^[a-zA-Z0-9_.-]{3,40}$/.test(username)||!name||name.length>80||email.length>254||(email&&!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)))return 'Confira o nome, o usuário (3 a 40 caracteres, letras, números, ponto, hífen ou sublinhado) e o e-mail.';
 persist({username,name,email,...(record?{salt:record.salt,passwordHash:record.passwordHash}:hash(current))});return null}
function changePassword(next,confirmation){if(!safePassword(next)||next.length<12)return 'A nova senha deve ter entre 12 e 256 caracteres.';if(next!==confirmation)return 'As novas senhas não coincidem.';if(verify(next))return 'Escolha uma senha diferente da senha atual.';persist({...publicProfile(),...hash(next)});return null}
module.exports={publicProfile,verify,updateProfile,changePassword};
