"use client";

import { SituacaoBadge } from "@/components/SituacaoBadge";
import { SITUACOES } from "@/lib/formatos";
import type { Situacao } from "@/lib/tipos";

export type Filtros = { empresa: string; situacao: Situacao | ""; verCancelados: boolean };

type Props = {
  filtros: Filtros;
  aoMudar: (f: Filtros) => void;
  empresas: { id: string; nome: string }[];
  /** Data exibida no campo "Ir para a data". */
  dataReferencia: string;
  aoIrPara: (data: string) => void;
};

/** Barra de filtros da agenda (semana e mês) — filtram na hora, sem recarregar. */
export function FiltrosAgenda({ filtros, aoMudar, empresas, dataReferencia, aoIrPara }: Props) {
  return (
    <div className="cartao flex flex-wrap items-end gap-3 p-4">
      <div>
        <label htmlFor="f-data" className="rotulo text-xs text-steel">Ir para a data</label>
        <input
          key={dataReferencia} // ao navegar, reinicia o valor exibido
          id="f-data"
          type="date"
          defaultValue={dataReferencia}
          onChange={(e) => e.target.value && aoIrPara(e.target.value)}
          className="campo h-10"
        />
      </div>
      <div className="min-w-44 flex-1 sm:flex-none">
        <label htmlFor="f-empresa" className="rotulo text-xs text-steel">Cliente</label>
        <select id="f-empresa" value={filtros.empresa} onChange={(e) => aoMudar({ ...filtros, empresa: e.target.value })} className="campo h-10">
          <option value="">Todos</option>
          {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
        </select>
      </div>
      <div className="min-w-40 flex-1 sm:flex-none">
        <label htmlFor="f-situacao" className="rotulo text-xs text-steel">Situação</label>
        <select
          id="f-situacao"
          value={filtros.situacao}
          onChange={(e) => aoMudar({ ...filtros, situacao: e.target.value as Situacao | "" })}
          className="campo h-10"
        >
          <option value="">Todas</option>
          {Object.entries(SITUACOES).map(([valor, s]) => <option key={valor} value={valor}>{s.rotulo}</option>)}
        </select>
      </div>
      <label className="flex items-center gap-2 pb-2 text-sm text-slate">
        <input
          type="checkbox"
          checked={filtros.verCancelados}
          onChange={(e) => aoMudar({ ...filtros, verCancelados: e.target.checked })}
          className="accent-brand-dark"
        />
        Exibir cancelados
      </label>
      <div className="ml-auto hidden flex-wrap gap-1.5 pb-1.5 lg:flex">
        {(Object.keys(SITUACOES) as Situacao[]).map((s) => <SituacaoBadge key={s} situacao={s} />)}
      </div>
    </div>
  );
}

/** Aplica os filtros a uma situação/empresa (mesma regra nas duas visões). */
export function passaNosFiltros(f: Filtros, a: { situacao: Situacao; empresa_id: string }) {
  if (f.empresa && a.empresa_id !== f.empresa) return false;
  if (f.situacao) return a.situacao === f.situacao;
  return f.verCancelados || a.situacao !== "cancelado";
}
