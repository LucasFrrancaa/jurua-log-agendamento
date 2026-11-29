/** Marca JURUÁ LOG: selo verde + nome. `escuro` = sobre fundo claro. */
export function Logo({ escuro = false, grande = false }: { escuro?: boolean; grande?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 font-semibold tracking-tight ${grande ? "text-2xl" : "text-lg"}`}>
      <span
        aria-hidden
        className={`flex items-center justify-center rounded-lg bg-brand text-on-brand ${grande ? "size-9" : "size-7"}`}
      >
        <svg viewBox="0 0 24 24" className={grande ? "size-5" : "size-4"} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
          {/* caminhão estilizado */}
          <path d="M3 7h11v9H3zM14 10h4l3 3v3h-7" />
          <circle cx="7" cy="17.5" r="1.6" fill="currentColor" />
          <circle cx="17" cy="17.5" r="1.6" fill="currentColor" />
        </svg>
      </span>
      <span className={escuro ? "text-ink" : "text-on-dark"}>
        JURUÁ <span className={escuro ? "text-brand-dark" : "text-brand"}>LOG</span>
      </span>
    </span>
  );
}
