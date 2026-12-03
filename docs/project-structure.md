# Estrutura do repositório

Este documento diz o que existe em cada pasta e arquivo. Ao criar ou apagar um arquivo, atualize a linha correspondente.

## Front e back no mesmo repositório

Sim. É um monorepo com dois pacotes: `apps/web` (o micro frontend, que o shell carrega) e `apps/api` (a API do módulo). Cada módulo da plataforma tem frontend, API e banco próprios (ADR-007 do shell), e aqui os dois ficam juntos para o time mudar tela, rota e contrato no mesmo merge request. O contrato liga os dois: a API gera o `openapi.json`, e o cliente do web é gerado dele.

## Mapa

```text
.
├── apps/
│   ├── api/                 API NestJS + Prisma (porta 3002)
│   │   ├── prisma/          esquema do banco, migrations e seed
│   │   ├── src/             código da API (ver abaixo)
│   │   └── test/            testes e2e
│   └── web/                 micro frontend React (porta 5175)
│       └── src/             app, telas, componentes, lib e estilos
├── docs/                    requisitos, contrato, backlog, planejamento, arquitetura e decisões
├── prototype/               protótipo clicável, só como referência de interface
├── scripts/                 banco, contrato, ambiente e dev (5 arquivos)
├── .github/workflows/       CI
└── openapi.json             contrato gerado pela API
```

## Raiz

| Arquivo | Para quê |
| --- | --- |
| `.git-blame-ignore-revs` | Commits só de formatação, que o `git blame` (e o GitHub) pulam. |
| `.env.example` | Modelo das variáveis de ambiente (portas, banco, origem do shell, autenticação de desenvolvimento). Copie para `.env`, que não vai para o Git. |
| `.gitignore` | O que o Git ignora: dependências, builds, `.env`, arquivos gerados pelo Module Federation e pelo TypeScript. |
| `.prettierrc.json` | Formatação do Prettier: 120 colunas, aspas simples, ponto e vírgula e vírgula final. |
| `.prettierignore` | O que o Prettier não formata: gerados (`openapi.json` e o cliente do Orval), protótipo, migrations publicadas e Markdown. |
| `.nvmrc` | Versão do Node usada no projeto e na CI (24). |
| `README.md` | Porta de entrada: o que é o projeto, como rodar, convenções e portas. |
| `compose.yaml` | Sobe só o PostgreSQL do módulo (porta 5434) com Docker Compose. |
| `openapi.json` | Contrato da API gerado pela própria API (`pnpm api:generate`). Não editar à mão; a CI barra divergência. |
| `orval.config.cjs` | Configura o Orval, que gera o cliente TypeScript do web a partir do `openapi.json`. |
| `package.json` | Raiz do monorepo: versão do pnpm e do Node e todos os comandos (`dev`, `lint`, `format`, `test`, `db:*`, `api:*`). |
| `pnpm-lock.yaml` | Versões exatas das dependências. Versionado para a CI instalar sempre o mesmo. |
| `pnpm-workspace.yaml` | Declara os pacotes do monorepo (`apps/*`). |
| `turbo.json` | Orquestra `lint`, `typecheck`, `test` e `build` nos dois pacotes. |

## CI e scripts

### Fluxos de CI (`.github/workflows/`)

| Arquivo | Para quê |
| --- | --- |
| `ci.yml` | CI a cada merge request e push: lint, formatação (Prettier), tipos, testes, migrations e seed num PostgreSQL de teste, e2e com banco, sincronia do contrato e build do remote. |
| `prisma-migrations.yml` | CI das migrations: sobe um PostgreSQL temporário e confere que o esquema e as migrations estão iguais. |

### Scripts (`scripts/`)

Cada script agrupa subcomandos relacionados; os comandos do `package.json` (`pnpm db:up`, `pnpm api:check` etc.) chamam esses arquivos. Sem argumento válido, o script mostra o uso.

| Arquivo | Para quê |
| --- | --- |
| `lib.mjs` | Funções comuns: validar versões de Node e pnpm, ler e validar o `.env`, checar porta livre e executar comandos. |
| `db.mjs` | Banco do módulo: `setup` (tudo de uma vez; rode `pnpm run setup`), `up`, `down`, `migrate`, `seed`, `reset` (apaga o banco local e o recria com o seed), `studio`, `check` (esquema x migrations, usado na CI) e `deploy` (produção). |
| `api.mjs` | Contrato da API: `generate` (gera o `openapi.json` e o cliente do web) e `check` (falha se algo está desatualizado, usado na CI). |
| `check.mjs` | Verificações de ambiente: `runtime` (versões) e `env` (`.env`). |
| `dev.mjs` | Sobe a API e o módulo juntos (`pnpm dev`), checando versões, `.env` e portas livres. Ctrl+C (ou a parada de um dos dois) encerra a árvore inteira de processos, sem deixar a API presa na porta. |

## Documentação (`docs/`)

### Arquivos

| Arquivo | Para quê |
| --- | --- |
| `README.md` | Índice da documentação. |
| `api-contract.md` | Contrato de APIs v0.12: APIs consumidas e expostas, eventos, segurança, erros e as decisões adotadas. Pode ser compartilhado com o cliente. |
| `architecture.md` | Como o módulo se encaixa no shell, como o código está organizado, o que está pronto ou ainda responde 501 e as decisões adotadas. |
| `backlog.md` | Épicos e histórias com critérios de aceite. Interno. |
| `requirements.md` | Requisitos v2.1: funcionais, regras de negócio, não funcionais, escopo e as decisões dos pontos em aberto. Pode ser compartilhado com o cliente. |
| `sprint-planning.md` | Planejamento básico das sprints, capacidade, rituais e modelo. Interno. |

## API (`apps/api/`)

Configuração, banco e testes:

| Arquivo | Para quê |
| --- | --- |
| `eslint.config.mjs` | Regras de lint da API. |
| `nest-cli.json` | Configuração do Nest CLI (build). |
| `package.json` | Dependências e comandos da API (`build`, `dev`, `test`, `test:e2e`, `prisma:generate`). |
| `prisma/migrations/20261105000000_initial_schema/migration.sql` | Migration inicial, gerada do esquema (19 tabelas). |
| `prisma/migrations/20261105100000_review_schema_and_outbox_retry/migration.sql` | Revisão do esquema: contadores de código por clínica, campos de tentativa do outbox, cache de usuário só com id, nome e perfil, e regras que o Prisma não expressa (saldo de lote nunca negativo, custos e prazos não negativos, um alerta aberto por insumo e tipo). |
| `prisma/migrations/20261126000000_receipt_reversal/migration.sql` | Estorno da nota (E-31): liga o lançamento de entrada à nota (`receiptId`) e guarda o contador de lançamentos do lote (`lotMovementCount`), que prova que o lote não foi movimentado depois da entrada; preenche os dois nas entradas já gravadas. |
| `prisma/migrations/migration_lock.toml` | Trava o provedor de banco das migrations (PostgreSQL). Gerado pelo Prisma. |
| `prisma/schema.prisma` | Esquema do banco: clínicas, insumos, lotes, livro de movimentações, notas, alertas, auditoria, outbox, fila de descarte e outros (19 tabelas). |
| `prisma/seed.mjs` | Seed de desenvolvimento: parâmetros padrão, os usuários da sessão de desenvolvimento no cache de usuários e três clínicas com IDs fixos; Odontologia e Fisioterapia com categorias, insumos, lotes (inclusive um vencido e um a vencer) e movimentações coerentes com os saldos. Pode rodar de novo sem duplicar. |
| `test/*.e2e-spec.ts` | Testes e2e (ver a tabela abaixo). Os que dizem "banco" só rodam com `TEST_DATABASE_URL`, num banco com as migrations aplicadas; os demais simulam o banco. |
| `tsconfig.build.json` | TypeScript do build: exclui os testes. |
| `tsconfig.json` | TypeScript da API (decorators ligados, modo estrito). |
| `tsconfig.test.json` | TypeScript dos testes (tipos do Vitest). |
| `vitest.config.mts` | Testes unitários: `src/**/*.spec.ts`. |
| `vitest.e2e.config.mts` | Testes e2e: `test/**/*.e2e-spec.ts`. |

### Código (`apps/api/src/`)

Arquivos de base:

| Arquivo | Para quê |
| --- | --- |
| `app.module.ts` | Módulo raiz: junta configuração, banco, acesso, eventos e todas as funcionalidades, filtro de erro e interceptadores. |
| `generate-openapi.ts` | Gera o `openapi.json` sem precisar de banco (usado por `pnpm api:generate`). |
| `main.ts` | Inicia a API: aplica a configuração HTTP, liga o Swagger fora de produção e o despachante do outbox. |
| `http-setup.ts` | Configuração HTTP usada pelo `main.ts` e pelos testes: prefixo `/api/v1`, cabeçalhos de segurança (helmet), validação e CORS para o shell. |
| `openapi.ts` | Monta o documento OpenAPI e a página do Swagger (`/api/v1/docs`). |

Testes e2e (`apps/api/test/`):

| Arquivo | Para quê |
| --- | --- |
| `access-by-profile.e2e-spec.ts` | Quem acessa cada rota por perfil e por clínica (banco simulado). |
| `auth.e2e-spec.ts` | Autenticação pelo token do IAM: token válido, inválido e ausente (banco simulado). |
| `catalog.e2e-spec.ts` | Banco: unidades, categorias e insumos (E-01 a E-08), com auditoria. |
| `clinic-lock-deadlock.e2e-spec.ts` | Banco: entrada, devolução e estorno de nota concorrendo com a retirada, sem deadlock; inclui entrada de dois lotes em ordem contrária à de validade contra retiradas pelos dois. |
| `dev-clinics.e2e-spec.ts` | Banco: `GET /dev/clinics` lista só as clínicas ativas e dá 404 sem `DEV_AUTH_ENABLED`. |
| `dashboard.e2e-spec.ts` | Quem acessa o painel e o consumo semanal (banco simulado). |
| `entries-reversals-warnings.e2e-spec.ts` | Banco: avisos da retirada (RN-09, RN-10), estorno de saída (E-25), entrada (E-27) e nível crítico. |
| `expired-lots-write-off.e2e-spec.ts` | Rota da baixa de lotes vencidos (E-23): permissão e corpo (banco simulado). |
| `http-setup.e2e-spec.ts` | Configuração HTTP de produção: cabeçalhos de segurança, CSP desligada só com o Swagger, CORS do shell e prefixo `/api/v1` (banco simulado). |
| `health.e2e-spec.ts` | `/health/live` sem login e rota de negócio com 401; com banco, também `/health/ready`. |
| `idempotency.e2e-spec.ts` | Banco: `Idempotency-Key` (repetição, conflito, retenção de 72 h e reenvio simultâneo). |
| `incorrect-receipts.e2e-spec.ts` | Rotas dos recebimentos incorretos: permissão e corpo (banco simulado). |
| `inventory-adjustments.e2e-spec.ts` | Rota do ajuste de inventário (E-26): permissão e corpo (banco simulado). |
| `me-permissions.e2e-spec.ts` | `GET /me/permissions` por perfil (banco simulado). |
| `no-monetary-values.e2e-spec.ts` | Banco: nenhuma resposta leva valor monetário a quem não tem o escopo orçamentário (RN-15). |
| `outbox.e2e-spec.ts` | Banco: gravação, envio, falha, fila de descarte e retenção de 7 dias do outbox. |
| `pending-requests.e2e-spec.ts` | Rota das requisições em aberto (E-32) por perfil (banco simulado). |
| `receipt-notes.e2e-spec.ts` | Banco: lista (E-28) e detalhe (E-29) das notas de recebimento. |
| `receipt-reversal.e2e-spec.ts` | Banco: estorno da nota (E-31), reenvio simultâneo e recusa quando algum lote foi movimentado. |
| `review-fixes.e2e-spec.ts` | Banco: usuário inativo no IAM, clínica inativa nas saídas e ajustes, código sem diferença de maiúsculas, estorno em insumo inativo e lotes zerados (E-13). |
| `roles.e2e-spec.ts` | Quem lê e edita a matriz de permissões (E-51, E-52) (banco simulado). |
| `route-security.e2e-spec.ts` | Revisão de segurança por código: toda rota exige permissão, exceto as públicas e as listadas. |
| `settings.e2e-spec.ts` | Banco: parâmetros de cálculo (E-53, E-54), alteração parcial e valores preservados após erro. |
| `stock.e2e-spec.ts` | Banco: saldos (E-12) e lotes (E-13), filtros, ordenação, cursor, isolamento entre clínicas e acesso por perfil. |
| `withdrawals-movements.e2e-spec.ts` | Banco: retirada com FEFO (E-18), devolução (E-24) e livro de movimentações (E-39). |

Pastas de apoio:

| Arquivo | Para quê |
| --- | --- |
| `access/access.decorators.ts` | `@Public()`, `@RequirePermissions(...)` e `@CurrentAuth()`. |
| `access/access.module.ts` | Liga os dois guards a todas as rotas e disponibiliza o verificador de token, o cache de usuários e a matriz de permissões. |
| `access/auth-context.ts` | Tipo de quem chama: usuário, perfil, clínicas e chave de visão orçamentária. |
| `access/auth.guard.ts` | Identifica o chamador pelo token JWT do IAM ou, só em desenvolvimento, pelos cabeçalhos `x-dev-*`. Usuário inativado no IAM recebe 403 `USER_INACTIVE`. |
| `access/permission-matrix.service.ts` | Matriz de permissões em memória, lida de `role_permissions` ao subir e trocada pela E-52, com auditoria (RF-03). |
| `access/permission-matrix.service.spec.ts` | Testes da matriz e das regras de troca (superuser mantém `stock:admin`). |
| `access/permissions.guard.ts` | Confere o escopo exigido pela rota e o vínculo do usuário com a clínica (`STOCK_CLINIC_FORBIDDEN`). |
| `access/permissions.spec.ts` | Testes da matriz (por exemplo, o Controlador não opera o estoque). |
| `access/permissions.ts` | Escopos `stock:*` e a matriz padrão de permissões por perfil. |
| `access/profile.ts` | Os quatro perfis: superuser, admin, warehouse, budget-controller. |
| `access/profile-db.ts` | Converte os perfis entre o texto da API e o enum do banco. |
| `access/require-auth.ts` | Estreita o `@CurrentAuth()` opcional para um `AuthContext`. |
| `access/token-claims.ts` | Converte as claims do token (`sub`, `profile`, `clinic_ids`) no `AuthContext`; com teste ao lado. |
| `access/token-verifier.ts` | Valida o token do IAM (assinatura pelo JWKS, emissor e audiência); com teste ao lado. |
| `access/user-cache.service.ts` | Cache de usuários do IAM (id, nome, perfil e se está ativo), mantido pelos eventos `iam.user.*`; com teste ao lado. |
| `common/catalog-transaction.ts` | `catalogTransaction` (trava a linha da clínica e serializa o catálogo) e `assertClinicActive`, que recusa movimentação em clínica inativa (409 `CLINIC_INACTIVE`). |
| `common/dto/keyset-cursor.ts` | Cursor de paginação por chave, preso ao escopo da consulta; usado por insumos, movimentações e notas. Com teste ao lado. |
| `common/dto/pagination.dto.ts` | Parâmetros e resposta de paginação. |
| `common/dto/problem-details.dto.ts` | Formato de erro (RFC 9457) exposto no OpenAPI. |
| `common/filters/problem-details.filter.spec.ts` | Testes do filtro de erro. |
| `common/filters/problem-details.filter.ts` | Converte qualquer erro em resposta `application/problem+json`. |
| `common/idempotency/idempotency.spec.ts` | Testes do interceptador de idempotência. |
| `common/idempotency/ledger-conflict.ts` | Converte a chave repetida no livro (P2002) em 409 `IDEMPOTENCY_IN_PROGRESS`, igual em todas as operações. Com teste ao lado. |
| `common/idempotency/idempotency.ts` | Exige o cabeçalho `Idempotency-Key` nos POSTs que mexem no saldo e guarda a resposta por 72 h (`idempotency_records`, chave por usuário): mesma chave e mesmo corpo repetem a resposta original; corpo diferente dá 422 `IDEMPOTENCY_CONFLICT`. |
| `common/monetary-fields.ts` | Nomes de campos que parecem dinheiro, para os testes que garantem que nenhum valor monetário vaza (RN-15); com teste ao lado. |
| `common/no-monetary-values.spec.ts` | Nenhum DTO fora da visão orçamentária expõe campo monetário. |
| `common/not-implemented.ts` | Ajudante que devolve 501 nas operações ainda não implementadas (ver `architecture.md`). |
| `common/observability/error-monitoring.service.ts` | Ponto único para reportar erros inesperados. |
| `common/observability/logging.interceptor.ts` | Registra cada requisição sem gravar o corpo. |
| `common/observability/observability.spec.ts` | Testes do registro e da redação de dados. |
| `common/observability/redaction.ts` | Oculta dados sensíveis dos registros. |
| `common/observability/request-id.middleware.ts` | Gera e propaga o `X-Request-Id`. |
| `config/app.config.ts` | Lê a configuração do ambiente e proíbe a autenticação de desenvolvimento em produção. |
| `config/config.module.ts` | Disponibiliza a configuração para toda a API. |
| `domain/consumption.ts` | RN-02: consumo médio diário e cobertura em dias. |
| `domain/decimal.ts` | Quantidades com `Decimal` (decimal.js): conversão, soma exata e a string de três casas da API. |
| `domain/critical-level.ts` | RN-01: nota de nível crítico de 0 a 10 e a situação do estoque. |
| `domain/domain.spec.ts` | Testes das regras de negócio, incluindo o caso do documento de requisitos (nota 6). |
| `domain/fefo.ts` | RN-04 e RN-09: escolha do lote pela validade mais próxima, bloqueio de vencidos e aviso de lote diferente. |
| `domain/index.ts` | Reexporta as regras do domínio. |
| `domain/lead-time.ts` | RN-03: tempo de reposição medido ou estimado. |
| `domain/time.ts` | `DAY_MS`, um dia em milissegundos, para os intervalos. |
| `domain/usage-warnings.ts` | RN-10: limite da retirada "muito acima da média". |
| `domain/validity.ts` | RN-08: vencido, a vencer ou válido. |
| `events/consumers/care-execution.consumer.ts` | V-03 e V-04: baixa pendente ou estorno a partir do Atendimento (ainda responde 501). |
| `events/consumers/iam-user.consumer.ts` | V-01: mantém o cache de usuários do IAM (nome, perfil e inativação); com teste ao lado. |
| `events/consumers/org-clinic.consumer.ts` | V-02: provisiona ou arquiva a clínica a partir de Organização (ainda responde 501). |
| `events/consumers/requests.consumer.ts` | V-05: mantém os pedidos abertos vindos de Solicitações (ainda responde 501). |
| `events/event-publisher.service.ts` | Grava o evento no outbox, na mesma transação da movimentação (padrão outbox, ver `architecture.md`). |
| `events/event-transport.ts` | Como o evento sai do módulo. Hoje só simulado (registra em log) até a plataforma ter barramento. |
| `events/outbox.repository.ts` | Acesso ao outbox e à fila de descarte (interface e implementação com Prisma). |
| `events/outbox-dispatcher.service.ts` | Despachante: envia os eventos em ordem por subject, com espera crescente entre tentativas e fila de descarte depois de 5 falhas. |
| `events/outbox-dispatcher.spec.ts` | Testes do despachante com outbox em memória. |
| `events/processed-events.service.ts` | Deduplicação de quem consome: `claim(id)` devolve false se o evento já foi tratado. |
| `events/processed-events.spec.ts` | Testes da deduplicação. |
| `events/event-types.ts` | Lista dos eventos consumidos (V-01 a V-05) e publicados (P-01 a P-06) do contrato. |
| `events/events.module.ts` | Agrupa o publicador e os consumidores de eventos. |
| `integrations/<módulo>/<módulo>.adapter.ts` | Interface de cada módulo externo (Atendimento, Arquivos, IAM, Notificações, Organização, Solicitações). |
| `integrations/<módulo>/mock-<módulo>.adapter.ts` | Implementação simulada de cada interface, até o módulo existir; cada uma tem teste ao lado. |
| `integrations/integrations.module.ts` | Liga cada interface à implementação simulada. |
| `integrations/mock-ids.ts` | IDs fixos usados pelos adaptadores simulados. |
| `dev/dev.controller.ts` | `GET /dev/clinics`: clínicas ativas do banco local para a sessão de desenvolvimento do web. Fora do contrato e do OpenAPI; só responde com `DEV_AUTH_ENABLED=true` (404 sem ela). |
| `health/health.controller.ts` | `/health/live` e `/health/ready` (este confere o banco), sem autenticação. |
| `prisma/prisma.module.ts` | Disponibiliza o acesso ao banco para toda a API. |
| `prisma/prisma.service.ts` | Cliente do Prisma com conexão no início e desconexão no fim. |
| `stock/availability.ts` | Disponibilidade para consumo e lote sugerido (E-14), pura; com teste ao lado. |
| `stock/civil-date.ts` | Data civil no fuso das clínicas (America/Recife): "hoje", leitura e gravação das colunas DATE. |
| `stock/lot-entry.ts` | `addToLot`: soma no lote do insumo com o código, ou o cria; recusa código existente com outra validade. Usado pela entrada, pela incorporação e pela devolução a lote novo. `lockExistingLots`: trava os lotes de uma entrada na ordem da retirada, contra deadlock. Com teste ao lado. |
| `stock/consumption-profile.ts` | Médias de consumo de 30 dias, aprendida e dos últimos 14 dias, com o indicador de queda (RN-11); com teste ao lado. |
| `stock/consumption-query.ts` | Consumo líquido no livro (consumo menos devoluções, sem estornados) e leitura de parâmetros numéricos. |
| `stock/stock-metrics.ts` | Regras de leitura do estoque, puras: classifica os lotes (status pela antecedência do insumo, ordem FEFO, lote sugerido) e monta o saldo de um insumo (saldo utilizável, validade mais próxima, cobertura, nível crítico, situação). |
| `stock/stock-metrics.spec.ts` | Testes dessas regras, incluindo o caso do documento de requisitos (nota 6) e a antecedência por insumo. |
| `stock/balance-list.ts` | Filtros, ordenação (pt-BR, nulos por último) e paginação por cursor da lista de saldos. |
| `stock/balance-list.spec.ts` | Testes dos filtros, da ordenação e do cursor. |
| `stock/dto/list-balances-query.dto.ts` | Filtros e ordenação aceitos pela rota de saldos, com validação. |
| `stock/dto/list-lots-query.dto.ts` | `includeEmpty` da rota de lotes (E-13): inclui os lotes zerados, usado na devolução. |
| `stock/dto/stock-responses.dto.ts` | Formato das respostas de saldos e de lotes (documentado no OpenAPI). |
| `types/express.d.ts` | Acrescenta `req.auth` (quem está chamando) ao tipo de requisição do Express. |

### Funcionalidades da API

Cada pasta tem o mesmo desenho: `<nome>.controller.ts` (rotas, com permissão e documentação), `<nome>.service.ts` (a lógica, com `*.service.spec.ts` ao lado quando há regra a testar) e `<nome>.module.ts` (liga os dois). As regras puras de uma funcionalidade ficam em arquivos próprios com teste ao lado (por exemplo `withdrawals/withdrawal-plan.ts`, `receipts/receipt-rules.ts`, `incorrect-receipts/incorrect-receipt-rules.ts`, `dashboard/dashboard-metrics.ts`). Os corpos e respostas validados ficam em `dto/`. A coluna Estado diz o que já funciona; o resto responde 501.

| Pasta | O que faz | Requisitos | Estado |
| --- | --- | --- | --- |
| `items/` | Cadastro de insumos | RF-05 | Pronto |
| `categories/` | Categorias de insumo por clínica | RF-06 | Pronto |
| `packages/` | Pacotes de insumos | RF-07 | 501 |
| `stock/` | Saldo, lotes, disponibilidade, consumo e tempo de reposição | RF-19, RF-20 | Pronto, menos o tempo de reposição (E-33) |
| `withdrawals/` | Retirada com FEFO e baixa de lotes vencidos | RF-09, RF-10, RF-15 | Pronto |
| `procedure-consumptions/` | Baixa de pacote e baixas pendentes vindas do Atendimento | RF-11, RF-12 | 501 |
| `returns/` | Devolução de item não utilizado | RF-13 | Pronto |
| `movements/` | Livro de movimentações e estorno | RF-14, RF-16 | Pronto |
| `inventory-adjustments/` | Ajuste de inventário por lote | RF-17 | Pronto |
| `receipts/` | Entradas, notas de recebimento, estorno da nota e requisições abertas | RF-18, RF-21 a RF-24 | Pronto, menos o PDF da nota (E-30) |
| `incorrect-receipts/` | Recebimentos incorretos: troca, incorporação e descarte | RF-25 | Pronto |
| `alerts/` | Alertas vigentes (nível crítico, validade e uso) | RF-26 a RF-28 | Alertas de uso gravados na retirada; a lista (E-41) responde 501 |
| `dashboard/` | Painel de controle | RF-37 | Pronto |
| `reports/` | Relatórios e exportação | RF-38 a RF-41 | 501 |
| `network/` | Visão consolidada da rede (Superuser) | RF-34 | 501 |
| `audit/` | Trilha de auditoria | RF-36 | Gravada nas alterações; a consulta (E-40) responde 501 |
| `permissions/` | Permissões por perfil | RF-03 | Pronto |
| `settings/` | Parâmetros de cálculo e de alerta | RF-04 | Pronto |
| `budget/` | Visão orçamentária e custo unitário (novo no contrato 0.12) | RF-42 a RF-45 | 501 |
| `internal/` | Rotas entre serviços: provisionar clínica e varredura diária | RF-01 | 501 |

## Web (`apps/web/`)

### Configuração

| Arquivo | Para quê |
| --- | --- |
| `eslint.config.mjs` | Regras de lint do web (ignora o cliente gerado). |
| `e2e/` | Testes Playwright das telas, com a API simulada, incluindo a verificação de acessibilidade (axe) nos temas claro e escuro. |
| `e2e/dialogs.spec.ts` | Janelas centrais: centralizadas, fundo desfocado, animação de abrir e fechar e o modo "reduzir movimento". |
| `e2e/item-code-field.spec.ts` | Campo do código do insumo: lista filtrada de 90 px, escolha pelo teclado e pelo clique, código não cadastrado e uma consulta só. |
| `e2e/operation-summary.spec.ts` | Resumo do insumo em Saídas e Devolução: coluna ao lado do formulário em telas largas e, no celular, entre os campos e o botão. |
| `e2e/standalone.spec.ts` | Execução isolada: tema depois de recarregar, tela depois da troca de perfil e uma única cópia do app por página. |
| `e2e/reports-preview.spec.ts` | Testa filtros, Curva ABC, permissão e acessibilidade da prévia de Relatórios. |
| `index.html` | Página da execução isolada do módulo. |
| `package.json` | Dependências e comandos do web (`dev`, `build`, `test`, `lint`, `typecheck`). |
| `playwright.config.ts` | Playwright: Chromium contra o `vite preview` na porta 5175, com "reduzir movimento" ligado (telas paradas para o axe). |
| `tsconfig.json` | TypeScript do web (alias `@/` para `src/`). |
| `vite.config.ts` | Module Federation: remote `suppliesMfe`, expõe `./App`, porta 5175, proxy de `/api/v1` para a API. |
| `vitest.config.ts` | Testes do web. |

### Código (`apps/web/src/`)

| Arquivo | Para quê |
| --- | --- |
| `App.tsx` | Componente exposto ao shell: barra de navegação do módulo e a tela atual. |
| `app/ModuleProviders.tsx` | Provedores do módulo: React Query e a sessão (perfil, permissões e clínicas de `/me/permissions`). |
| `app/ModuleNav.tsx` | Barra de navegação do módulo (o menu lateral e o cabeçalho são do shell). |
| `app/permissions.ts` | Tipo dos escopos (espelha a API) e `hasPermission`, que decide quem vê cada tela a partir de `/me/permissions`. |
| `app/permissions.spec.ts` | Testes das regras de acesso às telas. |
| `app/routes.spec.ts` | Testes do registro de telas. |
| `app/routes.ts` | Registro das telas: URL, rótulo, componente e escopo exigido. |
| `components/ui/dialog.ts` | Janelas que abrem no centro da tela: fundo escurecido e desfocado, animação de entrada e fechamento com animação de saída. |
| `components/ui/index.ts` | Reexporta os componentes de interface. |
| `components/ui/page-header.tsx` | Cabeçalho de página no padrão do shell, com subtítulo opcional. |
| `components/ui/state-feedback.tsx` | Estados vazio, carregando e erro no padrão do shell. |
| `lib/api-client/README.md` | Explica o cliente gerado. |
| `lib/api-client/custom-fetch.ts` | Único arquivo manual do cliente: como as chamadas são enviadas (credenciais e os cabeçalhos da sessão de desenvolvimento). |
| `lib/api-client/index.ts` | Funções de chamada da API, geradas pelo Orval. Não editar. |
| `lib/civil-date.ts` | Data civil de Recife no formato dos filtros e formulários. |
| `lib/dev-session.ts` | Sessão de desenvolvimento da execução isolada: perfil, usuário e clínicas que viram os cabeçalhos `x-dev-*`. Ao abrir, acerta as clínicas às do banco local (`GET /dev/clinics`), com tentativas limitadas se a API subir depois do web; a troca de perfil mantém as clínicas. Também dá o nome das clínicas aos seletores. Fora do `pnpm dev` não existe. |
| `lib/standalone-prefs.ts` | Preferências da execução isolada que sobrevivem ao recarregar: o tema escolhido e a marca de troca de perfil (vale uma vez). Com teste ao lado. |
| `lib/me-permissions.ts` | Chamada e tipo provisório de `/me/permissions` (E-50). |
| `lib/shell-navigation.spec.ts` | Testes da leitura e montagem de caminhos. |
| `lib/shell-navigation.ts` | Protocolo com o shell: eventos `mfe-navigated` e `shell-navigated` e caminhos `/supplies/<tela>`. |
| `lib/use-shell-page.ts` | Hook que mantém a tela atual sincronizada com a URL do shell. |
| `main.tsx` | Entrada da execução isolada (o shell não usa este arquivo): tema (guardado entre recarregamentos) e, no `pnpm dev`, o seletor do perfil de desenvolvimento, que mantém a tela atual quando o novo perfil tem acesso a ela e leva ao Painel quando não tem. Inicia uma vez por página, mesmo que o Module Federation avalie o arquivo duas vezes. |
| `styles/module.css` | Utilitários do Tailwind sobre os tokens de cor do shell, ordem das camadas e animações do módulo (desligadas com "reduzir movimento"). Não redefine tokens. |
| `styles/standalone.css` | Tokens do shell copiados, só para a execução isolada. |
| `vite-env.d.ts` | Tipos do Vite. |

### Telas (`src/features/`)

Cada pasta tem `<Nome>Page.tsx` (a tela), `api.ts` (os hooks de dados da tela, sobre o cliente gerado) e `index.ts`; telas maiores dividem a página em componentes e regras com teste ao lado (`*.spec.ts`). Relatórios oferece uma prévia na execução isolada enquanto a API de relatórios está pendente. As regras dos formulários maiores ficam em funções puras com teste ao lado (`withdrawals/withdrawal-form.ts`, `registrations/item-form.ts`). `stock/operation.tsx` reúne o que Saídas e Devolução compartilham: seleção de clínica, busca do insumo, lotes, a chave de idempotência e o layout em duas colunas (campos à esquerda e, à direita, o resumo do insumo de `stock/item-summary.tsx`, com unidade, saldo utilizável e lotes). O código do insumo, em Saídas, Devolução e Entradas, usa `stock/item-code-field.tsx`: lista dos códigos cadastrados filtrada pelo que se digita, com 90 px de altura (dois códigos por vez). Os insumos vêm de `stock/item-catalog.ts`, uma consulta só por clínica, e não uma consulta por letra digitada.

| Pasta | Tela | Requisitos |
| --- | --- | --- |
| `dashboard/` | Painel | RF-37 |
| `stock/` | Estoque | RF-19 |
| `withdrawals/` | Saídas | RF-09 a RF-12, RF-15 |
| `returns/` | Devolução | RF-13 |
| `receipts/` | Entradas | RF-18, RF-22 a RF-25 |
| `movements/` | Movimentações | RF-14, RF-16, RF-17 |
| `reports/` | Relatórios | RF-38 a RF-41 |
| `registrations/` | Cadastros | RF-05 a RF-08, RF-43 |
| `settings/` | Configurações | RF-03, RF-04 |
| `notifications/` | Notificações (caixa de entrada da plataforma) | RF-26 a RF-32 |
| `budget/` | Visão orçamentária | RF-42 a RF-45 |

| Arquivo em `reports/` | Para quê |
| --- | --- |
| `ReportsPreview.tsx` | Filtros e tabelas da prévia de consumo, perdas e Curva ABC. |
| `demo-reports.ts` | Movimentações fictícias para a demonstração. |
| `preview-data.ts` | Tipos dos dados fictícios e contexto da prévia. |
| `report-model.ts` | Agrupamento do consumo líquido e classificação ABC por unidade. |
| `report-model.spec.ts` | Testes de consumo líquido, semanas e limites da Curva ABC. |

Os tipos em `src/lib/api-client/models/` são gerados pelo Orval (um arquivo por modelo); não edite.

## Protótipo (`prototype/`)

Protótipo clicável validado, com 12 arquivos. Serve só de referência visual e de comportamento: o módulo de verdade é construído em `apps/`. Ver `prototype/README.md`.

## Onde mexer ao implementar uma história

| Quero... | Mexa em |
| --- | --- |
| Implementar uma operação da API | `apps/api/src/<funcionalidade>/<nome>.service.ts` (e o controller, se a rota mudar) |
| Mudar uma regra de negócio | `apps/api/src/domain/` e o teste ao lado |
| Mudar o banco | `apps/api/prisma/schema.prisma` e gerar a migration (`pnpm db:migrate`) |
| Mudar uma rota ou corpo da API | O controller ou o `dto/`; depois `pnpm api:generate` e versionar `openapi.json` e o cliente |
| Construir uma tela | `apps/web/src/features/<tela>/` |
| Chamar a API no web | `apps/web/src/features/<tela>/api.ts`, usando o cliente gerado |
| Mudar permissões por perfil | `apps/api/src/access/permissions.ts` (e `apps/web/src/app/permissions.ts`) |

## O que não editar à mão

- `openapi.json` e `apps/web/src/lib/api-client/` (menos o `custom-fetch.ts`): gerados por `pnpm api:generate`.
- Migrations já publicadas: crie uma nova em vez de alterar.
- `pnpm-lock.yaml`: muda só pelo pnpm.
