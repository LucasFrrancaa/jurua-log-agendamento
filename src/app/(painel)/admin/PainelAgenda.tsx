"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Agendamento, AgendamentoResumo } from "@/lib/tipos";
import { AgendaSemanal, type Horario } from "./AgendaSemanal";
import { AgendaMensal } from "./AgendaMensal";
import { FiltrosAgenda, type Filtros } from "./FiltrosAgenda";

type Props = {
  hoje: string;
  fuso: string;
  horarios: Horario[];
  empresas: { id: string; nome: string }[];
} & (
  | { visao: "semana"; dias: string[]; agendamentos: Agendamento[]; diaInicial?: string }
  | { visao: "mes"; mes: string; grade: string[]; agendamentos: AgendamentoResumo[] }
);

/**
 * Agenda do admin: guarda os filtros e mostra a visão semanal ou a mensal.
 * Como este componente continua montado ao trocar de visão (mesma rota
 * /admin), os filtros escolhidos são mantidos entre Semana e Mês.
 */
export function PainelAgenda(props: Props) {
  const router = useRouter();
  const [filtros, setFiltros] = useState<Filtros>({ empresa: "", situacao: "", verCancelados: false });

  return (
    <>
      {props.visao === "semana" ? (
        <FiltrosAgenda
          modo="semana"
          filtros={filtros}
          aoMudar={setFiltros}
          empresas={props.empresas}
          dataReferencia={props.dias[0]}
          hoje={props.hoje}
          aoIrPara={(data) => router.push(`/admin?semana=${data}`)}
        />
      ) : (
        <FiltrosAgenda
          modo="mes"
          filtros={filtros}
          aoMudar={setFiltros}
          empresas={props.empresas}
          mesSelecionado={props.mes}
          anoHoje={Number(props.hoje.slice(0, 4))}
          aoEscolherMes={(mes) => router.push(`/admin?visao=mes&mes=${mes}`)}
        />
      )}

      {props.visao === "semana" ? (
        <AgendaSemanal
          // key: ao vir do mês com ?dia=, recria para abrir direto no dia clicado
          key={props.diaInicial ?? "semana"}
          dias={props.dias}
          hoje={props.hoje}
          fuso={props.fuso}
          horarios={props.horarios}
          agendamentos={props.agendamentos}
          filtros={filtros}
          diaInicial={props.diaInicial}
        />
      ) : (
        <AgendaMensal
          mes={props.mes}
          grade={props.grade}
          hoje={props.hoje}
          horarios={props.horarios}
          agendamentos={props.agendamentos}
          filtros={filtros}
        />
      )}
    </>
  );
}
