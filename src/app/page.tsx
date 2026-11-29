import { redirect } from "next/navigation";
import { destinoPorPapel, exigirSessao } from "@/lib/sessao";

export default async function Inicio() {
  const { perfil } = await exigirSessao();
  redirect(destinoPorPapel(perfil.papel));
}
