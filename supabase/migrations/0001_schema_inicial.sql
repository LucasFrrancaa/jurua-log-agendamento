-- =============================================================================
-- JURUÁ LOG — Agendamento de Entregas
-- Migração 0001: esquema inicial, regras de capacidade e segurança (RLS)
--
-- Princípios:
--   * Toda regra de negócio crítica (capacidade, prazos, isolamento por cliente)
--     é garantida NO BANCO, não só na interface.
--   * Clientes não escrevem direto nas tabelas: toda escrita passa por funções
--     (RPC) que validam as regras. As tabelas só têm políticas de leitura.
--   * Todo INSERT/UPDATE em agendamentos gera histórico automaticamente (RN-08).
-- =============================================================================


-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------

create type papel_usuario as enum ('cliente', 'admin');

-- "Atrasado" NÃO é situação: é um atributo calculado (chegada real x horário
-- previsto). Assim uma entrega pode ser "concluída com atraso".
create type situacao_agendamento as enum (
  'agendado',
  'confirmado',
  'em_atendimento',
  'concluido',
  'nao_realizado',
  'cancelado'
);


-- -----------------------------------------------------------------------------
-- Parametrização (pontos ainda pendentes de validação com o cliente)
-- -----------------------------------------------------------------------------

-- Linha única com parâmetros gerais da operação.
create table parametros (
  id                         boolean primary key default true check (id),
  -- PENDENTE: confirmar fuso oficial da operação com a JURUÁ LOG.
  fuso_horario               text    not null default 'America/Sao_Paulo',
  -- RN-04: limite de cancelamento/reagendamento no dia anterior.
  hora_corte                 time    not null default '16:00',
  -- PENDENTE: antecedência mínima (horas) para criar um agendamento.
  antecedencia_minima_horas  int     not null default 0 check (antecedencia_minima_horas >= 0),
  -- PENDENTE: horizonte máximo (dias) para agendar.
  antecedencia_maxima_dias   int     not null default 60 check (antecedencia_maxima_dias >= 0)
);
insert into parametros default values;

-- RN-01 / RN-02: horários e capacidade configuráveis (hoje: 4 horários x 2 vagas).
create table horarios (
  hora        time    primary key,
  capacidade  int     not null check (capacidade >= 0),
  ativo       boolean not null default true
);
insert into horarios (hora, capacidade) values
  ('10:00', 2),
  ('11:00', 2),
  ('14:00', 2),
  ('15:00', 2);


-- -----------------------------------------------------------------------------
-- Empresas e usuários
-- -----------------------------------------------------------------------------

create table empresas (
  id         uuid        primary key default gen_random_uuid(),
  nome       text        not null,
  cnpj       text        unique,
  ativo      boolean     not null default true,
  criado_em  timestamptz not null default now()
);

-- Um perfil por usuário do Supabase Auth.
create table perfis (
  id          uuid          primary key references auth.users (id) on delete cascade,
  nome        text          not null default '',
  papel       papel_usuario not null default 'cliente',
  empresa_id  uuid          references empresas (id),
  ativo       boolean       not null default true,
  criado_em   timestamptz   not null default now()
);

-- Todo usuário novo nasce como "cliente" SEM empresa (não consegue agendar até
-- um administrador vinculá-lo). Nunca confiar em metadados enviados pelo
-- usuário para definir papel.
create function criar_perfil_novo_usuario()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into perfis (id, nome)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nome', split_part(new.email, '@', 1)));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function criar_perfil_novo_usuario();


-- -----------------------------------------------------------------------------
-- Agendamentos e histórico
-- -----------------------------------------------------------------------------

create table agendamentos (
  id                     uuid                 primary key default gen_random_uuid(),
  codigo                 bigint               generated always as identity unique,
  empresa_id             uuid                 not null references empresas (id),
  data                   date                 not null,
  hora                   time                 not null references horarios (hora),
  situacao               situacao_agendamento not null default 'agendado',

  -- Dados da entrega (PENDENTE: validar campos obrigatórios com o cliente)
  identificacao_carga    text                 not null,
  tipo_veiculo           text,
  placa                  text,
  observacoes            text,

  -- Horários reais (base para medir atraso — seção 8 da especificação)
  chegada_em             timestamptz,
  inicio_atendimento_em  timestamptz,
  fim_atendimento_em     timestamptz,

  -- Cancelamento
  cancelado_em           timestamptz,
  cancelado_por          uuid                 references auth.users (id),
  motivo_cancelamento    text,

  criado_por             uuid                 not null references auth.users (id),
  criado_em              timestamptz          not null default now(),
  atualizado_em          timestamptz          not null default now()
);

create index agendamentos_vaga_idx    on agendamentos (data, hora) where situacao not in ('cancelado', 'nao_realizado');
create index agendamentos_empresa_idx on agendamentos (empresa_id, data);

-- RN-08 / RF-11: histórico imutável (sem políticas de UPDATE/DELETE).
create table historico_agendamentos (
  id                bigint      generated always as identity primary key,
  agendamento_id    uuid        not null references agendamentos (id),
  acao              text        not null,
  dados_anteriores  jsonb,
  dados_novos       jsonb,
  usuario_id        uuid,
  registrado_em     timestamptz not null default now()
);

create index historico_agendamento_idx on historico_agendamentos (agendamento_id, registrado_em);

create function tocar_atualizado_em()
returns trigger
language plpgsql
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

create trigger agendamentos_atualizado_em
  before update on agendamentos
  for each row execute function tocar_atualizado_em();

create function registrar_historico_agendamento()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_acao text;
begin
  if tg_op = 'INSERT' then
    insert into historico_agendamentos (agendamento_id, acao, dados_novos, usuario_id)
    values (new.id, 'criado', to_jsonb(new), auth.uid());
    return new;
  end if;

  if new.situacao = 'cancelado' and old.situacao <> 'cancelado' then
    v_acao := 'cancelado';
  elsif new.situacao <> old.situacao then
    v_acao := 'situacao_alterada';
  elsif (new.data, new.hora) is distinct from (old.data, old.hora) then
    v_acao := 'reagendado';
  else
    v_acao := 'editado';
  end if;

  insert into historico_agendamentos (agendamento_id, acao, dados_anteriores, dados_novos, usuario_id)
  values (new.id, v_acao, to_jsonb(old), to_jsonb(new), auth.uid());
  return new;
end;
$$;

create trigger agendamentos_historico
  after insert or update on agendamentos
  for each row execute function registrar_historico_agendamento();


-- -----------------------------------------------------------------------------
-- Funções auxiliares
-- -----------------------------------------------------------------------------

create function is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from perfis where id = auth.uid() and papel = 'admin' and ativo
  );
$$;

create function minha_empresa()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select empresa_id from perfis where id = auth.uid() and ativo;
$$;

-- Definição única de "agendamento ativo" (ocupa vaga).
create function ocupa_vaga(s situacao_agendamento)
returns boolean
language sql
immutable
as $$
  select s not in ('cancelado', 'nao_realizado');
$$;

-- RN-04: instante limite para o cliente cancelar/reagendar (16h do dia anterior,
-- no fuso da operação). Permitido somente se now() < prazo.
create function prazo_alteracao(p_data date)
returns timestamptz
language sql
stable
set search_path = public
as $$
  select ((p_data - 1) + hora_corte) at time zone fuso_horario from parametros;
$$;

-- Campo calculado (PostgREST): `select=*,prazo_cliente` em agendamentos.
-- A interface usa para mostrar/esconder ações, mas quem decide é o banco.
create function prazo_cliente(a agendamentos)
returns timestamptz
language sql
stable
set search_path = public
as $$
  select prazo_alteracao(a.data);
$$;

create function dentro_do_prazo(a agendamentos)
returns boolean
language sql
stable
set search_path = public
as $$
  select now() < prazo_alteracao(a.data);
$$;

-- Valida se data/horário podem receber um NOVO agendamento (sem olhar vagas).
create function validar_horario_agendavel(p_data date, p_hora time)
returns void
language plpgsql
stable
set search_path = public
as $$
declare
  p        parametros;
  v_inicio timestamptz;
begin
  select * into p from parametros;

  if not exists (select 1 from horarios where hora = p_hora and ativo) then
    raise exception 'Horário inválido. Escolha um dos horários disponíveis.';
  end if;

  v_inicio := (p_data + p_hora) at time zone p.fuso_horario;

  if v_inicio <= now() + make_interval(hours => p.antecedencia_minima_horas) then
    raise exception 'Este horário não está mais disponível para agendamento.';
  end if;

  if p_data > (now() at time zone p.fuso_horario)::date + p.antecedencia_maxima_dias then
    raise exception 'Agendamentos são permitidos com até % dias de antecedência.', p.antecedencia_maxima_dias;
  end if;
end;
$$;

-- RN-02 / RN-07: garante a vaga no momento da gravação.
-- O advisory lock serializa as transações que disputam a MESMA data+horário;
-- a contagem só acontece depois do lock, então duas requisições simultâneas
-- pela última vaga nunca passam juntas. O lock é liberado no fim da transação.
create function garantir_vaga(p_data date, p_hora time, p_ignorar_id uuid default null)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_capacidade int;
  v_ocupadas   int;
begin
  perform pg_advisory_xact_lock(hashtextextended('vaga:' || p_data::text || ' ' || p_hora::text, 0));

  select capacidade into v_capacidade from horarios where hora = p_hora;

  select count(*) into v_ocupadas
  from agendamentos
  where data = p_data
    and hora = p_hora
    and ocupa_vaga(situacao)
    and (p_ignorar_id is null or id <> p_ignorar_id);

  if v_ocupadas >= v_capacidade then
    raise exception 'Horário indisponível: as vagas de % às % já foram preenchidas. Escolha outro horário.',
      to_char(p_data, 'DD/MM/YYYY'), to_char(p_hora, 'HH24"h"');
  end if;
end;
$$;


-- -----------------------------------------------------------------------------
-- API (RPC) — únicas portas de escrita
-- -----------------------------------------------------------------------------

-- Disponibilidade de uma data. Retorna só contagens: não expõe agendamentos
-- de outros clientes (RNF-02).
create function disponibilidade(p_data date)
returns table (hora time, capacidade int, ocupadas int, disponivel boolean)
language sql
stable
security definer
set search_path = public
as $$
  select
    h.hora,
    h.capacidade,
    count(a.id)::int as ocupadas,
    (count(a.id) < h.capacidade
      and (p_data + h.hora) at time zone p.fuso_horario
          > now() + make_interval(hours => p.antecedencia_minima_horas)
      and p_data <= (now() at time zone p.fuso_horario)::date + p.antecedencia_maxima_dias
    ) as disponivel
  from horarios h
  cross join parametros p
  left join agendamentos a
    on a.data = p_data and a.hora = h.hora and ocupa_vaga(a.situacao)
  where h.ativo
    and auth.uid() is not null
  group by h.hora, h.capacidade, p.fuso_horario, p.antecedencia_minima_horas, p.antecedencia_maxima_dias
  order by h.hora;
$$;

-- RF-03: criar agendamento. Cliente agenda para a própria empresa; admin
-- informa a empresa (agendamento em nome do cliente).
create function criar_agendamento(
  p_data                 date,
  p_hora                 time,
  p_identificacao_carga  text,
  p_tipo_veiculo         text default null,
  p_placa                text default null,
  p_observacoes          text default null,
  p_empresa_id           uuid default null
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
    v_empresa := v_perfil.empresa_id;
    if v_empresa is null then
      raise exception 'Seu usuário ainda não está vinculado a uma empresa. Contate a operação.';
    end if;
  end if;

  if not exists (select 1 from empresas where id = v_empresa and ativo) then
    raise exception 'Empresa inativa ou inexistente.';
  end if;

  if coalesce(trim(p_identificacao_carga), '') = '' then
    raise exception 'Informe a identificação da carga.';
  end if;

  perform validar_horario_agendavel(p_data, p_hora);
  perform garantir_vaga(p_data, p_hora);

  insert into agendamentos (
    empresa_id, data, hora, identificacao_carga, tipo_veiculo, placa, observacoes, criado_por
  ) values (
    v_empresa, p_data, p_hora, trim(p_identificacao_carga),
    nullif(trim(p_tipo_veiculo), ''), upper(nullif(trim(p_placa), '')), nullif(trim(p_observacoes), ''),
    auth.uid()
  )
  returning * into v_novo;

  return v_novo;
end;
$$;

-- RF-05 / RN-05: editar dados e/ou reagendar.
-- Reagendamento pelo cliente respeita o prazo de 16h do dia anterior
-- (recomendação da especificação — PENDENTE confirmação).
create function editar_agendamento(
  p_id                   uuid,
  p_data                 date,
  p_hora                 time,
  p_identificacao_carga  text,
  p_tipo_veiculo         text default null,
  p_placa                text default null,
  p_observacoes          text default null
)
returns agendamentos
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin boolean := is_admin();
  v_atual agendamentos;
  v_novo  agendamentos;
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
    tipo_veiculo        = nullif(trim(p_tipo_veiculo), ''),
    placa               = upper(nullif(trim(p_placa), '')),
    observacoes         = nullif(trim(p_observacoes), '')
  where id = p_id
  returning * into v_novo;

  return v_novo;
end;
$$;

-- RF-06 / RN-04: cancelar. Cliente só até o prazo; admin a qualquer momento,
-- com motivo obrigatório após o prazo (exceção registrada).
create function cancelar_agendamento(p_id uuid, p_motivo text default null)
returns agendamentos
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin        boolean := is_admin();
  v_atual        agendamentos;
  v_novo         agendamentos;
  v_fora_prazo   boolean;
begin
  select * into v_atual from agendamentos where id = p_id for update;

  if not found or not (v_admin or v_atual.empresa_id = minha_empresa()) then
    raise exception 'Agendamento não encontrado.';
  end if;

  if v_atual.situacao not in ('agendado', 'confirmado') then
    raise exception 'Este agendamento não pode mais ser cancelado.';
  end if;

  v_fora_prazo := now() >= prazo_alteracao(v_atual.data);

  if v_fora_prazo and not v_admin then
    raise exception 'O prazo para cancelamento terminou às 16h do dia anterior. Entre em contato com a operação.';
  end if;

  if v_fora_prazo and coalesce(trim(p_motivo), '') = '' then
    raise exception 'Cancelamento fora do prazo exige motivo.';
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

-- Atualização operacional da situação (somente admin).
create function atualizar_situacao(p_id uuid, p_situacao situacao_agendamento)
returns agendamentos
language plpgsql
security definer
set search_path = public
as $$
declare
  v_atual agendamentos;
  v_novo  agendamentos;
begin
  if not is_admin() then
    raise exception 'Apenas administradores podem alterar a situação.';
  end if;

  if p_situacao = 'cancelado' then
    raise exception 'Use a ação de cancelamento para cancelar um agendamento.';
  end if;

  select * into v_atual from agendamentos where id = p_id for update;
  if not found then
    raise exception 'Agendamento não encontrado.';
  end if;

  if v_atual.situacao = 'cancelado' then
    raise exception 'Agendamento cancelado não pode ter a situação alterada.';
  end if;

  -- Voltar a ocupar vaga (ex.: "não realizado" -> "agendado") exige vaga livre.
  if not ocupa_vaga(v_atual.situacao) and ocupa_vaga(p_situacao) then
    perform garantir_vaga(v_atual.data, v_atual.hora, p_id);
  end if;

  update agendamentos set
    situacao              = p_situacao,
    chegada_em            = case when p_situacao = 'em_atendimento' then coalesce(chegada_em, now()) else chegada_em end,
    inicio_atendimento_em = case when p_situacao = 'em_atendimento' then coalesce(inicio_atendimento_em, now()) else inicio_atendimento_em end,
    fim_atendimento_em    = case when p_situacao = 'concluido' then coalesce(fim_atendimento_em, now()) else fim_atendimento_em end
  where id = p_id
  returning * into v_novo;

  return v_novo;
end;
$$;


-- -----------------------------------------------------------------------------
-- Segurança: RLS (somente leitura nas tabelas; escrita apenas via RPC)
-- -----------------------------------------------------------------------------

alter table parametros             enable row level security;
alter table horarios               enable row level security;
alter table empresas               enable row level security;
alter table perfis                 enable row level security;
alter table agendamentos           enable row level security;
alter table historico_agendamentos enable row level security;

create policy "autenticados leem parâmetros" on parametros
  for select to authenticated using (true);

create policy "autenticados leem horários" on horarios
  for select to authenticated using (true);

create policy "empresa própria ou admin" on empresas
  for select to authenticated using (is_admin() or id = minha_empresa());

create policy "próprio perfil ou admin" on perfis
  for select to authenticated using (id = auth.uid() or is_admin());

create policy "agendamentos da empresa ou admin" on agendamentos
  for select to authenticated using (is_admin() or empresa_id = minha_empresa());

create policy "histórico da empresa ou admin" on historico_agendamentos
  for select to authenticated using (
    is_admin() or exists (
      select 1 from agendamentos a
      where a.id = agendamento_id and a.empresa_id = minha_empresa()
    )
  );

-- Funções internas não podem ser chamadas diretamente pela API.
revoke execute on function garantir_vaga(date, time, uuid)         from public, anon, authenticated;
revoke execute on function validar_horario_agendavel(date, time)   from public, anon, authenticated;
revoke execute on function criar_perfil_novo_usuario()             from public, anon, authenticated;
revoke execute on function registrar_historico_agendamento()       from public, anon, authenticated;

-- RPCs públicas: só para usuários autenticados.
revoke execute on function disponibilidade(date)                                            from public, anon;
revoke execute on function criar_agendamento(date, time, text, text, text, text, uuid)      from public, anon;
revoke execute on function editar_agendamento(uuid, date, time, text, text, text, text)     from public, anon;
revoke execute on function cancelar_agendamento(uuid, text)                                 from public, anon;
revoke execute on function atualizar_situacao(uuid, situacao_agendamento)                   from public, anon;
grant  execute on function disponibilidade(date)                                            to authenticated;
grant  execute on function criar_agendamento(date, time, text, text, text, text, uuid)      to authenticated;
grant  execute on function editar_agendamento(uuid, date, time, text, text, text, text)     to authenticated;
grant  execute on function cancelar_agendamento(uuid, text)                                 to authenticated;
grant  execute on function atualizar_situacao(uuid, situacao_agendamento)                   to authenticated;
