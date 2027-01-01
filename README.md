# EfraimMed 2.29 — cadastro e aprovação administrativa
## Publicação e atualização

**Versão 2.29:** siga [ATUALIZAR-2.29.md](ATUALIZAR-2.29.md) antes de publicar. O cadastro gera imediatamente uma clínica pendente, independente de confirmação de e-mail; a liberação depende do Admin. A confirmação Auth pode ser mantida para autenticação segura ou ajustada conforme as instruções e os riscos descritos.
- Site: https://efraimmed.vercel.app/ ; admin: https://efraimmed-admin.vercel.app/.
- Repositório conectado ao Vercel deve receber esta versão para não reverter as atualizações em próxima publicação. Principal: build npm run build, saída dist; admin em projeto separado, raiz admin-deploy e saída "." sem build. A rota /admin redireciona para o projeto administrativo. Não exponha service_role, credenciais Meta ou senha de banco no código.
- npm ci; npm test; npm run build; npm start (3000); npm run admin (3001).
- O projeto Supabase conectado já recebeu as migrations secure_verified_clinic_onboarding, whatsapp_clinic_integration e production_security. Não as execute novamente no mesmo banco. Não constituem um esquema inicial integral; para novo projeto, recupere o esquema de origem de maneira segura.
- A função Edge whatsapp foi publicada no Supabase; fonte em supabase/functions/whatsapp/index.ts.
## WhatsApp oficial (por clínica)
1. A clínica cria/valida seu Business Portfolio, conta WABA, número para Cloud API e credencial autorizada pela Meta. Crie token com whatsapp_business_management e whatsapp_business_messaging, limitado aos ativos da clínica; nunca o transmita em chat, ticket ou e-mail.
2. Crie modelos Utility aprovados, em texto fixo sem variáveis, botões ou mídia, em pt_BR. Exemplo de texto genérico: "Olá! Há uma atualização administrativa. Entre em contato com a equipe pelos canais oficiais." Não inclua nomes, especialidades, diagnósticos ou detalhes de saúde.
3. Gestor da clínica (plano Profissional ou superior, acesso ativo): WhatsApp e automações > Conectar. Informe WABA ID, Phone Number ID, token, idioma e nomes dos modelos. O servidor verifica o vínculo do número e modelos aprovados; o token fica no Vault.
4. Cadastre o telefone com DDI e DDD e autorização específica de WhatsApp do paciente; a alteração do número revoga a autorização anterior. Registre a autorização em conformidade com as políticas aplicáveis.
5. Prepare a mensagem na fila e confirme o envio. Envio manual pela Cloud API; a interface distingue aceitação da Meta, falha e resultado incerto. Não é comprovante de entrega, leitura ou recepção. Não reenvie automaticamente um resultado incerto. Agendamentos automáticos, webhooks de entrega/recepção e onboarding Embedded Signup não foram implementados.
6. Faça primeiro teste com número próprio autorizado, sem dados de saúde. A conta Meta do usuário ainda não foi criada; nenhum envio real foi realizado.
## Segurança e privacidade
- RLS em todas as tabelas de aplicação; verificação de e-mail no banco; cadastro público com wrapper invoker; RPC WhatsApp exclusivamente service_role; credenciais em esquema privado/Vault; auditoria de alterações server-side sem conteúdo de pacientes, não registra leituras. Gestores veem auditoria da própria clínica; administradores veem eventos. A interface evita exportação local desprotegida pelo botão antigo.
- Aviso de privacidade preliminar em /privacidade.html. Antes de dados reais, definir razão social/CNPJ, canal de privacidade, bases legais, responsabilidades de controlador/operador, contratos de tratamento, retenção, processo de atendimento de direitos e incidentes, e salvaguardas internacionais. Supabase está em us-east-1.
- Habilitar MFA e proteção adicional no painel Auth; senha nova de 12 caracteres na interface não substitui imposição no provedor. Supabase Free: aviso de proteção contra senhas vazadas. Configurar CAPTCHA, SMTP, políticas de recuperação e avaliar testes de invasão. Não considerar esta revisão certificação de conformidade LGPD.
## Backup e monitoramento
- O usuário optou por plano Free; script de backup criptografado em operations/backup-encrypted.sh e instruções em operations/README.md. Requer infraestrutura separada, conexão protegida e chave pública age, armazenamento privado e teste de restauração; nenhum backup de dados foi executado ou transferido. Não guardar chaves privadas ou dumps no Git.
- Monitoramento horário configurado no ChatGPT para os dois sites e status Supabase, com aviso em falhas. Não é monitoramento de alta frequência nem substitui alertas de incidentes do provedor.
## Testes
- npm test: 9 testes passaram, incluindo controle de acesso de admin, isolamento da camada de dados anônima, sintaxe, conexão Edge e script de backup.
- tests/isolation.sql: executado no Supabase com duas clínicas fictícias em subtransação revertida; passou leitura/escrita cross-tenant, proteção de auditoria e RPC WhatsApp.
- Edge: POST anônimo HTTP 401, preflight permitido HTTP 204.
- Ainda testar de ponta a ponta com contas reais de teste: login admin e médico/recepção, confirmação/recuperação por e-mail, aprovação e expiração do plano, cada módulo e concorrência, WhatsApp Meta e restauração em ambiente isolado. Sem dados de pacientes reais até concluir validação.
- O portal público de agendamento permanece demonstração fictícia. Cobrança automática, convites de equipe com credenciais e processamento financeiro real não são parte desta atualização.
