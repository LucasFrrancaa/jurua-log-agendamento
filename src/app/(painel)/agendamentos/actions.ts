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

/** "12,5" / "12.5" → 12.5; vazio ou inválido → null. */
function lerPeso(v: string | null) {
  if (!v) return null;
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
}

export async function criarAgendamento(_: EstadoAcao, fd: FormData): Promise<EstadoAcao> {
  // Todos os dados da entrega são obrigatórios. O banco também valida a lista
  // de veículos, a faixa de peso e a temperatura (migração 0005).
  const peso = lerPeso(texto(fd, "peso_toneladas"));
  const obrigatorios: [string | null | number, string][] = [
    [texto(fd, "identificacao_carga"), "a identificação da carga"],
    [texto(fd, "transportadora"), "a transportadora"],
    [texto(fd, "tipo_veiculo"), "o tipo de veículo"],
    [peso, "o peso estimado"],
    [texto(fd, "temperatura"), "a temperatura"],
  ];
  const faltando = obrigatorios.find(([v]) => v === null || v === "");
  if (faltando) return { erro: `Informe ${faltando[1]}.` };
  if (Number.isNaN(peso)) return { erro: "Peso estimado inválido. Use números, ex.: 12,5" };

  // Notas fiscais já enviadas ao Storage pelo navegador (opcionais por enquanto).
  // O banco confere cada uma (existe, é da empresa, foi enviada por este usuário).
  let anexos: { caminho: string; nome: string }[] = [];
  try {
    const lista = JSON.parse(String(fd.get("anexos") ?? "[]"));
    if (Array.isArray(lista)) anexos = lista.map((a) => ({ caminho: String(a.caminho), nome: String(a.nome) }));
  } catch {
    return { erro: "Lista de notas fiscais inválida. Recarregue a página." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("criar_agendamento", {
    p_data: texto(fd, "data"),
    p_hora: texto(fd, "hora"),
    p_identificacao_carga: texto(fd, "identificacao_carga"),
    p_tipo_veiculo: texto(fd, "tipo_veiculo"),
    p_observacoes: texto(fd, "observacoes"),
    p_empresa_id: texto(fd, "empresa_id"),
    p_peso_toneladas: peso,
    p_transportadora: texto(fd, "transportadora"),
    p_temperatura: texto(fd, "temperatura"),
    // Sem anexos → não envia (o banco aceita; quando virar obrigatório, mudar aqui e no banco).
    ...(anexos.length ? { p_anexos: anexos } : {}),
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
