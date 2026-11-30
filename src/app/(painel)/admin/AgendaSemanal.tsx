"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { SituacaoBadge } from "@/components/SituacaoBadge";
import { BotaoCancelar } from "@/components/BotaoCancelar";
import { SITUACOES, formatarData, formatarHora, partesDoDia } from "@/lib/formatos";
import type { Agendamento, Situacao } from "@/lib/tipos";
import { SituacaoSelect } from "./SituacaoSelect";

export type Horario = { hora: string; capacidade: number; ativo: boolean };

type Props = {
  dias: string[]; // 7 datas YYYY-MM-DD (domingo → sábado)
  hoje: string;
  fuso: string;
  horarios: Horario[];
  agendamentos: Agendamento[];
  empresas: { id: string; nome: string }[];
};

/** Cor do cartão por situação (tons pastel, como um quadro kanban). */
const COR_CARTAO: Record<Situacao, string> = {
  agendado: "bg-[#eef0f8] hover:bg-[#e3e6f3] border-accent-blue/20 border-l-accent-blue",
  confirmado: "bg-[#f3edfe] hover:bg-[#ebe1fd] border-accent-purple/20 border-l-accent-purple",
  em_atendimento: "bg-aviso-bg hover:bg-[#fff1c7] border-aviso/20 border-l-[#e0a526]",
  concluido: "bg-brand-feature hover:bg-brand-soft/70 border-brand-dark/15 border-l-brand-mid",
  nao_realizado: "bg-erro-bg hover:bg-[#ffe4d8] border-accent-orange/25 border-l-accent-orange",
  cancelado: "bg-canvas hover:bg-surface-soft border-hairline border-l-muted text-stone",
};

/** Mesma regra do banco (ocupa_vaga): cancelado e não realizado liberam a vaga. */
const ocupaVaga = (s: Situacao) => s !== "cancelado" && s !== "nao_realizado";

const iniciais = (nome?: string | null) =>
  (nome ?? "?")
    .split(/\s+/)
    .filter((p) => p.length > 2)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("") || "?";

export function AgendaSemanal({ dias, hoje, fuso, horarios, agendamentos, empresas }: Props) {
  const router = useRouter();
  const [empresa, setEmpresa] = useState("");
  const [situacao, setSituacao] = useState<Situacao | "">("");
  const [verCancelados, setVerCancelados] = useState(false);
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);
  // Celular/tablet: mostra um dia por vez (escolhido na barra de dias).
  // Ao trocar de semana, se o dia escolhido não está nela, volta para hoje/domingo.
  const [diaEscolhido, setDiaEscolhido] = useState<string | null>(null);
  const diaAtivo = diaEscolhido && dias.includes(diaEscolhido) ? diaEscolhido : dias.includes(hoje) ? hoje : dias[0];

  // Sempre derivado das props: após alterar situação/cancelar, o servidor
  // revalida a página e o modal já mostra os dados atualizados.
  const selecionado = agendamentos.find((a) => a.id === selecionadoId) ?? null;

  // Horários exibidos: os ativos + qualquer horário que tenha agendamento na semana.
  const linhas = useMemo(() => {
    const mapa = new Map(horarios.filter((h) => h.ativo).map((h) => [h.hora, h]));
    for (const a of agendamentos) {
      if (!mapa.has(a.hora)) {
        const h = horarios.find((x) => x.hora === a.hora);
        mapa.set(a.hora, h ?? { hora: a.hora, capacidade: 0, ativo: false });
      }
    }
    return [...mapa.values()].sort((x, y) => x.hora.localeCompare(y.hora));
  }, [horarios, agendamentos]);

  // Ocupação real (sem filtros) e lista visível (com filtros), por "data|hora".
  const { ocupacao, visiveis } = useMemo(() => {
    const ocupacao = new Map<string, number>();
    const visiveis = new Map<string, Agendamento[]>();
    for (const a of agendamentos) {
      const chave = `${a.data}|${a.hora}`;
      if (ocupaVaga(a.situacao)) ocupacao.set(chave, (ocupacao.get(chave) ?? 0) + 1);

      if (empresa && a.empresa_id !== empresa) continue;
      if (situacao && a.situacao !== situacao) continue;
      if (!situacao && !verCancelados && a.situacao === "cancelado") continue;
      visiveis.set(chave, [...(visiveis.get(chave) ?? []), a]);
    }
    return { ocupacao, visiveis };
  }, [agendamentos, empresa, situacao, verCancelados]);

  const totalDoDia = (dia: string) =>
    linhas.reduce((soma, h) => soma + (visiveis.get(`${dia}|${h.hora}`)?.length ?? 0), 0);

  return (
    <>
      {/* Barra de filtros — filtram na hora, sem recarregar */}
      <div className="cartao flex flex-wrap items-end gap-3 p-4">
        <div>
          <label htmlFor="f-semana" className="rotulo text-xs text-steel">Ir para a data</label>
          <input
            key={dias[0]} // ao trocar de semana, reinicia o valor exibido
            id="f-semana"
            type="date"
            defaultValue={dias[0]}
            onChange={(e) => e.target.value && router.push(`/admin?semana=${e.target.value}`)}
            className="campo h-10"
          />
        </div>
        <div className="min-w-44 flex-1 sm:flex-none">
          <label htmlFor="f-empresa" className="rotulo text-xs text-steel">Cliente</label>
          <select id="f-empresa" value={empresa} onChange={(e) => setEmpresa(e.target.value)} className="campo h-10">
            <option value="">Todos</option>
            {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
          </select>
        </div>
        <div className="min-w-40 flex-1 sm:flex-none">
          <label htmlFor="f-situacao" className="rotulo text-xs text-steel">Situação</label>
          <select id="f-situacao" value={situacao} onChange={(e) => setSituacao(e.target.value as Situacao | "")} className="campo h-10">
            <option value="">Todas</option>
            {Object.entries(SITUACOES).map(([valor, s]) => <option key={valor} value={valor}>{s.rotulo}</option>)}
          </select>
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm text-slate">
          <input type="checkbox" checked={verCancelados} onChange={(e) => setVerCancelados(e.target.checked)} className="accent-brand-dark" />
          Exibir cancelados
        </label>
        <div className="ml-auto hidden flex-wrap gap-1.5 pb-1.5 lg:flex">
          {(Object.keys(SITUACOES) as Situacao[]).map((s) => <SituacaoBadge key={s} situacao={s} />)}
        </div>
      </div>

      {/* Celular/tablet: barra para escolher o dia (no computador aparecem as 7 colunas) */}
      <div className="grid grid-cols-7 gap-1 lg:hidden" role="tablist" aria-label="Dias da semana">
        {dias.map((dia) => {
          const { semana, dia: dd } = partesDoDia(dia);
          const ativo = dia === diaAtivo;
          const total = totalDoDia(dia);
          return (
            <button
              key={dia}
              type="button"
              role="tab"
              aria-selected={ativo}
              onClick={() => setDiaEscolhido(dia)}
              className={`relative flex flex-col items-center rounded-xl py-1.5 text-xs transition ${
                ativo ? "bg-ink text-on-dark shadow-sutil" : dia === hoje ? "bg-brand-feature text-brand-dark ring-1 ring-brand-dark/20" : "bg-canvas text-slate ring-1 ring-hairline"
              }`}
            >
              <span className="capitalize">{semana}</span>
              <span className="text-sm font-semibold">{dd.slice(0, 2)}</span>
              {total > 0 && (
                <span className={`absolute -right-1 -top-1 min-w-4 rounded-full px-1 text-[10px] font-semibold leading-4 ${ativo ? "bg-brand text-on-brand" : "bg-ink text-on-dark"}`}>
                  {total}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Quadro semanal: uma coluna por dia, blocos por horário */}
      <div>
        <div className="grid gap-3 lg:grid-cols-7">
          {dias.map((dia) => {
            const { semana, dia: dd } = partesDoDia(dia);
            const ehHoje = dia === hoje;
            const passado = dia < hoje;
            return (
              <section
                key={dia}
                aria-label={formatarData(dia)}
                className={`min-w-0 flex-col rounded-xl p-2 ${dia === diaAtivo ? "flex" : "hidden"} lg:flex ${ehHoje ? "bg-brand-feature/60 ring-1 ring-brand-dark/20" : "bg-surface-soft"}`}
              >
                <header className="mb-2 flex items-center justify-between px-1 pt-1">
                  <p className={`text-sm ${ehHoje ? "font-semibold text-brand-dark" : passado ? "text-stone" : "font-medium text-charcoal"}`}>
                    <span className="capitalize">{semana}</span> {dd}
                    {ehHoje && <span className="ml-1.5 rounded-full bg-teal-deep px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[1px] text-brand">hoje</span>}
                  </p>
                  <span className="rounded-full bg-canvas px-2 text-xs font-medium text-steel ring-1 ring-hairline">{totalDoDia(dia)}</span>
                </header>

                <div className="space-y-3">
                  {linhas.map((h) => {
                    const chave = `${dia}|${h.hora}`;
                    const lista = visiveis.get(chave) ?? [];
                    const ocupadas = ocupacao.get(chave) ?? 0;
                    const lotado = h.capacidade > 0 && ocupadas >= h.capacidade;
                    return (
                      <div key={h.hora}>
                        <div className="mb-1 flex items-center justify-between px-1 text-xs">
                          <span className="font-semibold text-slate">{formatarHora(h.hora)}</span>
                          <span
                            title="Vagas ocupadas / capacidade"
                            className={lotado ? "font-semibold text-erro" : ocupadas > 0 ? "font-medium text-brand-dark" : "text-stone"}
                          >
                            {h.ativo ? `${ocupadas}/${h.capacidade}` : "inativo"}
                          </span>
                        </div>

                        <div className="space-y-1.5">
                          {lista.map((a) => (
                            <button
                              key={a.id}
                              type="button"
                              onClick={() => setSelecionadoId(a.id)}
                              className={`w-full rounded-lg border border-l-[3px] px-2.5 py-2 text-left shadow-sutil transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-dark ${COR_CARTAO[a.situacao]}`}
                            >
                              <div className="flex items-start gap-2">
                                <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-white/80 text-[10px] font-bold text-slate ring-1 ring-black/5">
                                  {iniciais(a.empresa?.nome)}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <p className={`truncate text-[13px] font-medium leading-tight ${a.situacao === "cancelado" ? "line-through" : "text-charcoal"}`}>
                                    {a.empresa?.nome}
                                  </p>
                                  <p className="truncate text-xs text-slate">{a.identificacao_carga}</p>
                                </div>
                              </div>
                              <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-steel">
                                <span>#{a.codigo}</span>
                                {a.placa && <span className="truncate font-mono">{a.placa}</span>}
                              </div>
                            </button>
                          ))}

                          {lista.length === 0 && (
                            h.ativo && !lotado && !passado ? (
                              <Link
                                href={`/agendamentos/novo?data=${dia}`}
                                className="block rounded-lg border border-dashed border-hairline-strong px-2 py-2 text-center text-xs text-stone hover:border-brand-dark hover:bg-brand-feature hover:text-brand-dark"
                              >
                                + livre
                              </Link>
                            ) : (
                              <div className="rounded-lg border border-dashed border-hairline px-2 py-2 text-center text-xs text-muted">—</div>
                            )
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      {selecionado && (
        <DetalheAgendamento agendamento={selecionado} fuso={fuso} aoFechar={() => setSelecionadoId(null)} />
      )}
    </>
  );
}

/** Modal com os detalhes de um agendamento (usa <dialog>: Esc fecha, foco preso no modal). */
function DetalheAgendamento({ agendamento: a, fuso, aoFechar }: { agendamento: Agendamento; fuso: string; aoFechar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const quando = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleString("pt-BR", { timeZone: fuso, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })
      : null;

  const campos: [string, React.ReactNode][] = [
    ["Data e horário", `${formatarData(a.data)} · ${formatarHora(a.hora)}`],
    ["Cliente", a.empresa?.nome ?? "—"],
    ["Identificação da carga", a.identificacao_carga],
    ["Tipo de veículo", a.tipo_veiculo ?? "—"],
    ["Placa", a.placa ? <span className="font-mono">{a.placa}</span> : "—"],
    ["Criado em", quando(a.criado_em)],
  ];
  const eventos: [string, string | null][] = [
    ["Chegada", quando(a.chegada_em)],
    ["Início do atendimento", quando(a.inicio_atendimento_em)],
    ["Fim do atendimento", quando(a.fim_atendimento_em)],
    ["Cancelado em", quando(a.cancelado_em)],
  ];
  const ativo = a.situacao === "agendado" || a.situacao === "confirmado";

  return (
    <dialog
      ref={ref}
      onClose={aoFechar}
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()} // clique no fundo fecha
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-hairline p-0 text-ink shadow-modal backdrop:bg-teal-deep/50"
    >
      <div className="space-y-5 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="sobrelinha">Agendamento #{a.codigo}</p>
            <h2 className="mt-1 text-xl font-medium tracking-[-0.3px]">{a.empresa?.nome}</h2>
          </div>
          <button type="button" onClick={() => ref.current?.close()} aria-label="Fechar" className="rounded-full px-2.5 py-1 text-xl leading-none text-stone hover:bg-surface-soft hover:text-ink">
            ×
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-steel">Situação:</span>
          {a.situacao === "cancelado" ? (
            <SituacaoBadge situacao={a.situacao} />
          ) : (
            <SituacaoSelect key={a.situacao} id={a.id} situacao={a.situacao} />
          )}
        </div>

        <dl className="grid grid-cols-1 gap-x-4 gap-y-3 text-sm sm:grid-cols-2">
          {campos.map(([rotulo, valor]) => (
            <div key={rotulo}>
              <dt className="text-xs text-steel">{rotulo}</dt>
              <dd className="font-medium text-charcoal">{valor}</dd>
            </div>
          ))}
          {a.observacoes && (
            <div className="sm:col-span-2">
              <dt className="text-xs text-steel">Observações</dt>
              <dd className="whitespace-pre-wrap text-charcoal">{a.observacoes}</dd>
            </div>
          )}
          {a.motivo_cancelamento && (
            <div className="sm:col-span-2">
              <dt className="text-xs text-steel">Motivo do cancelamento</dt>
              <dd className="text-charcoal">{a.motivo_cancelamento}</dd>
            </div>
          )}
        </dl>

        {eventos.some(([, v]) => v) && (
          <ol className="space-y-1 border-l-2 border-brand pl-3 text-sm">
            {eventos.filter(([, v]) => v).map(([rotulo, valor]) => (
              <li key={rotulo}>
                <span className="text-steel">{rotulo}:</span> <span className="font-medium">{valor}</span>
              </li>
            ))}
          </ol>
        )}

        <div className="flex items-center justify-between border-t border-hairline-soft pt-4">
          {ativo ? <BotaoCancelar id={a.id} codigo={a.codigo} pedirMotivo /> : <span />}
          <button type="button" onClick={() => ref.current?.close()} className="botao-secundario">Fechar</button>
        </div>
      </div>
    </dialog>
  );
}
