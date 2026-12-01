import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Perfil } from "@/lib/tipos";

/**
 * Usuário logado + perfil (memoizado por requisição).
 *
 * Usa getClaims() — o MESMO critério do proxy (src/proxy.ts). Ele valida a
 * assinatura do token localmente (chaves assimétricas do projeto), sem ida ao
 * Supabase. Se proxy e páginas usassem critérios diferentes (ex.: getUser()
 * aqui), uma sessão revogada pelo "Sair" em outro navegador seria "logada"
 * para o proxy e "deslogada" aqui → loop / ⇄ /login.
 */
export const obterSessao = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  const user = { id: claims.sub, email: claims.email ?? null };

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

  // Empresa desativada (migração 0004): o cliente tem empresa_id, mas a RLS
  // esconde a empresa (minha_empresa() devolve vazio) → sem acesso.
  const empresaInativa = !!perfil && perfil.papel === "cliente" && !!perfil.empresa_id && !perfil.empresa;
  if (empresaInativa) motivo = `A empresa de ${user.email} está desativada.`;

  return { user, perfil: perfil?.ativo && !empresaInativa ? perfil : null, motivo };
});

/** Parâmetros operacionais (fuso etc.), memoizados por requisição. */
export const obterParametros = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("parametros")
    .select("fuso_horario, antecedencia_maxima_dias")
    .single<{ fuso_horario: string; antecedencia_maxima_dias: number }>();
  return {
    fuso: data?.fuso_horario ?? "America/Sao_Paulo",
    antecedenciaMaximaDias: data?.antecedencia_maxima_dias ?? 60,
  };
});

/** Página inicial de cada papel. */
export const destinoPorPapel = (papel: string) => (papel === "admin" ? "/admin" : "/agendamentos");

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
