-- =============================================================================
-- 0005 · Novos dados da entrega
--
-- - Tipo de veículo: lista fixa (Carreta, Truck, Toco, VUC, Van / utilitário,
--   Container). Continua texto; a lista é validada nas funções.
-- - Peso estimado (toneladas), nome da transportadora e temperatura da carga.
-- - Placa: deixa de ser pedida. A coluna fica (histórico dos registros antigos).
--
-- COMPATÍVEL com a versão anterior do app: os parâmetros novos são opcionais e
-- p_placa continua aceito, então a versão publicada segue funcionando entre
-- rodar esta migração e publicar o código novo. A obrigatoriedade no banco
-- vem numa migração posterior (depois da publicação).
--
-- Rode no SQL Editor do Supabase DEPOIS da 0001 a 0004.
-- =============================================================================

create type temperatura_carga as enum ('seco', 'resfriado', 'congelado', 'resfriado_congelado');

alter table agendamentos
  add column peso_toneladas numeric(6,2) check (peso_toneladas > 0 and peso_toneladas <= 100),
  add column transportadora text check (char_length(transportadora) <= 150),
  add column temperatura    temperatura_carga;

comment on column agendamentos.peso_toneladas is 'Peso estimado da carga, em toneladas (0,01 a 100).';
comment on column agendamentos.transportadora is 'Nome da transportadora responsável pela entrega.';
comment on column agendamentos.placa is 'Descontinuado na 0005 (não é mais pedido). Mantido para o histórico.';

-- -----------------------------------------------------------------------------
-- Validação dos dados da entrega (interna — usada por criar/editar).
-- -----------------------------------------------------------------------------
create function validar_dados_entrega(p_tipo_veiculo text, p_peso numeric, p_transportadora text)
returns void
language plpgsql
immutable
set search_path = public
as $$
begin
  if p_tipo_veiculo is not null
     and p_tipo_veiculo not in ('Carreta', 'Truck', 'Toco', 'VUC', 'Van / utilitário', 'Container') then
    raise exception 'Tipo de veículo inválido.';
  end if;
  if p_peso is not null and (p_peso <= 0 or p_peso > 100) then
    raise exception 'O peso estimado deve estar entre 0,01 e 100 toneladas.';
  end if;
  if char_length(p_transportadora) > 150 then
    raise exception 'Nome da transportadora muito longo (máximo de 150 caracteres).';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- criar_agendamento — mesma ordem e nomes de antes + parâmetros novos no fim.
-- A assinatura muda → DROP + CREATE + GRANT (create or replace não serve).
-- -----------------------------------------------------------------------------
drop function criar_agendamento(date, time, text, text, text, text, uuid);

create function criar_agendamento(
  p_data                 date,
  p_hora                 time,
  p_identificacao_carga  text,
  p_tipo_veiculo         text default null,
  p_placa                text default null,          -- descontinuado (compatibilidade)
  p_observacoes          text default null,
  p_empresa_id           uuid default null,
  p_peso_toneladas       numeric default null,
  p_transportadora       text default null,
  p_temperatura          temperatura_carga default null
)
returns agendamentos
language plpgsql
security definer
set search_path = public
as $$
declare
  v_perfil  perfis;
  v_empresa uuid;
  v_novo    agendamentos;
  v_tipo    text := nullif(trim(p_tipo_veiculo), '');
  v_transp  text := nullif(trim(p_transportadora), '');
begin
  select * into v_perfil from perfis where id = auth.uid() and ativo;
  if not found then
    raise exception 'Usuário sem acesso ativo.';
  end if;

  if v_perfil.papel = 'admin' then
    v_empresa := p_empresa_id;
    if v_empresa is null then
      raise exception 'Informe a empresa do agendamento.';
    end if;
  else
    v_empresa := minha_empresa();
    if v_empresa is null then
      raise exception 'Seu usuário ainda não está vinculado a uma empresa ativa. Contate a operação.';
    end if;
  end if;

  if not exists (select 1 from empresas where id = v_empresa and ativo) then
    raise exception 'Empresa inativa ou inexistente.';
  end if;

  if coalesce(trim(p_identificacao_carga), '') = '' then
    raise exception 'Informe a identificação da carga.';
  end if;

  perform validar_dados_entrega(v_tipo, p_peso_toneladas, v_transp);
  perform validar_horario_agendavel(p_data, p_hora);
  perform garantir_vaga(p_data, p_hora);

  insert into agendamentos (
    empresa_id, data, hora, identificacao_carga, tipo_veiculo, placa, observacoes,
    peso_toneladas, transportadora, temperatura, criado_por
  ) values (
    v_empresa, p_data, p_hora, trim(p_identificacao_carga),
    v_tipo, upper(nullif(trim(p_placa), '')), nullif(trim(p_observacoes), ''),
    p_peso_toneladas, v_transp, p_temperatura, auth.uid()
  )
  returning * into v_novo;

  return v_novo;
end;
$$;

-- -----------------------------------------------------------------------------
-- editar_agendamento — idem. Campos novos: se não vierem (null), mantém o valor
-- atual (assim uma chamada no formato antigo não apaga os dados novos).
-- -----------------------------------------------------------------------------
drop function editar_agendamento(uuid, date, time, text, text, text, text);

create function editar_agendamento(
  p_id                   uuid,
  p_data                 date,
  p_hora                 time,
  p_identificacao_carga  text,
  p_tipo_veiculo         text default null,
  p_placa                text default null,          -- descontinuado (compatibilidade)
  p_observacoes          text default null,
  p_peso_toneladas       numeric default null,
  p_transportadora       text default null,
  p_temperatura          temperatura_carga default null
)
returns agendamentos
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin  boolean := is_admin();
  v_atual  agendamentos;
  v_novo   agendamentos;
  v_tipo   text := nullif(trim(p_tipo_veiculo), '');
  v_transp text := nullif(trim(p_transportadora), '');
begin
  select * into v_atual from agendamentos where id = p_id for update;

  if not found or not (v_admin or v_atual.empresa_id = minha_empresa()) then
    raise exception 'Agendamento não encontrado.';
  end if;

  if v_atual.situacao not in ('agendado', 'confirmado') then
    raise exception 'Este agendamento não pode mais ser alterado.';
  end if;

  if coalesce(trim(p_identificacao_carga), '') = '' then
    raise exception 'Informe a identificação da carga.';
  end if;

  perform validar_dados_entrega(v_tipo, p_peso_toneladas, v_transp);

  if (p_data, p_hora) is distinct from (v_atual.data, v_atual.hora) then
    if not v_admin and now() >= prazo_alteracao(v_atual.data) then
      raise exception 'O prazo para reagendar terminou às 16h do dia anterior. Entre em contato com a operação.';
    end if;
    perform validar_horario_agendavel(p_data, p_hora);
    perform garantir_vaga(p_data, p_hora, p_id);
  end if;

  update agendamentos set
    data                = p_data,
    hora                = p_hora,
    identificacao_carga = trim(p_identificacao_carga),
    tipo_veiculo        = v_tipo,
    placa               = coalesce(upper(nullif(trim(p_placa), '')), placa),
    observacoes         = nullif(trim(p_observacoes), ''),
    peso_toneladas      = coalesce(p_peso_toneladas, peso_toneladas),
    transportadora      = coalesce(v_transp, transportadora),
    temperatura         = coalesce(p_temperatura, temperatura)
  where id = p_id
  returning * into v_novo;

  return v_novo;
end;
$$;

-- -----------------------------------------------------------------------------
-- Permissões (projeto "estrito": refazer tudo após o DROP)
-- -----------------------------------------------------------------------------
revoke execute on function validar_dados_entrega(text, numeric, text) from public, anon, authenticated;

revoke execute on function criar_agendamento(date, time, text, text, text, text, uuid, numeric, text, temperatura_carga)  from public, anon;
revoke execute on function editar_agendamento(uuid, date, time, text, text, text, text, numeric, text, temperatura_carga) from public, anon;
grant  execute on function criar_agendamento(date, time, text, text, text, text, uuid, numeric, text, temperatura_carga)  to authenticated;
grant  execute on function editar_agendamento(uuid, date, time, text, text, text, text, numeric, text, temperatura_carga) to authenticated;

-- O tipo novo precisa estar acessível para quem chama as funções.
grant usage on type temperatura_carga to authenticated;
