"use client";

import { startTransition, useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { criarAgendamento } from "../actions";
import { TEMPERATURAS, TIPOS_VEICULO, formatarData, formatarHora } from "@/lib/formatos";
import { SeletorData } from "@/components/SeletorData";
import { EnvioNotas } from "@/components/EnvioNotas";
import { MAX_ANEXOS, type AnexoEnviado } from "@/lib/anexos";
import type { Disponibilidade } from "@/lib/tipos";

type Props = {
  data: string;
  minimo: string;
  maximo: string;
  horarios: Disponibilidade[];
  empresas: { id: string; nome: string }[] | null; // só para admin
  /** Empresa do cliente logado (pasta dos anexos). Admin: null (escolhe no formulário). */
  empresaCliente: string | null;
};

export function NovoAgendamentoForm({ data, minimo, maximo, horarios, empresas, empresaCliente }: Props) {
  const router = useRouter();
  const [estado, acao, enviando] = useActionState(criarAgendamento, {});
  const [hora, setHora] = useState<string | null>(null);
  const [empresaAdmin, setEmpresaAdmin] = useState("");
  const [anexos, setAnexos] = useState<AnexoEnviado[]>([]);
  const [enviandoNotas, setEnviandoNotas] = useState(false);
  const empresaDosAnexos = empresas ? empresaAdmin || null : empresaCliente;

  function trocarData(nova: string) {
    if (!nova) return;
    setHora(null);
    router.replace(`/agendamentos/novo?data=${nova}`);
  }

  return (
    <form
      // Envio manual (em vez de action={acao}): o React não limpa os campos
      // quando o banco recusa (ex.: horário lotou), e o cliente não perde o que digitou.
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => acao(fd));
      }}
      className="space-y-5"
    >
      <input type="hidden" name="data" value={data} />
      <input type="hidden" name="anexos" value={JSON.stringify(anexos)} />

      <section className="cartao space-y-5 p-6">
        <h2 className="flex items-center gap-2 text-lg font-medium"><span className="flex size-6 items-center justify-center rounded-full bg-teal-deep text-xs font-semibold text-brand">1</span>Data e horário</h2>
        <div className="max-w-xs">
          <label htmlFor="data-sel" className="rotulo">Data da entrega</label>
          <SeletorData id="data-sel" valor={data} hoje={minimo} minimo={minimo} maximo={maximo} aoMudar={trocarData} />
          <p className="mt-1 text-xs text-steel">{formatarData(data)}</p>
        </div>

        <fieldset>
          <legend className="rotulo">Horário</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {horarios.map((h) => {
              const livres = Math.max(h.capacidade - h.ocupadas, 0);
              const selecionado = hora === h.hora;
              return (
                <label
                  key={h.hora}
                  className={`flex cursor-pointer flex-col items-center rounded-xl border px-3 py-3 text-center transition
                    ${!h.disponivel ? "cursor-not-allowed border-hairline bg-surface text-stone" : ""}
                    ${h.disponivel && !selecionado ? "border-hairline-strong bg-canvas hover:border-brand-dark hover:bg-brand-feature" : ""}
                    ${selecionado ? "border-brand-dark bg-brand-feature text-ink ring-1 ring-brand-dark" : ""}`}
                >
                  <input
                    type="radio"
                    name="hora"
                    value={h.hora}
                    className="sr-only"
                    disabled={!h.disponivel}
                    checked={selecionado}
                    onChange={() => setHora(h.hora)}
                    required
                  />
                  <span className="text-lg font-semibold">{formatarHora(h.hora)}</span>
                  <span className="text-xs">
                    {h.disponivel
                      ? `${livres} de ${h.capacidade} vaga${h.capacidade > 1 ? "s" : ""}`
                      : livres === 0 ? "Lotado" : "Indisponível"}
                  </span>
                </label>
              );
            })}
          </div>
          {horarios.length > 0 && horarios.every((h) => !h.disponivel) && (
            <p className="mt-2 text-sm text-aviso">Nenhum horário disponível nesta data. Escolha outra data.</p>
          )}
        </fieldset>
      </section>

      <section className="cartao space-y-5 p-6">
        <h2 className="flex items-center gap-2 text-lg font-medium"><span className="flex size-6 items-center justify-center rounded-full bg-teal-deep text-xs font-semibold text-brand">2</span>Dados da entrega</h2>

        {empresas && (
          <div>
            <label htmlFor="empresa_id" className="rotulo">Empresa (agendar em nome de)</label>
            <select id="empresa_id" name="empresa_id" required className="campo" value={empresaAdmin} onChange={(e) => setEmpresaAdmin(e.target.value)}>
              <option value="" disabled>Selecione…</option>
              {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
            </select>
          </div>
        )}

        <div>
          <label htmlFor="identificacao_carga" className="rotulo">Identificação da carga *</label>
          <input id="identificacao_carga" name="identificacao_carga" required maxLength={200} className="campo" placeholder="Ex.: NF 12345, pedido, referência" />
        </div>
        <div>
          <label htmlFor="transportadora" className="rotulo">Transportadora *</label>
          <input id="transportadora" name="transportadora" required maxLength={150} autoComplete="organization" className="campo" placeholder="Nome da transportadora responsável" />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="tipo_veiculo" className="rotulo">Tipo de veículo *</label>
            <select id="tipo_veiculo" name="tipo_veiculo" required className="campo" defaultValue="">
              <option value="" disabled>Selecione…</option>
              {TIPOS_VEICULO.map((t) => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="peso_toneladas" className="rotulo">Peso estimado *</label>
            <div className="relative">
              <input
                id="peso_toneladas"
                name="peso_toneladas"
                required
                inputMode="decimal"
                pattern="\d{1,3}([.,]\d{1,2})?"
                title="Em toneladas, com até 2 casas decimais. Ex.: 12,5"
                className="campo pr-14"
                placeholder="Ex.: 12,5"
              />
              <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm text-steel">ton</span>
            </div>
          </div>
          <div>
            <label htmlFor="temperatura" className="rotulo">Temperatura *</label>
            <select id="temperatura" name="temperatura" required className="campo" defaultValue="">
              <option value="" disabled>Selecione…</option>
              {Object.entries(TEMPERATURAS).map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="observacoes" className="rotulo">Observações</label>
          <textarea id="observacoes" name="observacoes" rows={3} maxLength={1000} className="campo" />
        </div>
      </section>

      <section className="cartao space-y-4 p-6">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-medium">
            <span className="flex size-6 items-center justify-center rounded-full bg-teal-deep text-xs font-semibold text-brand">3</span>
            Notas fiscais
            <span className="text-sm font-normal text-steel">(opcional)</span>
          </h2>
          <p className="mt-1 text-sm text-steel">Anexe os arquivos XML e/ou PDF das notas desta entrega.</p>
        </div>
        {/* key: se o admin trocar a empresa, recomeça (os arquivos vão para a pasta da empresa) */}
        <EnvioNotas key={empresaDosAnexos ?? "sem-empresa"} empresaId={empresaDosAnexos} vagas={MAX_ANEXOS} aoMudar={setAnexos} aoMudarEnviando={setEnviandoNotas} />
      </section>

      {estado.erro && (
        <p role="alert" className="rounded-lg bg-erro-bg px-4 py-3 text-sm text-erro">{estado.erro}</p>
      )}

      <div className="flex items-center justify-end gap-3">
        {enviandoNotas && <span className="text-sm text-steel">Aguardando o envio das notas…</span>}
        <button type="submit" disabled={enviando || !hora || enviandoNotas} className="botao h-11 px-7">
          {enviando ? "Agendando…" : "Confirmar agendamento"}
        </button>
      </div>
    </form>
  );
}
