"use server";

/**
 * Ações dos anexos (notas fiscais). Tudo roda com a sessão do usuário: as
 * regras de acesso do banco e do Storage decidem o que ele pode ver/alterar
 * (migração 0007). Nenhuma usa a chave secreta.
 */

import { revalidatePath } from "next/cache";
import { exigirSessao } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { BUCKET_NOTAS, MAX_ANEXOS, type AnexoEnviado } from "@/lib/anexos";

type Resultado = { erro?: string };

function atualizarTelas() {
  revalidatePath("/agendamentos");
  revalidatePath("/admin");
}

/** Gera um link temporário (60 s) que força o download do arquivo. */
export async function linkDownload(anexoId: string): Promise<{ url?: string; erro?: string }> {
  await exigirSessao();
  const supabase = await createClient();
  // A leitura já passa pela regra de acesso: só volta se o usuário puder ver.
  const { data: anexo } = await supabase.from("anexos_agendamento").select("caminho, nome_original").eq("id", anexoId).maybeSingle();
  if (!anexo) return { erro: "Documento não encontrado." };

  const { data, error } = await supabase.storage
    .from(BUCKET_NOTAS)
    .createSignedUrl(anexo.caminho, 60, { download: anexo.nome_original });
  if (error || !data) return { erro: "Não foi possível gerar o download. Tente de novo." };
  return { url: data.signedUrl };
}

/** Vincula arquivos já enviados ao Storage a um agendamento existente. */
export async function adicionarAnexos(agendamentoId: string, anexos: AnexoEnviado[]): Promise<Resultado> {
  await exigirSessao();
  if (!Array.isArray(anexos) || anexos.length === 0) return { erro: "Escolha pelo menos um arquivo." };
  if (anexos.length > MAX_ANEXOS) return { erro: `Limite de ${MAX_ANEXOS} documentos por agendamento.` };

  const supabase = await createClient();
  const { error } = await supabase.rpc("adicionar_anexos", {
    p_agendamento_id: agendamentoId,
    p_anexos: anexos.map((a) => ({ caminho: String(a.caminho), nome: String(a.nome) })),
  });
  if (error) return { erro: error.message };
  atualizarTelas();
  return {};
}

/** Desvincula o documento (banco confere prazo e mínimo) e apaga o arquivo. */
export async function removerAnexo(anexoId: string): Promise<Resultado> {
  await exigirSessao();
  const supabase = await createClient();
  const { data: caminho, error } = await supabase.rpc("remover_anexo", { p_anexo_id: anexoId });
  if (error) return { erro: error.message };

  // Já desvinculado: a regra do Storage agora permite apagar.
  if (typeof caminho === "string") await supabase.storage.from(BUCKET_NOTAS).remove([caminho]);
  atualizarTelas();
  return {};
}
