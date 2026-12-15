# 02 — Arquitetura

## Visão geral

```
 um repositório, um projeto na Vercel
 ┌──────────────────────────────────────────────────────────────┐
 │ src/  React + Vite (SPA em TypeScript, instalável como PWA)  │
 │   └─ `vite build` (site estático) → Vercel                   │
 │                         │ fetch /api/* (mesma origem)        │
 │ server/  Hono numa Vercel Function (Node, bundle ESM)        │
 │   ├─ Better Auth  (/api/auth/*)                              │
 │   ├─ rotas da app (/api/sessions, /api/academies, …) + zod   │
 │   ├─ Drizzle ORM ──────────────► Neon Postgres (Frankfurt)   │
 │   └─ fotos de perfil ──────────► Vercel Blob (privado)       │
 │ src/shared/  domínio, validação e textos (pt/en) dos dois    │
 └──────────────────────────────────────────────────────────────┘
```

Não há app nativo. No celular, o site é instalado na tela inicial (PWA) e abre em janela própria.
A primeira versão era Expo (web + Android); o remake de 12/2026 ficou só com a web.

## Peças e por quê

| Peça | Escolha | Motivo |
|---|---|---|
| UI | **React + Vite + React Router** | Uma SPA estática: cada tela é carregada sob demanda. Estilo em CSS puro com tokens (`src/app.css`, tema claro/escuro por `light-dark()`), sem biblioteca de componentes. |
| API | **Hono** em `server/`, servido por `server/vercel.ts` | Pequeno, estável, roda nativo na Vercel. O app chama a mesma origem (sem CORS); em dev, o Vite faz proxy de `/api` para a API local. O deploy usa a Build Output API (`scripts/vercel-output.mjs`): a API vai num bundle ESM, porque o compilador da Vercel gerava CommonJS e o Better Auth só existe em ESM. |
| Banco | **Neon Postgres** via Vercel Marketplace | Conta e variáveis de ambiente criadas pela própria Vercel. Escala a zero sem "pausar o projeto" (só um cold start de ~segundos). Branches de banco por preview deploy. |
| ORM/migrações | **Drizzle** + `drizzle-kit` (migrações SQL versionadas) | Tipos do banco no TypeScript, driver serverless do Neon. |
| Login | **Better Auth** (open source, tabelas no próprio Neon) | **Código de 6 dígitos por e-mail** + Google (opcional). A sessão é um cookie da própria origem; o app chama os endpoints do Better Auth com `fetch`, sem biblioteca cliente. O código substituiu o link mágico ([05](05-desenvolvimento.md#decisões-tomadas-durante-a-implementação)). |
| E-mail | **Resend** (plano grátis) | Envio dos códigos de login (em dev, o código aparece no terminal). |
| Autorização | **Na API**, em funções de política (`membership`, `isActiveStaff`, `canManageBilling`…), testadas | Sem Supabase não há RLS pronta; centralizar as regras num módulo evita checagens espalhadas. |
| Validação | **zod**, schemas compartilhados entre app e API | Mesma regra no formulário e no servidor. |
| Dados no app | TanStack Query | Cache e paginação do diário. Depois de qualquer gravação, tudo o que está na tela é lido de novo. |
| Fotos | **Vercel Blob privado** (fotos de perfil) | O app recorta e reduz a 256×256 JPEG (~5–20 KB); a API guarda no Blob e serve por `/api/avatars/:id`. Sem credenciais do Blob (dev, testes) ficam na tabela `avatars`. Fotos de treino continuam na fase 2; com volume, reavaliar Cloudflare R2 (sem custo de saída). |
| Textos / idiomas | Dicionários tipados em `src/shared/i18n/` (pt é a fonte, en tem o mesmo formato) | Sem biblioteca: o typecheck acusa chave faltando. O app segue o idioma do navegador ou o escolhido em Configurações; a API responde no `Accept-Language` do pedido (erros, validação, e-mail de login, CSV). |
| Push | Web Push (fase 2) | Hoje as notificações ficam dentro do app. |
| Testes | Vitest; API testada contra **PGlite** (Postgres em WASM, sem Docker) | Testes das políticas de acesso rodam rápidos no CI. PGlite também é o banco de desenvolvimento; quem quiser Postgres real usa `compose.yaml` (Postgres + proxy do Neon). |
| CI | GitHub Actions: typecheck, lint, testes, `drizzle-kit check`, build web e teste de fumaça do bundle da API; deploy pela integração Git da Vercel | |

## Backup

O Neon grátis só guarda algumas horas de histórico para restauração. Por isso: GitHub Action diária com
`pg_dump` → **criptografado com `age`** → artefato do Actions (o repositório é público, então o dump
nunca pode ir em claro). A chave privada fica só com você.

O workflow (`.github/workflows/backup.yml`) já existe, mas **está desligado**: só roda com a variável
`BACKUP_ENABLED=true` e os segredos do banco e da chave pública `age` configurados no GitHub.

## Orçamento de uso (Vercel Hobby)

Só a API consome função: ~1 M invocações e 4 h de CPU ativa por mês. Um usuário ativo que abre o app
e registra um treino gera ~20–50 chamadas/dia → cabe com folga até alguns milhares de usuários
ativos. O site estático não conta como invocação.

## Lições do Strava aplicadas

- ✅ **Flags por usuário resolvidas no servidor**: tabela `feature_flags` devolvida no `/api/me`,
  geridas em `/admin/flags`; nada de serviço de experimentos.
- ✅ **Privacidade por padrão**: o diário é privado. A parte social (feed, seguidores, Oss, comentários)
  saiu no remake; a academia só vê presença, ranking e resultados.
- ✅ **Moderação desde o início**: denúncia e verificação de academias por uma pessoa.
- **Não repetir** os três frontends convivendo: um app, uma API.

## Alternativas descartadas

| Opção | Por que não |
|---|---|
| Supabase | Substituído pelo Neon a pedido (integração nativa com a Vercel); exigiria menos código (RLS, auth, storage prontos), mas pausa projetos grátis inativos. |
| Neon Auth (auth gerenciado do Neon) | Mais um serviço externo; Better Auth no próprio banco é igualmente grátis e portátil. |
| Expo / React Native (web + Android) | Foi a primeira versão. Sem build de loja, o Android nunca saiu, e a camada React Native pesava na web (bundle ~5× maior). |
| Next.js | Não há páginas públicas para pré-renderizar; uma SPA estática com a API Hono que já existia é mais simples. |
| Cloudflare R2 já para as fotos de perfil | Mais uma conta e credenciais; as fotos de perfil (~10 KB cada) cabem com folga na cota do Vercel Blob. Volta a ser opção para as fotos de treino. |
