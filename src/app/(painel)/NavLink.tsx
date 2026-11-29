"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Link do cabeçalho; a página atual ganha sublinhado verde (segmented-tab). */
export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const ativo = usePathname() === href;
  return (
    <Link
      href={href}
      aria-current={ativo ? "page" : undefined}
      className={`border-b-2 py-1 text-sm font-medium transition-colors ${
        ativo ? "border-brand text-on-dark" : "border-transparent text-on-dark-muted hover:text-on-dark"
      }`}
    >
      {children}
    </Link>
  );
}
