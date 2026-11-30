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
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to authenticated, anon;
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

console.log(falhas ? `\n${falhas} FALHA(S)` : "\nTodos os testes passaram.");
process.exit(falhas ? 1 : 0);
