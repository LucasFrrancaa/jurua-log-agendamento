"use client";

import { useActionState } from "react";
import { trocarSenha } from "./actions";

export function TrocarSenhaForm() {
  const [estado, acao, enviando] = useActionState(trocarSenha, {});

  return (
    // key: após o sucesso, o formulário é recriado e os campos ficam vazios.
    <form key={estado.sucesso ? "ok" : "form"} action={acao} className="space-y-4">
      <div>
        <label htmlFor="atual" className="rotulo">Senha atual</label>
        <input id="atual" name="atual" type="password" required autoComplete="current-password" className="campo" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="nova" className="rotulo">Nova senha</label>
          <input id="nova" name="nova" type="password" required minLength={8} autoComplete="new-password" className="campo" />
        </div>
        <div>
          <label htmlFor="confirmacao" className="rotulo">Confirmar nova senha</label>
          <input id="confirmacao" name="confirmacao" type="password" required minLength={8} autoComplete="new-password" className="campo" />
        </div>
      </div>
      <p className="text-xs text-steel">Mínimo de 8 caracteres. Combine letras e números.</p>

      {estado.erro && <p role="alert" className="rounded-lg bg-erro-bg px-4 py-3 text-sm text-erro">{estado.erro}</p>}
      {estado.sucesso && (
        <p role="status" className="rounded-xl border border-brand/60 bg-brand-feature px-4 py-3 text-sm text-brand-dark">
          Senha alterada com sucesso.
        </p>
      )}

      <div className="flex justify-end">
        <button type="submit" disabled={enviando} className="botao">{enviando ? "Salvando…" : "Trocar senha"}</button>
      </div>
    </form>
  );
}
