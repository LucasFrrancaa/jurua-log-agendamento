"use client";

import { useActionState } from "react";
import { entrar } from "./actions";

export default function Login() {
  const [estado, acao, enviando] = useActionState(entrar, {});

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <p className="text-2xl font-semibold tracking-tight text-marca">JURUÁ LOG</p>
          <p className="mt-1 text-sm text-zinc-500">Agendamento de Entregas</p>
        </div>

        <form action={acao} className="cartao space-y-4 p-6">
          <div>
            <label htmlFor="email" className="rotulo">E-mail</label>
            <input id="email" name="email" type="email" autoComplete="email" required className="campo" />
          </div>
          <div>
            <label htmlFor="senha" className="rotulo">Senha</label>
            <input id="senha" name="senha" type="password" autoComplete="current-password" required className="campo" />
          </div>

          {estado.erro && (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{estado.erro}</p>
          )}

          <button type="submit" disabled={enviando} className="botao w-full">
            {enviando ? "Entrando…" : "Entrar"}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-zinc-500">
          Não tem acesso? Solicite à operação da JURUÁ LOG.
        </p>
      </div>
    </main>
  );
}
