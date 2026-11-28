import Link from "next/link";
import { exigirSessao } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { formatarData, formatarHora, hojeNoFuso } from "@/lib/formatos";
import { SituacaoBadge } from "@/components/SituacaoBadge";
import { BotaoCancelar } from "@/components/BotaoCancelar";
import type { Agendamento } from "@/lib/tipos";

type Linha = Agendamento & { prazo_cliente: string; dentro_do_prazo: boolean };

export default async function MeusAgendamentos({ searchParams }: PageProps<"/agendamentos">) {
  await exigirSessao();
  const { criado, ver } = await searchParams;
  const supabase = await createClient();

  const { data: parametros } = await supabase.from("parametros").select("fuso_horario").single();
  const fuso = parametros?.fuso_horario ?? "America/Sao_Paulo";
  const hoje = hojeNoFuso(fuso);
  const historico = ver === "anteriores";

  // A RLS garante que só voltam agendamentos da empresa do usuário (RF-04).
  let consulta = supabase.from("agendamentos").select("*, prazo_cliente, dentro_do_prazo");
  consulta = historico
    ? consulta.lt("data", hoje).order("data", { ascending: false })
    : consulta.gte("data", hoje).order("data");
  const { data, error } = await consulta.order("hora").limit(200).returns<Linha[]>();

  const formatarPrazo = (iso: string) =>
    new Date(iso).toLocaleString("pt-BR", { timeZone: fuso, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Meus agendamentos</h1>
          <div className="mt-2 flex gap-1 text-sm">
            <Link href="/agendamentos" className={`rounded-md px-2.5 py-1 ${!historico ? "bg-zinc-200 font-medium" : "text-zinc-600 hover:bg-zinc-100"}`}>Próximos</Link>
            <Link href="/agendamentos?ver=anteriores" className={`rounded-md px-2.5 py-1 ${historico ? "bg-zinc-200 font-medium" : "text-zinc-600 hover:bg-zinc-100"}`}>Anteriores</Link>
          </div>
        </div>
        <Link href="/agendamentos/novo" className="botao">+ Novo agendamento</Link>
      </div>

      {criado && (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
          Agendamento <strong>#{criado}</strong> criado com sucesso.
        </p>
      )}
      {error && <p className="text-sm text-rose-700">Não foi possível carregar os agendamentos: {error.message}</p>}

      {data && data.length === 0 && (
        <div className="cartao px-6 py-12 text-center text-sm text-zinc-500">
          {historico ? "Nenhum agendamento anterior." : "Você não tem agendamentos futuros."}
        </div>
      )}

      <ul className="grid gap-3">
        {data?.map((a) => {
          const ativo = a.situacao === "agendado" || a.situacao === "confirmado";
          const dentroDoPrazo = a.dentro_do_prazo;
          return (
            <li key={a.id} className="cartao flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
              <div className="w-36">
                <p className="font-semibold">{formatarData(a.data)}</p>
                <p className="text-sm text-zinc-500">{formatarHora(a.hora)} · #{a.codigo}</p>
              </div>
              <div className="min-w-0 flex-1 text-sm">
                <p className="truncate font-medium">{a.identificacao_carga}</p>
                <p className="truncate text-zinc-500">{[a.tipo_veiculo, a.placa].filter(Boolean).join(" · ") || "—"}</p>
              </div>
              <SituacaoBadge situacao={a.situacao} />
              <div className="w-44 text-right text-xs text-zinc-500">
                {ativo && dentroDoPrazo && (
                  <>
                    <BotaoCancelar id={a.id} pedirMotivo={false} />
                    <p>até {formatarPrazo(a.prazo_cliente)}</p>
                  </>
                )}
                {ativo && !dentroDoPrazo && <p>Prazo de cancelamento encerrado. Contate a operação.</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
