import Link from "next/link";
import { exigirAdmin, obterParametros } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import {
  ehData,
  ehMes,
  gradeDoMes,
  hojeNoFuso,
  inicioDaSemana,
  rotuloMes,
  rotuloSemana,
  somarDias,
  somarMeses,
} from "@/lib/formatos";
import type { Agendamento, AgendamentoResumo } from "@/lib/tipos";
import type { Horario } from "./AgendaSemanal";
import { PainelAgenda } from "./PainelAgenda";

/** Limite de linhas por consulta no Supabase (PostgREST max-rows). */
const LIMITE_LINHAS = 1000;

/**
 * Agenda do administrador (RF-07), em duas visões:
 * - Semana (padrão): /admin?semana=AAAA-MM-DD[&dia=AAAA-MM-DD]
 * - Mês:             /admin?visao=mes&mes=AAAA-MM
 * Cada visão busca o seu intervalo numa única consulta; filtros e totais são
 * calculados na tela (PainelAgenda).
 */
export default async function AgendaAdmin({ searchParams }: PageProps<"/admin">) {
  const [, { fuso }, filtros, supabase] = await Promise.all([
    exigirAdmin(),
    obterParametros(),
    searchParams,
    createClient(),
  ]);
  const hoje = hojeNoFuso(fuso);
  const visao = filtros.visao === "mes" ? "mes" : "semana";

  const horariosEmpresas = Promise.all([
    supabase.from("horarios").select("hora, capacidade, ativo").order("hora").returns<Horario[]>(),
    supabase.from("empresas").select("id, nome").order("nome"),
  ]);

  // ─── Mês ───────────────────────────────────────────────────────────────
  if (visao === "mes") {
    const mes = ehMes(filtros.mes) ? filtros.mes : hoje.slice(0, 7);
    const grade = gradeDoMes(mes);
    const [{ data: agendamentos, error, count }, [{ data: horarios }, { data: empresas }]] = await Promise.all([
      supabase
        .from("agendamentos")
        // Totais + o que a janela do dia exibe (já vem junto: a janela abre na hora,
        // sem nova ida ao Supabase). Ainda bem mais leve que o "*" da semana.
        .select(
          "id, codigo, data, hora, situacao, empresa_id, identificacao_carga, tipo_veiculo, peso_toneladas, transportadora, temperatura, motivo_cancelamento, cancelado_pela_operacao, empresa:empresas(nome), anexos:anexos_agendamento(id, nome_original, tipo, tamanho_bytes)",
          { count: "exact" },
        )
        .gte("data", grade[0])
        .lte("data", grade[grade.length - 1])
        .order("data")
        .order("hora")
        .order("codigo")
        .limit(LIMITE_LINHAS)
        .returns<AgendamentoResumo[]>(),
      horariosEmpresas,
    ]);
    const truncado = (count ?? 0) > (agendamentos?.length ?? 0);
    // Semana a abrir ao trocar para "Semana": hoje, se estiver neste mês; senão, o dia 1.
    const semanaRef = hoje.startsWith(mes) ? hoje : `${mes}-01`;

    return (
      <div className="space-y-5">
        <Cabecalho
          sobrelinha="Agenda do mês"
          titulo={rotuloMes(mes)}
          visao="mes"
          linkSemana={`/admin?semana=${semanaRef}`}
          linkMes={`/admin?visao=mes&mes=${mes}`}
          anterior={`/admin?visao=mes&mes=${somarMeses(mes, -1)}`}
          hoje="/admin?visao=mes"
          proximo={`/admin?visao=mes&mes=${somarMeses(mes, 1)}`}
          rotuloPeriodo="mês"
        />
        {error && <p className="text-sm text-erro">Erro ao carregar: {error.message}</p>}
        {truncado ? (
          <p className="rounded-xl bg-aviso-bg px-4 py-3 text-sm text-aviso">
            Este mês tem mais de {LIMITE_LINHAS} registros e os totais podem estar incompletos. Use a visão semanal para os detalhes.
          </p>
        ) : null}
        {/* Mesma posição e mesma key nas duas visões: o React REAPROVEITA o
            PainelAgenda ao trocar Semana ⇄ Mês, mantendo os filtros escolhidos. */}
        <PainelAgenda
          key="painel-agenda"
          visao="mes"
          mes={mes}
          grade={grade}
          hoje={hoje}
          fuso={fuso}
          horarios={horarios ?? []}
          empresas={empresas ?? []}
          agendamentos={agendamentos ?? []}
        />
      </div>
    );
  }

  // ─── Semana ────────────────────────────────────────────────────────────
  const inicio = inicioDaSemana(ehData(filtros.semana) ? filtros.semana : hoje);
  const fim = somarDias(inicio, 6);
  const dias = Array.from({ length: 7 }, (_, i) => somarDias(inicio, i));
  const diaInicial = ehData(filtros.dia) && dias.includes(filtros.dia) ? filtros.dia : undefined;

  const [{ data: agendamentos, error }, [{ data: horarios }, { data: empresas }]] = await Promise.all([
    supabase
      .from("agendamentos")
      .select("*, empresa:empresas(nome), anexos:anexos_agendamento(id, nome_original, tipo, tamanho_bytes)")
      .gte("data", inicio)
      .lte("data", fim)
      .order("hora")
      .order("criado_em")
      .returns<Agendamento[]>(),
    horariosEmpresas,
  ]);
  // Mês a abrir ao trocar para "Mês": o do dia vindo do calendário, o de hoje
  // (se estiver nesta semana) ou o do domingo da semana.
  const mesRef = (diaInicial ?? (dias.includes(hoje) ? hoje : inicio)).slice(0, 7);

  return (
    <div className="space-y-5">
      <Cabecalho
        sobrelinha="Agenda da semana"
        titulo={rotuloSemana(inicio, fim)}
        visao="semana"
        linkSemana={`/admin?semana=${inicio}`}
        linkMes={`/admin?visao=mes&mes=${mesRef}`}
        anterior={`/admin?semana=${somarDias(inicio, -7)}`}
        hoje={`/admin?semana=${hoje}`}
        proximo={`/admin?semana=${somarDias(inicio, 7)}`}
        rotuloPeriodo="semana"
      />
      {error && <p className="text-sm text-erro">Erro ao carregar: {error.message}</p>}
      {null /* lugar do aviso de limite (só existe no mês) — mantém a mesma estrutura */}
      <PainelAgenda
        key="painel-agenda"
        visao="semana"
        dias={dias}
        diaInicial={diaInicial}
        hoje={hoje}
        fuso={fuso}
        horarios={horarios ?? []}
        empresas={empresas ?? []}
        agendamentos={agendamentos ?? []}
      />
    </div>
  );
}

function Cabecalho(p: {
  sobrelinha: string;
  titulo: string;
  visao: "semana" | "mes";
  linkSemana: string;
  linkMes: string;
  anterior: string;
  hoje: string;
  proximo: string;
  rotuloPeriodo: string;
}) {
  const aba = (ativa: boolean) =>
    `rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${ativa ? "bg-ink text-on-dark" : "text-steel hover:text-ink"}`;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="sobrelinha">{p.sobrelinha}</p>
        <h1 className="mt-1 text-2xl font-medium tracking-[-0.5px] sm:text-3xl">{p.titulo}</h1>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {/* Seletor de visão */}
        <nav aria-label="Visão da agenda" className="flex rounded-full border border-hairline bg-canvas p-1">
          <Link href={p.linkSemana} aria-current={p.visao === "semana" ? "page" : undefined} className={aba(p.visao === "semana")}>Semana</Link>
          <Link href={p.linkMes} aria-current={p.visao === "mes" ? "page" : undefined} className={aba(p.visao === "mes")}>Mês</Link>
        </nav>
        {/* Navegação no período */}
        <nav aria-label={`Navegar por ${p.rotuloPeriodo}`} className="flex items-center gap-2">
          <Link href={p.anterior} className="botao-secundario w-10 px-0" aria-label={`${p.rotuloPeriodo === "mês" ? "Mês" : "Semana"} anterior`}>‹</Link>
          <Link href={p.hoje} className="botao-secundario">Hoje</Link>
          <Link href={p.proximo} className="botao-secundario w-10 px-0" aria-label={`Próxim${p.rotuloPeriodo === "mês" ? "o mês" : "a semana"}`}>›</Link>
        </nav>
        <Link href="/agendamentos/novo" className="botao">+ Novo</Link>
      </div>
    </div>
  );
}
