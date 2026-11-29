import Link from "next/link";
import { exigirSessao } from "@/lib/sessao";
import { sair } from "@/app/login/actions";
import { Logo } from "@/components/Logo";
import { NavLink } from "./NavLink";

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
      <header className="bg-teal-deep text-on-dark">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-2 px-4 py-3">
          <Link href="/" aria-label="Início">
            <Logo />
          </Link>
          <nav className="order-last flex w-full gap-6 sm:order-none sm:w-auto">
            {links.map((l) => (
              <NavLink key={l.href} href={l.href}>{l.rotulo}</NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="text-right leading-tight">
              <span className="block font-medium">{perfil.nome}</span>
              <span className="block text-xs text-on-dark-muted">
                {admin ? "Administrador" : (perfil.empresa?.nome ?? "Sem empresa vinculada")}
              </span>
            </span>
            <form action={sair}>
              <button className="botao-escuro">Sair</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:py-8">{children}</main>
    </>
  );
}
