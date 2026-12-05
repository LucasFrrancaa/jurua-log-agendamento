"use client";

import { useEffect, useId, useRef, useState } from "react";
import { formatarDataCurta, formatarDataExtenso, gradeDoMes, rotuloMes, somarMeses } from "@/lib/formatos";

type Props = {
  /** Data selecionada (YYYY-MM-DD) ou "" para nenhuma. */
  valor: string;
  aoMudar: (data: string) => void;
  /** Data de hoje no fuso da operação (YYYY-MM-DD) — vem do servidor. */
  hoje: string;
  minimo?: string;
  maximo?: string;
  id?: string;
  className?: string;
};

const SEMANA = ["D", "S", "T", "Q", "Q", "S", "S"];
const SEMANA_EXTENSO = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

/**
 * Calendário próprio no padrão brasileiro: dd/mm/aaaa, nomes em português,
 * semana de domingo a sábado. Substitui o <input type="date"> nativo, cujo
 * formato depende do idioma do aparelho de quem acessa (ex.: mm/dd/yyyy).
 */
export function SeletorData({ valor, aoMudar, hoje, minimo, maximo, id, className = "" }: Props) {
  const idPadrao = useId();
  const idCampo = id ?? idPadrao;
  const [aberto, setAberto] = useState(false);
  const [mes, setMes] = useState((valor || hoje).slice(0, 7));
  const raiz = useRef<HTMLDivElement>(null);

  // Fecha ao clicar fora ou apertar Esc.
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent | TouchEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    document.addEventListener("mousedown", fora);
    document.addEventListener("touchstart", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("touchstart", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);

  const permitido = (d: string) => (!minimo || d >= minimo) && (!maximo || d <= maximo);
  const podeVoltar = !minimo || somarMeses(mes, -1) >= minimo.slice(0, 7);
  const podeAvancar = !maximo || somarMeses(mes, 1) <= maximo.slice(0, 7);

  function abrir() {
    setMes((valor || hoje).slice(0, 7)); // abre no mês da data escolhida
    setAberto((a) => !a);
  }

  function escolher(d: string) {
    setAberto(false);
    if (d !== valor) aoMudar(d);
  }

  return (
    <div ref={raiz} className={`relative ${className}`}>
      <button
        id={idCampo}
        type="button"
        onClick={abrir}
        aria-haspopup="dialog"
        aria-expanded={aberto}
        aria-label={valor ? `Data: ${formatarDataExtenso(valor)}. Alterar` : "Escolher data"}
        className="campo flex items-center justify-between gap-2 text-left"
      >
        <span className={valor ? "text-ink" : "text-muted"}>{valor ? formatarDataCurta(valor) : "dd/mm/aaaa"}</span>
        <svg aria-hidden viewBox="0 0 24 24" className="size-4 shrink-0 text-steel" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M3 10h18M8 3v4M16 3v4" />
        </svg>
      </button>

      {aberto && (
        <div
          role="dialog"
          aria-label="Calendário"
          className="absolute left-0 z-30 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-hairline bg-canvas p-3 shadow-modal"
        >
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setMes(somarMeses(mes, -1))}
              disabled={!podeVoltar}
              aria-label="Mês anterior"
              className="flex size-8 items-center justify-center rounded-full text-slate hover:bg-surface-soft disabled:opacity-30"
            >
              ‹
            </button>
            <p className="text-sm font-semibold text-ink" aria-live="polite">{rotuloMes(mes)}</p>
            <button
              type="button"
              onClick={() => setMes(somarMeses(mes, 1))}
              disabled={!podeAvancar}
              aria-label="Próximo mês"
              className="flex size-8 items-center justify-center rounded-full text-slate hover:bg-surface-soft disabled:opacity-30"
            >
              ›
            </button>
          </div>

          <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-steel">
            {SEMANA.map((d, i) => <abbr key={i} title={SEMANA_EXTENSO[i]} className="py-1 no-underline">{d}</abbr>)}
          </div>
          <div className="grid grid-cols-7 gap-0.5">
            {gradeDoMes(mes).map((d) => {
              const doMes = d.startsWith(mes);
              const ok = permitido(d);
              const selecionado = d === valor;
              const ehHoje = d === hoje;
              return (
                <button
                  key={d}
                  type="button"
                  disabled={!ok}
                  onClick={() => escolher(d)}
                  aria-label={formatarDataExtenso(d)}
                  aria-pressed={selecionado}
                  className={`flex h-9 items-center justify-center rounded-lg text-sm transition-colors
                    ${selecionado ? "bg-ink font-semibold text-on-dark" : ehHoje ? "font-semibold text-brand-dark ring-1 ring-inset ring-brand-dark/40" : doMes ? "text-ink" : "text-muted"}
                    ${ok && !selecionado ? "hover:bg-brand-feature" : ""}
                    disabled:cursor-not-allowed disabled:text-hairline-strong disabled:line-through`}
                >
                  {Number(d.slice(8, 10))}
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex items-center justify-between border-t border-hairline-soft pt-2 text-xs">
            <button
              type="button"
              onClick={() => permitido(hoje) && escolher(hoje)}
              disabled={!permitido(hoje)}
              className="link disabled:text-muted disabled:no-underline"
            >
              Hoje
            </button>
            <button type="button" onClick={() => setAberto(false)} className="text-steel hover:text-ink">
              Fechar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
