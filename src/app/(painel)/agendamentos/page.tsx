import Link from "next/link";
import { exigirSessao, obterParametros } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { formatarData, formatarHora, hojeNoFuso } from "@/lib/formatos";
import { SituacaoBadge } from "@/components/SituacaoBadge";
import { BotaoCancelar } from "@/components/BotaoCancelar";
import type { Agendamento } from "@/lib/tipos";

type Linha = Agendamento & { prazo_cliente: string; dentro_do_prazo: boolean };

export default async function MeusAgendamentos({ searchParams }: PageProps<"/agendamentos">) {
  // Sessão e parâmetros em paralelo (cada ida ao Supabase custa ~0,5 s).
  const [, { fuso }, { criado, ver }, supabase] = await Promise.all([
    exigirSessao(),
    obterParametros(),
    searchParams,
    createClient(),
  ]);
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
          <p className="sobrelinha">Painel do cliente</p>
          <h1 className="mt-1 text-2xl font-medium tracking-[-0.5px] sm:text-3xl">Meus agendamentos</h1>
          <div className="mt-4 flex gap-2 text-sm">
            <Link href="/agendamentos" className={`rounded-full border px-4 py-1.5 font-medium transition-colors ${!historico ? "border-ink bg-ink text-on-dark" : "border-hairline text-steel hover:border-hairline-strong"}`}>Próximos</Link>
            <Link href="/agendamentos?ver=anteriores" className={`rounded-full border px-4 py-1.5 font-medium transition-colors ${historico ? "border-ink bg-ink text-on-dark" : "border-hairline text-steel hover:border-hairline-strong"}`}>Anteriores</Link>
          </div>
        </div>
        <Link href="/agendamentos/novo" className="botao">+ Novo agendamento</Link>
      </div>

      {criado && (
        <p role="status" className="rounded-xl border border-brand/60 bg-brand-feature px-4 py-3 text-sm text-brand-dark">
          Agendamento <strong>#{criado}</strong> criado com sucesso.
        </p>
      )}
      {error && <p className="text-sm text-erro">Não foi possível carregar os agendamentos: {error.message}</p>}

      {data && data.length === 0 && (
        <div className="cartao px-6 py-12 text-center text-sm text-steel">
          {historico ? "Nenhum agendamento anterior." : "Você não tem agendamentos futuros."}
        </div>
      )}

      <ul className="grid gap-3">
        {data?.map((a) => {
          const ativo = a.situacao === "agendado" || a.situacao === "confirmado";
          const dentroDoPrazo = a.dentro_do_prazo;
          return (
            <li key={a.id} className="cartao flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4 transition-shadow hover:shadow-cartao">
              <div className="w-36">
                <p className="font-semibold text-ink">{formatarData(a.data)}</p>
                <p className="text-sm text-steel">{formatarHora(a.hora)} · #{a.codigo}</p>
              </div>
              <div className="min-w-0 flex-1 text-sm">
                <p className="truncate font-medium">{a.identificacao_carga}</p>
                <p className="truncate text-steel">{[a.tipo_veiculo, a.placa].filter(Boolean).join(" · ") || "—"}</p>
              </div>
              <SituacaoBadge situacao={a.situacao} />
              <div className="w-44 text-right text-xs text-steel">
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
