"use client";

import { useTransition } from "react";
import { cancelarAgendamento } from "@/app/(painel)/agendamentos/actions";

export function BotaoCancelar({ id, pedirMotivo }: { id: string; pedirMotivo: boolean }) {
  const [pendente, iniciar] = useTransition();

  function cancelar() {
    let motivo: string | null = null;
    if (pedirMotivo) {
      motivo = window.prompt("Motivo do cancelamento (obrigatório após o prazo):");
      if (motivo === null) return;
    } else if (!window.confirm("Cancelar este agendamento? A vaga será liberada.")) {
      return;
    }

    iniciar(async () => {
      const r = await cancelarAgendamento(id, motivo);
      if (r.erro) window.alert(r.erro);
    });
  }

  return (
    <button type="button" onClick={cancelar} disabled={pendente} className="text-sm font-medium text-rose-700 hover:underline disabled:opacity-50">
      {pendente ? "Cancelando…" : "Cancelar"}
    </button>
  );
}
