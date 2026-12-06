import type { Situacao, Temperatura } from "@/lib/tipos";

/** Tipos de veículo aceitos (a mesma lista é validada no banco — migração 0006). */
export const TIPOS_VEICULO = ["Caminhão", "Container", "Carreta"] as const;

/** Temperaturas da carga (enum temperatura_carga no banco). */
export const TEMPERATURAS: Record<Temperatura, string> = {
  seco: "Seco",
  resfriado: "Resfriado",
  congelado: "Congelado",
  resfriado_congelado: "Resfriado/Congelado",
};

/** 12.5 -> "12,5 t" */
export function formatarPeso(t: number | string | null | undefined) {
  if (t === null || t === undefined || t === "") return null;
  return `${Number(t).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} t`;
}

/** Resumo da entrega para listas: "Carreta · 12,5 t · Resfriado" (só o que existir). */
export function resumoEntrega(a: { tipo_veiculo?: string | null; peso_toneladas?: number | null; temperatura?: Temperatura | null }) {
  return [a.tipo_veiculo, formatarPeso(a.peso_toneladas), a.temperatura ? TEMPERATURAS[a.temperatura] : null].filter(Boolean).join(" · ");
}

/** Rótulo e cores (selo) de cada situação — paleta de acentos do guia de design. */
export const SITUACOES: Record<Situacao, { rotulo: string; classe: string }> = {
  agendado: { rotulo: "Agendado", classe: "bg-accent-blue/10 text-accent-blue ring-accent-blue/25" },
  confirmado: { rotulo: "Confirmado", classe: "bg-accent-purple/10 text-accent-purple ring-accent-purple/25" },
  em_atendimento: { rotulo: "Em atendimento", classe: "bg-aviso-bg text-aviso ring-aviso/30" },
  concluido: { rotulo: "Concluído", classe: "bg-brand-soft text-brand-dark ring-brand-dark/20" },
  nao_realizado: { rotulo: "Não realizado", classe: "bg-erro-bg text-erro ring-accent-orange/30" },
  cancelado: { rotulo: "Cancelado", classe: "bg-surface-soft text-stone ring-hairline" },
};

/** Mesma regra do banco (ocupa_vaga): cancelado e não realizado liberam a vaga. */
export const ocupaVaga = (s: Situacao) => s !== "cancelado" && s !== "nao_realizado";

/** "2026-12-03" -> "qui, 03/12/2026" */
export function formatarData(data: string) {
  const [ano, mes, dia] = data.split("-").map(Number);
  const d = new Date(ano, mes - 1, dia);
  const semana = d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");
  return `${semana}, ${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}/${ano}`;
}

/** "2026-12-04" -> "04/12/2026" (padrão brasileiro) */
export function formatarDataCurta(data: string) {
  const [ano, mes, dia] = data.split("-");
  return `${dia}/${mes}/${ano}`;
}

/** "2026-12-04" -> "sexta-feira, 4 de dezembro de 2026" (para leitores de tela) */
export function formatarDataExtenso(data: string) {
  const [ano, mes, dia] = data.split("-").map(Number);
  return new Date(Date.UTC(ano, mes - 1, dia)).toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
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

// ─── Mês ("YYYY-MM") ─────────────────────────────────────────────────────────

export const ehData = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
export const ehMes = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

/** "2026-12" + 1 -> "2027-01" */
export function somarMeses(mes: string, n: number) {
  const [ano, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(ano, m - 1 + n, 1)).toISOString().slice(0, 7);
}

/** Último dia do mês: "2026-02" -> "2026-02-28" */
export function fimDoMes(mes: string) {
  return somarDias(`${somarMeses(mes, 1)}-01`, -1);
}

/**
 * Dias exibidos no calendário do mês: do domingo da 1ª semana ao sábado da
 * última (35 ou 42 dias). Os dias fora do mês completam as semanas.
 */
export function gradeDoMes(mes: string) {
  const inicio = inicioDaSemana(`${mes}-01`);
  const fim = somarDias(inicioDaSemana(fimDoMes(mes)), 6);
  const dias: string[] = [];
  for (let d = inicio; d <= fim; d = somarDias(d, 1)) dias.push(d);
  return dias;
}

/** "2026-12" -> "Dezembro de 2026" */
export function rotuloMes(mes: string) {
  const [ano, m] = mes.split("-").map(Number);
  const nome = new Date(Date.UTC(ano, m - 1, 1)).toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" });
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} de ${ano}`;
}
