import { exigirAdmin } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { SITUACOES, formatarData, formatarHora, hojeNoFuso } from "@/lib/formatos";
import { SituacaoBadge } from "@/components/SituacaoBadge";
import { BotaoCancelar } from "@/components/BotaoCancelar";
import type { Agendamento, Disponibilidade, Situacao } from "@/lib/tipos";
import { SituacaoSelect } from "./SituacaoSelect";

const ehData = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export default async function AgendaAdmin({ searchParams }: PageProps<"/admin">) {
  await exigirAdmin();
  const supabase = await createClient();
  const filtros = await searchParams;

  const { data: parametros } = await supabase.from("parametros").select("fuso_horario").single();
  const hoje = hojeNoFuso(parametros?.fuso_horario ?? "America/Sao_Paulo");

  const data = ehData(filtros.data) ? filtros.data : hoje;
  const empresa = typeof filtros.empresa === "string" ? filtros.empresa : "";
  const situacao = typeof filtros.situacao === "string" && filtros.situacao in SITUACOES ? (filtros.situacao as Situacao) : "";

  let consulta = supabase
    .from("agendamentos")
    .select("*, empresa:empresas(nome)")
    .eq("data", data)
    .order("hora")
    .order("criado_em");
  if (empresa) consulta = consulta.eq("empresa_id", empresa);
  if (situacao) consulta = consulta.eq("situacao", situacao);

  const [{ data: agendamentos, error }, { data: ocupacao }, { data: empresas }] = await Promise.all([
    consulta.returns<Agendamento[]>(),
    supabase.rpc("disponibilidade", { p_data: data }),
    supabase.from("empresas").select("id, nome").order("nome"),
  ]);

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-semibold">Agenda · {formatarData(data)}</h1>

      {/* Filtros (RF-07) — formulário GET: funciona sem JavaScript */}
      <form className="cartao flex flex-wrap items-end gap-3 p-4">
        <div>
          <label htmlFor="f-data" className="rotulo">Data</label>
          <input id="f-data" type="date" name="data" defaultValue={data} className="campo" />
        </div>
        <div className="min-w-48 flex-1">
          <label htmlFor="f-empresa" className="rotulo">Cliente</label>
          <select id="f-empresa" name="empresa" defaultValue={empresa} className="campo">
            <option value="">Todos</option>
            {empresas?.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="f-situacao" className="rotulo">Situação</label>
          <select id="f-situacao" name="situacao" defaultValue={situacao} className="campo">
            <option value="">Todas</option>
            {Object.entries(SITUACOES).map(([valor, s]) => <option key={valor} value={valor}>{s.rotulo}</option>)}
          </select>
        </div>
        <button className="botao">Filtrar</button>
      </form>

      {/* Ocupação por horário */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(ocupacao as Disponibilidade[] | null)?.map((h) => (
          <div key={h.hora} className="cartao px-4 py-3">
            <p className="text-sm text-zinc-500">{formatarHora(h.hora)}</p>
            <p className="text-2xl font-semibold">
              {h.ocupadas}<span className="text-base font-normal text-zinc-400">/{h.capacidade}</span>
            </p>
            <div className="mt-2 h-1.5 rounded-full bg-zinc-100">
              <div
                className={`h-1.5 rounded-full ${h.ocupadas >= h.capacidade ? "bg-rose-500" : "bg-marca"}`}
                style={{ width: `${h.capacidade ? Math.min(100, (h.ocupadas / h.capacidade) * 100) : 0}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {error && <p className="text-sm text-rose-700">Erro ao carregar: {error.message}</p>}

      <div className="cartao overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500">
            <tr>
              <th className="px-4 py-2">Horário</th>
              <th className="px-4 py-2">#</th>
              <th className="px-4 py-2">Cliente</th>
              <th className="px-4 py-2">Carga</th>
              <th className="px-4 py-2">Veículo</th>
              <th className="px-4 py-2">Situação</th>
              <th className="px-4 py-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {agendamentos?.length === 0 && (
              <tr><td colSpan={7} className="px-4 py-10 text-center text-zinc-500">Nenhum agendamento para os filtros selecionados.</td></tr>
            )}
            {agendamentos?.map((a) => (
              <tr key={a.id} className={a.situacao === "cancelado" ? "text-zinc-400" : ""}>
                <td className="px-4 py-2 font-semibold">{formatarHora(a.hora)}</td>
                <td className="px-4 py-2 text-zinc-500">{a.codigo}</td>
                <td className="px-4 py-2">{a.empresa?.nome}</td>
                <td className="px-4 py-2">
                  {a.identificacao_carga}
                  {a.motivo_cancelamento && <p className="text-xs">Motivo: {a.motivo_cancelamento}</p>}
                </td>
                <td className="px-4 py-2">{[a.tipo_veiculo, a.placa].filter(Boolean).join(" · ") || "—"}</td>
                <td className="px-4 py-2">
                  {a.situacao === "cancelado" ? <SituacaoBadge situacao={a.situacao} /> : <SituacaoSelect key={a.situacao} id={a.id} situacao={a.situacao} />}
                </td>
                <td className="px-4 py-2 text-right">
                  {(a.situacao === "agendado" || a.situacao === "confirmado") && <BotaoCancelar id={a.id} pedirMotivo />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
