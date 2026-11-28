import { exigirSessao } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { hojeNoFuso, somarDias } from "@/lib/formatos";
import type { Disponibilidade } from "@/lib/tipos";
import { NovoAgendamentoForm } from "./NovoAgendamentoForm";

export default async function NovoAgendamento({ searchParams }: PageProps<"/agendamentos/novo">) {
  const { perfil } = await exigirSessao();
  const admin = perfil.papel === "admin";
  const supabase = await createClient();

  const { data: parametros } = await supabase
    .from("parametros")
    .select("fuso_horario, antecedencia_maxima_dias")
    .single();
  const hoje = hojeNoFuso(parametros?.fuso_horario ?? "America/Sao_Paulo");
  const maximo = somarDias(hoje, parametros?.antecedencia_maxima_dias ?? 60);

  const { data: dataParam } = await searchParams;
  const data = typeof dataParam === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dataParam) ? dataParam : hoje;

  const { data: horarios } = await supabase.rpc("disponibilidade", { p_data: data });
  const { data: empresas } = admin
    ? await supabase.from("empresas").select("id, nome").eq("ativo", true).order("nome")
    : { data: null };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <h1 className="text-xl font-semibold">Novo agendamento</h1>
      {!admin && !perfil.empresa_id ? (
        <p className="cartao px-4 py-3 text-sm text-amber-800">
          Seu usuário ainda não está vinculado a uma empresa. Solicite a liberação à operação da JURUÁ LOG.
        </p>
      ) : (
        <NovoAgendamentoForm
          data={data}
          minimo={hoje}
          maximo={maximo}
          horarios={(horarios ?? []) as Disponibilidade[]}
          empresas={empresas}
        />
      )}
    </div>
  );
}
