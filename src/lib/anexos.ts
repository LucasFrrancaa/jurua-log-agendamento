/** Regras dos anexos (notas fiscais) — as mesmas conferidas no banco e no bucket (migração 0007). */

export const BUCKET_NOTAS = "notas-fiscais";
export const MAX_ANEXOS = 10;
export const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

export type TipoAnexo = "pdf" | "xml";

/** "NF 123.PDF" -> "pdf"; outros formatos -> null */
export function tipoDoArquivo(nome: string): TipoAnexo | null {
  const ext = nome.toLowerCase().split(".").pop();
  return ext === "pdf" || ext === "xml" ? ext : null;
}

/** Tipo enviado ao Storage (o bucket só aceita estes). */
export function contentTypeDe(tipo: TipoAnexo) {
  return tipo === "pdf" ? "application/pdf" : "text/xml";
}

/** 1536 -> "1,5 KB" */
export function formatarTamanho(bytes: number | null | undefined) {
  if (bytes === null || bytes === undefined) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

/** Arquivo já enviado ao Storage, pronto para ser vinculado ao agendamento. */
export type AnexoEnviado = { caminho: string; nome: string };
