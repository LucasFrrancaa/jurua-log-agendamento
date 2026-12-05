"use client";

import { SituacaoBadge } from "@/components/SituacaoBadge";
import { SeletorData } from "@/components/SeletorData";
import { SITUACOES } from "@/lib/formatos";
import type { Situacao } from "@/lib/tipos";

export type Filtros = { empresa: string; situacao: Situacao | ""; verCancelados: boolean };

type Comum = {
  filtros: Filtros;
  aoMudar: (f: Filtros) => void;
  empresas: { id: string; nome: string }[];
};

type Props = Comum &
  (
    | {
        /** Semana: campo "Ir para a data" + legenda das situações na barra. */
        modo: "semana";
        dataReferencia: string;
        hoje: string;
        aoIrPara: (data: string) => void;
      }
    | {
        /** Mês: seletores de mês e ano, tudo alinhado na mesma altura. */
        modo: "mes";
        mesSelecionado: string; // "YYYY-MM"
        anoHoje: number;
        aoEscolherMes: (mes: string) => void;
      }
  );

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

/** Anos oferecidos: 3 para trás e 1 para a frente (+ o exibido, se estiver fora). */
function opcoesDeAno(anoHoje: number, anoSelecionado: number) {
  const anos = Array.from({ length: 5 }, (_, i) => anoHoje - 3 + i);
  if (!anos.includes(anoSelecionado)) anos.push(anoSelecionado);
  return anos.sort((a, b) => a - b);
}

/** Barra de filtros da agenda. Cliente/situação/cancelados filtram sem recarregar. */
export function FiltrosAgenda(props: Props) {
  const { filtros, aoMudar, empresas } = props;

  const campoCliente = (
    <select id="f-empresa" value={filtros.empresa} onChange={(e) => aoMudar({ ...filtros, empresa: e.target.value })} className="campo h-10">
      <option value="">Todos</option>
      {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
    </select>
  );
  const campoSituacao = (
    <select
      id="f-situacao"
      value={filtros.situacao}
      onChange={(e) => aoMudar({ ...filtros, situacao: e.target.value as Situacao | "" })}
      className="campo h-10"
    >
      <option value="">Todas</option>
      {Object.entries(SITUACOES).map(([valor, s]) => <option key={valor} value={valor}>{s.rotulo}</option>)}
    </select>
  );
  const caixaCancelados = (
    <input
      type="checkbox"
      checked={filtros.verCancelados}
      onChange={(e) => aoMudar({ ...filtros, verCancelados: e.target.checked })}
      className="accent-brand-dark"
    />
  );

  // ─── Semana (como era) ───────────────────────────────────────────────────
  if (props.modo === "semana") {
    return (
      <div className="cartao flex flex-wrap items-end gap-3 p-4">
        <div>
          <label htmlFor="f-data" className="rotulo text-xs text-steel">Ir para a data</label>
          <SeletorData
            key={props.dataReferencia} // ao navegar, reinicia o mês exibido no calendário
            id="f-data"
            valor={props.dataReferencia}
            hoje={props.hoje}
            aoMudar={props.aoIrPara}
            className="w-44 [&_.campo]:h-10"
          />
        </div>
        <div className="min-w-44 flex-1 sm:flex-none">
          <label htmlFor="f-empresa" className="rotulo text-xs text-steel">Cliente</label>
          {campoCliente}
        </div>
        <div className="min-w-40 flex-1 sm:flex-none">
          <label htmlFor="f-situacao" className="rotulo text-xs text-steel">Situação</label>
          {campoSituacao}
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm text-slate">
          {caixaCancelados}
          Exibir cancelados
        </label>
        <div className="ml-auto hidden flex-wrap gap-1.5 pb-1.5 lg:flex">
          {(Object.keys(SITUACOES) as Situacao[]).map((s) => <SituacaoBadge key={s} situacao={s} />)}
        </div>
      </div>
    );
  }

  // ─── Mês: seletores de mês e ano, tudo na mesma altura ──────────────────
  const [ano, mm] = props.mesSelecionado.split("-").map(Number);
  const irPara = (novoAno: number, novoMes: number) => props.aoEscolherMes(`${novoAno}-${String(novoMes).padStart(2, "0")}`);

  return (
    <div className="cartao flex flex-wrap items-end gap-3 p-4">
      <div className="min-w-36 flex-1 sm:max-w-44">
        <label htmlFor="f-mes" className="rotulo text-xs text-steel">Mês</label>
        <select id="f-mes" value={mm} onChange={(e) => irPara(ano, Number(e.target.value))} className="campo h-10">
          {MESES.map((nome, i) => <option key={nome} value={i + 1}>{nome}</option>)}
        </select>
      </div>
      <div className="w-28">
        <label htmlFor="f-ano" className="rotulo text-xs text-steel">Ano</label>
        <select id="f-ano" value={ano} onChange={(e) => irPara(Number(e.target.value), mm)} className="campo h-10">
          {opcoesDeAno(props.anoHoje, ano).map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>
      <div className="min-w-44 flex-1">
        <label htmlFor="f-empresa" className="rotulo text-xs text-steel">Cliente</label>
        {campoCliente}
      </div>
      <div className="min-w-40 flex-1 sm:max-w-56">
        <label htmlFor="f-situacao" className="rotulo text-xs text-steel">Situação</label>
        {campoSituacao}
      </div>
      {/* Mesma altura dos campos (h-10), alinhado pela base */}
      <label className="flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-hairline-strong bg-canvas px-3 text-sm text-slate transition-colors hover:border-brand-dark has-[:checked]:border-brand-dark has-[:checked]:bg-brand-feature has-[:checked]:text-brand-dark">
        {caixaCancelados}
        Exibir cancelados
      </label>
    </div>
  );
}

/** Aplica os filtros a uma situação/empresa (mesma regra nas duas visões). */
export function passaNosFiltros(f: Filtros, a: { situacao: Situacao; empresa_id: string }) {
  if (f.empresa && a.empresa_id !== f.empresa) return false;
  if (f.situacao) return a.situacao === f.situacao;
  return f.verCancelados || a.situacao !== "cancelado";
}
