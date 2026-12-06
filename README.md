# JURUÁ LOG — Agendamento de Entregas

Sistema web responsivo para clientes reservarem horários de entrega no armazém,
com capacidade limitada por faixa horária.

**Stack:** Next.js 16 (React + TypeScript + Tailwind) · Supabase (PostgreSQL + Auth) · Vercel

📐 **Arquitetura, modelo de dados e guia de modificações:** [docs/ARQUITETURA.md](docs/ARQUITETURA.md)

## O que já funciona

| Requisito | Status |
|---|---|
| RF-01 Login e perfis (cliente / administrador) | ✅ |
| RF-03 Criar agendamento (com disponibilidade por horário) | ✅ |
| RF-04 Cliente vê só os agendamentos da própria empresa | ✅ (garantido no banco via RLS) |
| RF-06 / RN-04 Cancelamento até 16h do dia anterior | ✅ |
| RF-07 Agenda semanal do administrador (quadro por dia × horário, filtros, ocupação, detalhes) | ✅ |
| Agenda mensal do administrador (calendário com ocupação por dia, resumo do mês e janela com os agendamentos de cada dia) | ✅ |
| RF-08 / RN-02 / RN-07 Capacidade com proteção contra concorrência | ✅ |
| RF-11 / RN-08 Histórico automático e imutável | ✅ (banco) |
| Admin: agendar em nome do cliente, cancelar a qualquer momento (motivo obrigatório), alterar situação | ✅ |
| Cliente vê quando a operação cancelou, com data e motivo | ✅ |
| Admin: cadastro de empresas e usuários (aba **Clientes**), ativar/desativar | ✅ |
| Minha conta: trocar senha (cliente e admin) | ✅ |
| RF-05 Editar / reagendar | 🟡 regra pronta no banco (`editar_agendamento`), falta a tela |
| RF-09 Ocorrências · RF-10 Dashboard | ⏳ aguardando definições com o cliente |

## Onde estão as regras

Toda regra crítica fica **no banco** — [supabase/migrations/](supabase/migrations/):

- Clientes não escrevem direto nas tabelas; só via funções (`criar_agendamento`,
  `editar_agendamento`, `cancelar_agendamento`, `atualizar_situacao`).
- A vaga é garantida no momento da gravação com lock por data+horário — duas
  pessoas disputando a última vaga nunca geram sobre-reserva.
- Horários, capacidade, fuso, horário de corte e antecedência são **parâmetros**
  (tabelas `horarios` e `parametros`), não constantes no código.

Testes das regras (rodam num Postgres embutido, sem precisar do Supabase):

```bash
npm run test:db
```

## Como rodar

### 1. Criar o projeto no Supabase (gratuito)

1. Crie uma conta em [supabase.com](https://supabase.com) → **New project**
   (região: *South America (São Paulo)*).
2. **SQL Editor** → cole e rode, **em ordem**, cada arquivo de `supabase/migrations/`
   (`0001_schema_inicial.sql`, `0002_permissoes.sql`, `0003_cancelamento_operacao.sql`,
   `0004_cadastro_clientes.sql`, `0005_dados_entrega.sql`, `0006_tipos_veiculo.sql`, `0007_anexos.sql`, …).
   A 0007 cria também o bucket privado `notas-fiscais` no Storage.
3. **Authentication → Sign In / Providers** → desative **"Allow new users to sign up"**
   (os acessos são criados pela operação, não por autocadastro).
4. **Authentication → Users → Add user** → crie (marcando *Auto Confirm User*):
   `admin@demo.com`, `cliente1@demo.com`, `cliente2@demo.com`.
5. **SQL Editor** → rode `supabase/seed.sql` (cria 2 empresas e vincula os usuários).
   Depois disso, novos clientes são cadastrados pela própria tela **Admin → Clientes**.

### 2. Rodar localmente

```bash
cp .env.example .env.local   # preencha com Project Settings > API Keys
                             # (inclui SUPABASE_SECRET_KEY, usada só no servidor)
npm install
npm run dev                  # http://localhost:3000
```

### 3. Publicar na Vercel (gratuito)

1. Suba o repositório no GitHub.
2. Em [vercel.com](https://vercel.com) → **Add New Project** → importe o repositório.
3. Em *Environment Variables*, adicione `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e `SUPABASE_SECRET_KEY` (esta **sem**
   `NEXT_PUBLIC_`: é usada só no servidor para criar logins).
4. Deploy. Cada `git push` na `main` publica uma nova versão.

> No plano gratuito, o Supabase pausa projetos após ~7 dias sem acesso.
> Para reativar: painel do Supabase → **Restore project**.

## Pontos pendentes com o cliente (afetam parâmetros)

- Fuso horário oficial (padrão atual: `America/Sao_Paulo`) → `parametros.fuso_horario`
- Antecedência mínima/máxima para agendar → `parametros`
- Corte de 16h vale para dia corrido ou dia útil anterior?
- Capacidade global ou por cliente?
- Campos obrigatórios da entrega
