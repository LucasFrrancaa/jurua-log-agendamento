import { exigirSessao } from "@/lib/sessao";
import { TrocarSenhaForm } from "./TrocarSenhaForm";

export default async function MinhaConta() {
  const { user, perfil } = await exigirSessao();
  const admin = perfil.papel === "admin";

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <p className="sobrelinha">Minha conta</p>
        <h1 className="mt-1 text-2xl font-medium tracking-[-0.5px] sm:text-3xl">{perfil.nome}</h1>
      </div>

      <section className="cartao p-6">
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-steel">E-mail</dt>
            <dd className="font-medium">{user.email}</dd>
          </div>
          <div>
            <dt className="text-xs text-steel">{admin ? "Perfil" : "Empresa"}</dt>
            <dd className="font-medium">{admin ? "Administrador (Operação JURUÁ LOG)" : (perfil.empresa?.nome ?? "Sem empresa vinculada")}</dd>
          </div>
        </dl>
        <p className="mt-4 text-xs text-steel">Para alterar nome, e-mail ou empresa, fale com a operação da JURUÁ LOG.</p>
      </section>

      <section className="cartao space-y-4 p-6">
        <h2 className="text-lg font-medium">Trocar senha</h2>
        <TrocarSenhaForm />
      </section>
    </div>
  );
}
