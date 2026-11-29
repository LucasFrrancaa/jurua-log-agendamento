import Link from "next/link";
import { exigirSessao } from "@/lib/sessao";
import { sair } from "@/app/login/actions";

export default async function PainelLayout({ children }: { children: React.ReactNode }) {
  const { perfil } = await exigirSessao();
  const admin = perfil.papel === "admin";

  const links = admin
    ? [
        { href: "/admin", rotulo: "Agenda" },
        { href: "/agendamentos/novo", rotulo: "Novo agendamento" },
      ]
    : [
        { href: "/agendamentos", rotulo: "Meus agendamentos" },
        { href: "/agendamentos/novo", rotulo: "Novo agendamento" },
      ];

  return (
    <>
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/" className="font-semibold tracking-tight text-marca">JURUÁ LOG</Link>
          <nav className="flex gap-4 text-sm">
            {links.map((l) => (
              <Link key={l.href} href={l.href} className="text-zinc-600 hover:text-marca">{l.rotulo}</Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="text-right leading-tight">
              <span className="block font-medium">{perfil.nome}</span>
              <span className="block text-xs text-zinc-500">
                {admin ? "Administrador" : (perfil.empresa?.nome ?? "Sem empresa vinculada")}
              </span>
            </span>
            <form action={sair}>
              <button className="botao-secundario px-3 py-1.5">Sair</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">{children}</main>
    </>
  );
}
