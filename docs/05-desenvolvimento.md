# 05 — Desenvolvimento

Vale para o remake (branch `remake`): app só web, em React + Vite, com API Hono e o mesmo banco.

Desde 15/12/2026 o Rolar é **só para quem gere a academia**: o responsável e os professores têm conta;
os alunos são fichas que a academia cadastra. O diário de treino, o timer, as conquistas, o mural, o
check-in por QR e os pedidos de alunos saíram. Veja [Gestores e fichas](#gestores-e-fichas).

## Rodar localmente

Não precisa de conta em nenhum serviço: a API usa **PGlite**, um Postgres em WASM salvo em
`.data/pglite`. O código de login aparece no terminal da API (`[login-code] e-mail: código`).

```bash
npm install
cp .env.example .env.local     # tudo opcional em desenvolvimento
npm run dev:api                # API em http://localhost:8799/api (migra o banco ao subir)
npm run dev                    # app em http://localhost:5173
```

O Vite repassa `/api` para a API local, então app e API ficam na mesma origem, como em produção: não há
CORS nem endereço de API para configurar.

### Com Postgres de verdade (Docker)

Para testar como em produção, com Postgres 17 e o **mesmo driver do Neon** (WebSocket), use
`compose.yaml`. Ele sobe o Postgres e um proxy que fala o protocolo do Neon:

```bash
npm run db:up         # sobe Postgres (porta 5432) + proxy Neon (4444)
npm run dev:api:pg    # API usando esse banco (migra ao subir)
npm run dev
npm run db:reset      # apaga os dados e recomeça; db:down para desligar
```

Ou coloque no `.env.local`:
`DATABASE_URL=postgres://postgres:postgres@db.localtest.me:5432/rolar`.

- `db.localtest.me` resolve para a sua máquina, mas precisa de DNS. Offline, acrescente
  `127.0.0.1 db.localtest.me` ao `/etc/hosts`.
- Para inspecionar o banco: `docker compose exec postgres psql -U postgres -d rolar`.
- Os testes automáticos continuam no PGlite em memória (rápidos e isolados).

### Dados de demonstração

`npm run db:seed` cria a academia aprovada "Demo BJJ Lisboa" com:
- uma segunda academia pequena do mesmo responsável ("Demo BJJ Porto"), para ver a troca de academia;
- o responsável (`demo.professor@example.com`), uma professora (`demo.coach@example.com`) e um professor
  com o pedido para entrar na equipe à espera (`demo.henrique@example.com`);
- 19 alunos em fichas: dois menores (com data de nascimento) e dois que já saíram da academia;
- 12 aulas na semana e 4 semanas de chamadas com tema da aula. As dos dois últimos dias ficaram por
  fazer (aparecem em "Chamadas por fazer"), e uma segunda-feira foi cancelada por feriado;
- graduações e 4 eventos (campeonato com inscritos, seminário, exame de graduação e um campeonato
  passado com medalhas);
- mensalidades: 4 planos e pagamentos desde que cada aluno entrou, com alunos em dia, a vencer, em
  atraso, bolsista e sem plano;
- financeiro: os alunos entram um a um ao longo de onze meses e há 8 gastos (aluguel, professora e
  contas fixos por mês; tatame, federação, anúncios e limpeza avulsos), para o ano ter meses de lucro e
  de prejuízo;
- dois alunos ativos sem aparecer ("Alunos sumidos").

Rodar de novo apaga e recria só os dados demo (`demo.*@example.com`). Usa o `DATABASE_URL` do
ambiente; com Docker: `DATABASE_URL=postgres://postgres:postgres@db.localtest.me:5432/rolar npm run db:seed`.
Recusa rodar em produção ou num banco do Neon. O PGlite só aceita um processo por vez: pare a API antes
de rodar o seed nele.

### Admin

A verificação de academias (`/admin/academias`, com link em Configurações) aparece para os e-mails em
`ADMIN_EMAILS`: no `.env.local` em dev e nas variáveis da Vercel em produção. A API lê o `.env.local`
ao subir.

### Vídeo de apresentação

`video/` é um projeto [HyperFrames](https://github.com/heygen-com/hyperframes) (HTML + GSAP → MP4). As
telas em `video/assets/shots/` são do app antigo; o vídeo não foi refeito para o remake.

```bash
cd video
npm run check     # lint, layout, contraste
npm run render    # MP4 em video/renders/ (fora do git)
```

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev:api` | API em `:8799` com PGlite (`.data/pglite`); migra ao subir e recarrega ao salvar |
| `npm run dev:api:pg` | Mesma API contra o Postgres do Docker (`npm run db:up` antes) |
| `npm run dev` | App em `:5173` (Vite), com `/api` repassado para a API local |
| `npm test` | Vitest: API inteira contra PGlite em memória (login real por código, regras de acesso, traduções) e a conversão das contas de aluno em fichas |
| `npm run typecheck` | `tsc --noEmit` (app, API e testes; acusa também chave faltando em `en.ts`) |
| `npm run lint` | ESLint (typescript-eslint + regras dos hooks do React) |
| `npm run build` | Gera o site estático em `dist/` |
| `npm run db:generate` | Gera migração SQL a partir de `server/db/schema.ts` |
| `npm run db:migrate` | Aplica migrações em `DATABASE_URL` |
| `npm run db:seed` | Recria os dados de demonstração |

## Estrutura

```
index.html, vite.config.ts   entrada do app e proxy de /api em dev
public/                      manifest.json, ícones (PWA instalável, sem service worker)
src/
  main.tsx, app.tsx          arranque; todas as rotas (carregadas sob demanda) e a porta de login
  app.css                    todo o estilo: CSS puro com tokens, claro/escuro por light-dark()
  pages/                     uma tela por rota
    sign-in, onboarding, terms, privacy, settings, notifications
    academy-find, academy-form, academy (Início: ações rápidas e o dia), academy-about (a aba
    Academia: números, presentes hoje, horários, ranking, medalhas, equipe), students, student (a ficha),
    academy-schedule, roll-call, academy-calendar, event, event-form, academy-fees,
    academy-finance (o financeiro do responsável)
    admin-academies, admin-academy
  ui/                        kit.tsx (botões, campos, Page, Loaded, Confirm…), shell (navegação),
                             academy-cards (aulas, eventos, ranking de presenças, medalhas),
                             charts (colunas por mês e legenda, sem biblioteca)
  lib/
    api.ts                   fetch com erros traduzidos
    queries.ts               a conta: perfil, sair, useSave
    academy.ts               chamadas e tipos da academia (alunos, aulas, eventos, mensalidades,
                             financeiro)
    i18n.tsx                 idioma ativo, useT(), check(schema, rascunho) para formulários
    format.ts, theme.ts
  shared/                    usado pelo app E pela API
    domain.ts                domínio e validação (zod)
    i18n/                    textos: pt.ts (fonte), en.ts (mesmo formato)
server/                      API Hono
  app.ts                     idioma do pedido, CSRF, auth, sessão → rotas, erros traduzidos
  http.ts                    fail(status, "chave"), validação do corpo, viewer/admin
  policies.ts                TODAS as regras de acesso (equipe, responsável, admin)
  routes/                    me, academies (cadastro, busca, equipe), students, classes (horários e
                             chamada), calendar (eventos), billing (mensalidades), finance (gastos
                             e o resumo financeiro), admin, public
  notify.ts                  notificações dentro do app (só os tipos que o app ainda gera)
  avatars.ts                 fotos de perfil (Vercel Blob, ou tabela em dev)
  vercel.ts                  entrada da Vercel Function
  db/                        schema Drizzle, migrações, cliente Neon|PGlite, seed
scripts/                     vercel-output.mjs (deploy pela Build Output API), smoke-api.mjs
tests/                       testes de API, regras de acesso, conversão em fichas e traduções
video/                       vídeo de apresentação (app antigo)
```

## Como as telas são feitas

- **Dados**: um hook por leitura (`useAcademy(id)`, `useStudents(id)`…).
  Toda gravação passa por `useSave(send)`, que ao terminar invalida todas as leituras: a tela se
  atualiza sem cada formulário saber o que mudou.
- **Estados**: `Loaded` mostra carregando, erro com "Tentar de novo" e o conteúdo. A porta de login
  (`Gate` em `app.tsx`) manda quem não entrou para `/entrar?next=…` e quem não tem perfil para
  `/bem-vindo`.
- **Formulários**: o rascunho é validado por `check(schema, rascunho, t)` com o mesmo schema zod que a
  API usa; a primeira falha aparece traduzida.
- **Plataforma primeiro**: `<dialog>` para confirmações, `<details>` para o que abre e fecha, campos
  nativos de data, hora e mês. Sem biblioteca de componentes.
- **Papéis na academia**: `isStaff` e `isOwner` (em `lib/academy.ts`) só decidem o que mostrar. Quem
  manda é a API (`server/policies.ts`): um professor que digita a URL das mensalidades recebe "Só o
  responsável da academia", e quem não é da equipe não lê aluno nenhum.
- **Celular, tablet e computador** (o uso previsto é um tablet na academia). A moldura muda com a
  tela (`/* frame */` em `app.css`): até 899px, barra embaixo (celular e tablet em pé; a partir de
  700px a barra também leva às configurações); de 900px em diante, trilho à esquerda, estreito com o
  nome sob o ícone até 1199px (tablet deitado) e com o nome ao lado a partir de 1200px.
  As páginas **não olham a tela**: medem o espaço que `.main` lhes dá (`@container main`), então a
  mesma regra vale com a barra ou com qualquer trilho.
  - `<Page wide>` usa a largura toda (telas de listas e colunas); sem `wide` a página é uma coluna
    de leitura de até 760px (formulários, textos).
  - `.split` põe duas colunas `.stack` lado a lado quando há 800px de conteúdo (tablet deitado);
    com `.split-upright` já a partir de 680px (tablet em pé); `.split-flip` deixa a coluna larga à
    direita. `.rows-grid` (pessoas), `.checklist` (chamada) e `.days` (horários) abrem quantas
    colunas couberem.
  - Uma linha de pessoa (`.row-person`) quebra sozinha: as ações descem para baixo do nome quando
    não cabem ao lado, seja num celular ou numa coluna estreita do tablet.
  - Toque: nada depende de `:hover` (fica dentro de `@media (hover: hover)`); o que é pressionado
    responde com `:active`; com dedo (`pointer: coarse`) botões pequenos e pílulas têm 44px.
  - O app instalado gira com o aparelho (o manifesto não trava a orientação).
- **A data de hoje** vem de `useToday()` (`src/lib/today.ts`), nunca de `new Date()` no render: o
  tablet fica aberto de um dia para o outro, e uma data calculada ao desenhar a tela continuaria a
  ser a do dia em que ela abriu ("Hoje" com as aulas de ontem, chamada aberta na data de ontem).
  `main.tsx` olha o relógio a cada meio minuto e quando a tela acorda; na virada, as telas passam
  para a data nova e todas as leituras são refeitas.

## Gestores e fichas

- **Quem tem conta**: o responsável (`owner`) e os professores (`coach`), em `academy_members`. Um
  professor cria a conta, procura a academia e pede para entrar na equipe; o responsável aceita na página
  da academia. Linhas antigas com papel `student` não dão acesso a nada.
- **Alunos são fichas**: `students` (por academia: nome, faixa, graus, data de nascimento e telefone
  opcionais, plano, ativo). Presenças em `student_attendance`, pagamentos em `student_payments`,
  graduações em `student_promotions`, inscrições e resultados de eventos em `event_students`.
- **Quem faz o quê**: professores cadastram e editam alunos, fazem a chamada, registram graduações e
  cuidam do calendário. Só o responsável vê as mensalidades, aceita ou remove professores e apaga uma
  ficha (apagar leva os pagamentos junto; um aluno que saiu fica "inativo" e mantém o histórico).
- **Graduações**: a ficha mostra a faixa da graduação mais recente. Apagar uma graduação lançada por
  engano devolve a ficha à anterior, a não ser que alguém já tenha mudado a faixa à mão.
- **Chamadas por fazer**: aulas dos últimos 7 dias que já começaram, sem presenças e sem cancelamento.
- **Conversão (migração `0017_students.sql`)**: cada conta que era membro ativo de uma academia, ou que
  saiu deixando pagamentos, chamadas ou eventos, virou uma ficha nessa academia, com presenças,
  pagamentos, plano, graduações e eventos. E-mail e ano de nascimento da conta não foram copiados.
  `tests/students-conversion.test.ts` roda a mesma conversão sobre dados gravados do jeito antigo.
- **O que ficou no banco**: as tabelas antigas (treinos, presenças e pagamentos por conta, pedidos de
  graduação, mural, técnicas, social) continuam lá e no schema, intactas. Nenhuma rota escreve nelas; o
  export de "Baixar meus dados" ainda as lê, e apagar a conta ainda as apaga. Quem tinha conta de aluno
  consegue entrar, baixar os dados antigos e apagar a conta (o que apaga também a ficha criada dela).
- **Conta do responsável apagada**: a academia e as fichas ficam, sem responsável. Um admin passa a
  academia a outra pessoa (`POST /admin/academies/:id/owner`).

## Início e aba Academia

- **Início** (`/academia/:id`, `pages/academy.tsx`): ações rápidas (novo aluno, nova aula, novo evento
  e, para o responsável, registrar pagamento), chamadas por fazer, aulas de hoje e próximos eventos.
  "Nova aula" abre os horários já no formulário (`?nova`).
- **Academia** (`/academia/:id/sobre`, `pages/academy-about.tsx`): alunos ativos, presentes hoje
  (`GET /academies/:id/attendance/today`, cada aluno uma vez), aulas na semana, equipe, ranking do mês,
  medalhas e local. Só para a equipe; os outros vão para a página pública da academia.
- **Mais de uma academia**: quem gere várias troca entre elas nas duas telas (`AcademySwitch`); o menu
  segue a academia do endereço. Telas sem academia no endereço (configurações, `/`) ficam com a última
  aberta, guardada no aparelho (`useMyAcademy` em `lib/academy.ts`).
- No celular, a barra do responsável mostra cinco itens: "Horários" abre pela aba Academia e
  "Mensalidades", pelo Financeiro e por "Registrar pagamento" no Início.

## Financeiro

Só o responsável (`/academia/:id/financeiro`, `pages/academy-finance.tsx`; a API recusa os professores
com `requireOwner`). É registro, como as mensalidades: o app não movimenta dinheiro.

- **Um pedido só** (`GET /academies/:id/finance`, `server/routes/finance.ts`): os últimos 12 meses com
  receita, gastos, pagantes, alunos ativos, entradas, saídas, presenças e as divisões por plano, forma
  de pagamento e categoria de gasto; mais a receita prevista pelos planos de hoje, quem está em atraso
  (mesma regra das mensalidades, `billingStatus`) e a lista de gastos. Escolher um mês na tela não
  pede nada de novo ao servidor.
- **Receita** é o que foi pago no mês (`student_payments.paid_on`), não o mês a que o pagamento se
  refere: um plano trimestral entra inteiro no mês em que foi pago.
- **Gastos** (`academy_expenses`, migração `0019_finance.sql`): descrição, categoria, valor e data. Um
  gasto **fixo** (`monthly`) conta em todos os meses desde a data até `ends_on` (`AAAA-MM`), ou sem
  fim; a regra é `expenseCountsIn` em `shared/domain.ts`, usada pela API e pela tela. É um registro
  só: mudar o valor muda todos os meses em que ele conta. Para o aluguel subir a partir de um mês,
  encerra-se o antigo e lança-se outro.
- **Crescimento**: alunos ativos no fim de cada mês, pela data em que a ficha foi criada e por
  `students.left_on`, gravada quando a ficha é marcada como inativa e apagada quando volta. A migração
  preenche as fichas já inativas com a última presença (ou a data da ficha).
- **Indicadores** do mês escolhido: ticket médio, receita prevista, ponto de equilíbrio (pagantes
  para cobrir os gastos), gasto por aluno, média de presentes por aula e evasão.
- **Gráficos** (`ui/charts.tsx`, estilos em "charts" no `app.css`): colunas em CSS, uma escala por
  gráfico, cada coluna é um botão que escolhe o mês. Receita em azul e gastos na cor de destaque (o
  par foi conferido para daltonismo nos dois temas); o resultado fica acima ou abaixo da linha. "Ver em
  tabela" traz os mesmos números.

## Chamada pelos alunos (modo chamada)

O tablet fica na bancada e os próprios alunos confirmam a presença antes da aula.

- **Como funciona**: na chamada de uma aula de hoje, o professor toca em "Liberar para os alunos" e
  escolhe um PIN de 4 dígitos. O aparelho passa para `/chamada` (`src/pages/kiosk.tsx`): o aluno digita
  o nome (a partir de 2 letras, sem precisar de acento, pelo começo de qualquer palavra do nome), vê o
  nome e a faixa e confirma. A presença vai para `student_attendance`, a mesma tabela da chamada do
  professor. "Encerrar" com o PIN devolve o aparelho, já na folha daquela chamada.
- **A trava é do servidor**: a liberação fica gravada na sessão (`session.kiosk_*`, migração
  `0018_kiosk.sql`). Enquanto durar, `server/app.ts` responde 423 a tudo o que aquela sessão pedir fora
  de `/kiosk`, inclusive as rotas de login; a regra é `kioskAllows` em `server/policies.ts`. Rota nova
  não precisa fazer nada para ficar fechada. A mesma conta em outro aparelho não é afetada.
- **PIN**: guardado como HMAC com o segredo do servidor, nunca em claro. No quinto erro a sessão é
  encerrada e o professor entra de novo; é também a saída para quem esqueceu o PIN.
- **O que a tela do aluno recebe**: nome, faixa e graus dos alunos ativos, e quem já confirmou. Nada
  mais da ficha.
- **Salvar a chamada não substitui a lista**: a folha manda quem está marcado e quem foi desmarcado
  nela (`untickedIds`), e só estes saem. Um nome confirmado no tablet enquanto a folha estava aberta no
  celular do professor continua lá, e aparece marcado quando a folha relê os dados.
- **Só a aula do dia**: o botão só aparece na chamada de hoje, e a tela do aluno se fecha sozinha
  quando o dia vira (`useToday`), para ninguém confirmar presença na aula da véspera.
- **Limites conhecidos**: um aluno pode confirmar o nome de outro, como numa lista de papel (o
  professor revê a folha); uma liberação esquecida de uma aula para a seguinte, no mesmo dia, continua
  aceitando nomes na primeira.

## Traduções

Todo texto visível fica em `src/shared/i18n/`. `pt.ts` é a fonte e define o tipo `Messages`; `en.ts`
precisa ter o mesmo formato, e o typecheck acusa chave faltando ou sobrando. Textos com números ou
nomes são funções (`students: (n) => …`), o que resolve plurais sem biblioteca.

- **Componentes**: `const t = useT()` e `t.secao.chave`.
- **Datas e números**: sempre por `src/lib/format.ts`, que usa o locale do idioma ativo. Nada de
  `"pt-PT"` fixo no código.
- **API**: `fail(404, "planNotFound")` com chaves de `errors`; o servidor responde no `Accept-Language`
  do pedido (o app envia o idioma escolhido). Schemas zod usam chaves de `validation` como mensagem.
- **Textos longos** (termos, privacidade) ficam na própria página, um array por idioma.
- **Novo idioma**: criar `xx.ts` com o tipo `Messages` e acrescentar em `LOCALES` e nos dicionários
  (`src/shared/i18n/index.ts`), mais as versões dos textos legais.

## Decisões do remake

- **Só web, instalável (PWA).** O app Android (Expo) saiu. `public/manifest.json` abre o app em janela
  própria. Sem service worker de propósito: um cache agressivo prende o app numa versão antiga, e o app
  precisa de rede para salvar de qualquer forma.
- **Sem diário e sem social.** Feed, seguidores, Oss, comentários, perfis públicos, bloqueio e, desde
  15/12/2026, o diário de treino, o timer e as conquistas saíram. As tabelas continuam no banco, intactas.
- **Mesmo banco e mesmas contas.** Migração nova só se for aditiva: a `0017` cria as tabelas das fichas
  e copia os dados para elas, sem apagar nem alterar as antigas.
- **Código por e-mail** para entrar (6 dígitos), com Google opcional. Depois do login a pessoa volta
  para onde ia (`?next=`, só caminhos do próprio site).
- **Notificações dentro do app** (tabela `notifications`). Sem push.
- **Traduções sem biblioteca**: dicionários tipados em vez de i18next.

## Verificação feita (15/12/2026)

- `npm run typecheck`, `npm run lint`, `npm test` e `npm run build` passam; as migrações conferem com
  o schema (`drizzle-kit check`); o bundle da Vercel monta e responde (`node scripts/vercel-output.mjs` +
  `node scripts/smoke-api.mjs`).
- No navegador, contra a API local com os dados demo, em largura de celular (e o painel em desktop):
  - **Responsável**: painel (chamadas por fazer, hoje, eventos, ranking, medalhas, equipe), aceitar um
    professor, cadastrar aluno (com faixas infantis para menores), editar a ficha, registrar e apagar
    graduação, chamada com tema, calendário, evento (adicionar aluno, marcar resultado, tirar da
    lista), mensalidades (abrir um aluno, registrar pagamento), configurações e sair.
  - **Professor**: mesmo painel sem mensalidades; a URL das mensalidades responde "Só o responsável da
    academia"; a ficha não oferece "Apagar ficha".
  - **Conta nova, sem academia**: primeiro acesso, busca de academias e a página da academia só com os
    dados públicos; a lista de alunos responde "Só professores da academia".

- **Tablet** (mesma data): painel, alunos, chamada, calendário, horários, mensalidades, ficha e evento
  conferidos em 768×1024 e 1024×768 por captura de tela, e sem transbordo horizontal em 744×1133,
  820×1180, 962×601, 1180×820, 1280×800 e 1366×1024; o celular (375×812) foi conferido de novo.

- **Virada do dia** (mesma data): com o relógio da página adiantado um dia, "Hoje" trocou as aulas
  e a data dos links, os horários apontaram a chamada para a data nova, o calendário passou para o
  dia seguinte e a chamada ganhou a seta da semana seguinte; os dados foram lidos de novo. Funciona
  ao acordar a tela e também sem ninguém tocar (em até meio minuto). `tests/today.test.ts` cobre a
  detecção da virada.

- **Chamada pelos alunos** (mesma data), no navegador em 1024×768, 768×1024 e 375×812: liberar com
  PIN, buscar "joao" e achar João, uma letra só não mostrar ninguém, confirmar e voltar sozinha para a
  busca, abrir Mensalidades e ser devolvido a `/chamada` (API em 423 para conta, fichas, mensalidades
  e sessão), PIN errado, encerrar e cair na folha com o nome marcado, cinco erros e cair no login, e a
  tela fechada com o relógio adiantado um dia. Com a folha aberta e uma marcação não salva, um nome
  salvo por fora apareceu marcado sem apagar a marcação. `tests/kiosk.test.ts` cobre a trava, o PIN e
  a folha que não apaga o que não viu.

- **Financeiro** (mesma data), como responsável, em desktop, 1024×768, 768×1024 e 375×812, nos temas
  claro e escuro: os quatro números do mês com a variação, os três gráficos, trocar de mês pelo
  gráfico e pelas setas, lançar um gasto (os números mudaram na hora), abrir, apagar com confirmação,
  a tabela dos 12 meses, e sem transbordo horizontal. `tests/academy-tools.test.ts` cobre o acesso só
  do responsável, a validação e as contas por mês (gasto fixo, avulso, encerrado, saída e volta de
  aluno).

**Não verificado:** no financeiro, editar um gasto e salvar, um gasto fixo com "último mês" pela tela
(a API tem teste) e a visão de um professor (a API responde 403); o teclado na tela do tablet sobre a tela do aluno (o desenho põe busca e nomes na
metade de cima, mas só foi visto na emulação); um tablet de verdade (toque, rotação, teclado na tela, app instalado: só a
emulação do navegador); a conversão contra uma cópia do banco de produção (só o teste automático, com dados
gravados do jeito antigo); recusar um pedido e remover um professor, apagar uma ficha, criar e editar
evento, horários (criar, editar e cancelar aula), planos e CSV das mensalidades, a fila do admin e a
versão em inglês (as telas existem e a API tem testes, mas não foram clicadas nesta rodada); o app
contra o Postgres do Docker; um celular de verdade.

**Fora do app por enquanto:** o resto do admin (editar academia, transferir responsável, denúncias,
contas) só existe na API.
