import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/sessao";

export default async function Inicio() {
  const { perfil } = await exigirSessao();
  redirect(perfil.papel === "admin" ? "/admin" : "/agendamentos");
}
