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
      className={`rounded-full border-0 py-0.5 pl-2 pr-7 text-xs font-medium ring-1 ring-inset ${SITUACOES[situacao].classe}`}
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
