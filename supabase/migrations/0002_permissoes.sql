-- =============================================================================
-- Migração 0002: permissões explícitas
--
-- Projetos Supabase recentes não concedem acesso automático às tabelas novas.
-- Aqui concedemos SOMENTE LEITURA ao papel `authenticated`; as políticas de RLS
-- (migração 0001) continuam decidindo QUAIS linhas cada usuário enxerga.
-- O papel `anon` (não logado) não recebe nada.
-- Escrita continua exclusivamente via funções RPC (security definer).
-- =============================================================================

grant usage on schema public to authenticated;

grant select on
  parametros,
  horarios,
  empresas,
  perfis,
  agendamentos,
  historico_agendamentos
to authenticated;

-- Funções usadas nas políticas de RLS e como campos calculados.
grant execute on function is_admin()                       to authenticated;
grant execute on function minha_empresa()                  to authenticated;
grant execute on function ocupa_vaga(situacao_agendamento) to authenticated;
grant execute on function prazo_alteracao(date)            to authenticated;
grant execute on function prazo_cliente(agendamentos)      to authenticated;
grant execute on function dentro_do_prazo(agendamentos)    to authenticated;
