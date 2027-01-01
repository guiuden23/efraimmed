# EfraimMed 2.27 — integração Supabase + Vercel

Esta versão mantém o layout institucional, painel da clínica e painel administrativo, com autenticação real do Supabase e acesso ao banco por RLS. O projeto existente já possui 17 tabelas públicas, todas com RLS habilitado, e uma conta de administrador confirmada. Não há senha padrão embutida e a chave usada na aplicação é somente a chave publicável.

## Publicação
- Atualize a raiz do repositório que já está conectado ao projeto Vercel (preserve o histórico e faça backup).
- Framework Preset: Other; Build Command: `npm run build`; Output Directory: `dist`; Node: habilite versão compatível com a dependência e o ambiente Vercel (22+ recomendado). O arquivo vercel.json já define o build e a saída. Não configure a chave service_role no frontend.
- O domínio existente pode permanecer `https://efraimmed.vercel.app`.
- Acesso do cliente: `https://efraimmed.vercel.app/#login`.
- Acesso administrativo: `https://efraimmed.vercel.app/admin/`. Use e-mail e senha cadastrados em Authentication > Users; o ID precisa estar em public.platform_admins. Não publique a senha.
- No Supabase, Authentication > URL Configuration: Site URL = https://efraimmed.vercel.app ; Redirect URLs = https://efraimmed.vercel.app/ e https://efraimmed.vercel.app/#login (verifique também o redirecionamento de confirmação e recuperação). Confirme que Email provider está ativo e confirmação de e-mail está habilitada. Configure SMTP próprio para uso real e teste o envio.
- A migração secure_verified_clinic_onboarding já foi aplicada no projeto conectado: cadastro exige e-mail confirmado, é idempotente, cria clínica Pendente, gestor, unidade inicial e automações em transação. Não a reaplique desnecessariamente.

## Teste local
```sh
npm ci
npm test
npm start
```
Acesse http://127.0.0.1:3000/ e http://127.0.0.1:3000/admin/. Para confirmação por e-mail local, cadastre a URL local de redirecionamento no Supabase.

## Validação antes do go-live
1. Verificar login de administrador real e acesso administrativo pela URL direta.
2. Cadastrar uma clínica de teste com e-mail controlado, confirmar e-mail, login e aprovação administrativa. Validar o início do teste, mudança de plano e expiração.
3. Testar separação de clínicas (dois usuários de clínicas distintas), papéis de recepção e médico e dados negados por RLS; não usar pacientes reais nos testes.
4. Testar criação, edição, exclusão e concorrência nos módulos, restauração de sessão e recuperação de senha. Os registros clínicos são obtidos por requisições autenticadas e alterações persistidas por operações individuais sob RLS, não em navegador.
5. Habilitar MFA, proteção contra senhas vazadas (se disponível no plano), CAPTCHA/rate limiting nos formulários públicos, monitoramento e backup/restore; revisar retenção e obrigações LGPD. O dashboard Supabase apontou aviso de senhas vazadas desabilitado e RPC de onboarding com SECURITY DEFINER intencionalmente executável por autenticados, protegido na função.
6. Verificar em ambiente de homologação antes de substituir a publicação e antes de introduzir dados reais.

## Escopo e limitações
O pacote conecta autenticação, acesso por papel e persistência à infraestrutura já existente. O fluxo completo com usuário real e todos os módulos não foi testado ponta a ponta. O portal público de agendamento permanece demonstração fictícia, integrações WhatsApp e cobrança permanecem simuladas; convite de equipe com credenciais, imposição de todas as regras de plano no banco e processamento financeiro/integrações externas ainda exigem implementação e teste. Não inserir dados reais de pacientes até revisão de segurança, privacidade e validação funcional. O repositório antigo permanece intacto. Os arquivos da versão local anterior não são necessários no novo deployment.
