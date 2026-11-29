"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { destinoPorPapel } from "@/lib/sessao";
import type { EstadoAcao } from "@/lib/tipos";

export async function entrar(_: EstadoAcao, formData: FormData): Promise<EstadoAcao> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("senha") ?? ""),
  });
  if (error) return { erro: "E-mail ou senha inválidos." };

  // Vai direto para a tela do papel (evita o salto extra por "/").
  const { data: perfil } = await supabase
    .from("perfis")
    .select("papel, ativo")
    .eq("id", data.user.id)
    .maybeSingle<{ papel: string; ativo: boolean }>();
  redirect(perfil?.ativo ? destinoPorPapel(perfil.papel) : "/sem-acesso");
}

export async function sair() {
  const supabase = await createClient();
  // "local": encerra só a sessão deste navegador. O padrão ("global") derruba
  // também as outras abas/navegadores do mesmo usuário — confuso em testes.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
