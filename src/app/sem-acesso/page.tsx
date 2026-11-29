import { redirect } from "next/navigation";
import { sair } from "@/app/login/actions";
import { obterSessao } from "@/lib/sessao";
import { Logo } from "@/components/Logo";

export default async function SemAcesso() {
  const sessao = await obterSessao();
  if (!sessao) redirect("/login");
  if (sessao.perfil) redirect("/");

  const dev = process.env.NODE_ENV === "development";

  return (
    <main className="flex flex-1 flex-col">
      <header className="bg-teal-deep px-4 py-3">
        <Logo />
      </header>
      <div className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="cartao w-full max-w-md space-y-4 p-8 text-center shadow-cartao">
          <p className="sobrelinha">Acesso</p>
          <h1 className="text-2xl font-medium tracking-[-0.5px]">Acesso não liberado</h1>
          <p className="text-sm text-slate">
            Seu login foi reconhecido, mas seu usuário ainda não está ativo no sistema.
            Solicite a liberação à operação da JURUÁ LOG.
          </p>

          {dev && sessao.motivo && (
            <div className="rounded-lg bg-aviso-bg px-4 py-3 text-left text-xs text-aviso">
              <p className="font-semibold">Diagnóstico (visível só em desenvolvimento):</p>
              <p className="mt-1 break-words font-mono">{sessao.motivo}</p>
            </div>
          )}

          <form action={sair}>
            <button className="botao-secundario">Sair</button>
          </form>
        </div>
      </div>
    </main>
  );
}
