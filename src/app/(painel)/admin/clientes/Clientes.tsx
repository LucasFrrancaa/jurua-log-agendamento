"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import { Modal } from "@/components/Modal";
import type { Empresa, EstadoFormulario, UsuarioLista } from "@/lib/tipos";
import { alternarEmpresa, alternarUsuario, criarUsuario, salvarEmpresa, salvarUsuario } from "./actions";

type Props = { empresas: Empresa[]; usuarios: UsuarioLista[]; meuId: string; fuso: string };

type ModalAberto =
  | { tipo: "empresa"; empresa?: Empresa }
  | { tipo: "novo-usuario" }
  | { tipo: "usuario"; usuario: UsuarioLista }
  | null;

/** "11222333000181" -> "11.222.333/0001-81" (vai formatando enquanto digita). */
function mascararCnpj(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 14);
  return d
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

/** Senha provisória legível (sem 0/O, 1/l/I), com letras e números. */
function gerarSenha() {
  const letras = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
  const numeros = "23456789";
  const todos = letras + numeros;
  const n = new Uint32Array(10);
  crypto.getRandomValues(n);
  const chars = Array.from(n, (x) => todos[x % todos.length]);
  chars[3] = numeros[n[3] % numeros.length]; // garante pelo menos 2 números
  chars[7] = numeros[n[7] % numeros.length];
  return chars.join("");
}

function Selo({ ativo }: { ativo: boolean }) {
  return ativo ? (
    <span className="inline-flex rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-dark">Ativa</span>
  ) : (
    <span className="inline-flex rounded-full bg-surface-soft px-2.5 py-0.5 text-xs font-semibold text-stone ring-1 ring-inset ring-hairline">Inativa</span>
  );
}

export function Clientes({ empresas, usuarios, meuId, fuso }: Props) {
  const [aba, setAba] = useState<"empresas" | "usuarios">("empresas");
  const [busca, setBusca] = useState("");
  const [modal, setModal] = useState<ModalAberto>(null);
  const [erroLista, setErroLista] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  const usuariosPorEmpresa = useMemo(() => {
    const m = new Map<string, number>();
    for (const u of usuarios) if (u.empresa_id) m.set(u.empresa_id, (m.get(u.empresa_id) ?? 0) + 1);
    return m;
  }, [usuarios]);

  const termo = busca.trim().toLowerCase();
  const empresasVisiveis = empresas.filter(
    (e) => !termo || e.nome.toLowerCase().includes(termo) || (e.cnpj ?? "").replace(/\D/g, "").includes(termo.replace(/\D/g, "") || "§"),
  );
  const usuariosVisiveis = usuarios.filter(
    (u) => !termo || [u.nome, u.email, u.empresa_nome ?? ""].some((c) => c.toLowerCase().includes(termo)),
  );
  const empresasAtivas = empresas.filter((e) => e.ativo);

  const quando = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: fuso, day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "Nunca";

  function alternar(acao: () => Promise<{ erro?: string }>) {
    setErroLista(null);
    iniciar(async () => {
      const r = await acao();
      if (r.erro) setErroLista(r.erro);
    });
  }

  const fechar = () => setModal(null);
  const abaClasse = (ativa: boolean) =>
    `rounded-full border px-4 py-1.5 text-sm font-medium transition-colors ${ativa ? "border-ink bg-ink text-on-dark" : "border-hairline text-steel hover:border-hairline-strong"}`;

  return (
    <>
      {/* Abas + busca + ação principal */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-2" role="tablist">
          <button type="button" role="tab" aria-selected={aba === "empresas"} onClick={() => setAba("empresas")} className={abaClasse(aba === "empresas")}>
            Empresas <span className="opacity-70">({empresas.length})</span>
          </button>
          <button type="button" role="tab" aria-selected={aba === "usuarios"} onClick={() => setAba("usuarios")} className={abaClasse(aba === "usuarios")}>
            Usuários <span className="opacity-70">({usuarios.length})</span>
          </button>
        </div>
        <input
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder={aba === "empresas" ? "Buscar por nome ou CNPJ" : "Buscar por nome, e-mail ou empresa"}
          aria-label="Buscar"
          className="campo h-10 min-w-0 flex-1 sm:max-w-xs"
        />
        <button
          type="button"
          onClick={() => setModal(aba === "empresas" ? { tipo: "empresa" } : { tipo: "novo-usuario" })}
          className="botao ml-auto"
        >
          {aba === "empresas" ? "+ Nova empresa" : "+ Novo usuário"}
        </button>
      </div>

      {erroLista && <p role="alert" className="rounded-xl bg-erro-bg px-4 py-3 text-sm text-erro">{erroLista}</p>}

      {/* ─── Empresas ─── */}
      {aba === "empresas" && (
        <div className={`cartao divide-y divide-hairline-soft ${pendente ? "opacity-60" : ""}`}>
          <div className="hidden grid-cols-[1fr_11rem_6rem_6rem_11rem] gap-4 px-5 py-2.5 text-xs font-semibold uppercase tracking-[1px] text-steel md:grid">
            <span>Empresa</span><span>CNPJ</span><span>Usuários</span><span>Situação</span><span />
          </div>
          {empresasVisiveis.length === 0 && (
            <p className="px-5 py-10 text-center text-sm text-steel">
              {empresas.length === 0 ? "Nenhuma empresa cadastrada. Comece por “+ Nova empresa”." : "Nenhuma empresa encontrada."}
            </p>
          )}
          {empresasVisiveis.map((e) => (
            <div key={e.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-5 py-3.5 md:grid-cols-[1fr_11rem_6rem_6rem_11rem]">
              <p className={`font-medium ${e.ativo ? "text-ink" : "text-stone"}`}>{e.nome}</p>
              <p className="order-3 col-span-2 font-mono text-xs text-steel md:order-none md:col-span-1 md:text-sm">{e.cnpj ?? "—"}</p>
              <p className="order-4 col-span-2 text-xs text-steel md:order-none md:col-span-1 md:text-sm">
                <span className="md:hidden">Usuários: </span>{usuariosPorEmpresa.get(e.id) ?? 0}
              </p>
              <div className="justify-self-end md:justify-self-start"><Selo ativo={e.ativo} /></div>
              <div className="order-5 col-span-2 flex gap-2 pt-1 md:order-none md:col-span-1 md:justify-end md:pt-0">
                <button type="button" onClick={() => setModal({ tipo: "empresa", empresa: e })} className="link text-sm">Editar</button>
                <span className="text-hairline-strong">·</span>
                <button
                  type="button"
                  disabled={pendente}
                  onClick={() => alternar(() => alternarEmpresa(e.id, e.nome, e.cnpj, !e.ativo))}
                  className={`text-sm font-medium hover:underline ${e.ativo ? "text-erro" : "text-brand-dark"}`}
                >
                  {e.ativo ? "Desativar" : "Ativar"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ─── Usuários ─── */}
      {aba === "usuarios" && (
        <div className={`cartao divide-y divide-hairline-soft ${pendente ? "opacity-60" : ""}`}>
          <div className="hidden grid-cols-[1fr_1fr_9rem_6rem_9rem] gap-4 px-5 py-2.5 text-xs font-semibold uppercase tracking-[1px] text-steel lg:grid">
            <span>Usuário</span><span>Empresa</span><span>Último acesso</span><span>Situação</span><span />
          </div>
          {usuariosVisiveis.length === 0 && (
            <p className="px-5 py-10 text-center text-sm text-steel">Nenhum usuário encontrado.</p>
          )}
          {usuariosVisiveis.map((u) => {
            const souEu = u.id === meuId;
            return (
              <div key={u.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-5 py-3.5 lg:grid-cols-[1fr_1fr_9rem_6rem_9rem]">
                <div className="min-w-0">
                  <p className={`truncate font-medium ${u.ativo ? "text-ink" : "text-stone"}`}>
                    {u.nome}
                    {u.papel === "admin" && <span className="ml-2 rounded-full bg-teal-deep px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[1px] text-brand">admin</span>}
                    {souEu && <span className="ml-2 text-xs font-normal text-steel">(você)</span>}
                  </p>
                  <p className="truncate text-xs text-steel">{u.email}</p>
                </div>
                <p className="order-3 col-span-2 truncate text-sm text-slate lg:order-none lg:col-span-1">
                  {u.papel === "admin" ? "Operação JURUÁ LOG" : (u.empresa_nome ?? <span className="text-aviso">Sem empresa</span>)}
                </p>
                <p className="order-4 col-span-2 text-xs text-steel lg:order-none lg:col-span-1 lg:text-sm">
                  <span className="lg:hidden">Último acesso: </span>{quando(u.ultimo_acesso)}
                </p>
                <div className="justify-self-end lg:justify-self-start"><Selo ativo={u.ativo} /></div>
                <div className="order-5 col-span-2 flex gap-2 pt-1 lg:order-none lg:col-span-1 lg:justify-end lg:pt-0">
                  <button type="button" onClick={() => setModal({ tipo: "usuario", usuario: u })} className="link text-sm">Editar</button>
                  {!souEu && (
                    <>
                      <span className="text-hairline-strong">·</span>
                      <button
                        type="button"
                        disabled={pendente}
                        onClick={() => alternar(() => alternarUsuario(u.id, u.nome, u.empresa_id, !u.ativo))}
                        className={`text-sm font-medium hover:underline ${u.ativo ? "text-erro" : "text-brand-dark"}`}
                      >
                        {u.ativo ? "Desativar" : "Ativar"}
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ─── Janelas ─── */}
      <Modal
        aberto={modal?.tipo === "empresa"}
        aoFechar={fechar}
        sobrelinha="Empresa"
        titulo={modal?.tipo === "empresa" && modal.empresa ? "Editar empresa" : "Nova empresa"}
      >
        {modal?.tipo === "empresa" && <FormEmpresa empresa={modal.empresa} aoConcluir={fechar} />}
      </Modal>

      <Modal aberto={modal?.tipo === "novo-usuario"} aoFechar={fechar} sobrelinha="Usuário" titulo="Novo usuário">
        {modal?.tipo === "novo-usuario" && <FormNovoUsuario empresas={empresasAtivas} aoFechar={fechar} />}
      </Modal>

      <Modal aberto={modal?.tipo === "usuario"} aoFechar={fechar} sobrelinha="Usuário" titulo="Editar usuário">
        {modal?.tipo === "usuario" && (
          <FormUsuario usuario={modal.usuario} empresas={empresas} souEu={modal.usuario.id === meuId} aoConcluir={fechar} />
        )}
      </Modal>
    </>
  );
}

// ─── Formulários ─────────────────────────────────────────────────────────────

function Erro({ estado }: { estado: EstadoFormulario }) {
  return estado.erro ? <p role="alert" className="rounded-lg bg-erro-bg px-4 py-3 text-sm text-erro">{estado.erro}</p> : null;
}

function Botoes({ enviando, rotulo, aoCancelar }: { enviando: boolean; rotulo: string; aoCancelar: () => void }) {
  return (
    <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
      <button type="button" onClick={aoCancelar} disabled={enviando} className="botao-secundario">Cancelar</button>
      <button type="submit" disabled={enviando} className="botao">{enviando ? "Salvando…" : rotulo}</button>
    </div>
  );
}

function FormEmpresa({ empresa, aoConcluir }: { empresa?: Empresa; aoConcluir: () => void }) {
  const [cnpj, setCnpj] = useState(empresa?.cnpj ?? "");
  const [estado, acao, enviando] = useActionState(async (anterior: EstadoFormulario, fd: FormData) => {
    const r = await salvarEmpresa(anterior, fd);
    if (r.sucesso) aoConcluir();
    return r;
  }, {});

  return (
    <form action={acao} className="space-y-4">
      {empresa && <input type="hidden" name="id" value={empresa.id} />}
      <div>
        <label htmlFor="emp-nome" className="rotulo">Nome *</label>
        <input id="emp-nome" name="nome" required maxLength={150} defaultValue={empresa?.nome} autoFocus className="campo" placeholder="Ex.: Distribuidora Exemplo Ltda." />
      </div>
      <div>
        <label htmlFor="emp-cnpj" className="rotulo">CNPJ</label>
        <input
          id="emp-cnpj"
          name="cnpj"
          inputMode="numeric"
          value={cnpj}
          onChange={(e) => setCnpj(mascararCnpj(e.target.value))}
          className="campo font-mono"
          placeholder="00.000.000/0000-00"
        />
        <p className="mt-1 text-xs text-steel">Opcional. Os dígitos verificadores são conferidos.</p>
      </div>
      {empresa && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="ativo" defaultChecked={empresa.ativo} className="mt-0.5 accent-brand-dark" />
          <span>
            Empresa ativa
            <span className="block text-xs text-steel">Desativada, seus usuários perdem o acesso (o histórico é mantido).</span>
          </span>
        </label>
      )}
      <Erro estado={estado} />
      <Botoes enviando={enviando} rotulo={empresa ? "Salvar alterações" : "Cadastrar empresa"} aoCancelar={aoConcluir} />
    </form>
  );
}

function FormNovoUsuario({ empresas, aoFechar }: { empresas: Empresa[]; aoFechar: () => void }) {
  const [senha, setSenha] = useState("");
  const [verSenha, setVerSenha] = useState(true);
  const [copiado, setCopiado] = useState(false);
  const [estado, acao, enviando] = useActionState(criarUsuario, {});

  // Sucesso: mostra as credenciais para o admin repassar ao cliente.
  if (estado.sucesso && estado.credenciais) {
    const texto = `Acesso ao agendamento JURUÁ LOG\nE-mail: ${estado.credenciais.email}\nSenha provisória: ${estado.credenciais.senha}\nTroque a senha em "Minha conta" no primeiro acesso.`;
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-brand/60 bg-brand-feature px-4 py-3 text-sm">
          <p className="font-semibold text-brand-dark">Usuário criado com sucesso.</p>
          <p className="mt-1 text-slate">Envie estes dados ao cliente. A senha não será exibida novamente.</p>
        </div>
        <dl className="space-y-2 rounded-xl bg-surface-soft px-4 py-3 text-sm">
          <div><dt className="text-xs text-steel">E-mail</dt><dd className="font-medium">{estado.credenciais.email}</dd></div>
          <div><dt className="text-xs text-steel">Senha provisória</dt><dd className="font-mono text-base font-semibold">{estado.credenciais.senha}</dd></div>
        </dl>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={aoFechar} className="botao-secundario">Fechar</button>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(texto);
                setCopiado(true);
              } catch {
                window.alert(texto);
              }
            }}
            className="botao"
          >
            {copiado ? "Copiado ✓" : "Copiar dados de acesso"}
          </button>
        </div>
      </div>
    );
  }

  if (empresas.length === 0) {
    return (
      <div className="space-y-4">
        <p className="rounded-xl bg-aviso-bg px-4 py-3 text-sm text-aviso">Cadastre (ou ative) uma empresa antes de criar usuários.</p>
        <div className="flex justify-end"><button type="button" onClick={aoFechar} className="botao-secundario">Fechar</button></div>
      </div>
    );
  }

  return (
    <form action={acao} className="space-y-4">
      <div>
        <label htmlFor="usr-nome" className="rotulo">Nome *</label>
        <input id="usr-nome" name="nome" required maxLength={120} autoFocus className="campo" placeholder="Nome de quem vai agendar" />
      </div>
      <div>
        <label htmlFor="usr-email" className="rotulo">E-mail *</label>
        <input id="usr-email" name="email" type="email" required autoComplete="off" className="campo" placeholder="pessoa@empresa.com.br" />
      </div>
      <div>
        <label htmlFor="usr-empresa" className="rotulo">Empresa *</label>
        <select id="usr-empresa" name="empresa_id" required defaultValue="" className="campo">
          <option value="" disabled>Selecione…</option>
          {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="usr-senha" className="rotulo">Senha provisória *</label>
        <div className="flex gap-2">
          <input
            id="usr-senha"
            name="senha"
            type={verSenha ? "text" : "password"}
            required
            minLength={8}
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            autoComplete="new-password"
            className="campo font-mono"
          />
          <button type="button" onClick={() => setSenha(gerarSenha())} className="botao-secundario shrink-0 px-4">Gerar</button>
        </div>
        <label className="mt-1.5 flex items-center gap-2 text-xs text-steel">
          <input type="checkbox" checked={verSenha} onChange={(e) => setVerSenha(e.target.checked)} className="accent-brand-dark" />
          Mostrar senha · mínimo 8 caracteres · o cliente troca em “Minha conta”
        </label>
      </div>
      <Erro estado={estado} />
      <Botoes enviando={enviando} rotulo="Criar usuário" aoCancelar={aoFechar} />
    </form>
  );
}

function FormUsuario({
  usuario,
  empresas,
  souEu,
  aoConcluir,
}: {
  usuario: UsuarioLista;
  empresas: Empresa[];
  souEu: boolean;
  aoConcluir: () => void;
}) {
  const [estado, acao, enviando] = useActionState(async (anterior: EstadoFormulario, fd: FormData) => {
    const r = await salvarUsuario(anterior, fd);
    if (r.sucesso) aoConcluir();
    return r;
  }, {});
  // Ativas + a atual (mesmo que tenha sido desativada depois).
  const opcoes = empresas.filter((e) => e.ativo || e.id === usuario.empresa_id);

  return (
    <form action={acao} className="space-y-4">
      <input type="hidden" name="id" value={usuario.id} />
      <p className="text-sm text-steel">{usuario.email}</p>
      <div>
        <label htmlFor="ed-nome" className="rotulo">Nome *</label>
        <input id="ed-nome" name="nome" required maxLength={120} defaultValue={usuario.nome} autoFocus className="campo" />
      </div>
      {usuario.papel === "admin" ? (
        <p className="rounded-xl bg-surface-soft px-4 py-3 text-sm text-slate">Administradores não pertencem a uma empresa cliente.</p>
      ) : (
        <div>
          <label htmlFor="ed-empresa" className="rotulo">Empresa</label>
          <select id="ed-empresa" name="empresa_id" defaultValue={usuario.empresa_id ?? ""} className="campo">
            <option value="">Sem empresa (não consegue agendar)</option>
            {opcoes.map((e) => <option key={e.id} value={e.id}>{e.nome}{e.ativo ? "" : " (inativa)"}</option>)}
          </select>
        </div>
      )}
      {souEu ? (
        <input type="hidden" name="ativo" value="on" />
      ) : (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="ativo" defaultChecked={usuario.ativo} className="mt-0.5 accent-brand-dark" />
          <span>
            Usuário ativo
            <span className="block text-xs text-steel">Desativado, perde o acesso na hora (o histórico é mantido).</span>
          </span>
        </label>
      )}
      <Erro estado={estado} />
      <Botoes enviando={enviando} rotulo="Salvar alterações" aoCancelar={aoConcluir} />
    </form>
  );
}
