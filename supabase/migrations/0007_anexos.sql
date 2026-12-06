-- =============================================================================
-- 0007 · Anexos (notas fiscais em PDF/XML)
--
-- ONDE FICAM OS ARQUIVOS: Supabase Storage, bucket PRIVADO "notas-fiscais"
-- (criado aqui). Caminho de cada arquivo: <empresa_id>/<uuid>.<pdf|xml>.
--
-- FLUXO:
--   1. O navegador envia o arquivo direto ao Storage, na pasta da empresa
--      (regras de acesso abaixo). O arquivo fica "solto" até ser vinculado.
--   2. criar_agendamento(..., p_anexos) grava o agendamento e VINCULA os
--      arquivos na mesma transação, conferindo no próprio Storage que cada
--      arquivo existe, é da empresa, foi enviado por quem está agendando e
--      não está vinculado a outro agendamento.
--   3. Download: link temporário (signed URL), só para quem pode ler a pasta.
--
-- REGRAS: 1 a 10 arquivos por agendamento; PDF ou XML; até 10 MB (o próprio
-- bucket barra tipo e tamanho). Cliente adiciona/remove até o prazo (16h do
-- dia anterior); admin, a qualquer momento. Sempre fica pelo menos 1.
--
-- COMPATÍVEL com a versão anterior do app: p_anexos é opcional (a versão
-- publicada não envia anexos). A exigência de pelo menos 1 anexo no banco vem
-- numa migração posterior, depois da publicação. O formulário novo já exige.
--
-- Rode no SQL Editor do Supabase DEPOIS da 0001 a 0006.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Bucket privado (tipos e tamanho conferidos pelo próprio Storage)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('notas-fiscais', 'notas-fiscais', false, 10485760, array['application/pdf', 'application/xml', 'text/xml'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- -----------------------------------------------------------------------------
-- 2. Tabela de anexos (o vínculo arquivo ↔ agendamento)
-- -----------------------------------------------------------------------------
create table anexos_agendamento (
  id              uuid        primary key default gen_random_uuid(),
  agendamento_id  uuid        not null references agendamentos (id),
  caminho         text        not null unique,       -- nome do objeto no bucket
  nome_original   text        not null check (char_length(nome_original) between 1 and 255),
  tipo            text        not null check (tipo in ('pdf', 'xml')),
  tamanho_bytes   bigint,
  enviado_por     uuid        not null,
  enviado_em      timestamptz not null default now()
);
create index anexos_agendamento_idx on anexos_agendamento (agendamento_id);

alter table anexos_agendamento enable row level security;

-- Lê quem pode ler o agendamento (empresa dona ou admin). Escrita só via funções.
create policy "anexos da empresa ou admin" on anexos_agendamento
  for select to authenticated using (
    is_admin() or exists (
      select 1 from agendamentos a where a.id = agendamento_id and a.empresa_id = minha_empresa()
    )
  );

grant select on anexos_agendamento to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Regras de acesso aos ARQUIVOS (storage.objects, só neste bucket)
--    1º nível da pasta = empresa. Cliente: só a pasta da própria empresa.
-- -----------------------------------------------------------------------------
create policy "notas-fiscais: envia na pasta da empresa" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'notas-fiscais'
    and (public.is_admin() or (storage.foldername(name))[1] = public.minha_empresa()::text)
  );

create policy "notas-fiscais: lê a pasta da empresa" on storage.objects
  for select to authenticated using (
    bucket_id = 'notas-fiscais'
    and (public.is_admin() or (storage.foldername(name))[1] = public.minha_empresa()::text)
  );

-- Apagar: só arquivo que NÃO está vinculado (os vinculados saem primeiro pela
-- função remover_anexo, que confere prazo e o mínimo de 1 documento).
create policy "notas-fiscais: apaga arquivo solto da empresa" on storage.objects
  for delete to authenticated using (
    bucket_id = 'notas-fiscais'
    and (public.is_admin() or (storage.foldername(name))[1] = public.minha_empresa()::text)
    and not exists (select 1 from public.anexos_agendamento x where x.caminho = name)
  );

-- -----------------------------------------------------------------------------
-- 4. Vincular arquivos enviados a um agendamento (interna)
--    p_anexos: [{"caminho": "<empresa>/<uuid>.pdf", "nome": "NF 123.pdf"}, ...]
-- -----------------------------------------------------------------------------
create function vincular_anexos(p_agendamento agendamentos, p_anexos jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item     jsonb;
  v_caminho  text;
  v_nome     text;
  v_objeto   storage.objects;
  v_total    integer;
begin
  -- (IFs separados: em SQL a ordem de avaliação de um OR não é garantida)
  if p_anexos is null or jsonb_typeof(p_anexos) <> 'array' then
    raise exception 'Anexe pelo menos uma nota fiscal (PDF ou XML).';
  end if;
  if jsonb_array_length(p_anexos) = 0 then
    raise exception 'Anexe pelo menos uma nota fiscal (PDF ou XML).';
  end if;

  select count(*) + jsonb_array_length(p_anexos) into v_total
  from anexos_agendamento where agendamento_id = p_agendamento.id;
  if v_total > 10 then
    raise exception 'Limite de 10 documentos por agendamento.';
  end if;

  for v_item in select * from jsonb_array_elements(p_anexos) loop
    v_caminho := v_item ->> 'caminho';
    v_nome    := left(nullif(trim(v_item ->> 'nome'), ''), 255);

    -- Formato esperado: <empresa_id>/<uuid>.<pdf|xml>, na pasta da empresa do agendamento.
    if v_caminho is null
       or v_caminho !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|xml)$'
       or split_part(v_caminho, '/', 1) <> p_agendamento.empresa_id::text then
      raise exception 'Documento inválido.';
    end if;

    select * into v_objeto from storage.objects
    where bucket_id = 'notas-fiscais' and name = v_caminho;
    if not found then
      raise exception 'Documento não encontrado. Envie o arquivo novamente.';
    end if;
    if v_objeto.owner_id is distinct from auth.uid()::text then
      raise exception 'Documento inválido.';
    end if;
    if exists (select 1 from anexos_agendamento where caminho = v_caminho) then
      raise exception 'Este documento já está vinculado a um agendamento.';
    end if;

    insert into anexos_agendamento (agendamento_id, caminho, nome_original, tipo, tamanho_bytes, enviado_por)
    values (
      p_agendamento.id, v_caminho, coalesce(v_nome, split_part(v_caminho, '/', 2)),
      substring(v_caminho from '\.(pdf|xml)$'),
      nullif(v_objeto.metadata ->> 'size', '')::bigint,
      auth.uid()
    );

    insert into historico_agendamentos (agendamento_id, acao, dados_novos, usuario_id)
    values (p_agendamento.id, 'anexo_adicionado', jsonb_build_object('nome', coalesce(v_nome, v_caminho), 'caminho', v_caminho), auth.uid());
  end loop;

  return jsonb_array_length(p_anexos);
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. criar_agendamento — + p_anexos (assinatura muda → DROP + CREATE + GRANT)
-- -----------------------------------------------------------------------------
drop function criar_agendamento(date, time, text, text, text, text, uuid, numeric, text, temperatura_carga);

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
  p_temperatura          temperatura_carga default null,
  p_anexos               jsonb default null           -- null = versão antiga do app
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

  -- Anexos na MESMA transação: se algum for inválido, nada é gravado.
  if p_anexos is not null then
    perform vincular_anexos(v_novo, p_anexos);
  end if;

  return v_novo;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Adicionar / remover documentos depois de agendar
-- -----------------------------------------------------------------------------
-- Confere acesso e prazo (cliente: até o prazo e agendamento ativo; admin: sempre).
create function exigir_alteracao_anexos(p_agendamento_id uuid)
returns agendamentos
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ag agendamentos;
begin
  select * into v_ag from agendamentos where id = p_agendamento_id for update;
  if not found or not (is_admin() or v_ag.empresa_id = minha_empresa()) then
    raise exception 'Agendamento não encontrado.';
  end if;
  if not is_admin() then
    if v_ag.situacao not in ('agendado', 'confirmado') then
      raise exception 'Os documentos deste agendamento não podem mais ser alterados.';
    end if;
    if now() >= prazo_alteracao(v_ag.data) then
      raise exception 'O prazo para alterar documentos terminou às 16h do dia anterior. Entre em contato com a operação.';
    end if;
  end if;
  return v_ag;
end;
$$;

create function adicionar_anexos(p_agendamento_id uuid, p_anexos jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  return vincular_anexos(exigir_alteracao_anexos(p_agendamento_id), p_anexos);
end;
$$;

-- Remove o vínculo e devolve o caminho; o app então apaga o arquivo do
-- Storage (a regra de "apagar" só permite arquivos já desvinculados).
create function remover_anexo(p_anexo_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_anexo anexos_agendamento;
begin
  select * into v_anexo from anexos_agendamento where id = p_anexo_id;
  if not found then
    raise exception 'Documento não encontrado.';
  end if;

  perform exigir_alteracao_anexos(v_anexo.agendamento_id);

  if (select count(*) from anexos_agendamento where agendamento_id = v_anexo.agendamento_id) <= 1 then
    raise exception 'O agendamento precisa de pelo menos uma nota fiscal. Adicione outra antes de remover esta.';
  end if;

  delete from anexos_agendamento where id = p_anexo_id;

  insert into historico_agendamentos (agendamento_id, acao, dados_anteriores, usuario_id)
  values (v_anexo.agendamento_id, 'anexo_removido', jsonb_build_object('nome', v_anexo.nome_original, 'caminho', v_anexo.caminho), auth.uid());

  return v_anexo.caminho;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Permissões (projeto "estrito")
-- -----------------------------------------------------------------------------
revoke execute on function vincular_anexos(agendamentos, jsonb)  from public, anon, authenticated;
revoke execute on function exigir_alteracao_anexos(uuid)          from public, anon, authenticated;

revoke execute on function criar_agendamento(date, time, text, text, text, text, uuid, numeric, text, temperatura_carga, jsonb) from public, anon;
revoke execute on function adicionar_anexos(uuid, jsonb) from public, anon;
revoke execute on function remover_anexo(uuid)           from public, anon;
grant  execute on function criar_agendamento(date, time, text, text, text, text, uuid, numeric, text, temperatura_carga, jsonb) to authenticated;
grant  execute on function adicionar_anexos(uuid, jsonb) to authenticated;
grant  execute on function remover_anexo(uuid)           to authenticated;
