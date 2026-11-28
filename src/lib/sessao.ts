import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Perfil } from "@/lib/tipos";

/** Usuário logado + perfil (memoizado por requisição). */
export const obterSessao = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: perfil, error } = await supabase
    .from("perfis")
    .select("id, nome, papel, empresa_id, ativo, empresa:empresas(nome)")
    .eq("id", user.id)
    .maybeSingle<Perfil>();

  // Motivo legível para diagnóstico (exibido na tela /sem-acesso em desenvolvimento).
  let motivo: string | null = null;
  if (error) {
    motivo = `Erro ao ler a tabela "perfis": ${error.message}${error.code ? ` (código ${error.code})` : ""}${error.hint ? ` — dica: ${error.hint}` : ""}`;
    console.error("[sessao]", motivo);
  } else if (!perfil) {
    motivo = `Nenhuma linha em "perfis" visível para o usuário ${user.email} (id ${user.id}). O perfil não existe ou a política de RLS está bloqueando a leitura.`;
  } else if (!perfil.ativo) {
    motivo = `O perfil de ${user.email} existe, mas está com ativo = false.`;
  }

  return { user, perfil: perfil?.ativo ? perfil : null, motivo };
});

export async function exigirSessao() {
  const sessao = await obterSessao();
  if (!sessao) redirect("/login");
  // Logado mas sem perfil ativo: NÃO mandar para /login (o proxy devolveria
  // para "/" e entraria em loop). Mostra uma página explicando.
  if (!sessao.perfil) redirect("/sem-acesso");
  return { user: sessao.user, perfil: sessao.perfil };
}

export async function exigirAdmin() {
  const sessao = await exigirSessao();
  if (sessao.perfil.papel !== "admin") redirect("/agendamentos");
  return sessao;
}
