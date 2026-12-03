# Estoque e insumos (Clínica Digital UFPE)

Módulo de controle de estoque e insumos da Clínica Digital UFPE (NUTES × CIn/UFPE): micro frontend (`suppliesMfe`) e API próprios, integrados ao shell da plataforma.

Estado: requisitos v2.1 e contrato de APIs v0.12 com as decisões em aberto fechadas. Cadastros, saldos, saídas, devolução, estornos, ajuste de inventário, entradas e notas, recebimentos incorretos, painel, permissões e parâmetros já funcionam; pacotes, baixa por procedimento, relatórios, visão orçamentária, rede e auditoria ainda respondem 501. O detalhe está em `docs/architecture.md`.

## O que há aqui

| Pasta | Conteúdo |
| --- | --- |
| `docs/` | Requisitos, contrato de APIs, backlog, planejamento de sprints, arquitetura e decisões (ADR) |
| `apps/api/` | API NestJS + Prisma: módulos por funcionalidade, regras de negócio puras em `src/domain/`, esquema do banco |
| `apps/web/` | Micro frontend React (remote `suppliesMfe`, expõe `./App`): uma pasta por tela em `src/features/` |
| `prototype/` | Protótipo clicável validado, só como referência de interface e comportamento |
| `scripts/` | Banco, geração do contrato e do cliente, verificação de ambiente |
| `openapi.json` | Contrato gerado pela API (não editar à mão) |

## Como rodar

Requisitos: Node 24 e pnpm 9 (`corepack enable`) e Docker (só para o banco local).

```bash
pnpm install
cp .env.example .env
pnpm db:up        # PostgreSQL na porta 5434
pnpm db:migrate   # aplica as migrations
pnpm db:seed      # parâmetros padrão, usuários de desenvolvimento e clínicas de demonstração
pnpm dev          # API em :3002 e módulo em :5175 (Ctrl+C encerra os dois)
```

Os três passos do banco também saem de uma vez com `pnpm run setup` (com `run`: `pnpm setup` sozinho é um comando do próprio pnpm).

Abra http://localhost:5175. Sem shell e sem IAM, o módulo entra com uma **sessão de desenvolvimento**: o Administrador nas clínicas ativas do banco local. O seletor "Perfil de desenvolvimento", no topo da página, troca para Almoxarife, Controlador orçamentário ou Superuser, mantendo as clínicas. A sessão vira os cabeçalhos `x-dev-*`, que a API só aceita com `DEV_AUTH_ENABLED=true` (o padrão do `.env.example`, recusado em produção). Os parâmetros `?demo-notificacoes=1` e `?demo-orcamento=1` mostram dados de demonstração nessas telas.

A prévia de Relatórios está em [`/reports?demo-relatorios=1`](http://localhost:5175/reports?demo-relatorios=1), na execução isolada, para Administrador ou Superuser com permissão de relatórios. Ela mostra consumo, perdas e Curva ABC com dados fictícios. A consulta com dados reais e a exportação dependem da implementação da API.

Swagger da API: http://localhost:3002/api/v1/docs.

Com o shell em `:5173`, o módulo aparece em `/supplies` (o shell já tem a rota e o remote configurados).

Comandos úteis: `pnpm lint`, `pnpm format`, `pnpm typecheck`, `pnpm test`, `pnpm api:generate` (regenera o contrato e o cliente), `pnpm db:reset` (apaga o banco local e o recria com o seed), `pnpm --dir apps/api test:coverage` (cobertura dos testes unitários; idem em `apps/web`) e `pnpm check:all`.

### Problemas comuns

- **"A porta 3002 (ou 5175) já está em uso":** outro `pnpm dev` ainda está rodando, ou outro programa usa a porta. Encerre-o ou troque `API_PORT`/`WEB_PORT` no `.env`.
- **Banco local de antes desta versão:** não precisa resetar. Ao abrir, o módulo pergunta à API as clínicas do banco (`GET /dev/clinics`, só com `DEV_AUTH_ENABLED=true`) e acerta a sessão: mantém as clínicas gravadas que existem e, se nenhuma existir, usa as do banco. Se a API ainda estiver subindo, o módulo abre assim mesmo, tenta de novo por cerca de 45 s e recarrega a página uma vez quando as clínicas chegarem. `pnpm db:reset` continua disponível para recomeçar do zero.
- **Sem Docker:** use um PostgreSQL 16 seu, ajuste `DATABASE_URL` (e `POSTGRES_*`) no `.env` e pule o `pnpm db:up`.
- **"Versão incompatível do Node.js":** os scripts exigem Node 24 (`.nvmrc`); com nvm, `nvm use`.

## Convenções

- Código e identificadores em inglês; comentários, interface e documentos em português.
- Formatação pelo Prettier (largura de 120 colunas): rode `pnpm format` antes do commit; a CI confere com `pnpm format:check`. Para o `git blame` pular o commit de formatação: `git config blame.ignoreRevsFile .git-blame-ignore-revs`.
- Commits no padrão Conventional Commits (`feat(stock): ...`, `docs(estoque): ...`).
- Mudou a API? Rode `pnpm api:generate` e versione `openapi.json` e `apps/web/src/lib/api-client`. A CI barra divergência.
- Mudou o esquema do banco? Gere a migration (`pnpm db:migrate`) e versione-a. A CI valida.
- Cada história do `docs/backlog.md` vira uma branch e um merge request.

## Portas

| Componente | Porta |
| --- | --- |
| Shell | 5173 |
| Módulo (frontend) | 5175 |
| API do módulo | 3002 |
| PostgreSQL do módulo | 5434 |
