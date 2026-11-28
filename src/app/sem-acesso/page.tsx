import { redirect } from "next/navigation";
import { sair } from "@/app/login/actions";
import { obterSessao } from "@/lib/sessao";

export default async function SemAcesso() {
  const sessao = await obterSessao();
  if (!sessao) redirect("/login");
  if (sessao.perfil) redirect("/");

  const dev = process.env.NODE_ENV === "development";

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="cartao w-full max-w-md space-y-4 p-6 text-center">
        <p className="text-2xl font-semibold tracking-tight text-marca">JURUÁ LOG</p>
        <h1 className="text-lg font-medium">Acesso não liberado</h1>
        <p className="text-sm text-zinc-600">
          Seu login foi reconhecido, mas seu usuário ainda não está ativo no sistema.
          Solicite a liberação à operação da JURUÁ LOG.
        </p>

        {dev && sessao.motivo && (
          <div className="rounded-lg bg-amber-50 px-3 py-2 text-left text-xs text-amber-900 ring-1 ring-amber-200">
            <p className="font-semibold">Diagnóstico (visível só em desenvolvimento):</p>
            <p className="mt-1 break-words font-mono">{sessao.motivo}</p>
          </div>
        )}

        <form action={sair}>
          <button className="botao-secundario">Sair</button>
        </form>
      </div>
    </main>
  );
}
