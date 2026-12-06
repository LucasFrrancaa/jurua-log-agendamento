-- =============================================================================
-- 0006 · Tipos de veículo: só Caminhão, Container e Carreta
--
-- - Truck, Toco, VUC e Van / utilitário passam a ser "Caminhão".
-- - Um gatilho converte esses nomes antigos automaticamente ao gravar. Assim,
--   versões do app que ainda enviem os nomes antigos (ex.: a publicada antes
--   desta mudança) continuam funcionando, e o banco só guarda os 3 tipos.
-- - Os agendamentos já existentes são convertidos (o histórico registra a
--   alteração como "editado", sem usuário — foi o sistema).
--
-- Rode no SQL Editor do Supabase DEPOIS da 0001 a 0005.
-- =============================================================================

-- Converte nomes antigos → "Caminhão" (interna).
create function normalizar_tipo_veiculo(p_tipo text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when p_tipo is null then null
    when lower(trim(p_tipo)) in ('truck', 'toco', 'vuc', 'van / utilitário', 'van', 'caminhão', 'caminhao') then 'Caminhão'
    else trim(p_tipo)
  end;
$$;

-- Validação: mesma assinatura da 0005 → "create or replace" mantém os GRANTs.
create or replace function validar_dados_entrega(p_tipo_veiculo text, p_peso numeric, p_transportadora text)
returns void
language plpgsql
immutable
set search_path = public
as $$
begin
  if p_tipo_veiculo is not null
     and normalizar_tipo_veiculo(p_tipo_veiculo) not in ('Caminhão', 'Container', 'Carreta') then
    raise exception 'Tipo de veículo inválido. Use Caminhão, Container ou Carreta.';
  end if;
  if p_peso is not null and (p_peso <= 0 or p_peso > 100) then
    raise exception 'O peso estimado deve estar entre 0,01 e 100 toneladas.';
  end if;
  if char_length(p_transportadora) > 150 then
    raise exception 'Nome da transportadora muito longo (máximo de 150 caracteres).';
  end if;
end;
$$;

-- Gatilho: grava sempre o nome normalizado.
create function aplicar_tipo_veiculo_normalizado()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.tipo_veiculo := normalizar_tipo_veiculo(new.tipo_veiculo);
  return new;
end;
$$;

create trigger agendamentos_tipo_veiculo
  before insert or update of tipo_veiculo on agendamentos
  for each row execute function aplicar_tipo_veiculo_normalizado();

-- Converte os registros existentes.
update agendamentos
set tipo_veiculo = 'Caminhão'
where tipo_veiculo in ('Truck', 'Toco', 'VUC', 'Van / utilitário');

-- Funções internas: não chamáveis pela API.
revoke execute on function normalizar_tipo_veiculo(text)        from public, anon, authenticated;
revoke execute on function aplicar_tipo_veiculo_normalizado()   from public, anon, authenticated;
