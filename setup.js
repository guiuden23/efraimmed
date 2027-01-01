'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
const file=path.join(__dirname,'.medflow-config.json');
if(fs.existsSync(file)){console.log('Configuração já existe. Consulte .medflow-config.json localmente.');process.exit(0)}
const config={CONTROL_TOKEN:crypto.randomBytes(32).toString('hex'),ADMIN_PASSWORD:crypto.randomBytes(15).toString('base64url')};
fs.writeFileSync(file,JSON.stringify(config,null,2),{mode:0o600,flag:'wx'});
console.log('Configuração criada. Usuário: admin\nSenha inicial: '+config.ADMIN_PASSWORD+'\nGuarde a senha em local seguro. Não compartilhe o arquivo de configuração.');
