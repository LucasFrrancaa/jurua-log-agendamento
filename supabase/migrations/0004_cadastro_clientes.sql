-- =============================================================================
-- 0004 · Cadastro de clientes (empresas e usuários) pelo administrador
--
-- Nenhuma tabela muda: só funções. A criação do LOGIN (auth.users) é feita
-- pelo servidor do app com a chave secreta (src/lib/supabase/admin.ts); o
-- gatilho on_auth_user_created cria o perfil (cliente, sem empresa) e o app
-- chama atualizar_usuario() para vincular à empresa.
--
-- Rode no SQL Editor do Supabase DEPOIS da 0001, 0002 e 0003.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Empresa desativada bloqueia seus usuários.
-- Mesma assinatura da 0001 → "create or replace" mantém os GRANTs.
-- Como a RLS e as RPCs usam minha_empresa(), um usuário de empresa inativa
-- deixa de ver e de criar agendamentos.
-- -----------------------------------------------------------------------------
create or replace function minha_empresa()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select p.empresa_id
  from perfis p
  join empresas e on e.id = p.empresa_id
  where p.id = auth.uid() and p.ativo and e.ativo;
$$;

-- -----------------------------------------------------------------------------
-- CNPJ: valida dígitos verificadores e devolve formatado (00.000.000/0000-00).
-- Interna: não é chamável pela API.
-- -----------------------------------------------------------------------------
create function cnpj_normalizado(p_cnpj text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  d      text := regexp_replace(coalesce(p_cnpj, ''), '\D', '', 'g');
  pesos1 int[] := array[5,4,3,2,9,8,7,6,5,4,3,2];
  pesos2 int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
  soma   int;
  dv1    int;
  dv2    int;
begin
  if d = '' then
    return null; -- CNPJ é opcional
  end if;
  if length(d) <> 14 or d ~ '^(\d)\1{13}$' then
    raise exception 'CNPJ inválido.';
  end if;

  soma := 0;
  for i in 1..12 loop soma := soma + substr(d, i, 1)::int * pesos1[i]; end loop;
  dv1 := case when soma % 11 < 2 then 0 else 11 - soma % 11 end;

  soma := 0;
  for i in 1..13 loop soma := soma + substr(d, i, 1)::int * pesos2[i]; end loop;
  dv2 := case when soma % 11 < 2 then 0 else 11 - soma % 11 end;

  if substr(d, 13, 1)::int <> dv1 or substr(d, 14, 1)::int <> dv2 then
    raise exception 'CNPJ inválido.';
  end if;

  return substr(d,1,2) || '.' || substr(d,3,3) || '.' || substr(d,6,3) || '/' || substr(d,9,4) || '-' || substr(d,13,2);
end;
$$;

-- -----------------------------------------------------------------------------
-- Empresas
-- -----------------------------------------------------------------------------
create function criar_empresa(p_nome text, p_cnpj text default null)
returns empresas
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nova empresas;
begin
  if not is_admin() then
    raise exception 'Apenas administradores podem cadastrar empresas.';
  end if;
  if coalesce(trim(p_nome), '') = '' then
    raise exception 'Informe o nome da empresa.';
  end if;

  insert into empresas (nome, cnpj)
  values (trim(p_nome), cnpj_normalizado(p_cnpj))
  returning * into v_nova;
  return v_nova;
exception
  when unique_violation then
    raise exception 'Já existe uma empresa cadastrada com este CNPJ.';
end;
$$;

create function atualizar_empresa(p_id uuid, p_nome text, p_cnpj text, p_ativo boolean)
returns empresas
language plpgsql
security definer
set search_path = public
as $$
declare
  v_atual      empresas;
  v_cnpj       text;
  v_atualizada empresas;
begin
  if not is_admin() then
    raise exception 'Apenas administradores podem alterar empresas.';
  end if;
  if coalesce(trim(p_nome), '') = '' then
    raise exception 'Informe o nome da empresa.';
  end if;

  select * into v_atual from empresas where id = p_id for update;
  if not found then
    raise exception 'Empresa não encontrada.';
  end if;

  -- CNPJ inalterado é mantido como está (cadastros antigos podem não passar
  -- na validação, ex.: os CNPJs fictícios do seed). Alterado → valida.
  if regexp_replace(coalesce(p_cnpj, ''), '\D', '', 'g')
     = regexp_replace(coalesce(v_atual.cnpj, ''), '\D', '', 'g') then
    v_cnpj := v_atual.cnpj;
  else
    v_cnpj := cnpj_normalizado(p_cnpj);
  end if;

  update empresas set
    nome  = trim(p_nome),
    cnpj  = v_cnpj,
    ativo = coalesce(p_ativo, ativo)
  where id = p_id
  returning * into v_atualizada;

  return v_atualizada;
exception
  when unique_violation then
    raise exception 'Já existe uma empresa cadastrada com este CNPJ.';
end;
$$;

-- -----------------------------------------------------------------------------
-- Usuários (perfis). O login em si é criado pelo servidor do app.
-- -----------------------------------------------------------------------------
create function atualizar_usuario(p_id uuid, p_nome text, p_empresa_id uuid, p_ativo boolean)
returns perfis
language plpgsql
security definer
set search_path = public
as $$
declare
  v_alvo perfis;
  v_novo perfis;
begin
  if not is_admin() then
    raise exception 'Apenas administradores podem alterar usuários.';
  end if;

  select * into v_alvo from perfis where id = p_id for update;
  if not found then
    raise exception 'Usuário não encontrado.';
  end if;
  if coalesce(trim(p_nome), '') = '' then
    raise exception 'Informe o nome do usuário.';
  end if;
  if p_id = auth.uid() and p_ativo is false then
    raise exception 'Você não pode desativar o próprio usuário.';
  end if;
  -- Empresa só faz sentido para clientes; precisa existir e estar ativa
  -- (mantê-la como está é permitido mesmo que tenha sido desativada depois).
  if p_empresa_id is not null
     and p_empresa_id is distinct from v_alvo.empresa_id
     and not exists (select 1 from empresas where id = p_empresa_id and ativo) then
    raise exception 'Empresa não encontrada ou inativa.';
  end if;

  update perfis set
    nome       = trim(p_nome),
    empresa_id = case when v_alvo.papel = 'admin' then null else p_empresa_id end,
    ativo      = coalesce(p_ativo, ativo)
  where id = p_id
  returning * into v_novo;
  return v_novo;
end;
$$;

-- E-mail e último acesso ficam em auth.users, que o app não lê diretamente.
create function listar_usuarios()
returns table (
  id            uuid,
  nome          text,
  email         text,
  papel         papel_usuario,
  empresa_id    uuid,
  empresa_nome  text,
  ativo         boolean,
  criado_em     timestamptz,
  ultimo_acesso timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not is_admin() then
    raise exception 'Apenas administradores podem listar usuários.';
  end if;

  return query
    select p.id, p.nome, u.email::text, p.papel, p.empresa_id, e.nome,
           p.ativo, p.criado_em, u.last_sign_in_at
    from perfis p
    join auth.users u on u.id = p.id
    left join empresas e on e.id = p.empresa_id
    order by p.papel desc, p.nome;
end;
$$;

-- -----------------------------------------------------------------------------
-- Permissões (projeto "estrito": GRANT explícito para tudo que é novo)
-- -----------------------------------------------------------------------------
revoke execute on function cnpj_normalizado(text)                       from public, anon, authenticated;

revoke execute on function criar_empresa(text, text)                    from public, anon;
revoke execute on function atualizar_empresa(uuid, text, text, boolean) from public, anon;
revoke execute on function atualizar_usuario(uuid, text, uuid, boolean) from public, anon;
revoke execute on function listar_usuarios()                            from public, anon;

grant  execute on function criar_empresa(text, text)                    to authenticated;
grant  execute on function atualizar_empresa(uuid, text, text, boolean) to authenticated;
grant  execute on function atualizar_usuario(uuid, text, uuid, boolean) to authenticated;
grant  execute on function listar_usuarios()                            to authenticated;
