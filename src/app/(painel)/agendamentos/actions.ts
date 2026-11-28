"use server";

/**
 * Todas as ações chamam funções do banco (RPC). A autenticação, a autorização
 * e as regras de negócio (capacidade, prazos, isolamento) são validadas lá —
 * mesmo que alguém chame estas ações diretamente via POST.
 */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { EstadoAcao, Situacao } from "@/lib/tipos";

const texto = (fd: FormData, campo: string) => String(fd.get(campo) ?? "").trim() || null;

export async function criarAgendamento(_: EstadoAcao, fd: FormData): Promise<EstadoAcao> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("criar_agendamento", {
    p_data: texto(fd, "data"),
    p_hora: texto(fd, "hora"),
    p_identificacao_carga: texto(fd, "identificacao_carga"),
    p_tipo_veiculo: texto(fd, "tipo_veiculo"),
    p_placa: texto(fd, "placa"),
    p_observacoes: texto(fd, "observacoes"),
    p_empresa_id: texto(fd, "empresa_id"),
  });
  if (error) return { erro: error.message };

  revalidatePath("/agendamentos");
  revalidatePath("/admin");
  redirect(`/agendamentos?criado=${data.codigo}`);
}

export async function cancelarAgendamento(id: string, motivo: string | null): Promise<EstadoAcao> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancelar_agendamento", { p_id: id, p_motivo: motivo });
  if (error) return { erro: error.message };

  revalidatePath("/agendamentos");
  revalidatePath("/admin");
  return {};
}

export async function atualizarSituacao(id: string, situacao: Situacao): Promise<EstadoAcao> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("atualizar_situacao", { p_id: id, p_situacao: situacao });
  if (error) return { erro: error.message };

  revalidatePath("/admin");
  return {};
}
