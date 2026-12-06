// Testa a migração com PGlite, simulando o schema `auth` do Supabase.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Uso: npm run test:db — aplica TODAS as migrações, em ordem.
const pasta = fileURLToPath(new URL("../migrations/", import.meta.url));
const migracoes = readdirSync(pasta).filter((f) => f.endsWith(".sql")).sort();
const db = new PGlite();

// Simula um projeto Supabase "estrito": sem permissões automáticas em tabelas
// nem em funções novas. Tudo que o app precisa tem que vir das migrações.
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}', last_sign_in_at timestamptz);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to authenticated, anon;

  -- Simulação mínima do Supabase Storage (o que as migrações usam).
  create schema storage;
  create table storage.buckets (
    id text primary key, name text, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text, owner_id text, metadata jsonb, created_at timestamptz default now(),
    unique (bucket_id, name)
  );
  alter table storage.objects enable row level security;
  -- Como no Supabase: pastas do caminho, sem o nome do arquivo.
  create function storage.foldername(name text) returns text[] language sql immutable as
    $$ select (string_to_array(name, '/'))[1 : array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant usage on schema storage to authenticated, anon;
  grant select, insert, delete on storage.objects to authenticated;
  grant execute on function storage.foldername(text) to authenticated;

  alter default privileges revoke execute on functions from public;
`);
for (const f of migracoes) {
  await db.exec(readFileSync(pasta + f, "utf8"));
  console.log(`migração aplicada: ${f}`);
}

const ADMIN = "00000000-0000-0000-0000-00000000000a";
const CLI_A = "00000000-0000-0000-0000-0000000000a1";
const CLI_B = "00000000-0000-0000-0000-0000000000b1";
const SEM_EMPRESA = "00000000-0000-0000-0000-0000000000c1";
await db.exec(`
  insert into auth.users (id, email) values
    ('${ADMIN}', 'admin@x'), ('${CLI_A}', 'a@x'), ('${CLI_B}', 'b@x'), ('${SEM_EMPRESA}', 'c@x');
  insert into empresas (id, nome) values
    ('10000000-0000-0000-0000-00000000000a', 'Empresa A'),
    ('10000000-0000-0000-0000-00000000000b', 'Empresa B');
  update perfis set papel = 'admin' where id = '${ADMIN}';
  update perfis set empresa_id = '10000000-0000-0000-0000-00000000000a' where id = '${CLI_A}';
  update perfis set empresa_id = '10000000-0000-0000-0000-00000000000b' where id = '${CLI_B}';
`);

let falhas = 0;
const ok = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) falhas++; };

async function como(uid, sql, params = []) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
  try {
    return { rows: (await db.query(sql, params)).rows };
  } catch (e) {
    return { erro: e.message };
  } finally {
    await db.exec(`reset role;`);
  }
}

// "Hoje" no fuso da operação — o Postgres do teste roda em UTC e, entre 21h e
// meia-noite de Brasília, current_date já seria o dia seguinte.
const HOJE = `(now() at time zone 'America/Sao_Paulo')::date`;
const dia = (await db.query(`select (${HOJE} + 5)::text d, (${HOJE} + 1)::text amanha, (${HOJE} - 1)::text ontem`)).rows[0];
const criar = (uid, data, hora, extra = "") =>
  como(uid, `select * from criar_agendamento($1::date, $2::time, 'NF 123', 'Carreta', 'abc1d23', null ${extra})`, [data, hora]);

// --- Criação e capacidade ---
let r = await criar(CLI_A, dia.d, "10:00");
ok(!r.erro && r.rows[0].placa === "ABC1D23", "cliente A cria agendamento (placa normalizada)");
const idA = r.rows?.[0]?.id;
r = await criar(CLI_B, dia.d, "10:00");
ok(!r.erro, "cliente B ocupa a 2ª vaga das 10h");
const idB = r.rows?.[0]?.id;
r = await criar(CLI_A, dia.d, "10:00");
ok(r.erro?.includes("Horário indisponível"), "3ª reserva às 10h é bloqueada (RN-02) → " + r.erro);
r = await criar(CLI_A, dia.d, "09:00");
ok(r.erro?.includes("Horário inválido"), "horário fora da grade é bloqueado (RN-01)");
r = await criar(CLI_A, dia.ontem, "10:00");
ok(r.erro?.includes("não está mais disponível"), "data passada é bloqueada");
r = await criar(CLI_A, (await db.query(`select (${HOJE} + 61)::text d`)).rows[0].d, "10:00");
ok(r.erro?.includes("60 dias"), "além do horizonte máximo é bloqueado");
r = await criar(CLI_A, (await db.query(`select (${HOJE} + 6)::text d`)).rows[0].d, "10:00");
ok(!r.erro, "capacidade reinicia em outra data (RN-03)");
r = await criar(SEM_EMPRESA, dia.d, "11:00");
ok(r.erro?.includes("não está vinculado"), "usuário sem empresa não agenda");
r = await criar(ADMIN, dia.d, "11:00");
ok(r.erro?.includes("Informe a empresa"), "admin precisa informar a empresa");
r = await criar(ADMIN, dia.d, "11:00", ", '10000000-0000-0000-0000-00000000000b'");
ok(!r.erro, "admin agenda em nome da empresa B");

// --- Disponibilidade ---
r = await como(CLI_A, `select hora::text, ocupadas, disponivel from disponibilidade($1::date)`, [dia.d]);
const h10 = r.rows.find((x) => x.hora === "10:00:00");
ok(h10.ocupadas === 2 && h10.disponivel === false && r.rows.length === 4, "disponibilidade mostra 10h lotado");
r = await como(CLI_A, `select * from disponibilidade($1::date)`, [dia.ontem]);
ok(r.rows.every((x) => !x.disponivel), "disponibilidade de data passada: tudo indisponível");

// --- Isolamento (RLS) ---
r = await como(CLI_A, `select empresa_id from agendamentos`);
ok(r.rows.length > 0 && r.rows.every((x) => x.empresa_id === "10000000-0000-0000-0000-00000000000a"), "cliente A só vê agendamentos da própria empresa");
r = await como(ADMIN, `select count(*)::int n from agendamentos`);
ok(r.rows[0].n === 4, "admin vê todos os agendamentos");
r = await como(CLI_A, `insert into agendamentos (empresa_id, data, hora, identificacao_carga, criado_por) values ('10000000-0000-0000-0000-00000000000a', '${dia.d}', '14:00', 'x', '${CLI_A}')`);
ok(!!r.erro, "insert direto na tabela é negado");
r = await como(CLI_A, `select * from garantir_vaga('${dia.d}', '14:00')`);
ok(!!r.erro, "função interna garantir_vaga não é chamável pela API");
r = await como(CLI_A, `select * from cancelar_agendamento($1)`, [idB]);
ok(r.erro?.includes("não encontrado"), "cliente A não cancela agendamento do B");

// --- Edição / reagendamento ---
r = await como(CLI_A, `select * from editar_agendamento($1, $2::date, '14:00', 'NF 999')`, [idA, dia.d]);
ok(!r.erro && r.rows[0].hora === "14:00:00", "cliente reagenda 10h → 14h");
r = await criar(CLI_B, dia.d, "10:00");
ok(!r.erro, "vaga liberada às 10h pode ser usada");
await criar(CLI_B, dia.d, "11:00");
r = await como(CLI_A, `select * from editar_agendamento($1, $2::date, '11:00', 'NF 999')`, [idA, dia.d]);
ok(r.erro?.includes("Horário indisponível"), "reagendar para horário lotado é bloqueado (RN-05)");
r = await como(CLI_A, `select hora::text from agendamentos where id = $1`, [idA]);
ok(r.rows[0].hora === "14:00:00", "agendamento original mantido após falha");

// --- Prazo de cancelamento (RN-04) ---
const amanhaA = (await criar(CLI_A, dia.amanha, "15:00")).rows?.[0]?.id;
await db.exec(`update parametros set hora_corte = '00:00'`); // prazo = hoje 00:00 → já passou
r = await como(CLI_A, `select * from cancelar_agendamento($1)`, [amanhaA]);
ok(r.erro?.includes("prazo para cancelamento terminou"), "cliente não cancela após o prazo");
r = await como(CLI_A, `select * from editar_agendamento($1, $2::date, '15:00', 'mudou só a carga')`, [amanhaA, dia.amanha]);
ok(!r.erro, "após o prazo, cliente ainda edita dados sem trocar horário");
r = await como(ADMIN, `select * from cancelar_agendamento($1)`, [amanhaA]);
ok(r.erro?.includes("Informe o motivo"), "admin precisa de motivo para cancelar");
r = await como(ADMIN, `select * from cancelar_agendamento($1, '   ')`, [amanhaA]);
ok(r.erro?.includes("Informe o motivo"), "motivo só com espaços não vale");
r = await como(ADMIN, `select * from cancelar_agendamento($1, 'Cliente ligou')`, [amanhaA]);
ok(!r.erro && r.rows[0].situacao === "cancelado", "admin cancela fora do prazo com motivo");
await db.exec(`update parametros set hora_corte = '16:00'`);
r = await como(CLI_A, `select * from cancelar_agendamento($1)`, [idA]);
ok(!r.erro, "cliente cancela dentro do prazo");
r = await como(CLI_A, `select * from cancelar_agendamento($1)`, [idA]);
ok(r.erro?.includes("não pode mais ser cancelado"), "não cancela duas vezes");

// --- Situação operacional ---
r = await como(CLI_B, `select * from atualizar_situacao($1, 'concluido')`, [idB]);
ok(r.erro?.includes("Apenas administradores"), "cliente não altera situação");
r = await como(ADMIN, `select * from atualizar_situacao($1, 'em_atendimento')`, [idB]);
ok(!r.erro && r.rows[0].chegada_em, "admin marca em atendimento e registra chegada");

// --- Histórico (RN-08) ---
r = await como(CLI_A, `select acao, usuario_id from historico_agendamentos where agendamento_id = $1 order by id`, [idA]);
ok(JSON.stringify(r.rows.map((x) => x.acao)) === JSON.stringify(["criado", "reagendado", "cancelado"]) && r.rows.every((x) => x.usuario_id === CLI_A),
  "histórico registra criado → reagendado → cancelado com usuário: " + r.rows.map((x) => x.acao).join(","));
r = await como(CLI_A, `delete from historico_agendamentos`);
const restou = (await db.query(`select count(*)::int n from historico_agendamentos`)).rows[0].n;
ok(restou > 0, "histórico não pode ser apagado pelo cliente");
r = await como(CLI_B, `select count(*)::int n from historico_agendamentos where agendamento_id = $1`, [idA]);
ok(r.rows[0].n === 0, "cliente B não vê histórico do A");

// --- Campo calculado de prazo ---
r = await como(CLI_A, `select a.data::text, prazo_cliente(a) at time zone 'America/Sao_Paulo' as prazo, dentro_do_prazo(a) as dp from agendamentos a where id = $1`, [idA]);
ok(!r.erro && String(r.rows[0]?.prazo).length > 0 && r.rows[0].dp === true, "campos calculados prazo_cliente / dentro_do_prazo");

// --- Quem cancelou (0003) ---
r = await como(CLI_A, `select id, cancelado_pela_operacao(a) as op, motivo_cancelamento from agendamentos a where situacao = 'cancelado'`);
const peloAdmin = r.rows?.find((x) => x.id === amanhaA);
const peloCliente = r.rows?.find((x) => x.id === idA);
ok(!r.erro && peloAdmin?.op === true && peloAdmin.motivo_cancelamento === "Cliente ligou",
  "cliente vê que a operação cancelou, com o motivo " + (r.erro ?? ""));
ok(peloCliente?.op === false, "cancelamento feito pelo próprio cliente não aparece como da operação");
r = await como(CLI_A, `select id from perfis where papel = 'admin'`);
ok(r.rows?.length === 0, "cliente continua sem acesso ao perfil do admin");
r = await como(ADMIN, `select * from cancelar_agendamento($1, 'Doca em manutenção')`, [(await criar(CLI_A, dia.d, "15:00")).rows?.[0]?.id]);
ok(!r.erro && r.rows[0].motivo_cancelamento === "Doca em manutenção", "admin cancela dentro do prazo com motivo");

// --- Cadastro de empresas e usuários (0004) ---
r = await como(CLI_A, `select * from criar_empresa('Intrusa', null)`);
ok(r.erro?.includes("Apenas administradores"), "cliente não cadastra empresa");
r = await como(ADMIN, `select * from criar_empresa('  ', null)`);
ok(r.erro?.includes("Informe o nome"), "empresa sem nome é recusada");
r = await como(ADMIN, `select * from criar_empresa('Nova', '11.222.333/0001-82')`);
ok(r.erro?.includes("CNPJ inválido"), "CNPJ com dígito verificador errado é recusado");
r = await como(ADMIN, `select * from criar_empresa('Nova', '11111111111111')`);
ok(r.erro?.includes("CNPJ inválido"), "CNPJ com dígitos repetidos é recusado");
r = await como(ADMIN, `select * from criar_empresa(' Empresa Nova ', '11222333000181')`);
ok(!r.erro && r.rows[0].cnpj === "11.222.333/0001-81" && r.rows[0].nome === "Empresa Nova", "admin cria empresa (CNPJ validado e formatado)");
const novaEmp = r.rows?.[0]?.id;
r = await como(ADMIN, `select * from criar_empresa('Duplicada', '11.222.333/0001-81')`);
ok(r.erro?.includes("Já existe"), "CNPJ duplicado é recusado");
r = await como(ADMIN, `select * from criar_empresa('Sem CNPJ')`);
ok(!r.erro && r.rows[0].cnpj === null, "CNPJ é opcional");

await db.exec(`update empresas set cnpj = '11.111.111/0001-11' where id = '10000000-0000-0000-0000-00000000000b'`); // CNPJ fictício (como no seed)
r = await como(ADMIN, `select * from atualizar_empresa('10000000-0000-0000-0000-00000000000b', 'Empresa B2', '11.111.111/0001-11', true)`);
ok(!r.erro && r.rows[0].nome === "Empresa B2", "editar empresa mantendo CNPJ antigo (fictício) é permitido");
r = await como(CLI_A, `select * from atualizar_empresa($1, 'x', null, false)`, [novaEmp]);
ok(r.erro?.includes("Apenas administradores"), "cliente não altera empresa");

const NOVO = "00000000-0000-0000-0000-0000000000d1";
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${NOVO}', 'novo@x', '{"nome": "Fulano de Tal"}')`);
r = await como(ADMIN, `select nome, papel, empresa_id from perfis where id = '${NOVO}'`);
ok(r.rows[0]?.nome === "Fulano de Tal" && r.rows[0].papel === "cliente" && r.rows[0].empresa_id === null, "login novo gera perfil: nome dos metadados, cliente, sem empresa");
r = await como(CLI_A, `select * from atualizar_usuario('${NOVO}', 'x', '${novaEmp}', true)`);
ok(r.erro?.includes("Apenas administradores"), "cliente não altera usuários");
r = await como(ADMIN, `select * from atualizar_usuario('${NOVO}', 'Fulano de Tal', '${novaEmp}', true)`);
ok(!r.erro && r.rows[0].empresa_id === novaEmp, "admin vincula o usuário à empresa");
const dia7 = (await db.query(`select (${HOJE} + 7)::text d`)).rows[0].d;
r = await criar(NOVO, dia7, "10:00");
ok(!r.erro, "usuário recém-vinculado consegue agendar");

r = await como(ADMIN, `select * from atualizar_empresa($1, 'Empresa Nova', '11.222.333/0001-81', false)`, [novaEmp]);
ok(!r.erro && r.rows[0].ativo === false, "admin desativa a empresa");
r = await como(NOVO, `select count(*)::int n from agendamentos`);
ok(r.rows[0].n === 0, "empresa desativada: usuário deixa de ver os agendamentos");
r = await criar(NOVO, dia7, "11:00");
ok(!!r.erro, "empresa desativada: usuário não agenda → " + r.erro);
r = await como(ADMIN, `select * from atualizar_usuario('${NOVO}', 'Fulano', '${novaEmp}', true)`);
ok(!r.erro, "editar usuário mantendo a empresa (mesmo inativa) é permitido");
r = await como(ADMIN, `select * from atualizar_usuario('${CLI_A}', 'Cliente A', '${novaEmp}', true)`);
ok(r.erro?.includes("inativa"), "não vincula usuário a empresa inativa");
await como(ADMIN, `select * from atualizar_empresa($1, 'Empresa Nova', '11.222.333/0001-81', true)`, [novaEmp]);

r = await como(ADMIN, `select * from atualizar_usuario('${NOVO}', 'Fulano', '${novaEmp}', false)`);
ok(!r.erro && r.rows[0].ativo === false, "admin desativa o usuário");
r = await como(NOVO, `select count(*)::int n from agendamentos`);
ok(r.rows[0].n === 0, "usuário desativado não vê nada");
r = await como(ADMIN, `select * from atualizar_usuario('${ADMIN}', 'Admin', null, false)`);
ok(r.erro?.includes("próprio usuário"), "admin não desativa a si mesmo");

r = await como(ADMIN, `select * from listar_usuarios()`);
const linhaNovo = r.rows?.find((x) => x.id === NOVO);
ok(!r.erro && r.rows.length === 5 && linhaNovo?.email === "novo@x" && linhaNovo.empresa_nome === "Empresa Nova", "admin lista usuários com e-mail e empresa");
r = await como(CLI_A, `select * from listar_usuarios()`);
ok(r.erro?.includes("Apenas administradores"), "cliente não lista usuários");
r = await como(CLI_A, `select cnpj_normalizado('11222333000181')`);
ok(!!r.erro, "função interna cnpj_normalizado não é chamável pela API");

// --- Dados da entrega (0005) ---
const dia8 = (await db.query(`select (${HOJE} + 8)::text d`)).rows[0].d;
const criarCompleto = (uid, hora, { tipo = "Container", peso = 12.5, transp = "  Transportes Rápido Ltda  ", temp = "resfriado" } = {}) =>
  como(uid, `select * from criar_agendamento(p_data => $1::date, p_hora => $2::time, p_identificacao_carga => 'NF 555',
    p_tipo_veiculo => $3, p_peso_toneladas => $4::numeric, p_transportadora => $5, p_temperatura => $6::temperatura_carga)`,
    [dia8, hora, tipo, peso, transp, temp]);
r = await criarCompleto(CLI_A, "10:00");
ok(!r.erro && r.rows[0].tipo_veiculo === "Container" && Number(r.rows[0].peso_toneladas) === 12.5
  && r.rows[0].transportadora === "Transportes Rápido Ltda" && r.rows[0].temperatura === "resfriado" && r.rows[0].placa === null,
  "agendamento com os dados novos (Container, 12,5 t, transportadora sem espaços, resfriado, sem placa) " + (r.erro ?? ""));
const idNovo = r.rows?.[0]?.id;
r = await criarCompleto(CLI_A, "11:00", { tipo: "Bicicleta" });
ok(r.erro?.includes("Tipo de veículo inválido"), "tipo de veículo fora da lista é recusado");
r = await criarCompleto(CLI_A, "11:00", { peso: 0 });
ok(r.erro?.includes("entre 0,01 e 100"), "peso zero é recusado");
r = await criarCompleto(CLI_A, "11:00", { peso: 150 });
ok(r.erro?.includes("entre 0,01 e 100"), "peso acima de 100 t é recusado");
r = await criarCompleto(CLI_A, "11:00", { temp: "quente" });
ok(!!r.erro, "temperatura fora da lista é recusada → " + r.erro);
r = await criarCompleto(CLI_A, "11:00", { transp: "x".repeat(151) });
ok(r.erro?.includes("muito longo"), "transportadora com mais de 150 caracteres é recusada");
r = await criarCompleto(CLI_A, "11:00", { temp: "resfriado_congelado", tipo: "Caminhão", peso: 0.01 });
ok(!r.erro && r.rows[0].temperatura === "resfriado_congelado" && r.rows[0].tipo_veiculo === "Caminhão", "limites aceitos: 0,01 t, Caminhão, resfriado/congelado");
// Compatibilidade: chamada no formato ANTIGO (a versão publicada) continua funcionando
r = await como(CLI_A, `select * from criar_agendamento($1::date, '14:00', 'NF formato antigo', 'Truck', 'abc1d23', null)`, [dia8]);
ok(!r.erro && r.rows[0].placa === "ABC1D23" && r.rows[0].peso_toneladas === null && r.rows[0].tipo_veiculo === "Caminhão",
  "chamada no formato antigo (com placa e \"Truck\") continua funcionando e grava \"Caminhão\" " + (r.erro ?? ""));
// editar sem os campos novos mantém os valores
r = await como(CLI_A, `select * from editar_agendamento($1, $2::date, '10:00', 'NF 555 editada')`, [idNovo, dia8]);
ok(!r.erro && Number(r.rows[0].peso_toneladas) === 12.5 && r.rows[0].transportadora === "Transportes Rápido Ltda" && r.rows[0].temperatura === "resfriado",
  "editar no formato antigo não apaga peso/transportadora/temperatura");
r = await como(CLI_A, `select * from editar_agendamento(p_id => $1, p_data => $2::date, p_hora => '10:00', p_identificacao_carga => 'NF 555',
  p_tipo_veiculo => 'Carreta', p_peso_toneladas => 30, p_temperatura => 'congelado')`, [idNovo, dia8]);
ok(!r.erro && r.rows[0].tipo_veiculo === "Carreta" && Number(r.rows[0].peso_toneladas) === 30 && r.rows[0].temperatura === "congelado", "editar com os campos novos atualiza");
r = await como(CLI_A, `select validar_dados_entrega('Carreta', 1, 'x')`);
ok(!!r.erro, "função interna validar_dados_entrega não é chamável pela API");
r = await como(CLI_A, `select acao, dados_novos->>'temperatura' t from historico_agendamentos where agendamento_id = $1 order by id desc limit 1`, [idNovo]);
ok(r.rows[0]?.t === "congelado", "histórico registra os campos novos");

// --- Tipos de veículo: só Caminhão, Container e Carreta (0006) ---
const dia9 = (await db.query(`select (${HOJE} + 9)::text d`)).rows[0].d;
const criarTipo = (tipo, hora) => como(CLI_A, `select tipo_veiculo from criar_agendamento(p_data => $1::date, p_hora => $2::time,
  p_identificacao_carga => 'NF tipo', p_tipo_veiculo => $3, p_peso_toneladas => 5, p_transportadora => 'T', p_temperatura => 'seco')`, [dia9, hora, tipo]);
r = await criarTipo("Caminhão", "10:00");
ok(!r.erro && r.rows[0].tipo_veiculo === "Caminhão", "Caminhão é aceito");
r = await criarTipo("Container", "10:00");
ok(!r.erro && r.rows[0].tipo_veiculo === "Container", "Container é aceito");
r = await criarTipo("Carreta", "11:00");
ok(!r.erro && r.rows[0].tipo_veiculo === "Carreta", "Carreta é aceita");
for (const [antigo, hora] of [["Toco", "11:00"], ["VUC", "14:00"], ["Van / utilitário", "14:00"]]) {
  r = await criarTipo(antigo, hora);
  ok(!r.erro && r.rows[0].tipo_veiculo === "Caminhão", `nome antigo "${antigo}" é gravado como "Caminhão" (compatibilidade)`);
}
r = await criarTipo("Bicicleta", "15:00");
ok(r.erro?.includes("Use Caminhão, Container ou Carreta"), "tipo fora da lista é recusado com a lista certa na mensagem");
r = await como(ADMIN, `select count(*)::int n from agendamentos where tipo_veiculo not in ('Caminhão', 'Container', 'Carreta')`);
ok(r.rows[0].n === 0, "nenhum agendamento ficou com tipo fora dos 3 (Truck do início dos testes virou Caminhão)");
r = await como(CLI_A, `select normalizar_tipo_veiculo('Truck')`);
ok(!!r.erro, "função interna normalizar_tipo_veiculo não é chamável pela API");

// --- Anexos / notas fiscais (0007) ---
const EMP_A = "10000000-0000-0000-0000-00000000000a";
const EMP_B = "10000000-0000-0000-0000-00000000000b";
const novoCaminho = (empresa, ext = "pdf") => `${empresa}/${crypto.randomUUID()}.${ext}`;
// "Envia" um arquivo como o navegador faria (insert em storage.objects com a sessão do usuário)
const enviar = (uid, caminho, tamanho = 2048) =>
  como(uid, `insert into storage.objects (bucket_id, name, owner_id, metadata) values ('notas-fiscais', $1, $2, $3::jsonb) returning name`,
    [caminho, uid, JSON.stringify({ size: tamanho, mimetype: "application/pdf" })]);
const listaAnexos = (...caminhos) => JSON.stringify(caminhos.map((c, i) => ({ caminho: c, nome: `NF ${i + 1}.${c.split(".").pop()}` })));
const dia10 = (await db.query(`select (${HOJE} + 10)::text d`)).rows[0].d;
const criarComAnexos = (uid, hora, anexos, empresa = null) =>
  como(uid, `select * from criar_agendamento(p_data => $1::date, p_hora => $2::time, p_identificacao_carga => 'NF anexos',
    p_tipo_veiculo => 'Carreta', p_peso_toneladas => 8, p_transportadora => 'T', p_temperatura => 'seco',
    p_empresa_id => $4::uuid, p_anexos => $3::jsonb)`, [dia10, hora, anexos, empresa]);

r = { rows: (await db.query(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'notas-fiscais'`)).rows };
ok(r.rows[0]?.public === false && Number(r.rows[0].file_size_limit) === 10485760 && r.rows[0].allowed_mime_types.includes("application/pdf"),
  "bucket notas-fiscais: privado, 10 MB, só PDF/XML");

// Regras de acesso aos arquivos
const pdfA1 = novoCaminho(EMP_A), xmlA2 = novoCaminho(EMP_A, "xml"), pdfA3 = novoCaminho(EMP_A);
r = await enviar(CLI_A, pdfA1);
ok(!r.erro, "cliente A envia arquivo na pasta da própria empresa");
await enviar(CLI_A, xmlA2); await enviar(CLI_A, pdfA3);
r = await enviar(CLI_A, novoCaminho(EMP_B));
ok(!!r.erro, "cliente A NÃO envia arquivo na pasta da empresa B");
r = await como(CLI_B, `select count(*)::int n from storage.objects where name like $1`, [`${EMP_A}/%`]);
ok(r.rows[0].n === 0, "cliente B não enxerga os arquivos da empresa A");
r = await como(ADMIN, `select count(*)::int n from storage.objects where name like $1`, [`${EMP_A}/%`]);
ok(r.rows[0].n === 3, "admin enxerga os arquivos da empresa A");

// Criar com anexos
r = await criarComAnexos(CLI_A, "10:00", listaAnexos(pdfA1, xmlA2));
ok(!r.erro, "cliente A agenda com 2 notas fiscais (PDF + XML) " + (r.erro ?? ""));
const agAnexos = r.rows?.[0]?.id;
r = await como(CLI_A, `select nome_original, tipo, tamanho_bytes from anexos_agendamento where agendamento_id = $1 order by tipo`, [agAnexos]);
ok(r.rows.length === 2 && r.rows[0].tipo === "pdf" && r.rows[1].tipo === "xml" && Number(r.rows[0].tamanho_bytes) === 2048,
  "anexos vinculados com tipo e tamanho lidos do próprio Storage");
r = await como(CLI_A, `select count(*)::int n from historico_agendamentos where agendamento_id = $1 and acao = 'anexo_adicionado'`, [agAnexos]);
ok(r.rows[0].n === 2, "histórico registra cada documento adicionado");
r = await como(CLI_B, `select count(*)::int n from anexos_agendamento where agendamento_id = $1`, [agAnexos]);
ok(r.rows[0].n === 0, "cliente B não enxerga os anexos do agendamento de A");

const antes = (await db.query(`select count(*)::int n from agendamentos`)).rows[0].n;
r = await criarComAnexos(CLI_A, "11:00", "[]");
ok(r.erro?.includes("pelo menos uma nota fiscal"), "lista de anexos vazia é recusada");
r = await criarComAnexos(CLI_A, "11:00", listaAnexos(pdfA1));
ok(r.erro?.includes("já está vinculado"), "documento já vinculado a outro agendamento é recusado");
ok((await db.query(`select count(*)::int n from agendamentos`)).rows[0].n === antes, "agendamento com anexo inválido NÃO é gravado (tudo ou nada)");
r = await criarComAnexos(CLI_A, "11:00", listaAnexos(novoCaminho(EMP_A)));
ok(r.erro?.includes("não encontrado"), "documento que não foi enviado ao Storage é recusado");
r = await criarComAnexos(CLI_A, "11:00", JSON.stringify([{ caminho: "../../etc/passwd", nome: "x" }]));
ok(r.erro?.includes("Documento inválido"), "caminho fora do padrão é recusado");
const pdfAdmin = novoCaminho(EMP_A);
await enviar(ADMIN, pdfAdmin);
r = await criarComAnexos(CLI_A, "11:00", listaAnexos(pdfAdmin));
ok(r.erro?.includes("Documento inválido"), "cliente não usa arquivo enviado por outra pessoa");
r = await criarComAnexos(ADMIN, "11:00", listaAnexos(pdfAdmin), EMP_A);
ok(!r.erro, "admin agenda em nome da empresa A com arquivo que ele enviou na pasta de A");
const pdfB = novoCaminho(EMP_B);
await enviar(CLI_B, pdfB);
r = await criarComAnexos(CLI_A, "14:00", listaAnexos(pdfB));
ok(!!r.erro, "cliente A não usa arquivo da pasta da empresa B");
const onze = Array.from({ length: 11 }, () => novoCaminho(EMP_A));
for (const c of onze) await enviar(CLI_A, c);
r = await criarComAnexos(CLI_A, "14:00", listaAnexos(...onze));
ok(r.erro?.includes("Limite de 10"), "mais de 10 documentos é recusado");
r = await como(CLI_A, `select * from criar_agendamento($1::date, '14:00', 'NF sem anexo (app antigo)', 'Carreta', null, null)`, [dia10]);
ok(!r.erro, "compatibilidade: versão anterior do app (sem p_anexos) continua agendando");

// Adicionar / remover depois
r = await como(CLI_A, `select adicionar_anexos($1, $2::jsonb) n`, [agAnexos, listaAnexos(pdfA3)]);
ok(!r.erro && r.rows[0].n === 1, "cliente adiciona documento depois de agendar (dentro do prazo)");
r = await como(CLI_B, `select adicionar_anexos($1, $2::jsonb)`, [agAnexos, listaAnexos(pdfB)]);
ok(r.erro?.includes("não encontrado"), "cliente B não adiciona documento no agendamento de A");
const [doc1, doc2, doc3] = (await db.query(`select id, caminho from anexos_agendamento where agendamento_id = $1 order by enviado_em, caminho`, [agAnexos])).rows;
r = await como(CLI_A, `delete from storage.objects where name = $1 returning name`, [doc1.caminho]);
ok(!r.erro && r.rows.length === 0, "arquivo VINCULADO não pode ser apagado direto do Storage");
r = await como(CLI_B, `select remover_anexo($1)`, [doc1.id]);
ok(r.erro?.includes("não encontrado"), "cliente B não remove documento de A");
r = await como(CLI_A, `select remover_anexo($1) caminho`, [doc1.id]);
ok(!r.erro && r.rows[0].caminho === doc1.caminho, "cliente remove documento (devolve o caminho para apagar o arquivo)");
r = await como(CLI_A, `delete from storage.objects where name = $1 returning name`, [doc1.caminho]);
ok(r.rows?.length === 1, "depois de desvinculado, o arquivo pode ser apagado do Storage");
await como(CLI_A, `select remover_anexo($1)`, [doc2.id]);
r = await como(CLI_A, `select remover_anexo($1)`, [doc3.id]);
ok(r.erro?.includes("pelo menos uma nota fiscal"), "não remove o último documento");
r = await como(CLI_A, `select count(*)::int n from historico_agendamentos where agendamento_id = $1 and acao = 'anexo_removido'`, [agAnexos]);
ok(r.rows[0].n === 2, "histórico registra os documentos removidos");

// Prazo: depois das 16h do dia anterior, só o admin altera
const pdfP = novoCaminho(EMP_A), pdfP2 = novoCaminho(EMP_A);
await enviar(CLI_A, pdfP); await enviar(CLI_A, pdfP2);
r = await como(CLI_A, `select * from criar_agendamento(p_data => $1::date, p_hora => '11:00', p_identificacao_carga => 'NF prazo',
  p_tipo_veiculo => 'Carreta', p_peso_toneladas => 3, p_transportadora => 'T', p_temperatura => 'seco', p_anexos => $2::jsonb)`, [dia.amanha, listaAnexos(pdfP)]);
const agPrazo = r.rows?.[0]?.id;
ok(!!agPrazo, "agendamento para amanhã com anexo " + (r.erro ?? ""));
await db.exec(`update parametros set hora_corte = '00:00'`);
r = await como(CLI_A, `select adicionar_anexos($1, $2::jsonb)`, [agPrazo, listaAnexos(pdfP2)]);
ok(r.erro?.includes("prazo para alterar documentos"), "após o prazo, cliente não adiciona documento");
r = await como(ADMIN, `select adicionar_anexos($1, $2::jsonb) n`, [agPrazo, listaAnexos(pdfP2)]);
ok(r.erro?.includes("Documento inválido"), "admin não vincula arquivo enviado pelo cliente (só quem enviou vincula)");
const pdfAdm2 = novoCaminho(EMP_A);
await enviar(ADMIN, pdfAdm2);
r = await como(ADMIN, `select adicionar_anexos($1, $2::jsonb) n`, [agPrazo, listaAnexos(pdfAdm2)]);
ok(!r.erro, "após o prazo, admin ainda adiciona (arquivo enviado por ele) " + (r.erro ?? ""));
await db.exec(`update parametros set hora_corte = '16:00'`);

r = await como(CLI_A, `select vincular_anexos(a, '[]'::jsonb) from agendamentos a limit 1`);
ok(!!r.erro, "função interna vincular_anexos não é chamável pela API");

console.log(falhas ? `\n${falhas} FALHA(S)` : "\nTodos os testes passaram.");
process.exit(falhas ? 1 : 0);
