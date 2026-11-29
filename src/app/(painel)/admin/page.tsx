import Link from "next/link";
import { exigirAdmin, obterParametros } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { hojeNoFuso, inicioDaSemana, rotuloSemana, somarDias } from "@/lib/formatos";
import type { Agendamento } from "@/lib/tipos";
import { AgendaSemanal, type Horario } from "./AgendaSemanal";

const ehData = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

/**
 * Agenda semanal do administrador (RF-07).
 * Busca todos os agendamentos da semana numa única consulta; filtros e
 * ocupação por horário são calculados na tela (AgendaSemanal).
 */
export default async function AgendaAdmin({ searchParams }: PageProps<"/admin">) {
  const [, { fuso }, filtros, supabase] = await Promise.all([
    exigirAdmin(),
    obterParametros(),
    searchParams,
    createClient(),
  ]);
  const hoje = hojeNoFuso(fuso);
  const inicio = inicioDaSemana(ehData(filtros.semana) ? filtros.semana : hoje);
  const fim = somarDias(inicio, 6);
  const dias = Array.from({ length: 7 }, (_, i) => somarDias(inicio, i));

  const [{ data: agendamentos, error }, { data: horarios }, { data: empresas }] = await Promise.all([
    supabase
      .from("agendamentos")
      .select("*, empresa:empresas(nome)")
      .gte("data", inicio)
      .lte("data", fim)
      .order("hora")
      .order("criado_em")
      .returns<Agendamento[]>(),
    supabase.from("horarios").select("hora, capacidade, ativo").order("hora").returns<Horario[]>(),
    supabase.from("empresas").select("id, nome").order("nome"),
  ]);

  const link = (semana: string) => `/admin?semana=${semana}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Agenda da semana</p>
          <h1 className="text-xl font-semibold">{rotuloSemana(inicio, fim)}</h1>
        </div>
        <nav className="flex items-center gap-1" aria-label="Navegar entre semanas">
          <Link href={link(somarDias(inicio, -7))} className="botao-secundario px-3" aria-label="Semana anterior">‹</Link>
          <Link href={link(hoje)} className="botao-secundario">Hoje</Link>
          <Link href={link(somarDias(inicio, 7))} className="botao-secundario px-3" aria-label="Próxima semana">›</Link>
          <Link href="/agendamentos/novo" className="botao ml-2">+ Novo</Link>
        </nav>
      </div>

      {error && <p className="text-sm text-rose-700">Erro ao carregar: {error.message}</p>}

      <AgendaSemanal
        dias={dias}
        hoje={hoje}
        fuso={fuso}
        horarios={horarios ?? []}
        agendamentos={agendamentos ?? []}
        empresas={empresas ?? []}
      />
    </div>
  );
}
