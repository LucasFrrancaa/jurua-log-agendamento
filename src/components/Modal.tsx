"use client";

import { useEffect, useRef } from "react";

type Props = {
  aberto: boolean;
  aoFechar: () => void;
  titulo: string;
  sobrelinha?: string;
  /** Bloqueia fechar (Esc, fundo, ×) — ex.: durante o envio. */
  travado?: boolean;
  children: React.ReactNode;
};

/**
 * Janela modal com <dialog> nativo: Esc fecha, foco fica preso dentro e
 * funciona no celular (ao contrário de window.prompt/confirm).
 */
export function Modal({ aberto, aoFechar, titulo, sobrelinha, travado = false, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberto && !d.open) d.showModal();
    if (!aberto && d.open) d.close();
  }, [aberto]);

  return (
    <dialog
      ref={ref}
      // close/cancel/click "borbulham" pela árvore do React: sem o
      // stopPropagation, fechar esta janela fecharia uma janela que a contenha.
      onClose={(e) => {
        e.stopPropagation();
        aoFechar();
      }}
      onCancel={(e) => {
        e.stopPropagation();
        if (travado) e.preventDefault();
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget && !travado) ref.current?.close();
      }}
      className="m-auto max-h-[90dvh] w-[min(30rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain rounded-2xl border border-hairline p-0 text-left text-ink shadow-modal backdrop:bg-teal-deep/60"
    >
      {aberto && (
        <div className="space-y-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              {sobrelinha && <p className="sobrelinha">{sobrelinha}</p>}
              <h2 className="mt-1 text-xl font-medium tracking-[-0.3px]">{titulo}</h2>
            </div>
            <button
              type="button"
              onClick={() => !travado && ref.current?.close()}
              aria-label="Fechar"
              className="rounded-full px-2.5 py-1 text-xl leading-none text-stone hover:bg-surface-soft hover:text-ink"
            >
              ×
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
