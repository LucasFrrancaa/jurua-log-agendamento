-- =============================================================================
-- 0003 · Cancelamento pela operação
--
-- 1. O admin passa a ser obrigado a informar o motivo SEMPRE que cancelar
--    (antes: só fora do prazo). O motivo é exibido ao cliente.
-- 2. Campo calculado cancelado_pela_operacao(a): diz ao cliente se quem
--    cancelou foi a operação, sem expor o perfil do admin (a RLS de `perfis`
--    impede o cliente de ler perfis de outros usuários).
--
-- Rode no SQL Editor do Supabase DEPOIS da 0001 e da 0002.
-- =============================================================================

-- 1. Mesma assinatura da 0001 → "create or replace" mantém os GRANTs existentes.
create or replace function cancelar_agendamento(p_id uuid, p_motivo text default null)
returns agendamentos
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin        boolean := is_admin();
  v_atual        agendamentos;
  v_novo         agendamentos;
begin
  select * into v_atual from agendamentos where id = p_id for update;

  if not found or not (v_admin or v_atual.empresa_id = minha_empresa()) then
    raise exception 'Agendamento não encontrado.';
  end if;

  if v_atual.situacao not in ('agendado', 'confirmado') then
    raise exception 'Este agendamento não pode mais ser cancelado.';
  end if;

  -- Cliente: só até o prazo (RN-04).
  if not v_admin and now() >= prazo_alteracao(v_atual.data) then
    raise exception 'O prazo para cancelamento terminou às 16h do dia anterior. Entre em contato com a operação.';
  end if;

  -- Operação: a qualquer momento, mas sempre com motivo (o cliente verá).
  if v_admin and coalesce(trim(p_motivo), '') = '' then
    raise exception 'Informe o motivo do cancelamento. Ele será exibido ao cliente.';
  end if;

  update agendamentos set
    situacao            = 'cancelado',
    cancelado_em        = now(),
    cancelado_por       = auth.uid(),
    motivo_cancelamento = nullif(trim(p_motivo), '')
  where id = p_id
  returning * into v_novo;

  return v_novo;
end;
$$;

-- 2. Campo calculado. Uso no front:
--    supabase.from("agendamentos").select("*, cancelado_pela_operacao")
--    security definer: precisa ler `perfis` do admin, que a RLS esconde do
--    cliente. Devolve só verdadeiro/falso — nenhum dado do admin.
create function cancelado_pela_operacao(a agendamentos)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from perfis p
    where p.id = a.cancelado_por and p.papel = 'admin'
  );
$$;

-- Projeto "estrito": toda função nova precisa de GRANT explícito.
revoke execute on function cancelado_pela_operacao(agendamentos) from public, anon;
grant  execute on function cancelado_pela_operacao(agendamentos) to authenticated;
