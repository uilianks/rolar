# Rolar — gestão de academias de jiu-jitsu

App open source para quem gere uma academia de jiu-jitsu: fichas dos alunos, horários, chamada,
graduações, eventos e mensalidades. Têm conta o responsável e os professores; os alunos não entram no app.

- **Plataforma**: web, instalável como app (PWA). React + Vite no cliente, Hono na API.
- **Infraestrutura**: Vercel (Hobby) + Neon Postgres (Frankfurt) + Resend.
- **Idiomas**: português e inglês (segue o aparelho; escolha em Configurações).
- **Mantido por doações**, com licença **AGPL-3.0**.

Status: **no ar em [rolar.app](https://rolar.app)** com a versão anterior (diário de treino para alunos). A
branch `remake` troca-a pelo app de gestão; a migração `0017` converte as contas de aluno em fichas.

```bash
npm install && cp .env.example .env.local
npm run dev:api     # API + banco local (PGlite); o código de login aparece aqui
# ou, com Postgres de verdade no Docker: npm run db:up && npm run dev:api:pg
npm run dev         # http://localhost:5173
npm test            # API, regras de acesso e conversão dos dados
```

## Documentos

O **05** descreve o app como ele é hoje. Os outros foram escritos para a versão anterior (diário de treino
e alunos com conta) e servem de histórico: produto, modelo de dados e ideias ainda não foram reescritos.

| Doc | Conteúdo |
|---|---|
| [01-produto](docs/01-produto.md) | Strava → jiu-jitsu: o que copiar, adaptar e evitar; escopo do MVP |
| [02-arquitetura](docs/02-arquitetura.md) | React + Vite + Hono (Vercel Functions) + Drizzle + Neon + Better Auth |
| [03-dados](docs/03-dados.md) | Modelo de dados, regras de acesso, regras para menores |
| [04-custos-e-roadmap](docs/04-custos-e-roadmap.md) | Custos (US$ 25 para lançar), doações, licença, fases |
| [05-desenvolvimento](docs/05-desenvolvimento.md) | Como rodar, estrutura do código, gestores e fichas, traduções, decisões de implementação, o que foi verificado |
| [06-o-que-falta](docs/06-o-que-falta.md) | O que precisa de você (contas, textos legais) e lacunas encontradas na revisão |
| [07-academia-ideias](docs/07-academia-ideias.md) | Próximas funcionalidades da academia: calendário, campeonatos, mensalidades, graduação, retenção |

## Decisões tomadas

| Tema | Decisão |
|---|---|
| Monetização | Só doações. A Vercel permite doações no plano Hobby. |
| Licença | AGPL-3.0 |
| Plataforma | Só web (PWA). Sem app nativo. |
| Banco | Neon via Vercel Marketplace |
| Idade mínima | 13+ para ter conta, autodeclarada. Alunos (de qualquer idade) são fichas da academia, sem conta. |
| Nome | **rolar** (`rolar.app`) |
| Idiomas | Português (fonte) e inglês, em `src/shared/i18n/` |
| Público | Só gestores: responsável e professores. Alunos são fichas, sem conta (12/2026). |
