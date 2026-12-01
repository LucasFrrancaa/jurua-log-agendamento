"use server";

/**
 * Cadastro de empresas e usuários (admin).
 *
 * - Empresas e vínculos passam pelas funções do banco (migração 0004), que
 *   conferem de novo se quem chama é admin.
 * - Só a criação do LOGIN usa a chave secreta (createAdminClient), e sempre
 *   depois de exigirAdmin().
 */

import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { EstadoFormulario } from "@/lib/tipos";

const texto = (fd: FormData, campo: string) => String(fd.get(campo) ?? "").trim();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SENHA_MINIMA = 8;

function atualizarTelas() {
  revalidatePath("/admin/clientes");
  revalidatePath("/admin");
}

// ─── Empresas ────────────────────────────────────────────────────────────────

export async function salvarEmpresa(_: EstadoFormulario, fd: FormData): Promise<EstadoFormulario> {
  await exigirAdmin();
  const supabase = await createClient();
  const id = texto(fd, "id");
  const nome = texto(fd, "nome");
  const cnpj = texto(fd, "cnpj") || null;

  const { error } = id
    ? await supabase.rpc("atualizar_empresa", {
        p_id: id,
        p_nome: nome,
        p_cnpj: cnpj,
        p_ativo: fd.get("ativo") === "on",
      })
    : await supabase.rpc("criar_empresa", { p_nome: nome, p_cnpj: cnpj });

  if (error) return { erro: error.message };
  atualizarTelas();
  return { sucesso: true };
}

/** Ativar/desativar rápido, a partir da lista. */
export async function alternarEmpresa(id: string, nome: string, cnpj: string | null, ativo: boolean) {
  await exigirAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("atualizar_empresa", { p_id: id, p_nome: nome, p_cnpj: cnpj, p_ativo: ativo });
  if (error) return { erro: error.message };
  atualizarTelas();
  return {};
}

// ─── Usuários ────────────────────────────────────────────────────────────────

export async function criarUsuario(_: EstadoFormulario, fd: FormData): Promise<EstadoFormulario> {
  await exigirAdmin(); // obrigatório ANTES de usar a chave secreta

  const nome = texto(fd, "nome");
  const email = texto(fd, "email").toLowerCase();
  const senha = String(fd.get("senha") ?? "");
  const empresaId = texto(fd, "empresa_id");

  if (!nome) return { erro: "Informe o nome do usuário." };
  if (!EMAIL.test(email)) return { erro: "Informe um e-mail válido." };
  if (!empresaId) return { erro: "Escolha a empresa do usuário." };
  if (senha.length < SENHA_MINIMA) return { erro: `A senha provisória precisa ter pelo menos ${SENHA_MINIMA} caracteres.` };

  let admin;
  try {
    admin = createAdminClient();
  } catch (e) {
    return { erro: (e as Error).message };
  }

  // 1. Cria o login já confirmado. O gatilho do banco cria o perfil
  //    (cliente, sem empresa) usando o nome dos metadados.
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
    user_metadata: { nome },
  });
  if (error || !data.user) {
    if (error?.code === "email_exists" || /already/i.test(error?.message ?? "")) {
      return { erro: "Já existe um usuário com este e-mail." };
    }
    if (error?.code === "weak_password") return { erro: "Senha fraca. Use letras, números e pelo menos 8 caracteres." };
    return { erro: `Não foi possível criar o login: ${error?.message ?? "erro desconhecido"}` };
  }

  // 2. Vincula à empresa pela função do banco (com a sessão do admin).
  const supabase = await createClient();
  const { error: erroVinculo } = await supabase.rpc("atualizar_usuario", {
    p_id: data.user.id,
    p_nome: nome,
    p_empresa_id: empresaId,
    p_ativo: true,
  });
  if (erroVinculo) {
    // Desfaz: não deixa um login "pela metade" (o perfil some junto, em cascata).
    await admin.auth.admin.deleteUser(data.user.id);
    return { erro: erroVinculo.message };
  }

  atualizarTelas();
  return { sucesso: true, credenciais: { email, senha } };
}

export async function salvarUsuario(_: EstadoFormulario, fd: FormData): Promise<EstadoFormulario> {
  await exigirAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("atualizar_usuario", {
    p_id: texto(fd, "id"),
    p_nome: texto(fd, "nome"),
    p_empresa_id: texto(fd, "empresa_id") || null,
    p_ativo: fd.get("ativo") === "on",
  });
  if (error) return { erro: error.message };
  atualizarTelas();
  return { sucesso: true };
}

/** Ativar/desativar rápido, a partir da lista. */
export async function alternarUsuario(id: string, nome: string, empresaId: string | null, ativo: boolean) {
  await exigirAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("atualizar_usuario", {
    p_id: id,
    p_nome: nome,
    p_empresa_id: empresaId,
    p_ativo: ativo,
  });
  if (error) return { erro: error.message };
  atualizarTelas();
  return {};
}
