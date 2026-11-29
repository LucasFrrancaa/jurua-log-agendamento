"use client";

import { useActionState } from "react";
import { Logo } from "@/components/Logo";
import { entrar } from "./actions";

const DESTAQUES = [
  "Veja os horários livres em tempo real",
  "Reserve, acompanhe e cancele dentro do prazo",
  "Sem filas e sem ligações para o armazém",
];

export default function Login() {
  const [estado, acao, enviando] = useActionState(entrar, {});

  return (
    <main className="grid flex-1 lg:grid-cols-[1.1fr_1fr]">
      {/* Faixa escura da marca (hero-band-dark) */}
      <section className="relative overflow-hidden bg-teal-deep px-6 py-10 text-on-dark sm:px-12 lg:flex lg:flex-col lg:justify-between lg:py-14">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-32 -top-32 size-96 rounded-full bg-brand/10 blur-3xl"
        />
        <Logo grande />
        <div className="relative mt-8 max-w-lg lg:mt-0">
          <p className="sobrelinha text-brand">Agendamento de entregas</p>
          <h1 className="mt-3 text-3xl font-medium leading-tight tracking-[-0.5px] sm:text-4xl lg:text-5xl lg:tracking-[-1px]">
            Sua entrega no armazém, no horário certo.
          </h1>
          <ul className="mt-8 hidden space-y-3 text-on-dark-muted sm:block">
            {DESTAQUES.map((d) => (
              <li key={d} className="flex items-center gap-3">
                <span aria-hidden className="flex size-5 items-center justify-center rounded-full bg-brand/15 text-xs text-brand">✓</span>
                {d}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative mt-10 hidden text-xs text-on-dark-muted lg:block">© JURUÁ LOG</p>
      </section>

      {/* Formulário */}
      <section className="flex items-center justify-center bg-canvas px-6 py-12">
        <div className="w-full max-w-sm">
          <h2 className="text-2xl font-medium tracking-[-0.5px] text-ink">Entrar</h2>
          <p className="mt-1 text-sm text-steel">Use o e-mail e a senha fornecidos pela operação.</p>

          <form action={acao} className="mt-8 space-y-5">
            <div>
              <label htmlFor="email" className="rotulo">E-mail</label>
              <input id="email" name="email" type="email" autoComplete="email" required className="campo" placeholder="voce@empresa.com.br" />
            </div>
            <div>
              <label htmlFor="senha" className="rotulo">Senha</label>
              <input id="senha" name="senha" type="password" autoComplete="current-password" required className="campo" />
            </div>

            {estado.erro && (
              <p role="alert" className="rounded-lg bg-erro-bg px-4 py-3 text-sm text-erro">{estado.erro}</p>
            )}

            <button type="submit" disabled={enviando} className="botao h-11 w-full">
              {enviando ? "Entrando…" : "Entrar"}
            </button>
          </form>

          <p className="mt-8 text-center text-sm text-steel">
            Não tem acesso? Solicite à operação da JURUÁ LOG.
          </p>
        </div>
      </section>
    </main>
  );
}
