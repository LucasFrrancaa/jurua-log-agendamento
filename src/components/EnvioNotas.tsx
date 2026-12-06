"use client";

import { useEffect, useId, useRef, useState } from "react";
import { clienteNavegador } from "@/lib/supabase/navegador";
import {
  BUCKET_NOTAS,
  MAX_BYTES,
  contentTypeDe,
  formatarTamanho,
  tipoDoArquivo,
  type AnexoEnviado,
  type TipoAnexo,
} from "@/lib/anexos";

type Item = {
  id: string;
  nome: string;
  tamanho: number;
  tipo: TipoAnexo | null;
  status: "enviando" | "enviado" | "erro";
  caminho?: string;
  erro?: string;
};

type Props = {
  /** Pasta da empresa no Storage (sem empresa, o envio fica desabilitado). */
  empresaId: string | null;
  /** Quantos arquivos ainda cabem (10 menos os já vinculados). */
  vagas: number;
  /** Lista dos arquivos já enviados com sucesso (prontos para vincular). */
  aoMudar: (enviados: AnexoEnviado[]) => void;
  /** Avisa se ainda há arquivo subindo (o formulário espera terminar). */
  aoMudarEnviando?: (enviando: boolean) => void;
};

/**
 * Envio de notas fiscais (PDF/XML) direto do navegador para o Storage, na
 * pasta da empresa. Cada arquivo mostra seu status. Remover um arquivo antes
 * de confirmar também o apaga do Storage.
 */
export function EnvioNotas({ empresaId, vagas, aoMudar, aoMudarEnviando }: Props) {
  const idCampo = useId();
  const entrada = useRef<HTMLInputElement>(null);
  const [itens, setItens] = useState<Item[]>([]);
  const [arrastando, setArrastando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  // Comunica ao formulário os enviados e se ainda há envio em andamento.
  useEffect(() => {
    aoMudar(itens.filter((i) => i.status === "enviado" && i.caminho).map((i) => ({ caminho: i.caminho!, nome: i.nome })));
    aoMudarEnviando?.(itens.some((i) => i.status === "enviando"));
  }, [itens, aoMudar, aoMudarEnviando]);

  const atualizar = (id: string, dados: Partial<Item>) => setItens((lista) => lista.map((i) => (i.id === id ? { ...i, ...dados } : i)));

  async function adicionar(arquivos: FileList | File[]) {
    setAviso(null);
    if (!empresaId) return;
    const validos = itens.filter((i) => i.status !== "erro").length;
    const lista = Array.from(arquivos);
    if (validos + lista.length > vagas) {
      setAviso(`Limite de ${vagas} documento${vagas === 1 ? "" : "s"} neste agendamento.`);
      lista.splice(Math.max(vagas - validos, 0));
    }
    const supabase = clienteNavegador();

    for (const arquivo of lista) {
      const id = crypto.randomUUID();
      const tipo = tipoDoArquivo(arquivo.name);
      const erro = !tipo ? "Só PDF ou XML." : arquivo.size > MAX_BYTES ? "Maior que 10 MB." : arquivo.size === 0 ? "Arquivo vazio." : undefined;
      setItens((l) => [...l, { id, nome: arquivo.name, tamanho: arquivo.size, tipo, status: erro ? "erro" : "enviando", erro }]);
      if (erro || !tipo) continue;

      const caminho = `${empresaId}/${crypto.randomUUID()}.${tipo}`;
      const { error } = await supabase.storage.from(BUCKET_NOTAS).upload(caminho, arquivo, { contentType: contentTypeDe(tipo), upsert: false });
      atualizar(id, error ? { status: "erro", erro: "Falha no envio. Tente de novo." } : { status: "enviado", caminho });
    }
  }

  async function remover(item: Item) {
    setItens((l) => l.filter((i) => i.id !== item.id));
    // Arquivo ainda não vinculado: pode (e deve) ser apagado do Storage.
    if (item.caminho) await clienteNavegador().storage.from(BUCKET_NOTAS).remove([item.caminho]);
  }

  const desabilitado = !empresaId || vagas <= 0;

  return (
    <div className="space-y-3">
      <label
        htmlFor={idCampo}
        onDragOver={(e) => {
          e.preventDefault();
          if (!desabilitado) setArrastando(true);
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastando(false);
          if (!desabilitado) adicionar(e.dataTransfer.files);
        }}
        className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors
          ${desabilitado ? "cursor-not-allowed border-hairline bg-surface-soft text-muted" : arrastando ? "border-brand-dark bg-brand-feature" : "border-hairline-strong bg-surface hover:border-brand-dark hover:bg-brand-feature/50"}`}
      >
        <svg aria-hidden viewBox="0 0 24 24" className="size-6 text-steel" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
        </svg>
        <span className="text-sm font-medium text-ink">
          {!empresaId ? "Escolha a empresa antes de anexar" : vagas <= 0 ? "Limite de documentos atingido" : "Arraste os arquivos ou clique para escolher"}
        </span>
        <span className="text-xs text-steel">PDF ou XML · até 10 MB cada · até {Math.max(vagas, 0)} arquivo{vagas === 1 ? "" : "s"}</span>
        <input
          ref={entrada}
          id={idCampo}
          type="file"
          multiple
          accept=".pdf,.xml,application/pdf,application/xml,text/xml"
          disabled={desabilitado}
          className="sr-only"
          onChange={(e) => {
            if (e.target.files?.length) adicionar(e.target.files);
            e.target.value = ""; // permite escolher o mesmo arquivo de novo
          }}
        />
      </label>

      {aviso && <p className="text-xs text-aviso">{aviso}</p>}

      {itens.length > 0 && (
        <ul className="divide-y divide-hairline-soft rounded-xl border border-hairline">
          {itens.map((i) => (
            <li key={i.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className={`flex h-6 w-9 shrink-0 items-center justify-center rounded text-[10px] font-bold uppercase ${i.tipo === "xml" ? "bg-accent-blue/10 text-accent-blue" : "bg-cancelado-bg text-cancelado"}`}>
                {i.tipo ?? "?"}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-ink">{i.nome}</p>
                <p className="text-xs text-steel">{formatarTamanho(i.tamanho)}</p>
              </div>
              <span className={`shrink-0 text-xs font-medium ${i.status === "enviado" ? "text-brand-dark" : i.status === "erro" ? "text-erro" : "text-steel"}`}>
                {i.status === "enviando" ? "Enviando…" : i.status === "enviado" ? "✓ Enviado" : i.erro}
              </span>
              <button
                type="button"
                onClick={() => remover(i)}
                disabled={i.status === "enviando"}
                aria-label={`Remover ${i.nome}`}
                className="shrink-0 rounded-full px-2 text-lg leading-none text-stone hover:bg-surface-soft hover:text-ink disabled:opacity-30"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
