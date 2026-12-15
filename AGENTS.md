# Rolar — notas do projeto

- Docs em português em `docs/` (comece por `05-desenvolvimento.md`).
- Só web (PWA instalável): Vite + React em `src/`, API Hono em `server/`, na mesma origem (`/api`). Não há app nativo.
- Dev: `npm run dev:api` (API em `:8799`, banco PGlite, o código de login sai no log) e `npm run dev` (Vite em `:5173`, com proxy de `/api`).
- Rode `npm run typecheck`, `npm run lint` e `npm test` antes de considerar algo pronto.
- Formatação: linhas longas, como o Prettier com `--print-width 230`. Não há config do Prettier no repo: `prettier --write` sem essa opção requebra o arquivo inteiro em 80 colunas.
- Telas em `src/pages/`, uma por rota, registradas em `src/app.tsx`. Componentes em `src/ui/` (veja `kit.tsx` antes de criar outro). Chamadas à API e tipos em `src/lib/queries.ts` (conta) e `src/lib/academy.ts` (academia). Estilo em `src/app.css`: CSS puro com tokens, sem biblioteca de UI.
- O uso previsto é um tablet na academia: toda tela tem de ficar boa em tablet em pé e deitado, além do celular. Páginas se arrumam pelo espaço de `.main` (`@container main`, `.split`, `<Page wide>`), nunca por `@media` de largura; veja "Como as telas são feitas" em `docs/05-desenvolvimento.md`. O tablet fica aberto de um dia para o outro: a data de hoje numa tela vem de `useToday()` (`src/lib/today.ts`), não de `new Date()` no render.
- O app é só para quem gere a academia: têm conta o responsável (`owner`) e os professores (`coach`). Alunos são fichas (`students`) que a equipe cadastra; não têm conta. Não há diário nem feed. A única coisa que um aluno faz no app é confirmar o próprio nome na chamada, num aparelho que a equipe libera com PIN (`/chamada`, `server/routes/kiosk.ts`); enquanto liberado, a sessão desse aparelho só acessa `/kiosk` (trava em `server/app.ts`, regra em `server/policies.ts`). Veja "Chamada pelos alunos" em `docs/05-desenvolvimento.md`.
- Mensalidades e apagar ficha são só do responsável; o resto da gestão é da equipe toda. As tabelas do app antigo (treinos, social, técnicas) continuam no banco e no schema, sem rotas: não as apague nem escreva nelas.
- Regras de acesso ficam só em `server/policies.ts`; toda rota nova que lê conteúdo de usuário passa por elas, com teste.
- Validação compartilhada em `src/shared/domain.ts` (zod), usada pelo app e pela API; as mensagens dos schemas são chaves de `validation`.
- Textos da interface (app e API) ficam em `src/shared/i18n/`: `pt.ts` é a fonte e `en.ts` tem o mesmo formato (o typecheck acusa chave faltando). Nada de texto solto em componente: `useT()` nos componentes, `msg()` fora deles, `fail(status, "chave")` na API.
- Mudou `server/db/schema.ts`? `npm run db:generate` e commite a migração. O banco de produção é o mesmo do app anterior: migrações só acrescentam.
