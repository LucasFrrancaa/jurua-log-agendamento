"use client";

import { useState, useTransition } from "react";
import { EnvioNotas } from "@/components/EnvioNotas";
import { Modal } from "@/components/Modal";
import { MAX_ANEXOS, formatarTamanho, type AnexoEnviado } from "@/lib/anexos";
import { adicionarAnexos, linkDownload, removerAnexo } from "@/lib/acoes-anexos";
import type { Anexo } from "@/lib/tipos";

type Props = {
  agendamentoId: string;
  empresaId: string;
  anexos: Anexo[];
  /** Cliente: até o prazo e com o agendamento ativo. Admin: sempre. */
  podeAlterar: boolean;
};

/** Lista de notas fiscais do agendamento: baixar e, se permitido, adicionar/remover. */
export function NotasFiscais({ agendamentoId, empresaId, anexos, podeAlterar }: Props) {
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const [adicionando, setAdicionando] = useState(false);
  const [enviados, setEnviados] = useState<AnexoEnviado[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [chaveEnvio, setChaveEnvio] = useState(0);
  const ordenados = [...anexos].sort((a, b) => a.nome_original.localeCompare(b.nome_original, "pt-BR"));

  function baixar(id: string) {
    setErro(null);
    iniciar(async () => {
      const r = await linkDownload(id);
      if (r.url) window.location.assign(r.url); // o link força o download
      else setErro(r.erro ?? "Não foi possível baixar.");
    });
  }

  // Confirmação na própria linha (sem window.confirm, que falha no celular dentro de janelas).
  const [confirmando, setConfirmando] = useState<string | null>(null);

  function remover(a: Anexo) {
    setErro(null);
    setConfirmando(null);
    iniciar(async () => {
      const r = await removerAnexo(a.id);
      if (r.erro) setErro(r.erro);
    });
  }

  function salvarNovos() {
    setErro(null);
    iniciar(async () => {
      const r = await adicionarAnexos(agendamentoId, enviados);
      if (r.erro) return setErro(r.erro);
      setAdicionando(false);
      setEnviados([]);
      setChaveEnvio((k) => k + 1);
    });
  }

  return (
    <div className="space-y-2">
      {ordenados.length === 0 ? (
        <p className="text-sm text-steel">Nenhuma nota fiscal anexada.</p>
      ) : (
        <ul className="divide-y divide-hairline-soft rounded-xl border border-hairline">
          {ordenados.map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className={`flex h-6 w-9 shrink-0 items-center justify-center rounded text-[10px] font-bold uppercase ${a.tipo === "xml" ? "bg-accent-blue/10 text-accent-blue" : "bg-cancelado-bg text-cancelado"}`}>
                {a.tipo}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-ink">{a.nome_original}</p>
                <p className="text-xs text-steel">{formatarTamanho(a.tamanho_bytes)}</p>
              </div>
              {confirmando === a.id ? (
                <span className="flex shrink-0 items-center gap-2 text-xs">
                  <span className="text-slate">Remover?</span>
                  <button type="button" onClick={() => remover(a)} disabled={pendente} className="font-semibold text-erro hover:underline">Sim</button>
                  <button type="button" onClick={() => setConfirmando(null)} className="text-steel hover:underline">Não</button>
                </span>
              ) : (
                <>
                  <button type="button" onClick={() => baixar(a.id)} disabled={pendente} className="link shrink-0 text-sm disabled:opacity-50">
                    Baixar
                  </button>
                  {podeAlterar && (
                    <button
                      type="button"
                      onClick={() => setConfirmando(a.id)}
                      disabled={pendente || anexos.length <= 1}
                      title={anexos.length <= 1 ? "Para trocar o único documento, adicione o novo antes de remover este" : undefined}
                      aria-label={`Remover ${a.nome_original}`}
                      className="shrink-0 rounded-full px-2 text-lg leading-none text-stone hover:bg-surface-soft hover:text-erro disabled:opacity-30"
                    >
                      ×
                    </button>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {podeAlterar && anexos.length < MAX_ANEXOS && (
        adicionando ? (
          <div className="space-y-2 rounded-xl bg-surface-soft p-3">
            <EnvioNotas key={chaveEnvio} empresaId={empresaId} vagas={MAX_ANEXOS - anexos.length} aoMudar={setEnviados} aoMudarEnviando={setEnviando} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAdicionando(false)} disabled={pendente} className="botao-secundario h-9 px-4">Cancelar</button>
              <button type="button" onClick={salvarNovos} disabled={pendente || enviando || enviados.length === 0} className="botao h-9 px-4">
                {pendente ? "Salvando…" : `Anexar ${enviados.length || ""} ao agendamento`}
              </button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setAdicionando(true)} className="link text-sm">+ Adicionar notas fiscais</button>
        )
      )}

      {erro && <p role="alert" className="rounded-lg bg-erro-bg px-3 py-2 text-sm text-erro">{erro}</p>}
    </div>
  );
}

/** Versão compacta (só baixar): um link por nota. Usada na janela do dia (agenda mensal). */
export function LinksNotasFiscais({ anexos }: { anexos: Anexo[] }) {
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  if (anexos.length === 0) return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5">
      {anexos.map((a) => (
        <button
          key={a.id}
          type="button"
          disabled={pendente}
          title={`Baixar ${a.nome_original}`}
          onClick={() =>
            iniciar(async () => {
              setErro(null);
              const r = await linkDownload(a.id);
              if (r.url) window.location.assign(r.url);
              else setErro(r.erro ?? "Não foi possível baixar.");
            })
          }
          className="inline-flex max-w-48 items-center gap-1 rounded-full border border-hairline bg-canvas px-2 py-0.5 text-[11px] text-slate hover:border-brand-dark hover:text-brand-dark disabled:opacity-50"
        >
          <span className="font-bold uppercase">{a.tipo}</span>
          <span className="truncate">{a.nome_original}</span>
        </button>
      ))}
      {erro && <span className="text-[11px] text-erro">{erro}</span>}
    </div>
  );
}

/** Botão "Notas fiscais (n)" que abre a lista numa janela (usado na lista do cliente). */
export function BotaoNotasFiscais(props: Props & { codigo: number }) {
  const [aberto, setAberto] = useState(false);
  const n = props.anexos.length;
  // Sem notas e sem poder anexar (cancelado/fora do prazo): não há o que mostrar.
  if (n === 0 && !props.podeAlterar) return null;
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} className="inline-flex items-center gap-1 text-xs font-medium text-brand-dark hover:underline">
        <svg aria-hidden viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 12.5 12.6 21a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4L15.6 8.4" />
        </svg>
        {n === 0 ? "Anexar notas fiscais" : n === 1 ? "1 nota fiscal" : `${n} notas fiscais`}
      </button>
      <Modal aberto={aberto} aoFechar={() => setAberto(false)} sobrelinha={`Agendamento #${props.codigo}`} titulo="Notas fiscais">
        <NotasFiscais {...props} />
        {!props.podeAlterar && (
          <p className="text-xs text-steel">O prazo para alterar documentos terminou. Para mudanças, contate a operação.</p>
        )}
      </Modal>
    </>
  );
}
