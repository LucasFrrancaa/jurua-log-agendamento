import { exigirSessao, obterParametros } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { hojeNoFuso, somarDias } from "@/lib/formatos";
import type { Disponibilidade } from "@/lib/tipos";
import { NovoAgendamentoForm } from "./NovoAgendamentoForm";

export default async function NovoAgendamento({ searchParams }: PageProps<"/agendamentos/novo">) {
  const [{ perfil }, parametros, { data: dataParam }, supabase] = await Promise.all([
    exigirSessao(),
    obterParametros(),
    searchParams,
    createClient(),
  ]);
  const admin = perfil.papel === "admin";
  const hoje = hojeNoFuso(parametros.fuso);
  const maximo = somarDias(hoje, parametros.antecedenciaMaximaDias);
  const data = typeof dataParam === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dataParam) ? dataParam : hoje;

  const [{ data: horarios }, { data: empresas }] = await Promise.all([
    supabase.rpc("disponibilidade", { p_data: data }),
    admin
      ? supabase.from("empresas").select("id, nome").eq("ativo", true).order("nome")
      : Promise.resolve({ data: null }),
  ]);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <p className="sobrelinha">Reserva de horário</p>
        <h1 className="mt-1 text-2xl font-medium tracking-[-0.5px] sm:text-3xl">Novo agendamento</h1>
      </div>
      {!admin && !perfil.empresa_id ? (
        <p className="rounded-xl bg-aviso-bg px-4 py-3 text-sm text-aviso">
          Seu usuário ainda não está vinculado a uma empresa. Solicite a liberação à operação da JURUÁ LOG.
        </p>
      ) : (
        <NovoAgendamentoForm
          data={data}
          minimo={hoje}
          maximo={maximo}
          horarios={(horarios ?? []) as Disponibilidade[]}
          empresas={empresas}
          empresaCliente={admin ? null : perfil.empresa_id}
        />
      )}
    </div>
  );
}
