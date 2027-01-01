# Efraimmed 2.30

- Contato comercial: permissão INSERT explícita para campos públicos do formulário; a política RLS conserva consentimento e status inicial. Visitantes não podem ler contatos.
- Assistente administrativo: pendências, retornos, tarefas persistidas, horários disponíveis, cancelamentos, preparação manual e alertas.
- WhatsApp: ações de confirmação, lembrete, remarcação, retorno, campanha autorizada e regras de preparação por unidade. Envio individual pela Meta exige conta e modelos aprovados, consentimento específico e revisão. **Não existe ainda um agendador de disparos automáticos nem webhooks de entrega.**
- Cadastro central: e-mail e último login Auth, exclusão lógica com confirmação (arquiva e suspende a clínica, preservando dados e auditoria).
- Planos: solicitação separada do plano vigente; aprovação central explícita e atualização em tempo real com consulta a cada dois segundos como contingência. Financeiro, mensagens, automações e tarefas têm proteção adicional pelo plano no banco.
- Auditoria técnica: disponível exclusivamente à administração central.
- Aplique supabase/administrative_v230.sql uma vez antes de publicar os dois frontends. No banco conectado, a migration administrative_v230 já foi aplicada. Não execute migrations antigas novamente.
- Verifique a experiência em ambos os sites autenticados com contas de teste. A aprovação não confirma automaticamente um pagamento.
