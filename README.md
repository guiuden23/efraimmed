# efraimmed 2.26 — SaaS + painel administrativo independente

Projeto original efraimmed preservado, com uma API de controle e aplicação **efraimmed Admin** separada. O painel é servido por outro processo Node.js, pode usar outro IP ou máquina e consulta o SaaS através de HTTP(S). Não exige dependências npm externas.

## Testar na mesma máquina (Windows, Linux ou macOS)

Pré-requisito: Node.js 18 ou superior (preferir uma versão LTS suportada).

1. Extraia o ZIP completamente, abra um terminal na pasta `medflow`.
2. Execute `npm run setup` uma única vez. Anote o usuário **admin** e a senha gerada aleatoriamente (não é a senha demo). O comando cria `.medflow-config.json`, arquivo secreto local. Se já existir, a senha está nesse arquivo.
3. Primeiro terminal: `npm start`. Abra **http://127.0.0.1:3000**.
4. Segundo terminal, na mesma pasta: `npm run admin`. Abra **http://127.0.0.1:3001**. Entre com a senha gerada na etapa 2.
5. Clique em Teste grátis e crie uma conta com dados de teste. Se partir de um cartão de plano, ele será pré-selecionado. A nova clínica e os dados de cadastro ficam em Admin > Clínicas > Gerenciar, como Pendente. Abra Falar pelo WhatsApp, valide o cliente e clique em Aprovar acesso; os 7 dias começam nessa aprovação. O formulário comercial permanece separado. A conta é local ao navegador; para entrar, use as credenciais cadastradas. Após enviar o cadastro, o acesso depende da aprovação do Admin.
6. No Admin, clique em Atualizar. Abra Clínicas > Gerenciar para:
   - Alterar o plano (Essencial, Profissional, Clínica Pro ou Enterprise).
   - Suspender o acesso na interface demonstrativa ou reativá-lo.
   - Atender pedidos de alteração de plano feitos pela clínica.
7. Em Monitoramento, veja a disponibilidade, latência HTTP, versão, tempo de execução e conexão à API central. A sondagem ocorre a cada 30 segundos enquanto o painel estiver aberto. Em Auditoria, veja registros e alterações. Fechar a aplicação do SaaS e atualizar o Admin deve resultar em status offline.

Para executar testes de integração: `npm test`. Não requer a execução do setup.

## Novidades da versão 2.26

- Nova marca efraimmed e novo ícone médico na interface e nas abas do navegador (favicon SVG e ICO no site e no Admin). O acesso demonstrativo permanece desativado.

## Novidades da versão 2.25 (histórico)

- Removido o acesso demonstrativo da tela Entrar, incluindo preenchimento automático e autenticação com credenciais demo. Sessões demo antigas são encerradas. O cadastro e a aprovação via Admin permanecem. Os dados de exemplo internos usados pelo portal e pelos testes foram preservados.

## Novidades da versão 2.24 (histórico)

- Alteração da marca para efraimmed em toda a interface, títulos, mensagens e Admin. O login demonstrativo anterior demo@medflow.com continua aceito; o novo endereço ilustrativo é demo@efraimmed.example, com a mesma senha. Identificadores internos e arquivos de configuração anteriores foram preservados para permitir atualização sem perda de dados.

## Novidades da versão 2.23 (histórico)

- Removido o botão Simular agendamento da página inicial e da Central de ajuda. Agenda e portal do dashboard permanecem disponíveis.

## Novidades da versão 2.22 (histórico)

- Admin > Configurações permite editar nome, usuário e e-mail, e alterar a senha com confirmação da senha atual. As alterações persistem no arquivo privado `.medflow-admin.json`; a senha é derivada com scrypt e salt aleatório, nunca exibida. A troca de senha encerra todas as sessões; o usuário deve entrar novamente. O arquivo de perfil é prioritário em relação às credenciais iniciais de setup/ambiente. Preserve-o no backup junto com `.medflow-config.json` e `data/registry.json`. A senha inicial de `.medflow-config.json` não é atualizada e deixa de funcionar após a troca.

## Novidades da versão 2.21 (histórico)

- Contagem regressiva dos 7 dias desde a aprovação pelo Admin; atualização rápida da aprovação e bloqueio ao vencer. A tela exclusiva de assinatura envia a escolha do plano ao Admin. Após confirmar o pagamento recebido fora do sistema, o administrador pode liberar o plano solicitado. Não há cobrança automática ou gateway de pagamento. Os dados locais são preservados.

## Novidades da versão 2.20 (histórico)

- Suporte técnico exibe o e-mail ilustrativo suporte@efraimmed.example. O endereço não recebe mensagens; chamados continuam sendo enviados ao Admin.

## Novidades da versão 2.19 (histórico)

- Tela de cadastro recebido redesenhada: identidade visual efraimmed, status de validação, progresso em três etapas, resumo do período gratuito e layout responsivo. Nenhuma mudança no fluxo de aprovação.

## Novidades da versão 2.18 (histórico)

- O cadastro exige repetir a senha. Novos testes ficam pendentes até a equipe validar os dados e aprovar o acesso no Admin > Clínicas > Gerenciar. O botão Falar pelo WhatsApp abre uma conversa com o número informado; o envio é manual. A senha e sua confirmação não são enviadas à administração. O prazo de 7 dias inicia no momento da aprovação. Cadastros ativos anteriores são preservados.

## Novidades da versão 2.17 (histórico)

- Cadastro autônomo de teste por 7 dias reativado. Todos os botões Teste grátis levam ao cadastro; o plano é pré-selecionado ao clicar em um cartão. O Admin recebe nome do responsável, nome da clínica, e-mail, telefone, plano original, autorização, data e validade. A senha e seu hash não são enviados ao Admin. O acesso continua sendo um protótipo local, com acompanhamento central; não constitui autenticação de produção.

## Novidades da versão 2.16 (histórico)

- Os botões públicos de teste grátis levam aos planos. A escolha de um plano encaminha ao formulário de contato com o plano preenchido, preservando os campos já digitados. O Admin identifica solicitações de teste grátis. Não há ativação automática.

## Novidades da versão 2.15

- Rótulos simplificados para E-mail e Senha na tela Entrar. Cada pedido válido de recuperação recebe protocolo próprio e permanece no painel Admin, mesmo quando o mesmo e-mail envia mais de uma solicitação.

## Novidades da versão 2.14

- O botão Teste grátis do menu superior direciona para a seção de planos, inclusive ao navegar pela Central de ajuda.

## Novidades da versão 2.13

- Bloqueio de módulos por plano na interface: Essencial (agenda, pacientes, visão geral, assinatura, configurações e suporte), Profissional (acrescenta financeiro, mensagens, assistente e retornos), Clínica Pro (acrescenta unidades e equipe) e Enterprise (acrescenta visão consolidada e exportação integral). Os itens não incluídos aparecem com cadeado. O perfil de acesso também é considerado.
- O plano é definido pela central Admin e sincronizado com o dashboard. A agenda oferece os profissionais ativos dentro da capacidade do plano vigente; o cadastro de equipe impede novas ativações acima do limite. Dados existentes não são apagados em rebaixamentos de plano. Este controle é apenas demonstrativo no navegador, não constitui autorização de servidor.
- Recuperar senha abre uma tela de solicitação com e-mail, nome, clínica, telefone e informação adicional. O pedido é armazenado na central Admin > Recuperação de senha, com protocolo e status. O administrador pode registrar o atendimento e abrir seu cliente de e-mail para responder manualmente. Não há reset de senha automático, envio real de e-mail nem verificação de identidade automática; nunca envie ou solicite senhas. O cadastro de conta continua local e a criação autônoma de perfis continua desativada desde a v2.12.

## Novidades da versão 2.12

- Tela de teste grátis simplificada para Já possui perfil? Entrar. Foram removidos título, descrição, formulário, atalho de criação de perfil e credenciais demonstrativas dessa tela. Não há mais criação autônoma de novos perfis pela interface; login de perfis existentes e conta demo permanecem disponíveis. O formulário de contato comercial continua funcionando.

## Novidades da versão 2.11

- Texto institucional atualizado na seção de contato da Central de ajuda. Avisos de uso de dados de teste permanecem no cadastro e nas áreas operacionais.

## Novidades da versão 2.10

- Remoção do link Fale com um especialista do rodapé, mantendo o formulário comercial e seus demais atalhos.

## Novidades da versão 2.9

- Cards comerciais revisados com público-alvo, capacidade e benefícios progressivos, baseados nos módulos existentes. Preços e capacidades comerciais mantidos. A distribuição é comercial; a aplicação técnica dos limites ainda não é realizada no protótipo.
- Retirados do rodapé a nota demonstrativa e o atalho de teste grátis.

## Novidades da versão 2.8

- Texto comercial dos planos reformulado, sem menção a preços sugeridos, cobranças adicionais ou ativações simuladas na página de planos. Rodapé simplificado sem o link de suporte e sem a nota de demonstração. A nota do teste grátis na página inicial também foi simplificada. Os avisos de uso de dados de teste permanecem nas áreas de cadastro, ajuda e operação, pois o produto continua demonstrativo.

## Novidades da versão 2.7

- Removido o botão de acesso ao suporte da seção final de dúvidas na Central de ajuda. O módulo de suporte permanece disponível no dashboard.
- Removido o atalho Usar demonstração na tela de login. A conta de demonstração fica preenchida na tela Entrar e é validada pelo fluxo normal de login. O cadastro de novos perfis permanece vazio.

## Novidades da versão 2.6

- Rodapé minimalista com fundo branco, três grupos, texto reduzido e navegação comercial mais clara.

## Novidades da versão 2.5

- Rodapé institucional responsivo com apresentação da plataforma, informações comerciais e acesso rápido aos recursos, planos, Central de ajuda, suporte e contato. Removido o botão de acesso ao dashboard do rodapé.

## Novidades da versão 2.4

- Removido o bloco geral de 12 opções do painel das páginas de planos. Os benefícios específicos de cada plano permanecem nos respectivos cartões; os módulos continuam disponíveis no dashboard.
- Validação do formulário comercial: dados e protocolo são gravados na central e aparecem na aba Contatos comerciais do painel Admin.

## Novidades da versão 2.3

- Novo layout responsivo do formulário comercial, confirmação com protocolo e envio direto à central administrativa. Contatos comerciais no Admin incluem o protocolo e são atualizados automaticamente a cada cinco segundos quando a aba está aberta.

## Novidades da versão 2.2

- Central de ajuda em uma página independente, acessível pela aba do menu e pelo rodapé. Inclui atalhos úteis, explicações diretas dos recursos e vantagens da assinatura. O formulário comercial permanece na página inicial.

## Novidades da versão 2.1

- Página inicial com botão **Teste grátis**, período de 7 dias sem cobrança automática, Central de ajuda e formulário comercial.
- Novas clínicas cadastradas pelo teste recebem uma data de expiração de 7 dias fixada pela API central. Após esse período, o gestor pode enviar um chamado pelo botão de suporte. O administrador pode converter o teste em assinatura simulada no gerenciamento da clínica. A conta demo e instalações antigas não são afetadas.
- São 12 módulos no menu do gestor; os planos mostram benefícios por perfil e porte, mas os limites, desde a v2.13, são aplicados na interface demonstrativa, sem autorização no servidor.
- Todos os oito tipos de chamados de suporte chegam ao Admin > Suporte técnico. Atualize o status e escreva uma resposta para o cliente visualizar no dashboard. Os formulários do site aparecem em Admin > Contatos comerciais, permitindo acompanhar o atendimento.
- Exclusão confirmada em consultas, bloqueios, pacientes, lançamentos, unidades, funcionários, mensagens e encaminhamentos. Registros vinculados são protegidos; excluir uma consulta remove mensagens vinculadas mas preserva lançamentos financeiros. A exclusão é local à instalação.
- O cadastro comercial guarda nome, sobrenome, e-mail, telefone, perfil e plano de interesse no registro JSON central, com autorização de contato. Chamados guardam categoria, assunto e descrição. Não informe dados de pacientes ou senhas. Não há envio externo de mensagens ou e-mails.
- Se estiver atualizando uma instalação existente, preserve uma cópia do arquivo `.medflow-config.json` e de `data/registry.json` fora da nova pasta antes de extrair. A configuração secreta não acompanha o novo pacote; execute setup para novas instalações. Para continuar usando os mesmos servidores, copie sua configuração existente com segurança. O registro anterior é compatível com as novas coleções.

## Instalar com IPs diferentes

Exemplo ilustrativo; substitua os endereços por IPs disponíveis nos seus servidores:

| Máquina | IP de exemplo | Serviço |
| --- | --- | --- |
| A — SaaS | 192.168.1.100 | Node.js na porta 3000 |
| B — Admin | 192.168.1.101 | Node.js na porta 3001 |

```text
Navegador da clínica ── HTTPS ── Servidor A (SaaS + API)
                                      │
                                Registro JSON
                                      │
Navegador do admin ── HTTPS ── Servidor B (efraimmed Admin)
                                  │
                                  └──── HTTPS + token ────> API do servidor A
```

Copie o ZIP nos dois servidores. No servidor A, execute `npm run setup` para gerar o token. No servidor B, crie uma configuração local com:

```json
{
  "CONTROL_TOKEN": "MESMO_TOKEN_GERADO_NO_SERVIDOR_A",
  "ADMIN_PASSWORD": "SENHA_FORTE_EXCLUSIVA_DO_ADMIN",
  "ADMIN_USER": "admin",
  "SAAS_URL": "https://saas.seu-dominio.com.br",
  "ADMIN_HOST": "127.0.0.1",
  "ADMIN_PORT": 3001,
  "ADMIN_COOKIE_SECURE": "true"
}
```

Salve como `.medflow-config.json` na pasta do projeto no servidor B. Use uma senha forte e exclusiva de pelo menos 12 caracteres. O token deve ter pelo menos 32 caracteres. **Não exponha o token no código do navegador, no Git ou em arquivos públicos.** No servidor A, mantenha o JSON com o token; a senha administrativa não é utilizada por ele.

Para instalações separadas, recomendamos que os dois processos fiquem ligados em 127.0.0.1 nas próprias máquinas e que dois proxies reversos HTTPS façam o acesso externo:
- A: domínio SaaS encaminhado a `127.0.0.1:3000`.
- B: domínio administrativo encaminhado a `127.0.0.1:3001`, restrito à VPN/rede administrativa.
- Restrinja `/api/control/` no proxy A ao endereço de origem autorizado do servidor B, mantendo `/api/client/sync`, `/api/client/support`, `/api/public/lead`, `/api/public/recovery` e `/api/health` disponíveis ao ambiente de teste.
- Configure HTTPS com certificado confiável; HTTPS é necessário no navegador em endereços que não sejam localhost para as funções criptográficas do projeto original. Não exponha a API ou o login pela internet em HTTP.
- Não configure CORS aberto: o servidor administrativo faz a comunicação servidor-a-servidor.
- Execute `npm start` somente em A, e `npm run admin` somente em B.

O IP de escuta pode ser alterado via `HOST` (SaaS) e `ADMIN_HOST` (Admin). Em rede isolada, para testar o binding a um IP específico, por exemplo:

PowerShell (A):
```powershell
$env:HOST="192.168.1.100"
npm start
```
PowerShell (B):
```powershell
$env:ADMIN_HOST="192.168.1.101"
$env:SAAS_URL="https://saas.seu-dominio.com.br"
npm run admin
```

Linux (A): `HOST=192.168.1.100 npm start`  
Linux (B): `ADMIN_HOST=192.168.1.101 SAAS_URL=https://saas.seu-dominio.com.br npm run admin`

Endereços e DNS são exemplos, não provisionados. Ajuste os proxies para apontarem ao endereço de binding utilizado. Para desenvolvimento em localhost deixe as configurações padrão (HTTP e cookie sem Secure). Configure o firewall, TLS, VPN e os serviços persistentes do seu servidor antes de disponibilizar acesso remoto.

## Configurações

Variáveis de ambiente têm prioridade sobre a configuração JSON local.

| Variável | Padrão | Descrição |
| --- | --- | --- |
| HOST / PORT | 127.0.0.1 / 3000 | Listener do SaaS |
| ADMIN_HOST / ADMIN_PORT | 127.0.0.1 / 3001 | Listener do painel |
| SAAS_URL | http://127.0.0.1:3000 | Endereço da API central visto pelo Admin |
| CONTROL_TOKEN | obrigatório | Mesmo segredo nos dois servidores |
| ADMIN_USER | admin | Usuário administrador |
| ADMIN_PASSWORD | obrigatório no Admin | Senha exclusiva |
| ADMIN_COOKIE_SECURE | false | true para acesso HTTPS |
| MEDFLOW_DATA | data/registry.json | Caminho do registro central no SaaS |

## Dados e limitações importantes

- O projeto original é uma demonstração de gestão administrativa de clínicas, em HTML/CSS/JS com dados locais de teste. Não é prontuário médico nem sistema de diagnóstico. Não use dados reais de pacientes, nomes de pacientes, documentos ou informações de saúde. Para testes do formulário comercial e suporte, prefira dados fictícios; antes de disponibilizar publicamente, implemente proteção contra spam, controles de privacidade e retenção/exclusão de dados pessoais.
- Além dos novos contatos comerciais autorizados e chamados de suporte, a central registra instalações de navegador (nome fictício da clínica, plano, status, quantidade de unidades e profissionais, última comunicação), não prontuários, pacientes, agenda, senhas de clientes ou financeiro da clínica. O mesmo perfil em navegadores diferentes pode aparecer como instalações diferentes.
- O registro JSON persistente fica no servidor A; mantenha backup do arquivo e da configuração. A auditoria registra os últimos 1.000 eventos administrativos de teste. O painel está protegido por senha configurável, sessão temporária, cookie HttpOnly, SameSite, CSRF, limitação de tentativas e token entre servidores. A API central nunca fornece o hash da chave da instalação ao admin.
- A suspensão e o plano são aplicados à interface do cliente após sincronização (até 30 segundos com a página aberta). **Não há autorização multi-tenant no servidor para os módulos locais:** usuários poderiam modificar o armazenamento local, renovar a identidade ou o JavaScript para contornar o bloqueio. Não use esse mecanismo como controle de segurança ou cobrança em produção.
- MRR potencial é apenas uma estimativa dos valores originais dos planos das instalações ativas. Não há pagamento real, faturamento, alertas de indisponibilidade contínuos ou integração real com WhatsApp, e-mail ou IA.
- Para produção, substituir o armazenamento local por backend e banco multi-tenant, autenticação de clientes e administradores com MFA, RBAC, validação e autorização de todos os módulos no servidor, onboarding seguro, auditoria persistente e imutável, backups, proteção de dados, testes de segurança e integrações autorizadas. Evite operar em produção com este protótipo.

## Estrutura

- `dist/`: interface original SaaS com integração central.
- `server.js`: entrega do SaaS e API.
- `control.js`: registro, planos, status e auditoria.
- `admin/`: interface administrativa independente.
- `admin-server.js`: servidor protegido do Admin e comunicação à API.
- `setup.js`: geração de segredos locais.
- `tests/`: testes de integração dos dois processos.
