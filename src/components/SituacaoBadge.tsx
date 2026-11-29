import { SITUACOES } from "@/lib/formatos";
import type { Situacao } from "@/lib/tipos";

export function SituacaoBadge({ situacao }: { situacao: Situacao }) {
  const s = SITUACOES[situacao];
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${s.classe}`}>
      {s.rotulo}
    </span>
  );
}
