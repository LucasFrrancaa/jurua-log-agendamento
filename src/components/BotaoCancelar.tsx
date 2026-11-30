"use client";

import { useRef, useState, useTransition } from "react";
import { cancelarAgendamento } from "@/app/(painel)/agendamentos/actions";

type Props = {
  id: string;
  codigo: number;
  /** Admin: exige motivo (o banco também exige). Cliente: só confirma. */
  pedirMotivo: boolean;
};

/**
 * Botão "Cancelar" + janela de confirmação própria (<dialog>), sem
 * window.prompt/confirm — que no celular são bloqueados quando abertos por
 * cima de outro modal (ex.: o detalhe da agenda do admin).
 */
export function BotaoCancelar({ id, codigo, pedirMotivo }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  function abrir() {
    setMotivo("");
    setErro(null);
    ref.current?.showModal();
  }

  function fechar() {
    if (!pendente) ref.current?.close();
  }

  function confirmar(e: React.FormEvent) {
    e.preventDefault();
    if (pedirMotivo && !motivo.trim()) {
      setErro("Informe o motivo do cancelamento.");
      return;
    }
    iniciar(async () => {
      const r = await cancelarAgendamento(id, pedirMotivo ? motivo.trim() : null);
      if (r.erro) setErro(r.erro);
      else ref.current?.close();
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={abrir}
        className="inline-flex h-8 items-center rounded-full border border-accent-orange/40 px-3.5 text-sm font-semibold text-erro transition-colors hover:bg-erro-bg"
      >
        Cancelar
      </button>

      <dialog
        ref={ref}
        // close/cancel "borbulham" pela árvore do React: sem isso, fechar esta
        // janela fecharia também o modal de detalhes que a contém.
        onClose={(e) => e.stopPropagation()}
        onCancel={(e) => {
          e.stopPropagation();
          if (pendente) e.preventDefault(); // Esc não fecha durante o envio
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) fechar(); // clique no fundo
        }}
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-hairline p-0 text-left text-ink shadow-modal backdrop:bg-teal-deep/60"
      >
        <form onSubmit={confirmar} className="space-y-4 p-5">
          <div>
            <p className="sobrelinha">Agendamento #{codigo}</p>
            <h2 className="mt-1 text-xl font-medium tracking-[-0.3px]">Cancelar agendamento?</h2>
            <p className="mt-1 text-sm text-slate">
              A vaga será liberada para outros clientes. Esta ação não pode ser desfeita.
            </p>
          </div>

          {pedirMotivo && (
            <div>
              <label htmlFor={`motivo-${id}`} className="rotulo">Motivo *</label>
              <textarea
                id={`motivo-${id}`}
                rows={3}
                maxLength={500}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                disabled={pendente}
                autoFocus
                className="campo"
                placeholder="Ex.: doca em manutenção, cliente solicitou por telefone…"
              />
              <p className="mt-1 text-xs text-steel">O cliente verá este motivo.</p>
            </div>
          )}

          {erro && (
            <p role="alert" className="rounded-lg bg-erro-bg px-4 py-3 text-sm text-erro">{erro}</p>
          )}

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <button type="button" onClick={fechar} disabled={pendente} className="botao-secundario">
              Voltar
            </button>
            <button
              type="submit"
              disabled={pendente}
              className="inline-flex h-10 items-center justify-center rounded-full bg-erro px-5 text-sm font-semibold text-on-dark transition-colors hover:bg-[#963508] disabled:opacity-60"
            >
              {pendente ? "Cancelando…" : "Confirmar cancelamento"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
