"use client";

import { useTransition } from "react";
import { atualizarSituacao } from "@/app/(painel)/agendamentos/actions";
import { SITUACOES } from "@/lib/formatos";
import type { Situacao } from "@/lib/tipos";

const OPCOES = (Object.keys(SITUACOES) as Situacao[]).filter((s) => s !== "cancelado");

export function SituacaoSelect({ id, situacao }: { id: string; situacao: Situacao }) {
  const [pendente, iniciar] = useTransition();

  return (
    <select
      aria-label="Situação"
      defaultValue={situacao}
      disabled={pendente}
      className={`rounded-full border-0 py-1 pl-3 pr-8 text-xs font-semibold ring-1 ring-inset ${SITUACOES[situacao].classe}`}
      onChange={(e) => {
        const nova = e.target.value as Situacao;
        const select = e.target;
        iniciar(async () => {
          const r = await atualizarSituacao(id, nova);
          if (r.erro) {
            window.alert(r.erro);
            select.value = situacao;
          }
        });
      }}
    >
      {OPCOES.map((s) => <option key={s} value={s}>{SITUACOES[s].rotulo}</option>)}
    </select>
  );
}
