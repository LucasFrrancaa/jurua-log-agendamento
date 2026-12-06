# Arquitetura — JURUÁ LOG · Agendamento de Entregas

> Documento técnico de referência: decisões de arquitetura, modelo de dados,
> funcionamento interno e guia para modificações futuras.
> Versão do sistema: V1.0 (novembro/2026).

**Sumário**

1. [Visão geral](#1-visão-geral)
2. [Decisões de arquitetura](#2-decisões-de-arquitetura)
3. [Por que Supabase](#3-por-que-supabase)
4. [Como uma requisição percorre o sistema](#4-como-uma-requisição-percorre-o-sistema)
5. [Estrutura de pastas](#5-estrutura-de-pastas)
6. [Modelo de dados](#6-modelo-de-dados)
7. [Regras de negócio no banco](#7-regras-de-negócio-no-banco)
8. [Segurança: RLS e permissões](#8-segurança-rls-e-permissões)
9. [Front-end (Next.js)](#9-front-end-nextjs)
10. [Guia de modificações (receitas)](#10-guia-de-modificações-receitas)
11. [Testes e verificação](#11-testes-e-verificação)
12. [Problemas conhecidos e lições aprendidas](#12-problemas-conhecidos-e-lições-aprendidas)
13. [Próximos passos](#13-próximos-passos)

---

## 1. Visão geral

Sistema web responsivo em que clientes da JURUÁ LOG reservam horários de
entrega no armazém. Cada horário (10h, 11h, 14h, 15h) aceita no máximo 2
entregas por data. A operação (administrador) acompanha a agenda consolidada,
atualiza a situação das entregas e trata exceções.

| Camada | Tecnologia | Papel |
|---|---|---|
| Interface + servidor web | **Next.js 16** (React 19, TypeScript, Tailwind 4) | Telas, login, chamadas ao banco |
| Banco de dados + autenticação | **Supabase** (PostgreSQL + Supabase Auth) | Dados, regras de negócio, segurança |
| Hospedagem | **Vercel** | Publicação do site, HTTPS, deploy automático |

Não há servidor próprio para manter. A JURUÁ LOG não tem equipe de TI nem
infraestrutura, então tudo roda em serviços gerenciados.

---

## 2. Decisões de arquitetura

### 2.1 Princípio central: as regras críticas ficam no banco

A decisão mais importante do projeto é esta: **capacidade, prazos, isolamento
entre clientes e histórico são garantidos pelo PostgreSQL**, não pela
interface nem pelo código Next.js.

Isso vale para:

- **Capacidade (RN-02 / RN-07):** a vaga é verificada e reservada dentro de uma
  função do banco, com lock. Duas pessoas disputando a última vaga ao mesmo
  tempo nunca passam juntas.
- **Prazos (RN-04 / RN-05):** o banco calcula "16h do dia anterior" no fuso da
  operação. O relógio do navegador nunca é usado.
- **Isolamento (RNF-02):** políticas de Row Level Security (RLS) fazem o
  próprio banco filtrar as linhas. Mesmo com um bug na tela, um cliente não
  consegue ler dados de outro.
- **Histórico (RN-08):** um gatilho (trigger) grava cada criação e cada
  alteração. Não há como "esquecer" de registrar.

**Por quê?** Neste sistema, o navegador conversa diretamente com a API do
Supabase usando uma chave pública (a *publishable key*). Qualquer regra que
estivesse só no front-end poderia ser contornada por alguém que chamasse a API
na mão. No banco, a regra vale para todo mundo e por qualquer caminho.

**Consequência prática:** o Next.js é uma camada fina. Ele monta as telas e
repassa os pedidos ao banco. Quem diz "pode" ou "não pode" é o PostgreSQL.

### 2.2 Escrita só por funções (RPC); tabelas só para leitura

Usuários **não fazem INSERT/UPDATE/DELETE direto nas tabelas**. As tabelas têm
apenas políticas de leitura (SELECT). Toda escrita passa por funções do banco:

```
criar_agendamento · editar_agendamento · cancelar_agendamento · atualizar_situacao
```

Cada função valida tudo (quem é o usuário, se o horário existe, se há vaga, se
está no prazo) e só então grava. Isso concentra as regras num lugar só e
impede gravações "por fora".

### 2.3 Parametrizar o que ainda está em aberto

A especificação tem pontos pendentes de validação com o cliente: fuso,
antecedência, limite por cliente, campos obrigatórios. Esses pontos viraram
**dados** (tabelas `parametros` e `horarios`), não constantes no código.
Mudar a capacidade das 10h para 3, por exemplo, é um `UPDATE` e não exige
deploy.

### 2.4 Alternativas consideradas

| Opção | Por que não |
|---|---|
| **Google Sheets como banco** | Não tem transação, então não garante a RN-07 (última vaga). Também não tem autenticação nem isolamento por cliente, e passa uma imagem fraca para a venda. Seria trabalho jogado fora. |
| **Firebase (Firestore)** | Tem transações e autenticação, mas é um banco de documentos. Agenda, capacidade, filtros e relatórios pedem um modelo relacional (JOINs, agregações), e o dashboard (RF-10) sairia mais trabalhoso. |
| **Backend próprio (Node/Express) + banco em VPS** | Mais controle, mas exige servidor, backup, atualizações de segurança e monitoramento. Não faz sentido para um cliente sem TI, nem na fase de demo. |
| **Supabase + Next.js + Vercel** ✅ | Postgres de verdade, autenticação pronta, RLS, plano gratuito, nenhum servidor para manter e o mesmo ambiente vai para produção sem reescrita. |

---

## 3. Por que Supabase

**O que o Supabase entrega:**

1. **PostgreSQL completo.** Transações, locks, funções em PL/pgSQL, gatilhos,
   índices: tudo o que a RN-07 exige. Não é um banco "simplificado".
2. **Autenticação pronta** (Supabase Auth): login com e-mail e senha,
   recuperação de senha e gestão de usuários pelo painel. Nada disso precisou
   ser construído.
3. **Row Level Security integrada à autenticação.** Dentro do banco,
   `auth.uid()` devolve o usuário logado, o que permite escrever políticas
   como "só vê agendamentos da própria empresa".
4. **API automática (PostgREST).** Toda tabela e toda função viram endpoints
   HTTP automaticamente. Não foi preciso escrever uma API.
5. **Gerenciado.** Backup, atualizações e disponibilidade ficam com o Supabase,
   o que atende o RNF-06 sem equipe de TI.
6. **Custo:** gratuito na demo. Em produção, o plano Pro custa por volta de
   US$ 25/mês, com backups diários (confira os valores atuais no site do
   Supabase).

**Limitações e riscos:**

| Ponto | Detalhe | Mitigação |
|---|---|---|
| Pausa no plano gratuito | Projetos sem acesso por cerca de 7 dias são pausados | Durante a homologação, acessar periodicamente ou clicar em *Restore project* no painel. Em produção (plano pago) não pausa. |
| Limites do plano gratuito | Banco e tráfego limitados (centenas de MB) | Suficiente com folga para este volume (8 entregas/dia) |
| Dependência do fornecedor | Moderada | O núcleo é PostgreSQL padrão. As migrações rodam em qualquer Postgres; só `auth.users`/`auth.uid()` são específicos do Supabase. |
| Permissões estritas | Este projeto Supabase **não concede acesso automático** a tabelas novas | Toda migração nova precisa de `GRANT` explícito (ver [§8.2](#82-permissões-grant--atenção)) |

---

## 4. Como uma requisição percorre o sistema

Exemplo: o cliente clica em **"Confirmar agendamento"**.

```mermaid
sequenceDiagram
    participant N as Navegador
    participant P as proxy.ts (Next)
    participant A as Server Action (Next)
    participant API as API Supabase (PostgREST)
    participant DB as PostgreSQL

    N->>P: POST /agendamentos/novo (cookie de sessão)
    P->>P: renova sessão; sem login → /login
    P->>A: criarAgendamento(formData)
    A->>API: rpc("criar_agendamento", {...}) + token do usuário
    API->>DB: SELECT criar_agendamento(...) como "authenticated"
    DB->>DB: valida perfil, empresa, horário, antecedência
    DB->>DB: garantir_vaga → lock da data+horário → conta vagas
    DB->>DB: INSERT agendamento → trigger grava histórico
    DB-->>API: agendamento criado (ou erro em português)
    API-->>A: resultado
    A-->>N: redireciona para /agendamentos?criado=123 (ou mostra o erro)
```

Pontos importantes:

- O **token do usuário** viaja em toda chamada. No banco, `auth.uid()` sabe
  quem está pedindo.
- As **mensagens de erro** ("Horário indisponível…", "O prazo para
  cancelamento terminou…") nascem no banco, em português, e a tela só as exibe.
- O `proxy.ts` faz apenas uma checagem otimista (está logado ou não). A
  autorização de verdade acontece no banco.

---

## 5. Estrutura de pastas

```
jurua-log-agendamento/
├── supabase/
│   ├── migrations/
│   │   ├── 0001_schema_inicial.sql   ← tabelas, funções, regras, RLS
│   │   ├── 0002_permissoes.sql       ← GRANTs para o papel "authenticated"
│   │   ├── 0003_cancelamento_operacao.sql ← motivo obrigatório p/ admin + cancelado_pela_operacao
│   │   ├── 0004_cadastro_clientes.sql     ← funções de cadastro de empresas/usuários
│   │   ├── 0005_dados_entrega.sql         ← peso, transportadora, temperatura; tipo de veículo validado; placa descontinuada
│   │   ├── 0006_tipos_veiculo.sql         ← tipos reduzidos a Caminhão, Container e Carreta (nomes antigos viram Caminhão)
│   │   └── 0007_anexos.sql                ← notas fiscais: bucket privado, regras de acesso aos arquivos, tabela e funções
│   ├── seed.sql                      ← dados de demonstração (empresas/usuários)
│   └── tests/regras.test.mjs         ← testes das regras (npm run test:db)
│
├── src/
│   ├── proxy.ts                      ← roda antes de toda página: sessão + redirecionamento
│   ├── lib/
│   │   ├── supabase/server.ts        ← cria o cliente Supabase no servidor (com cookies)
│   │   ├── supabase/config.ts        ← lê as variáveis de ambiente
│   │   ├── supabase/admin.ts         ← cliente com a CHAVE SECRETA (server-only; só cria logins)
│   │   ├── supabase/navegador.ts     ← cliente do NAVEGADOR (envio de arquivos direto ao Storage)
│   │   ├── anexos.ts                 ← regras dos anexos (PDF/XML, 10 MB, até 10) — iguais às do banco
│   │   ├── acoes-anexos.ts           ← Server Actions: link de download, adicionar e remover notas
│   │   ├── sessao.ts                 ← obterSessao / exigirSessao / exigirAdmin
│   │   ├── tipos.ts                  ← tipos TypeScript (Agendamento, Perfil, …)
│   │   └── formatos.ts               ← rótulos de situação, formatação de data/hora
│   ├── components/
│   │   ├── SituacaoBadge.tsx         ← etiqueta colorida da situação
│   │   ├── BotaoCancelar.tsx         ← botão de cancelar + janela de confirmação
│   │   ├── Modal.tsx                 ← janela reutilizável (<dialog>)
│   │   ├── SeletorData.tsx           ← calendário próprio pt-BR (dd/mm/aaaa, dom–sáb); substitui o <input type="date"> nativo
│   │   ├── EnvioNotas.tsx            ← envio de vários PDF/XML ao Storage, com status por arquivo
│   │   ├── NotasFiscais.tsx          ← lista de notas (baixar; adicionar/remover conforme o prazo) + versões compactas
│   │   └── Logo.tsx                  ← marca JURUÁ LOG
│   └── app/                          ← rotas (cada pasta = uma URL)
│       ├── layout.tsx                ← HTML base, fonte, título
│       ├── page.tsx                  ← "/" → redireciona conforme o papel
│       ├── login/                    ← tela de login + ações entrar/sair
│       ├── sem-acesso/               ← logado mas sem perfil ativo (+ diagnóstico em dev)
│       └── (painel)/                 ← grupo de rotas com cabeçalho/menu comum
│           ├── layout.tsx            ← cabeçalho, menu, usuário, botão Sair
│           ├── agendamentos/
│           │   ├── page.tsx          ← "Meus agendamentos" (cliente)
│           │   ├── actions.ts        ← Server Actions: criar, cancelar, atualizar situação
│           │   └── novo/             ← "Novo agendamento" (cliente e admin)
│           ├── conta/                ← "Minha conta": dados + trocar senha (todos)
│           └── admin/
│               ├── clientes/         ← cadastro de empresas e usuários (admin)
│               ├── page.tsx          ← busca a semana OU o mês (?visao=mes) e monta o cabeçalho
│               ├── PainelAgenda.tsx  ← guarda os filtros e alterna Semana / Mês
│               ├── FiltrosAgenda.tsx ← barra de filtros (semana: "ir para a data"; mês: seletores de mês e ano)
│               ├── AgendaSemanal.tsx ← quadro semanal, ocupação e modal de detalhes
│               ├── AgendaMensal.tsx  ← calendário do mês + resumo + janela do dia
│               └── SituacaoSelect.tsx← troca de situação (usado no modal)
│
├── .env.example                      ← modelo das variáveis (copiar para .env.local)
├── next.config.ts                    ← configuração do Next (Cache Components desligado)
└── docs/ARQUITETURA.md               ← este documento
```

> A pasta `(painel)` entre parênteses é um **grupo de rotas** do Next.js. Ela
> não aparece na URL (a rota é `/admin`, não `/painel/admin`) e serve só para
> compartilhar o layout com cabeçalho.

---

## 6. Modelo de dados

### 6.1 Diagrama

```mermaid
erDiagram
    AUTH_USERS ||--|| PERFIS : "1 perfil por usuário"
    EMPRESAS ||--o{ PERFIS : "usuários da empresa"
    EMPRESAS ||--o{ AGENDAMENTOS : "agendamentos da empresa"
    HORARIOS ||--o{ AGENDAMENTOS : "horário reservado"
    AGENDAMENTOS ||--o{ HISTORICO_AGENDAMENTOS : "histórico"

    AUTH_USERS {
        uuid id PK
        text email
    }
    PERFIS {
        uuid id PK "= auth.users.id"
        text nome
        papel_usuario papel "cliente | admin"
        uuid empresa_id FK "null para admin"
        boolean ativo
    }
    EMPRESAS {
        uuid id PK
        text nome
        text cnpj UK
        boolean ativo
    }
    HORARIOS {
        time hora PK "10:00, 11:00, 14:00, 15:00"
        int capacidade "2"
        boolean ativo
    }
    PARAMETROS {
        boolean id PK "linha única"
        text fuso_horario
        time hora_corte "16:00"
        int antecedencia_minima_horas
        int antecedencia_maxima_dias
    }
    AGENDAMENTOS {
        uuid id PK
        bigint codigo UK "número amigável #123"
        uuid empresa_id FK
        date data
        time hora FK
        situacao_agendamento situacao
        text identificacao_carga
        text tipo_veiculo
        text placa
        text observacoes
        timestamptz chegada_em
        timestamptz inicio_atendimento_em
        timestamptz fim_atendimento_em
        timestamptz cancelado_em
        uuid cancelado_por
        text motivo_cancelamento
        uuid criado_por
    }
    HISTORICO_AGENDAMENTOS {
        bigint id PK
        uuid agendamento_id FK
        text acao "criado | reagendado | editado | cancelado | situacao_alterada"
        jsonb dados_anteriores
        jsonb dados_novos
        uuid usuario_id
        timestamptz registrado_em
    }
```

### 6.2 Tabelas

| Tabela | Para que serve | Observações |
|---|---|---|
| `auth.users` | Usuários do login (gerenciada pelo Supabase) | Não mexemos diretamente. Usuários são criados pelo painel do Supabase. |
| `perfis` | Papel (cliente/admin), empresa e status de cada usuário | Criado **automaticamente** por gatilho quando um usuário nasce em `auth.users`, sempre como `cliente` sem empresa. |
| `empresas` | Clientes da JURUÁ LOG | O agendamento pertence à **empresa**, não ao usuário. Todos os usuários da mesma empresa veem os mesmos agendamentos. |
| `horarios` | Grade de horários e capacidade | RN-01/RN-02 como dados. Desativar um horário (`ativo = false`) o tira da tela. |
| `parametros` | Configurações gerais (linha única) | Fuso, horário de corte, antecedência mínima e máxima. |
| `agendamentos` | As reservas | Inclui os horários reais (`chegada_em` etc.), que são a base para medir atraso no futuro dashboard. |
| `historico_agendamentos` | Auditoria (RF-11/RN-08) | Preenchida **só pelo gatilho**. Guarda a foto completa antes e depois (JSON). Ninguém consegue editar nem apagar. |

### 6.3 Situações de um agendamento

```mermaid
stateDiagram-v2
    [*] --> agendado: criar_agendamento
    agendado --> confirmado: admin
    agendado --> em_atendimento: admin (grava chegada)
    confirmado --> em_atendimento: admin
    em_atendimento --> concluido: admin (grava fim)
    agendado --> nao_realizado: admin
    confirmado --> nao_realizado: admin
    agendado --> cancelado: cliente (no prazo) / admin
    confirmado --> cancelado: cliente (no prazo) / admin
    cancelado --> [*]
    concluido --> [*]
```

- **Ocupam vaga:** `agendado`, `confirmado`, `em_atendimento`, `concluido`.
- **Liberam vaga:** `cancelado`, `nao_realizado`.
- Essa definição existe num lugar só: a função `ocupa_vaga()`.
- **"Atrasado" não é uma situação, de propósito.** Uma entrega pode ser
  *concluída com atraso*. O atraso deve ser **calculado** (`chegada_em`
  comparado ao horário previsto) quando o dashboard for construído.
- Hoje o admin pode mover entre quaisquer situações, exceto `cancelado`, que
  tem uma ação própria. Voltar de `nao_realizado` para uma situação que ocupa
  vaga exige que ainda haja vaga.

---

## 7. Regras de negócio no banco

Todas em [supabase/migrations/0001_schema_inicial.sql](../supabase/migrations/0001_schema_inicial.sql).

### 7.1 Funções públicas (chamadas pelo app via `supabase.rpc(...)`)

| Função | Quem usa | O que faz |
|---|---|---|
| `disponibilidade(data)` | todos | Para cada horário: capacidade, vagas ocupadas e se ainda está disponível. Retorna **só contagens**, sem expor agendamentos de outros clientes. |
| `criar_agendamento(data, hora, carga, veículo, placa, obs, empresa_id)` | cliente / admin | O cliente agenda para a própria empresa (o parâmetro `empresa_id` é ignorado). O admin precisa informar a empresa. Valida horário, antecedência e vaga. |
| `editar_agendamento(id, data, hora, carga, …)` | cliente / admin | Edita dados e/ou reagenda. O cliente só troca data/hora até o prazo; os outros dados podem ser editados a qualquer momento enquanto o agendamento estiver ativo. **Ainda não tem tela.** |
| `cancelar_agendamento(id, motivo)` | cliente / admin | O cliente só cancela até o prazo. O admin cancela a qualquer momento, mas **sempre com motivo**, que é exibido ao cliente (desde a 0003). |
| `atualizar_situacao(id, situacao)` | admin | Muda a situação operacional e preenche `chegada_em`, `inicio_atendimento_em` e `fim_atendimento_em` automaticamente. |

### 7.2 Funções internas (não chamáveis pela API)

| Função | Papel |
|---|---|
| `garantir_vaga(data, hora, ignorar_id)` | O coração da RN-07 (ver abaixo) |
| `validar_horario_agendavel(data, hora)` | Horário existe? Não está no passado? Respeita a antecedência mínima e máxima? |
| `prazo_alteracao(data)` | Devolve o instante "dia anterior às `hora_corte`" no fuso da operação |
| `ocupa_vaga(situacao)` | Definição única de "agendamento ativo" |
| `is_admin()` · `minha_empresa()` | Usadas nas políticas de RLS |
| `prazo_cliente(a)` · `dentro_do_prazo(a)` | **Campos calculados.** A tela pede `select("*, prazo_cliente, dentro_do_prazo")` e recebe o prazo já calculado pelo banco. |
| `criar_empresa` · `atualizar_empresa` · `atualizar_usuario` · `listar_usuarios` | **Só admin** (0004). Cadastro de empresas (CNPJ validado e formatado; CNPJ antigo inalterado é mantido) e vínculo/ativação de usuários. `listar_usuarios` traz e-mail e último acesso de `auth.users`. O admin não pode desativar a si mesmo. |
| `criar_agendamento` / `editar_agendamento` (recriadas na 0005) | Ganharam `p_peso_toneladas` (0,01–100), `p_transportadora` (até 150) e `p_temperatura` (`seco`, `resfriado`, `congelado`, `resfriado_congelado`); o tipo de veículo é validado contra a lista **Caminhão, Container e Carreta** (0006). Nomes antigos (Truck, Toco, VUC, Van / utilitário) são convertidos para "Caminhão" por um gatilho ao gravar, para versões antigas do app não quebrarem. Os parâmetros novos são **opcionais no banco** e `p_placa` segue aceito, para a versão anterior do app continuar funcionando durante a publicação; a obrigatoriedade é exigida pela tela e, depois, pelo banco numa migração posterior. |
| `criar_agendamento(..., p_anexos)` · `adicionar_anexos` · `remover_anexo` (0007) | **Notas fiscais (PDF/XML).** Os arquivos ficam no bucket **privado** `notas-fiscais` do Storage, em `<empresa_id>/<uuid>.<pdf|xml>`; o navegador envia direto ao Storage (as regras de acesso de `storage.objects` só deixam cada empresa ler/gravar a própria pasta; o admin, todas). `criar_agendamento` recebe a lista e vincula os arquivos **na mesma transação** (confere no Storage que o arquivo existe, é da pasta da empresa, foi enviado por quem está agendando e não está vinculado a outro). 1 a 10 por agendamento; tipo e tamanho (10 MB) barrados pelo próprio bucket. Cliente adiciona/remove até o prazo; admin sempre; nunca abaixo de 1. Arquivo vinculado não pode ser apagado direto do Storage — `remover_anexo` desvincula e devolve o caminho para o app apagar. `p_anexos` é opcional no banco por compatibilidade (o formulário exige). |
| `minha_empresa()` (alterada na 0004) | Passa a ignorar empresas **inativas**: desativar uma empresa bloqueia todos os usuários dela. |
| `cancelado_pela_operacao(a)` | **Campo calculado** (0003). Diz ao cliente se quem cancelou foi a operação. É `security definer` porque precisa ler o perfil do admin, que a RLS esconde do cliente, e devolve só verdadeiro/falso. |

### 7.3 Como funciona a proteção contra sobre-reserva (RN-07)

```sql
perform pg_advisory_xact_lock(hashtextextended('vaga:' || data || ' ' || hora, 0));
-- só depois do lock:
select count(*) ... where data = ... and hora = ... and ocupa_vaga(situacao);
if ocupadas >= capacidade then raise exception 'Horário indisponível...';
```

1. Antes de contar as vagas, a transação pega um **lock exclusivo daquela
   data+horário** (por exemplo, "03/12 às 10h").
2. Uma segunda requisição para o mesmo horário **espera na fila** até a
   primeira terminar (commit). Só então ela conta e já enxerga a reserva
   anterior.
3. O lock vale só para aquela combinação. Pedidos para outros horários ou
   outras datas não esperam.
4. O lock é liberado automaticamente no fim da transação.

O reagendamento (`editar_agendamento`) usa a mesma função, ignorando o próprio
agendamento na contagem.

### 7.4 Prazo de cancelamento e reagendamento (RN-04/RN-05)

```
prazo = (data_agendada − 1 dia) às hora_corte, no fuso parametros.fuso_horario
permitido se: agora < prazo
```

- Agendamento em 03/12 → prazo em 02/12 às 16:00:00. Às 15:59:59 o
  cancelamento é permitido; às 16:00:00 é bloqueado.
- O "dia anterior" é **corrido**: uma entrega na segunda-feira tem prazo no
  domingo às 16h. Isso ainda está pendente de confirmação com o cliente.

### 7.5 Histórico automático (RN-08)

O gatilho `agendamentos_historico` roda depois de todo INSERT/UPDATE em
`agendamentos` e grava em `historico_agendamentos`:

- a **ação**, deduzida automaticamente: `criado`, `cancelado`,
  `situacao_alterada`, `reagendado` ou `editado`;
- a linha completa **antes** e **depois** (JSON);
- **quem** fez (`auth.uid()`) e **quando**.

Qualquer nova função que altere agendamentos ganha histórico de graça.

---

## 8. Segurança: RLS e permissões

### 8.1 Políticas de RLS (quem vê quais linhas)

| Tabela | Política de leitura |
|---|---|
| `parametros`, `horarios` | Qualquer usuário logado |
| `empresas` | Admin vê todas; cliente vê só a sua |
| `perfis` | Cada um vê o próprio; admin vê todos |
| `agendamentos` | Admin vê todos; cliente vê os da sua empresa |
| `historico_agendamentos` | Admin vê tudo; cliente vê o histórico dos agendamentos da sua empresa |

Não existe política de INSERT/UPDATE/DELETE em nenhuma tabela: a escrita é só
via funções (`security definer`), que rodam com privilégio elevado **depois**
de validar o usuário.

### 8.2 Permissões (GRANT): atenção

O Postgres tem duas camadas de controle de acesso:

1. **GRANT:** o papel pode acessar a tabela?
2. **RLS:** quais linhas ele enxerga?

**O projeto Supabase usado aqui não dá GRANT automático em tabelas novas.** Por
isso existe a [0002_permissoes.sql](../supabase/migrations/0002_permissoes.sql):
ela concede `SELECT` nas tabelas e `EXECUTE` nas funções auxiliares ao papel
`authenticated`. O papel `anon` (não logado) não recebe nada.

> ⚠️ **Toda tabela ou função nova precisa do GRANT correspondente.** Sem ele, o
> erro é `permission denied for table X (42501)`, e no login isso aparece como
> a tela "Acesso não liberado". Foi exatamente o problema que enfrentamos na
> primeira subida.

### 8.3 Chaves do Supabase

| Chave | Onde usar | Observação |
|---|---|---|
| **Publishable key** (`sb_publishable_…`) | `.env.local` / Vercel | Pode ficar visível no navegador; a segurança vem da RLS |
| **Secret key** (`sb_secret_…`) | `SUPABASE_SECRET_KEY` no `.env.local` / Vercel — **sem** `NEXT_PUBLIC_` | Ignora a RLS. Usada **só** em `src/lib/supabase/admin.ts` (marcado `server-only`: o build falha se for importado numa tela) e **só** para criar/apagar logins. Toda ação que a usa chama `exigirAdmin()` antes. Nunca no git nem no front-end. |

### 8.4 Cadastro de usuários

- O autocadastro está **desligado** no Supabase (Authentication → Sign In /
  Providers).
- Mesmo que alguém consiga criar uma conta, ela nasce como `cliente` **sem
  empresa**: não vê nem agenda nada e cai na tela "Acesso não liberado".
- O papel **nunca** vem de dados enviados pelo usuário. Só um admin, via SQL,
  promove alguém.
- Logins de clientes são criados pelo admin na tela **Clientes**: o servidor
  confere que é admin, cria o login confirmado com a chave secreta, o gatilho
  cria o perfil e `atualizar_usuario` vincula à empresa. Se o vínculo falhar,
  o login é apagado (nada fica pela metade).

---

## 9. Front-end (Next.js)

### 9.1 Particularidades do Next.js 16

Esta versão tem mudanças em relação ao Next que você talvez conheça:

- O antigo `middleware.ts` agora se chama **`proxy.ts`**.
- `cookies()`, `headers()`, `params` e `searchParams` são **assíncronos**
  (use `await`).
- Os tipos `PageProps<"/rota">` e `LayoutProps<"/rota">` são gerados
  automaticamente.
- **Cache Components foi desligado** em `next.config.ts`: todas as telas
  dependem do usuário e de vagas em tempo real.
- A documentação da versão instalada fica em `node_modules/next/dist/docs/`.
  Consulte-a antes de usar APIs novas.

### 9.2 Autenticação no front

| Arquivo | Responsabilidade |
|---|---|
| `src/proxy.ts` | Em toda requisição: renova os cookies de sessão, manda quem não está logado para `/login` e tira quem já está logado de `/login` |
| `src/lib/sessao.ts` | `obterSessao()` (usuário + perfil, memoizado por requisição), `exigirSessao()` e `exigirAdmin()` |
| `src/app/login/actions.ts` | `entrar` (`signInWithPassword`) e `sair` |

Para proteger uma página nova, comece o componente com:

```tsx
const { perfil } = await exigirSessao(); // qualquer usuário com perfil ativo
// ou
await exigirAdmin();                      // só administradores
```

### 9.3 Padrão de leitura e escrita

**Leitura** (Server Components): consulta direta, e a RLS filtra.

```tsx
const supabase = await createClient();
const { data } = await supabase.from("agendamentos").select("*").eq("data", hoje);
```

**Escrita** (Server Actions em `actions.ts`): sempre via RPC.

```ts
const { data, error } = await supabase.rpc("cancelar_agendamento", { p_id: id, p_motivo: motivo });
if (error) return { erro: error.message };   // mensagem já vem em português do banco
revalidatePath("/agendamentos");             // atualiza as telas afetadas
```

### 9.4 Rotas

| URL | Quem | Arquivo |
|---|---|---|
| `/login` | público | `app/login/page.tsx` |
| `/` | logado | redireciona: admin → `/admin`, cliente → `/agendamentos` |
| `/agendamentos` | cliente | lista (abas Próximos/Anteriores) + cancelar |
| `/agendamentos/novo` | cliente / admin | data → horários com vagas → dados da entrega |
| `/admin?visao=mes&mes=AAAA-MM` | admin | calendário limpo (fundo branco, linhas finas, fim de semana levemente sombreado). Cada dia mostra só o número e um selo com a quantidade de agendamentos, em tons suaves conforme a ocupação real (verde com vagas / âmbar quase cheio ≥ 75% / laranja lotado). Painel lateral com o **resumo do mês** (entregas, % de ocupação, concluídas, não realizadas, canceladas — separando as da operação — e dias lotados) e a lista **Atenção** (próximos dias lotados ou quase cheios). Clicar num dia abre uma **janela com os agendamentos do dia** agrupados por horário (empresa, carga, placa, situação, motivo de cancelamento), com os botões "Gerenciar na semana" (`?semana=…&dia=…`) e "Agendar neste dia". Os dados da janela já vêm na consulta do mês, então ela abre sem nova ida ao Supabase. Os filtros são mantidos ao alternar Semana/Mês. Se a consulta passar de 1.000 linhas (limite do Supabase), a tela avisa. |
| `/admin?semana=AAAA-MM-DD` | admin | quadro semanal (dom–sáb) por dia × horário; cartão clicável abre detalhes, troca de situação e cancelamento. Filtros de cliente/situação são feitos na tela, sem recarregar |
| `/admin/clientes` | admin | abas Empresas / Usuários: cadastrar, editar, ativar/desativar; ao criar usuário, mostra as credenciais para copiar |
| `/conta` | todos | dados do usuário + trocar senha (confere a senha atual) |
| `/sem-acesso` | logado sem perfil, perfil inativo ou empresa inativa | explicação + diagnóstico (só em desenvolvimento) |

---

## 10. Guia de modificações (receitas)

### 10.0 Regras de ouro

1. **Nunca edite uma migração que já foi aplicada no Supabase.** Crie um
   arquivo novo, com o próximo número: `0003_descricao.sql`, `0004_…`.
2. Rode a nova migração no **SQL Editor** do Supabase (New query → colar →
   Run).
3. Tabela ou função nova? **Inclua o GRANT** ([§8.2](#82-permissões-grant--atenção))
   e, se for tabela, **ative a RLS e crie as políticas**.
4. Atualize/adicione casos em `supabase/tests/regras.test.mjs` e rode
   `npm run test:db`. O teste aplica todas as migrações em ordem, num modo
   "estrito" igual ao do seu Supabase.
5. Antes de commitar: `npx tsc --noEmit`, `npm run lint` e `npm run build`.

### 10.1 Mudar horários ou capacidade (sem código)

```sql
-- capacidade das 10h passa a 3
update horarios set capacidade = 3 where hora = '10:00';

-- novo horário às 16h
insert into horarios (hora, capacidade) values ('16:00', 2);

-- desativar um horário (some da tela; agendamentos existentes permanecem)
update horarios set ativo = false where hora = '11:00';
```

> Para que fique registrado, prefira colocar essas mudanças também num arquivo
> de migração.

### 10.2 Mudar parâmetros (fuso, corte, antecedência)

```sql
update parametros set fuso_horario = 'America/Manaus';      -- confirmar o fuso oficial!
update parametros set hora_corte = '15:00';
update parametros set antecedencia_minima_horas = 24;       -- só agenda com 24h de antecedência
update parametros set antecedencia_maxima_dias = 30;
```

### 10.3 Cadastrar uma empresa e um usuário cliente

**Pela tela (recomendado):** Admin → **Clientes** → "+ Nova empresa" e depois
"+ Novo usuário" (nome, e-mail, empresa, senha provisória). Copie os dados de
acesso exibidos e envie ao cliente, que troca a senha em **Minha conta**.

**Pelo SQL (alternativa):**

1. Supabase → Authentication → Users → **Add user** (marcar *Auto Confirm User*).
2. SQL Editor:

```sql
insert into empresas (nome, cnpj) values ('Transportadora X', '33.333.333/0001-33');

update perfis set
  empresa_id = (select id from empresas where cnpj = '33.333.333/0001-33'),
  nome = 'Fulano da Transportadora X'
where id = (select id from auth.users where email = 'fulano@transportadorax.com');
```

Para promover alguém a administrador: `update perfis set papel = 'admin' where id = (...)`.
Para bloquear um acesso: `update perfis set ativo = false where id = (...)`.

### 10.4 Adicionar um campo na entrega (ex.: "nota fiscal")

É a modificação mais comum, e tem uma armadilha.

**1. Migração `0003_campo_nota_fiscal.sql`:**

```sql
alter table agendamentos add column nota_fiscal text;

-- ⚠️ A ASSINATURA da função muda (novo parâmetro). "create or replace" com
-- parâmetros diferentes cria uma SEGUNDA função (sobrecarga) em vez de
-- substituir. Por isso: DROP da antiga + CREATE da nova + GRANT de novo.
drop function criar_agendamento(date, time, text, text, text, text, uuid);

create function criar_agendamento(
  p_data date, p_hora time, p_identificacao_carga text,
  p_tipo_veiculo text default null, p_placa text default null,
  p_observacoes text default null, p_empresa_id uuid default null,
  p_nota_fiscal text default null                      -- novo
) returns agendamentos
language plpgsql security definer set search_path = public
as $$
  -- copie o corpo atual da 0001 e inclua nota_fiscal no INSERT
$$;

revoke execute on function criar_agendamento(date, time, text, text, text, text, uuid, text) from public, anon;
grant  execute on function criar_agendamento(date, time, text, text, text, text, uuid, text) to authenticated;
```

Faça o mesmo em `editar_agendamento` se o campo for editável.

**2. Front-end:**
- `src/lib/tipos.ts`: adicione `nota_fiscal: string | null` em `Agendamento`.
- `src/app/(painel)/agendamentos/novo/NovoAgendamentoForm.tsx`: adicione o `<input name="nota_fiscal">`.
- `src/app/(painel)/agendamentos/actions.ts`: em `criarAgendamento`, inclua `p_nota_fiscal: texto(fd, "nota_fiscal")`.
- Exiba o campo nas listas (`agendamentos/page.tsx` e o modal em `admin/AgendaSemanal.tsx`).

### 10.5 Criar uma tabela nova (ex.: ocorrências, RF-09)

Modelo a seguir (`0003_ocorrencias.sql`):

```sql
create type tipo_ocorrencia as enum ('atraso', 'nao_comparecimento', 'impacto');

create table ocorrencias (
  id             uuid primary key default gen_random_uuid(),
  tipo           tipo_ocorrencia not null,
  descricao      text not null,
  horario_real   timestamptz,
  registrado_por uuid not null references auth.users (id),
  registrado_em  timestamptz not null default now()
);

-- Uma ocorrência pode afetar vários agendamentos (N:N)
create table ocorrencia_agendamentos (
  ocorrencia_id  uuid references ocorrencias (id) on delete cascade,
  agendamento_id uuid references agendamentos (id),
  primary key (ocorrencia_id, agendamento_id)
);

-- 1) RLS
alter table ocorrencias enable row level security;
alter table ocorrencia_agendamentos enable row level security;
create policy "admin lê ocorrências" on ocorrencias for select to authenticated using (is_admin());
create policy "admin lê vínculos"   on ocorrencia_agendamentos for select to authenticated using (is_admin());

-- 2) GRANT (sem isso: permission denied!)
grant select on ocorrencias, ocorrencia_agendamentos to authenticated;

-- 3) Escrita via função (security definer) que valida is_admin()
create function registrar_ocorrencia(...) returns ocorrencias ...;
revoke execute on function registrar_ocorrencia(...) from public, anon;
grant  execute on function registrar_ocorrencia(...) to authenticated;
```

### 10.6 Criar uma tela nova

1. Crie a pasta em `src/app/(painel)/minha-tela/` com um `page.tsx`. Ela já
   ganha o cabeçalho.
2. Comece com `await exigirSessao()` ou `await exigirAdmin()`.
3. Leia dados com `supabase.from(...)` e escreva via Server Action + `supabase.rpc(...)`.
4. Adicione o link no menu em `src/app/(painel)/layout.tsx` (array `links`).

### 10.7 Mudar o visual

O visual segue o guia [`mongodb-design.md`](../mongodb-design.md): verde vivo
(`brand`) nos botões principais, petróleo profundo (`teal-deep`) nas faixas
escuras (cabeçalho e login), superfícies brancas, botões em pílula e cartões
com cantos de 12px.

- **Paleta (tokens):** `@theme` em `src/app/globals.css`. Trocar um valor ali
  muda o app inteiro. Os principais são `brand`, `brand-dark` (links e foco),
  `teal-deep`, `ink`, `slate`, `steel`, `hairline`, `surface`, `aviso` e `erro`.
  Viram classes do Tailwind (`bg-brand`, `text-steel`, `border-hairline`…).
  **Não use cores soltas do Tailwind** (`zinc-500`, `blue-600`…), use os tokens.
- **Classes reutilizáveis** (em `globals.css`): `.botao` (pílula verde),
  `.botao-secundario` (pílula com contorno), `.botao-escuro` (sobre fundo escuro),
  `.campo` (44px), `.rotulo`, `.sobrelinha` (rótulo em caixa alta acima de títulos),
  `.link` e `.cartao`.
- **Fontes:** Figtree (substituta gratuita da Euclid Circular A) e Source Code Pro
  para placas e códigos, em `src/app/layout.tsx`.
- **Logo:** `src/components/Logo.tsx`.
- **Situações:** rótulos e cores dos selos em `SITUACOES` (`src/lib/formatos.ts`).
  As cores dos cartões da agenda ficam em `COR_CARTAO` (`admin/AgendaSemanal.tsx`).

---

## 11. Testes e verificação

| Comando | O que verifica |
|---|---|
| `npm run test:db` | 33 testes das regras de negócio num PostgreSQL embutido (PGlite): capacidade, horários, antecedência, isolamento entre clientes, reagendamento, prazos, situação e histórico. Aplica **todas** as migrações em ordem, sem permissões automáticas, igual ao seu Supabase. |
| `npx tsc --noEmit` | Tipos TypeScript |
| `npm run lint` | Qualidade do código (ESLint) |
| `npm run build` | Build de produção (o mesmo que a Vercel roda) |
| `npm run dev` | Sistema local em http://localhost:3000 |

**Limitação do teste:** o PGlite tem uma conexão só, então os testes validam a
*lógica* da capacidade, mas não disputam a vaga em paralelo de verdade. A
proteção contra concorrência vem do lock do PostgreSQL ([§7.3](#73-como-funciona-a-proteção-contra-sobre-reserva-rn-07)).
Um teste de carga real contra o Supabase é uma boa adição futura.

---

## 12. Problemas conhecidos e lições aprendidas

| Sintoma | Causa | Solução |
|---|---|---|
| `npm.ps1 não pode ser carregado` no PowerShell | Política de execução do Windows | `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned` (uma vez) |
| Tela **"Acesso não liberado"** | Usuário sem perfil, perfil inativo **ou falta de GRANT** | Em desenvolvimento, a própria tela mostra o motivo exato no quadro amarelo |
| `permission denied for table X (42501)` | Tabela/função sem GRANT para `authenticated` | Adicionar o GRANT numa nova migração ([§8.2](#82-permissões-grant--atenção)) |
| Cliente aparece **"Sem empresa vinculada"** | O seed rodou antes de o usuário ser criado | Rodar o `seed.sql` de novo (é idempotente) |
| Página fica carregando "para sempre" após o login | (Corrigido) loop de redirecionamento entre `/login` e `/` | Hoje, usuário sem perfil vai para `/sem-acesso` |
| Supabase "fora do ar" depois de dias sem uso | Pausa do plano gratuito | Painel do Supabase → *Restore project* |

---

## 13. Próximos passos

**Funcionalidades (por prioridade sugerida):**

1. Tela de **editar/reagendar** (a função `editar_agendamento` já existe e está testada).
2. Tela de **histórico** de cada agendamento (os dados já estão sendo gravados).
3. **Ocorrências** (RF-09): ver o modelo em [§10.5](#105-criar-uma-tabela-nova-ex-ocorrências-rf-09).
4. **Dashboard** (RF-10): volume, concluídas, atrasos (calculados via `chegada_em`), não realizadas e ocupação.
5. **Bloqueio de datas** (feriados, inventário) e redução pontual de capacidade.
6. Telas de **gestão de empresas e usuários** para o admin, que hoje é feita via SQL.
7. **Notificações** por e-mail (confirmação e alteração/cancelamento feitos pelo admin).

**Infraestrutura:**

- Publicar na Vercel ([README](../README.md#3-publicar-na-vercel-gratuito)).
- Adotar a **Supabase CLI** para aplicar as migrações automaticamente em vez de
  copiar e colar no SQL Editor.
- Gerar os tipos TypeScript a partir do banco (`supabase gen types`) para
  substituir os tipos escritos à mão em `src/lib/tipos.ts`.

**Pendências com o cliente** (todas viram parâmetro ou ajuste pequeno):
fuso oficial · corte em dia corrido ou útil · antecedência mínima/máxima ·
limite global ou por cliente · campos obrigatórios da entrega · política de
não comparecimento.
