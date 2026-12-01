"use server";

import { createClient as criarClienteAvulso } from "@supabase/supabase-js";
import { exigirSessao } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { supabaseKey, supabaseUrl } from "@/lib/supabase/config";
import type { EstadoFormulario } from "@/lib/tipos";

const SENHA_MINIMA = 8;

/**
 * Troca a senha do PRÓPRIO usuário logado. Não usa a chave secreta.
 * Confere a senha atual antes (o Supabase, por padrão, não exige).
 */
export async function trocarSenha(_: EstadoFormulario, fd: FormData): Promise<EstadoFormulario> {
  const { user } = await exigirSessao();
  const atual = String(fd.get("atual") ?? "");
  const nova = String(fd.get("nova") ?? "");
  const confirmacao = String(fd.get("confirmacao") ?? "");

  if (nova.length < SENHA_MINIMA) return { erro: `A nova senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.` };
  if (nova !== confirmacao) return { erro: "A confirmação não confere com a nova senha." };
  if (nova === atual) return { erro: "A nova senha precisa ser diferente da atual." };
  if (!user.email) return { erro: "Usuário sem e-mail." };

  // Confere a senha atual num cliente avulso (não mexe nos cookies da sessão).
  const avulso = criarClienteAvulso(supabaseUrl(), supabaseKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: erroAtual } = await avulso.auth.signInWithPassword({ email: user.email, password: atual });
  if (erroAtual) return { erro: "Senha atual incorreta." };
  await avulso.auth.signOut({ scope: "local" });

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: nova });
  if (error) {
    if (error.code === "weak_password") return { erro: "Senha fraca. Use letras e números." };
    return { erro: `Não foi possível trocar a senha: ${error.message}` };
  }
  return { sucesso: true };
}
