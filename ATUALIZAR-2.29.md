# EfraimMed 2.29 — cadastro e aprovação pelo Admin

## O que mudou

- Após um novo cadastro válido, o Supabase cria a clínica, o vínculo do gestor, a unidade e as automações padrão em uma única transação. A clínica nasce **Pendente**, sem início de teste grátis, inclusive se não houver sessão ainda.
- A tela de sucesso mostra **Pendente — aguardando aprovação** e informa que a equipe fará contato pelo WhatsApp. Nenhuma mensagem automática é enviada pela Meta.
- O Admin > Clínicas recebe nome do responsável, clínica, e-mail, WhatsApp, plano e consentimento. O botão de WhatsApp abre a conversa para atendimento manual. Após confirmar a identidade, marque a confirmação e clique em **Aprovar acesso**; o banco inicia os sete dias de teste com o relógio do servidor.
- Conta já existente não gera outro pedido nem uma falsa mensagem de sucesso. A conta administrativa deve usar o painel separado.
- O bloqueio de módulos enquanto pendente continua no banco (RLS); não é apenas visual.

## Atualização (siga a ordem)

1. Faça backup do banco e teste primeiro em um projeto Supabase de homologação com esquema equivalente ao 2.28. Não use dados de pacientes reais.
2. No projeto Supabase existente, abra **SQL Editor** e execute somente `supabase/registration_v229.sql`. As SQL anteriores da 2.28 já aplicadas NÃO devem ser executadas novamente. A nova SQL acrescenta campos e gatilhos, preserva os registros existentes e não confirma e-mails nem altera configurações Auth. Se falhar, interrompa o deploy; a transação reverte as alterações.
3. Confirme o resultado no SQL Editor com `select public.registration_flow_version();` (esperado: 229).
4. Em Authentication → URL Configuration, use Site URL `https://efraimmed.vercel.app` e permita `https://efraimmed.vercel.app/#login` e `https://efraimmed-admin.vercel.app/` (além dos endereços exatos necessários para recuperação). Não use localhost como Site URL.
5. Para o fluxo SEM envio de e-mail de confirmação ao cadastrar, abra Authentication → Sign In / Providers → Email, desative **Confirm email** e salve. Isso afeta todo o projeto e o Supabase passa a considerar e-mails confirmados automaticamente, sem demonstrar titularidade. É adequado somente se a identidade/titularidade do e-mail forem verificadas pela administração antes de liberar o acesso. Não solicite senhas pelo WhatsApp. Para uso com dados reais, prefira manter a confirmação de e-mail ativada: o pedido chega ao Admin imediatamente de qualquer forma, mas o usuário precisará confirmar o e-mail para autenticar-se. Não desative login por senha, RLS ou os controles administrativos. Ative CAPTCHA e proteção contra abuso antes de expor cadastro publicamente.
6. Substitua os arquivos do repositório `guiuden23/efraimmed` pelos arquivos deste ZIP e publique a versão 2.29. A Vercel detectará a atualização do Git. Site principal: `npm run build`, saída `dist`. Painel Admin: projeto independente, raiz `admin-deploy`, saída `.`, sem build. Publique os dois no mesmo ciclo. Não adicione chaves secretas, tokens ou `.env` ao Git.
7. Teste o site real com uma conta de teste e e-mail diferente do administrador: cadastro → tela pendente → Admin > Clínicas → conferir dados → confirmar contato → aprovar → cliente entra com e-mail/senha ou verifica status. Confirme que o prazo inicia na aprovação e que a clínica pendente não acessa módulos. Se o e-mail de um cadastro antigo ficou pendente antes da atualização, trate pelo painel Auth após conferir a identidade; o novo gatilho não altera contas anteriores automaticamente.

## Validação realizada no pacote

- `npm ci` com scripts de instalação desabilitados, seguido de `npm run build`: passou.
- `npm test`: 14 testes automatizados passaram, incluindo regressões de cadastro, duplicidade, bloqueio sem migração e campos de aprovação.
- A nova SQL foi executada em um banco PostgreSQL compatível local (PGlite), com esquema de teste equivalente aos campos e gatilhos relevantes. Confirmados: clínica pendente criada antes da confirmação do e-mail, dados completos, registro inválido rejeitado, alteração de status por membro rejeitada, e período de sete dias calculado no servidor.
- Não foi executada a migração no Supabase de produção nem publicado o pacote na Vercel. O fluxo real completo depende da configuração Auth e de um teste de homologação.

Referências: https://supabase.com/docs/guides/auth/redirect-urls e https://supabase.com/docs/guides/auth/auth-email-templates.
