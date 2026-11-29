"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { criarAgendamento } from "../actions";
import { formatarData, formatarHora } from "@/lib/formatos";
import type { Disponibilidade } from "@/lib/tipos";

type Props = {
  data: string;
  minimo: string;
  maximo: string;
  horarios: Disponibilidade[];
  empresas: { id: string; nome: string }[] | null; // só para admin
};

export function NovoAgendamentoForm({ data, minimo, maximo, horarios, empresas }: Props) {
  const router = useRouter();
  const [estado, acao, enviando] = useActionState(criarAgendamento, {});
  const [hora, setHora] = useState<string | null>(null);

  function trocarData(nova: string) {
    if (!nova) return;
    setHora(null);
    router.replace(`/agendamentos/novo?data=${nova}`);
  }

  return (
    <form action={acao} className="space-y-5">
      <input type="hidden" name="data" value={data} />

      <section className="cartao space-y-5 p-6">
        <h2 className="flex items-center gap-2 text-lg font-medium"><span className="flex size-6 items-center justify-center rounded-full bg-teal-deep text-xs font-semibold text-brand">1</span>Data e horário</h2>
        <div className="max-w-xs">
          <label htmlFor="data-sel" className="rotulo">Data da entrega</label>
          <input
            id="data-sel"
            type="date"
            className="campo"
            value={data}
            min={minimo}
            max={maximo}
            onChange={(e) => trocarData(e.target.value)}
          />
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
            <select id="empresa_id" name="empresa_id" required className="campo" defaultValue="">
              <option value="" disabled>Selecione…</option>
              {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
            </select>
          </div>
        )}

        <div>
          <label htmlFor="identificacao_carga" className="rotulo">Identificação da carga *</label>
          <input id="identificacao_carga" name="identificacao_carga" required maxLength={200} className="campo" placeholder="Ex.: NF 12345, pedido, referência" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="tipo_veiculo" className="rotulo">Tipo de veículo</label>
            <select id="tipo_veiculo" name="tipo_veiculo" className="campo" defaultValue="">
              <option value="">—</option>
              <option>Carreta</option>
              <option>Truck</option>
              <option>Toco</option>
              <option>VUC</option>
              <option>Van / utilitário</option>
            </select>
          </div>
          <div>
            <label htmlFor="placa" className="rotulo">Placa</label>
            <input id="placa" name="placa" maxLength={8} className="campo font-mono uppercase" placeholder="ABC1D23" />
          </div>
        </div>
        <div>
          <label htmlFor="observacoes" className="rotulo">Observações</label>
          <textarea id="observacoes" name="observacoes" rows={3} maxLength={1000} className="campo" />
        </div>
      </section>

      {estado.erro && (
        <p role="alert" className="rounded-lg bg-erro-bg px-4 py-3 text-sm text-erro">{estado.erro}</p>
      )}

      <div className="flex justify-end">
        <button type="submit" disabled={enviando || !hora} className="botao h-11 px-7">
          {enviando ? "Agendando…" : "Confirmar agendamento"}
        </button>
      </div>
    </form>
  );
}
