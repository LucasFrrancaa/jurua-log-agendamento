"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Modal } from "@/components/Modal";
import { SituacaoBadge } from "@/components/SituacaoBadge";
import { fimDoMes, formatarData, formatarHora, ocupaVaga } from "@/lib/formatos";
import type { AgendamentoResumo, Situacao } from "@/lib/tipos";
import type { Horario } from "./AgendaSemanal";
import { passaNosFiltros, type Filtros } from "./FiltrosAgenda";

type Props = {
  mes: string; // "YYYY-MM"
  grade: string[]; // 35 ou 42 dias (domingo → sábado)
  hoje: string;
  horarios: Horario[];
  agendamentos: AgendamentoResumo[];
  filtros: Filtros;
};

/** Cor do pontinho de cada situação (usada na janela do dia). */
const COR_PONTO: Record<Situacao, string> = {
  agendado: "bg-accent-blue",
  confirmado: "bg-accent-purple",
  em_atendimento: "bg-[#e0a526]",
  concluido: "bg-brand-mid",
  nao_realizado: "bg-accent-orange",
  cancelado: "bg-muted",
};

/** Cabeçalho colorido de cada dia da semana (estilo planner). Domingo → sábado. */
const SEMANA = [
  { nome: "Domingo", curto: "Dom", cor: "bg-accent-orange text-white" },
  { nome: "Segunda", curto: "Seg", cor: "bg-accent-blue text-white" },
  { nome: "Terça", curto: "Ter", cor: "bg-accent-pink text-white" },
  { nome: "Quarta", curto: "Qua", cor: "bg-brand-mid text-white" },
  { nome: "Quinta", curto: "Qui", cor: "bg-[#f2c94c] text-ink" },
  { nome: "Sexta", curto: "Sex", cor: "bg-accent-purple text-white" },
  { nome: "Sábado", curto: "Sáb", cor: "bg-teal text-white" },
];

/** Fundo das células: fim de semana sombreado (domingo verde-água, sábado cinza). */
const FUNDO_COLUNA = ["bg-[#e6f4f1]", "bg-canvas", "bg-canvas", "bg-canvas", "bg-canvas", "bg-canvas", "bg-surface-soft"];

/** Nível de ocupação do dia → cor do selo. */
function nivel(ocupadas: number, capacidade: number) {
  if (!capacidade || ocupadas === 0) return { classe: "bg-surface-soft text-steel", rotulo: "" };
  const r = ocupadas / capacidade;
  if (r >= 1) return { classe: "bg-accent-orange text-white", rotulo: "Lotado" };
  if (r >= 0.75) return { classe: "bg-[#f2c94c] text-ink", rotulo: "Quase cheio" };
  return { classe: "bg-brand-soft text-brand-dark", rotulo: "" };
}

export function AgendaMensal({ mes, grade, hoje, horarios, agendamentos, filtros }: Props) {
  const [diaAberto, setDiaAberto] = useState<string | null>(null);
  // Capacidade diária = soma dos horários ativos (os horários valem para todos os dias).
  const capacidadeDia = horarios.filter((h) => h.ativo).reduce((s, h) => s + h.capacidade, 0);
  const primeiro = `${mes}-01`;
  const ultimo = fimDoMes(mes);

  const { porDia, resumo } = useMemo(() => {
    const porDia = new Map<string, { ocupadas: number; visiveis: number }>();
    const resumo = { entregas: 0, ocupadas: 0, concluidos: 0, naoRealizados: 0, cancelados: 0, canceladosOperacao: 0, diasLotados: 0, dias: 0 };

    for (const a of agendamentos) {
      const d = porDia.get(a.data) ?? { ocupadas: 0, visiveis: 0 };
      // Ocupação é sempre a REAL (sem filtros), como na visão semanal.
      if (ocupaVaga(a.situacao)) d.ocupadas++;
      if (passaNosFiltros(filtros, a)) d.visiveis++;
      porDia.set(a.data, d);

      // Resumo: só dias do mês; respeita o filtro de cliente (não o de situação,
      // porque o próprio resumo já separa por situação).
      if (a.data < primeiro || a.data > ultimo) continue;
      if (filtros.empresa && a.empresa_id !== filtros.empresa) continue;
      if (a.situacao === "cancelado") {
        resumo.cancelados++;
        if (a.cancelado_pela_operacao) resumo.canceladosOperacao++;
      } else {
        resumo.entregas++;
      }
      if (ocupaVaga(a.situacao)) resumo.ocupadas++;
      if (a.situacao === "concluido") resumo.concluidos++;
      if (a.situacao === "nao_realizado") resumo.naoRealizados++;
    }

    for (const d of grade) {
      if (d < primeiro || d > ultimo) continue;
      resumo.dias++;
      if (capacidadeDia > 0 && (porDia.get(d)?.ocupadas ?? 0) >= capacidadeDia) resumo.diasLotados++;
    }
    return { porDia, resumo };
  }, [agendamentos, filtros, grade, primeiro, ultimo, capacidadeDia]);

  const capacidadeMes = capacidadeDia * resumo.dias;
  const pctOcupacao = capacidadeMes ? Math.round((resumo.ocupadas / capacidadeMes) * 100) : 0;

  // "Atenção": próximos dias do mês (a partir de hoje) lotados ou quase cheios.
  const atencao = grade
    .filter((d) => d >= primeiro && d <= ultimo && d >= hoje)
    .map((d) => ({ dia: d, ocupadas: porDia.get(d)?.ocupadas ?? 0 }))
    .filter((x) => capacidadeDia > 0 && x.ocupadas / capacidadeDia >= 0.75);
  const mesEncerrado = ultimo < hoje;

  const linhasResumo: { rotulo: string; valor: string | number; detalhe?: string }[] = [
    { rotulo: "Ocupação", valor: `${pctOcupacao}%`, detalhe: `${resumo.ocupadas}/${capacidadeMes} vagas` },
    { rotulo: "Concluídas", valor: resumo.concluidos },
    { rotulo: "Não realizadas", valor: resumo.naoRealizados },
    { rotulo: "Canceladas", valor: resumo.cancelados, detalhe: resumo.canceladosOperacao ? `${resumo.canceladosOperacao} pela operação` : undefined },
    { rotulo: "Dias lotados", valor: resumo.diasLotados, detalhe: `de ${resumo.dias}` },
  ];

  return (
    <>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
        {/* Calendário (moldura escura, cabeçalhos coloridos, dias limpos) */}
        <section aria-label="Calendário do mês" className="rounded-2xl bg-teal-deep p-1.5 shadow-cartao sm:p-3">
          <div className="mb-1 grid grid-cols-7 gap-1 sm:mb-1.5 sm:gap-1.5">
            {SEMANA.map((d) => (
              <div key={d.nome} className={`rounded-md py-1 text-center text-[10px] font-bold uppercase tracking-[0.5px] sm:py-1.5 sm:text-xs ${d.cor}`}>
                <span className="sm:hidden">{d.curto}</span>
                <span className="hidden sm:inline">{d.nome}</span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {grade.map((dia, i) => {
              const doMes = dia >= primeiro && dia <= ultimo;
              const ehHoje = dia === hoje;
              const info = porDia.get(dia);
              const ocupadas = info?.ocupadas ?? 0;
              const visiveis = info?.visiveis ?? 0;
              const n = nivel(ocupadas, capacidadeDia);
              const numero = Number(dia.slice(8, 10));

              return (
                <button
                  key={dia}
                  type="button"
                  onClick={() => setDiaAberto(dia)}
                  aria-label={`Dia ${numero}: ${visiveis} agendamento(s), ${ocupadas} de ${capacidadeDia} vagas ocupadas${n.rotulo ? ` (${n.rotulo})` : ""}. Ver detalhes do dia.`}
                  className={`relative flex aspect-square flex-col justify-between rounded-md p-1 text-left transition sm:aspect-auto sm:min-h-24 sm:rounded-lg sm:p-2
                    ${FUNDO_COLUNA[i % 7]} ${doMes ? "" : "opacity-35"}
                    hover:ring-2 hover:ring-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand`}
                >
                  <span
                    className={`flex size-6 items-center justify-center rounded-full text-xs font-semibold sm:size-8 sm:text-base ${
                      ehHoje ? "bg-teal-deep text-brand" : dia < hoje ? "text-stone" : "text-ink"
                    }`}
                  >
                    {numero}
                  </span>

                  {visiveis > 0 && (
                    <span className={`self-end rounded-full px-1.5 text-[10px] font-semibold leading-4 sm:self-start sm:px-2 sm:py-0.5 sm:text-xs ${n.classe}`}>
                      {visiveis}
                      <span className="hidden sm:inline"> {n.rotulo === "Lotado" ? "· lotado" : "agend."}</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Painel lateral */}
        <aside className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
          {/* Resumo (bloco "anotações") */}
          <section aria-label="Resumo do mês" className="overflow-hidden rounded-2xl bg-[#fff3c4] shadow-sutil">
            <div aria-hidden className="flex justify-between bg-[#f2c94c] px-3 py-1.5">
              {Array.from({ length: 12 }, (_, i) => <span key={i} className="size-1.5 rounded-full bg-teal-deep/70" />)}
            </div>
            <div className="p-4">
              <p className="text-sm font-semibold text-ink">Resumo do mês</p>
              <p className="mt-2 text-4xl font-medium tracking-[-1px] text-ink">{resumo.entregas}</p>
              <p className="text-xs text-slate">entregas {filtros.empresa ? "do cliente filtrado" : "(sem contar canceladas)"}</p>
              <dl className="mt-3 divide-y divide-[#e9d48a] text-sm">
                {linhasResumo.map((l) => (
                  <div key={l.rotulo} className="flex items-baseline justify-between gap-2 py-1.5">
                    <dt className="text-slate">{l.rotulo}</dt>
                    <dd className="text-right">
                      <span className="font-semibold text-ink">{l.valor}</span>
                      {l.detalhe && <span className="block text-[11px] text-steel">{l.detalhe}</span>}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          {/* Atenção (bloco "tarefas") */}
          <section aria-label="Dias que pedem atenção" className="overflow-hidden rounded-2xl bg-canvas shadow-sutil ring-1 ring-hairline">
            <p className="bg-accent-orange px-4 py-2 text-center text-sm font-bold uppercase tracking-[1px] text-white">Atenção</p>
            {atencao.length === 0 ? (
              <p className="px-4 py-4 text-sm text-steel">
                {mesEncerrado ? "Mês encerrado." : "Nenhum dia lotado ou quase cheio daqui para frente."}
              </p>
            ) : (
              <ul className="divide-y divide-dashed divide-hairline">
                {atencao.slice(0, 8).map((x) => {
                  const lotado = x.ocupadas >= capacidadeDia;
                  return (
                    <li key={x.dia}>
                      <button
                        type="button"
                        onClick={() => setDiaAberto(x.dia)}
                        className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-sm hover:bg-surface"
                      >
                        <span className="capitalize text-ink">{formatarData(x.dia).slice(0, 10)}</span>
                        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${lotado ? "bg-accent-orange text-white" : "bg-[#f2c94c] text-ink"}`}>
                          {lotado ? "Lotado" : "Quase cheio"} · {x.ocupadas}/{capacidadeDia}
                        </span>
                      </button>
                    </li>
                  );
                })}
                {atencao.length > 8 && <li className="px-4 py-2 text-xs text-steel">+ {atencao.length - 8} dia(s)</li>}
              </ul>
            )}
          </section>
        </aside>
      </div>

      {/* Legenda */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-steel">
        <span className="inline-flex items-center gap-1.5"><span className="rounded-full bg-brand-soft px-2 font-semibold text-brand-dark">3</span> com vagas</span>
        <span className="inline-flex items-center gap-1.5"><span className="rounded-full bg-[#f2c94c] px-2 font-semibold text-ink">6</span> quase cheio</span>
        <span className="inline-flex items-center gap-1.5"><span className="rounded-full bg-accent-orange px-2 font-semibold text-white">8</span> lotado</span>
        <span className="sm:ml-auto">Clique num dia para ver os detalhes.</span>
      </div>

      <Modal
        aberto={!!diaAberto}
        aoFechar={() => setDiaAberto(null)}
        sobrelinha="Agendamentos do dia"
        titulo={diaAberto ? formatarData(diaAberto) : ""}
      >
        {diaAberto && (
          <DetalheDoDia
            dia={diaAberto}
            hoje={hoje}
            horarios={horarios}
            agendamentos={agendamentos.filter((a) => a.data === diaAberto)}
            filtros={filtros}
          />
        )}
      </Modal>
    </>
  );
}

/** Conteúdo da janela do dia: resumo + agendamentos agrupados por horário. */
function DetalheDoDia({
  dia,
  hoje,
  horarios,
  agendamentos,
  filtros,
}: {
  dia: string;
  hoje: string;
  horarios: Horario[];
  agendamentos: AgendamentoResumo[];
  filtros: Filtros;
}) {
  const passado = dia < hoje;
  // Horários exibidos: os ativos + qualquer um que tenha agendamento nesse dia.
  const linhas = horarios.filter((h) => h.ativo);
  for (const a of agendamentos) {
    if (!linhas.some((h) => h.hora === a.hora)) linhas.push({ hora: a.hora, capacidade: 0, ativo: false });
  }
  linhas.sort((x, y) => x.hora.localeCompare(y.hora));

  const capacidade = horarios.filter((h) => h.ativo).reduce((s, h) => s + h.capacidade, 0);
  const ocupadas = agendamentos.filter((a) => ocupaVaga(a.situacao)).length;
  const livres = Math.max(capacidade - ocupadas, 0);
  const visiveis = agendamentos.filter((a) => passaNosFiltros(filtros, a));
  const ocultos = agendamentos.length - visiveis.length;
  const lotado = capacidade > 0 && ocupadas >= capacidade;
  const filtrando = Boolean(filtros.empresa || filtros.situacao);

  return (
    <div className="space-y-4">
      {/* Resumo do dia */}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-full bg-surface-soft px-3 py-1 font-medium text-charcoal">
          {visiveis.length} agendamento{visiveis.length === 1 ? "" : "s"}
        </span>
        <span className={`rounded-full px-3 py-1 font-medium ${lotado ? "bg-erro-bg text-erro" : "bg-brand-feature text-brand-dark"}`}>
          {lotado ? "Lotado" : `${livres} ${livres === 1 ? "vaga livre" : "vagas livres"}`} · {ocupadas}/{capacidade}
        </span>
        {passado && <span className="rounded-full bg-surface-soft px-3 py-1 text-steel">Dia passado</span>}
      </div>
      {ocultos > 0 && (
        <p className="text-xs text-steel">
          {ocultos} {ocultos === 1 ? "registro oculto" : "registros ocultos"}{" "}
          {filtrando ? "pelos filtros ativos." : "(cancelados: marque “Exibir cancelados” para ver)."}
        </p>
      )}

      {/* Por horário */}
      <div className="space-y-3">
        {linhas.map((h) => {
          const doHorario = agendamentos.filter((a) => a.hora === h.hora);
          const lista = doHorario.filter((a) => passaNosFiltros(filtros, a));
          const occ = doHorario.filter((a) => ocupaVaga(a.situacao)).length;
          const cheio = h.capacidade > 0 && occ >= h.capacidade;
          return (
            <section key={h.hora} className="overflow-hidden rounded-xl border border-hairline">
              <header className="flex items-center justify-between border-b border-hairline-soft bg-surface px-3 py-2 text-sm">
                <span className="font-semibold text-ink">{formatarHora(h.hora)}</span>
                <span className={cheio ? "font-semibold text-erro" : occ > 0 ? "font-medium text-brand-dark" : "text-stone"}>
                  {h.ativo ? `${occ}/${h.capacidade}${cheio ? " · lotado" : ""}` : "horário inativo"}
                </span>
              </header>
              {lista.length === 0 ? (
                <p className="px-3 py-2.5 text-sm text-stone">{doHorario.length > 0 ? "Nenhum agendamento com os filtros atuais." : "Livre"}</p>
              ) : (
                <ul className="divide-y divide-hairline-soft">
                  {lista.map((a) => {
                    return (
                      <li key={a.id} className="flex items-start gap-3 px-3 py-2.5">
                        <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${COR_PONTO[a.situacao]}`} aria-hidden />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                            <p className={`truncate font-medium ${a.situacao === "cancelado" ? "text-stone line-through" : "text-ink"}`}>
                              {a.empresa?.nome ?? "—"}
                            </p>
                            <SituacaoBadge situacao={a.situacao} />
                          </div>
                          <p className="truncate text-sm text-slate">{a.identificacao_carga}</p>
                          <p className="text-xs text-steel">
                            #{a.codigo}
                            {a.tipo_veiculo && ` · ${a.tipo_veiculo}`}
                            {a.placa && (
                              <>
                                {" · "}
                                <span className="font-mono">{a.placa}</span>
                              </>
                            )}
                          </p>
                          {a.situacao === "cancelado" && a.motivo_cancelamento && (
                            <p className="mt-1 text-xs text-erro">
                              {a.cancelado_pela_operacao ? "Cancelado pela operação" : "Cancelado pelo cliente"}: {a.motivo_cancelamento}
                            </p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      {/* Ações */}
      <div className="flex flex-col-reverse gap-2 border-t border-hairline-soft pt-4 sm:flex-row sm:justify-end">
        <Link href={`/admin?semana=${dia}&dia=${dia}`} className="botao-secundario">
          Gerenciar na semana
        </Link>
        {!passado && !lotado && (
          <Link href={`/agendamentos/novo?data=${dia}`} className="botao">
            + Agendar neste dia
          </Link>
        )}
      </div>
    </div>
  );
}

