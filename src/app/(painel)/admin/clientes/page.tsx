import { exigirAdmin, obterParametros } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import type { Empresa, UsuarioLista } from "@/lib/tipos";
import { Clientes } from "./Clientes";

/** Cadastro de empresas e usuários (admin) — migração 0004. */
export default async function CadastroClientes() {
  const [{ user }, { fuso }, supabase] = await Promise.all([exigirAdmin(), obterParametros(), createClient()]);

  const [{ data: empresas, error: erroEmpresas }, { data: usuarios, error: erroUsuarios }] = await Promise.all([
    supabase.from("empresas").select("id, nome, cnpj, ativo, criado_em").order("nome"),
    supabase.rpc("listar_usuarios"),
  ]);
  const erro = erroEmpresas?.message ?? erroUsuarios?.message;

  return (
    <div className="space-y-5">
      <div>
        <p className="sobrelinha">Cadastro</p>
        <h1 className="mt-1 text-2xl font-medium tracking-[-0.5px] sm:text-3xl">Clientes</h1>
        <p className="mt-1 text-sm text-steel">Empresas atendidas e os usuários que agendam por elas.</p>
      </div>

      {erro && (
        <p className="rounded-xl bg-erro-bg px-4 py-3 text-sm text-erro">
          Não foi possível carregar o cadastro: {erro}
          {erro.includes("listar_usuarios") && " — a migração 0004 já foi aplicada no Supabase?"}
        </p>
      )}

      <Clientes
        empresas={(empresas ?? []) as Empresa[]}
        usuarios={(usuarios ?? []) as UsuarioLista[]}
        meuId={user.id}
        fuso={fuso}
      />
    </div>
  );
}
