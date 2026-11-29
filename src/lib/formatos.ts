import type { Situacao } from "@/lib/tipos";

export const SITUACOES: Record<Situacao, { rotulo: string; classe: string }> = {
  agendado: { rotulo: "Agendado", classe: "bg-sky-50 text-sky-800 ring-sky-200" },
  confirmado: { rotulo: "Confirmado", classe: "bg-indigo-50 text-indigo-800 ring-indigo-200" },
  em_atendimento: { rotulo: "Em atendimento", classe: "bg-amber-50 text-amber-800 ring-amber-200" },
  concluido: { rotulo: "Concluído", classe: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  nao_realizado: { rotulo: "Não realizado", classe: "bg-rose-50 text-rose-800 ring-rose-200" },
  cancelado: { rotulo: "Cancelado", classe: "bg-zinc-100 text-zinc-600 ring-zinc-200" },
};

/** "2026-12-03" -> "qui, 03/12/2026" */
export function formatarData(data: string) {
  const [ano, mes, dia] = data.split("-").map(Number);
  const d = new Date(ano, mes - 1, dia);
  const semana = d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");
  return `${semana}, ${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}/${ano}`;
}

/** "10:00:00" -> "10h" */
export function formatarHora(hora: string) {
  const [h, m] = hora.split(":");
  return m === "00" ? `${Number(h)}h` : `${Number(h)}h${m}`;
}

/** Data de hoje (YYYY-MM-DD) no fuso da operação. */
export function hojeNoFuso(fuso: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: fuso }).format(new Date());
}

export function somarDias(data: string, dias: number) {
  const [ano, mes, dia] = data.split("-").map(Number);
  const d = new Date(Date.UTC(ano, mes - 1, dia + dias));
  return d.toISOString().slice(0, 10);
}

/** Domingo da semana que contém a data (semana de domingo a sábado). */
export function inicioDaSemana(data: string) {
  const [ano, mes, dia] = data.split("-").map(Number);
  const diaDaSemana = new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay(); // 0 = domingo
  return somarDias(data, -diaDaSemana);
}

/** "2026-11-29" -> { semana: "dom", dia: "29/11" } */
export function partesDoDia(data: string) {
  const [ano, mes, dia] = data.split("-").map(Number);
  const semana = new Date(Date.UTC(ano, mes - 1, dia))
    .toLocaleDateString("pt-BR", { weekday: "short", timeZone: "UTC" })
    .replace(".", "");
  return { semana, dia: `${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}` };
}

/** "2026-11-29","2026-12-05" -> "29 nov – 05 dez 2026" */
export function rotuloSemana(inicio: string, fim: string) {
  const fmt = (d: string) => {
    const [ano, mes, dia] = d.split("-").map(Number);
    const m = new Date(Date.UTC(ano, mes - 1, dia)).toLocaleDateString("pt-BR", { month: "short", timeZone: "UTC" }).replace(".", "");
    return `${String(dia).padStart(2, "0")} ${m}`;
  };
  return `${fmt(inicio)} – ${fmt(fim)} ${fim.slice(0, 4)}`;
}
