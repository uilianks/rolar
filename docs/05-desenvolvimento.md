# 05 — Desenvolvimento

Vale para o remake (branch `remake`): app só web, em React + Vite, com API Hono e o mesmo banco.

Desde 15/12/2026 o Rolar é **para quem gere a academia**: o responsável e os professores têm conta;
os alunos são fichas que a academia cadastra. O diário de treino, o timer, as conquistas, o mural, o
check-in por QR e os pedidos de alunos saíram. Veja [Gestores e fichas](#gestores-e-fichas). O aluno
pode entrar só para ler a própria ficha: veja [Acesso do aluno](#acesso-do-aluno).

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
- um aluno com conta (`demo.aluno@example.com`, o e-mail da ficha de Miguel Costa), que lê a própria
  ficha: veja [Acesso do aluno](#acesso-do-aluno);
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

`video/` é um projeto [HyperFrames](https://github.com/heygen-com/hyperframes) (HTML + GSAP → MP4): 46 s,
1920×1080, nove cenas, sem som (a trilha de `video/music/compose.py`, em `video/assets/music.m4a`, ficou
sem uso). Refeito para o remake em 15/12/2026. As telas em `video/assets/shots/` são do app local com os dados de demonstração
(`npm run db:seed`), no tema escuro, a 1280×800 (computador, 2x) e 390×844 (celular, 3x); as de página
inteira foram tiradas com a janela da altura da página, para as barras fixas ficarem no fim. A fonte dos
títulos e o ícone são os do app. Não há script de captura no repositório: mudou uma tela, tira-se a
captura de novo.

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
    Academia: números, presentes hoje, horários, ranking, medalhas, equipe), students, student (a página do aluno, para ler),
    student-form (cadastrar e editar a ficha),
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
                             e o resumo financeiro), trials (página pública e aulas experimentais),
                             admin, public
  notify.ts                  notificações dentro do app (só os tipos que o app ainda gera)
  mail.ts                    e-mails (Resend; sem a chave, só escreve no log)
  avatars.ts                 fotos de perfil (tabela `avatars`)
  vercel.ts                  entrada da Vercel Function
  db/                        schema Drizzle, migrações, cliente Neon|PGlite, seed
scripts/                     vercel-output.mjs (deploy pela Build Output API), smoke-api.mjs
tests/                       testes de API, regras de acesso, conversão em fichas e traduções
video/                       vídeo de apresentação (HyperFrames)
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
  da academia. Linhas antigas com papel `student` não dão acesso a nada. O aluno pode ter conta só para
  ler a própria ficha, pelo e-mail que está nela: [Acesso do aluno](#acesso-do-aluno).
- **Alunos são fichas**: `students` (por academia: nome, faixa, graus, plano, ativo e, opcionais, data
  de nascimento, telefone, e-mail, contato de emergência com nome e telefone, "aluno desde" e
  observações; migração `0021_student_contacts.sql`). Salvar a ficha grava a ficha inteira: campo
  esvaziado é apagado. A ficha mostra o contato de emergência com o telefone para ligar num toque. Só a
  equipe vê esses dados (o aluno lê o resto da própria ficha); a tela de chamada pelos alunos recebe só nome e faixa. Presenças em `student_attendance`, pagamentos em `student_payments`,
  graduações em `student_promotions`, inscrições e resultados de eventos em `event_students`.
- **Saúde e medidas (migração `0022_student_health.sql`)**: dados de saúde são categoria especial no
  RGPD, então só existem com consentimento. `students.health_consent_on` guarda o dia em que a academia
  registrou que o aluno (ou o responsável) autorizou; sem ele a API não guarda `health_notes` (lesões,
  alergias, remédios) e recusa medidas (409). `student_measurements` guarda, por dia, peso (kg), altura
  (cm), massa muscular (kg) e gordura (%), cada um opcional e com uma casa decimal; o IMC é calculado na
  tela (`bmi` em `src/shared/domain.ts`), usando a última altura conhecida. Desmarcar a autorização e
  salvar apaga as observações de saúde e as medidas na mesma transação. A lista de alunos não traz
  nada disso: só a ficha aberta (`GET …/students/:id`). A ficha mostra a evolução de uma medida por vez
  num gráfico de linha (`Trend` em `src/ui/charts.tsx`) e a tabela de todas. A prova do consentimento
  (papel assinado, por exemplo) fica com a academia: os termos e a política dizem isso.
- **Ver e editar são telas separadas** (como `event` e `event-form`): `/alunos/:id` mostra um resumo da
  ficha (faixa, contatos com ligação num toque, aluno desde, observações, saúde) e os cartões de
  histórico; o botão "Editar" leva a `/alunos/:id/editar`, onde estão o formulário, a autorização de
  saúde e "Apagar ficha". Salvar volta para a página do aluno; cadastrar um novo volta para a lista.
- **Cobrar no WhatsApp** (`FeeReminder` em `src/ui/academy-cards.tsx`, nas Mensalidades e no cartão de
  mensalidades da página do aluno): aparece para quem tem meses em aberto. `billingStatus` devolve
  `owed`, os meses em aberto, com o mês corrente mesmo antes do vencimento; o valor é
  `owedCents` (períodos inteiros do plano: um trimestral cobra o trimestre). O botão é só um link
  `wa.me` com o texto pronto (`whatsappLink` em `src/shared/domain.ts`): o app não envia nada nem guarda
  que foi cobrado. A conversa só abre no número quando o telefone tem código do país (`+351…`); sem ele,
  o WhatsApp pergunta a quem enviar, para não escrever a um desconhecido.
- **Histórico na ficha** (`src/ui/student-history.tsx`, só leitura): `GET …/students/:id` traz também
  `attendance` e `events`. Aulas: total de presenças, a última, e as últimas 8 semanas aula por aula. Como
  cada aluno escolhe as suas turmas, **falta** é só a data de uma turma a que ele veio nessas 8 semanas,
  com chamada feita (alguém presente ou folha salva em `class_occurrences`, não cancelada), em que ele
  não estava; datas antes de entrar ou depois de sair não contam (`attendanceOf` em
  `server/routes/students.ts`). Eventos: todos em que está na lista, com categoria e resultado, e a
  contagem de medalhas. Mensalidades: situação, plano e pagamentos com a data de cada um, pelas rotas
  de mensalidades que já existiam; o cartão só é montado para o responsável e a API recusa professores.
- **Quem faz o quê**: professores cadastram e editam alunos, fazem a chamada, registram graduações e
  cuidam do calendário. Só o responsável vê as mensalidades, aceita ou remove professores e apaga uma
  ficha (apagar leva os pagamentos junto; um aluno que saiu fica "inativo" e mantém o histórico).
- **Graduações**: a ficha mostra a faixa da graduação mais recente. Apagar uma graduação lançada por
  engano devolve a ficha à anterior, a não ser que alguém já tenha mudado a faixa à mão.
- **Chamadas por fazer**: aulas dos últimos 7 dias que já começaram, sem presenças e sem cancelamento.
- **Conversão (migração `0017_students.sql`)**: cada conta que era membro ativo de uma academia, ou que
  saiu deixando pagamentos, chamadas ou eventos, virou uma ficha nessa academia, com presenças,
  pagamentos, plano, graduações e eventos. E-mail e ano de nascimento da conta não foram copiados.
- **Reconversão na entrada no ar (migração `0020_reconvert.sql`)**: a `0017` foi aplicada no banco de
  produção por um build de preview (15/12/2026), com o app antigo ainda em uso. A `0020` roda no
  primeiro deploy de produção do app novo: apaga as fichas feitas a partir de contas e refaz a
  conversão com as tabelas antigas como estiverem nesse momento. Fichas feitas à mão (sem conta) e o
  histórico delas ficam. O que for mudado numa ficha convertida pelo preview antes disso é descartado.
- **Previews não migram o banco**: o preview usa o banco de produção, então `server/db/migrate.ts` não
  faz nada quando `VERCEL_ENV=preview`. Um preview com mudança de schema ainda não aplicada vai falhar
  nas partes novas; tirar a trava quando cada preview tiver a sua branch no Neon.
  `tests/students-conversion.test.ts` roda a mesma conversão sobre dados gravados do jeito antigo.
- **O que ficou no banco**: as tabelas antigas (treinos, presenças e pagamentos por conta, pedidos de
  graduação, mural, técnicas, social) continuam lá e no schema, intactas. Nenhuma rota escreve nelas; o
  export de "Baixar meus dados" ainda as lê, e apagar a conta ainda as apaga. Quem tinha conta de aluno
  consegue entrar, baixar os dados antigos e apagar a conta (o que apaga também a ficha criada dela).
- **Conta do responsável apagada**: a academia e as fichas ficam, sem responsável. Um admin passa a
  academia a outra pessoa (`POST /admin/academies/:id/owner`).

## Publicar o remake em produção (ordem)

**Feito em 15/12/2026** (commit `9a82252`): `rolar.app` passou do app antigo para o remake, nesta ordem,
que importa porque dois passos apagam coisas que não voltam. Ficaram 3 contas (o responsável, um
professor e uma mantida à mão) e as 13 fichas, 10 delas sem login; o Blob store não existe mais. Dois
ramos do Neon guardam o banco de antes e se apagam sozinhos em 22/12/2026: `antes-do-remake-2026-12-15`
(anterior às migrações `0020` a `0024`) e `antes-de-remover-contas-2026-12-15`. O que a prática mostrou:
a lista do passo 4 só traz sozinha quem é responsável ou professor **ativo**; um professor cadastrado
como aluno teve de ser acrescentado à mão. E a Vercel só libera "Delete Store" depois de "Empty Store".

1. **Publicar**: juntar `remake` em `main`. O build aplica as migrações pendentes; a `0020` refaz as
   fichas a partir das contas como elas estiverem nesse momento.
2. **Conferir** em produção: entrar como responsável, ver alunos, chamadas e mensalidades.
3. **Apagar o Blob store** na Vercel (Storage → rolar → Settings). Só agora: o app antigo lia as fotos
   de lá. Leva junto as variáveis `BLOB_*`.
4. **Remover as contas antigas** (`scripts/remove-old-accounts.sql`, à mão, no editor de SQL do Neon):
   ficam o responsável e os professores ativos de cada academia e quem for acrescentado por e-mail (o
   admin que também treina, por exemplo); as outras contas saem com o que era só delas (diário,
   seguidores, notificações). **As fichas dos alunos ficam**, com chamadas, pagamentos e graduações: o
   script primeiro desliga a ficha da conta, porque apagar uma conta apaga a ficha ligada a ela; a ficha
   de quem fica continua ligada. O passo 1 do arquivo monta a lista de quem fica (tabela
   `accounts_to_keep`) e mostra quem está nela e quanto sai; os e-mails a mais são escritos na hora, no
   editor, e nunca salvos no arquivo, que é público. Ler a lista, criar um ponto de restauração no Neon,
   e só então rodar o passo 2, que também apaga a lista. Nunca antes do passo 1 desta ordem: sem as
   contas, a `0020` não tem de onde refazer as fichas. Quem perde a conta pode entrar de novo e começa do
   zero; um admin continua admin, porque isso vem do e-mail (`ADMIN_EMAILS`). As tabelas antigas
   continuam existindo, só mais vazias. `tests/students-conversion.test.ts` roda o arquivo sobre dados
   do jeito antigo.

## Início e aba Academia

- **Início** (`/academia/:id`, `pages/academy.tsx`): ações rápidas (novo aluno, nova aula, novo evento
  e, para o responsável, registrar pagamento), chamadas por fazer, aulas de hoje, as mensalidades do mês
  (só o responsável), quem está pronto para graduar e próximos eventos.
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
- **Crescimento**: alunos ativos no fim de cada mês, pelo "aluno desde" da ficha (`students.joined_on`;
  sem ele, a data em que a ficha foi criada) e por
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
  o nome (a partir de 2 letras, sem precisar de acento, pelo começo de qualquer palavra do nome) ou o
  seu código de 4 dígitos, vê o nome e a faixa e confirma. A presença vai para `student_attendance`, a mesma tabela da chamada do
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

## Graduação, código de check-in, trancar e família

Feito e publicado em 20/12/2026 (migração `0025_graduation_codes_freeze_family.sql`, aplicada pelo
build de `main`). A migração só acrescenta colunas e um índice: voltar atrás é publicar o commit
anterior, que ignora as colunas novas.

- **Regras de graduação** (`/academia/:id/graduacao`, `pages/graduation.tsx`): um número por faixa, as
  aulas desde a última graduação que o aluno precisa para o próximo grau (ou a próxima faixa, depois do
  4º grau). Fica em `academies.graduation_rules`; o que a academia não mexeu vale o padrão de
  `graduationRules` em `shared/domain.ts` (branca 40, azul 60, roxa 70, marrom 80, infantis 20, preta 0 =
  sem regra). A equipe toda edita. O progresso conta as presenças com data **depois** da última
  graduação registrada (todas, quando não há nenhuma): está na lista de alunos, na ficha e no cartão
  "Prontos para graduar" do Início. O app só avisa; graduar continua sendo o formulário da ficha, que já
  abre no próximo grau (`nextRank`).
- **Mensalidades do mês** (Início, só o responsável): recebido no mês, a vencer e em atraso, com a lista
  de quem está em atraso e a cobrança no WhatsApp. Vem de `month` em `GET /academies/:id/billing`.
- **Código de check-in**: cada ficha tem 4 dígitos (`students.check_in_code`, único por academia,
  sorteado ao criar; a migração dá um a cada ficha que já existe). A ficha mostra o código. Na bancada o
  aluno digita o código em vez do nome (`POST /kiosk/code`); a tela do aluno continua sem receber códigos.
  Vinte códigos errados numa liberação e o aparelho só aceita nomes até ser liberado de novo.
- **Aviso de atraso na bancada**: desligado por padrão (`academies.kiosk_fee_notice`, na página de
  Mensalidades). Ligado, quem confirma a presença com o próprio código e está em atraso vê "há uma
  mensalidade em aberto, passe na recepção": sem valores, e nunca para quem entrou pelo nome, que
  pode ser de outro. Na folha de chamada, só o responsável vê "Em atraso" ao lado do nome.
- **Trancar matrícula** (Mensalidades, só o responsável): `students.frozen_from` e `frozen_until`
  (`AAAA-MM`; sem fim = até destrancar). Mês trancado não é cobrado (`billingStatus`), o aluno não entra
  nos sumidos nem na receita prevista, e continua na chamada. Destrancar encerra no mês anterior, para os
  meses que já passaram continuarem sem cobrança. Uma ficha guarda um trancamento só: trancar de novo
  substitui o anterior.
- **Família**: `students.payer_id` aponta para outra ficha da mesma academia, que paga por esta. Um
  nível só (quem é pago não paga por ninguém). A cobrança no WhatsApp vai para quem paga, com o total da
  família; quem paga ficar inativo solta os dependentes. Cada ficha continua com o seu plano e os seus
  pagamentos.
- **Ficou de fora**: cobrança no cartão, agendamento de aulas, loja e estoque, site, e-mail e SMS em
  massa, CRM, controle de porta, requisitos de graduação por tempo ou idade e graduação automática.
- Testes: `tests/membership.test.ts`.

## Acesso do aluno

O aluno (ou o pai ou a mãe de um aluno) entra no Rolar e lê a própria ficha. Não há convite, pedido nem
tabela nova: a chave é o e-mail que a equipe escreve na ficha.

- **A regra** (`ownRecords` em `server/policies.ts`): uma ficha ativa é de quem entra com o e-mail que
  está nela, sem diferenciar maiúsculas. O login prova o endereço (código de 6 dígitos ou Google); o
  servidor guarda no pedido o e-mail confirmado (`email` em `AppEnv`, `null` se a conta não o confirmou).
  Nada é gravado: tirar o e-mail da ficha, ou marcar o aluno como inativo, fecha o acesso na hora. Com o
  mesmo e-mail em várias fichas (a mãe nas dos filhos, ou o aluno em duas academias), a pessoa lê todas.
- **O que o aluno lê**:
  - `GET /me` traz `students`: as fichas dele (nome, faixa e a academia de cada uma);
  - `GET /me/students/:id` abre uma delas: faixa, graduações, presenças, eventos, medidas, código da
    chamada, matrícula trancada e `fees` (plano, situação, pago até quando, quem paga numa família e os
    pagamentos **sem** a observação do responsável). Não traz telefone, e-mail, nascimento, contato de
    emergência, observações da equipe nem observações de saúde. A ficha de outra pessoa responde 404;
  - `GET /academies/:id/classes` e `GET /academies/:id/events` (`requireReader` em
    `server/routes/academies.ts`): os horários da semana e os próximos eventos, para a equipe e para os
    alunos da academia. Todo o resto de uma academia continua só para a equipe (`requireStaff`).
- **Nas telas**: "/" leva o aluno para a página da academia onde treina (`academy-find.tsx`); a página da
  academia mostra a ele "Minha ficha" (uma linha por ficha), os horários, os próximos eventos e o local
  (`academy.tsx`); a ficha abre na mesma página que a equipe usa (`/academia/:id/alunos/:studentId`,
  `student.tsx`), só para ler: sem "Editar", sem os formulários de graduação e de medidas, sem os links
  para páginas da equipe, e com o cartão das mensalidades dele (`FeesCard` em `ui/student-history.tsx`).
  Quem é da equipe e também treina vê a própria ficha como a de qualquer aluno, na lista.
- **Quem dá o acesso sabe que dá**: o campo de e-mail do cadastro do aluno avisa que quem entrar com
  aquele endereço vê a ficha, e os termos dizem que conferir o endereço cabe à academia. Um e-mail errado
  abre a ficha a um estranho: por isso as observações de saúde e os contatos ficam de fora.
- **Conta nova**: o aluno passa pelo mesmo cadastro de qualquer conta (nome, usuário, faixa, ano de
  nascimento, 13 anos ou mais). Quem tem menos de 13 não cria conta: a ficha é lida pelo pai ou pela mãe.
- **Dados de demonstração**: `demo.aluno@example.com` é o e-mail da ficha de Miguel Costa.
- **Testes**: `tests/student-access.test.ts` (o aluno lê a própria ficha e nenhuma outra, não entra nas
  páginas da equipe, perde o acesso quando o e-mail sai da ficha ou quando fica inativo, uma conta sem
  e-mail confirmado não lê nada, e a mãe lê a ficha de cada filho).
- **Ficou de fora**: o aluno editar os próprios dados, avisos para o aluno, as aulas canceladas do dia
  (o calendário é da equipe) e um cadastro mais curto para quem chega como aluno.

## Aula experimental e página pública

Cada academia tem um endereço público, `rolar.app/a/<slug>`, onde um visitante sem conta escolhe uma
aula e deixa o contato. O app serve várias academias, então o endereço é o que separa uma da outra.

- **Quem liga**: só o responsável, em Experimentais (`PUT /academies/:id/public-page`). A página só
  existe para academia aprovada e com `trials_open`; fora disso responde 404, como um endereço errado.
  Mostra o nome, a morada, o telefone, o site, o Instagram e as aulas; nunca alunos nem equipe.
- **Aulas oferecidas**: as turmas com "Aceita aula experimental" (`academy_classes.trial`, ligado por
  padrão), nos próximos 14 dias, sem as aulas canceladas e sem as de hoje que já começaram (no fuso
  de quem abre a página).
- **Pedido** (`POST /public/academies/:slug/trials`): nome, telefone, aula e observação opcional. Fica
  em `trial_requests` (migração `0023`), ligado à academia e à turma.
- **Abuso**: é a única rota que aceita escrita sem conta. Um campo escondido pega robôs (a resposta é
  de sucesso e nada é guardado); o mesmo telefone na mesma aula não duplica; cinco pedidos por dia por
  remetente e quarenta por academia, depois 429. O remetente é o endereço de rede passado por um HMAC
  com o segredo da autenticação: o endereço em si não é guardado.
- **Aviso**: a equipe recebe uma notificação no app (uma por leva, até ser lida) e o responsável, um
  e-mail (`server/mail.ts`) sem o nome nem o telefone do visitante, só com a aula e o link.
- **Acompanhar** (`/academia/:id/experimentais`, só a equipe): a confirmar → confirmado → veio ou não
  veio. "Confirmar no WhatsApp" abre a conversa com a mensagem escrita (`wa.me`, como no lembrete de
  mensalidade): quem envia é a pessoa, o app não manda nada. A tela também dá o endereço, o botão de
  copiar e o QR para imprimir (`uqr`, que só calcula os quadrados; o desenho é um `<canvas>`).
- **Na chamada**: quem pediu aquela aula aparece num cartão à parte e é marcado ali; não entra na
  contagem de presenças, que é só de alunos.
- **Virou aluno**: abre o cadastro com o nome e o telefone preenchidos; salvar com `?trial=<id>` cria
  a ficha e marca o pedido na mesma transação. Apagar a ficha apaga o pedido.
- **Retenção**: um pedido que não virou aluno é apagado 90 dias depois da aula (`TRIAL_KEPT_DAYS`). A
  limpeza roda quando chega um pedido ou quando a equipe abre a lista, não num agendador: uma academia
  parada guarda os pedidos velhos até alguém abrir a tela.
- **Financeiro**: pediram, vieram e viraram alunos, nas aulas dos últimos 90 dias.
- **Busca pública** (`/a`, `GET /public/academies?q=`): só academias com a página ligada, por nome ou
  cidade. A busca não ignora acentos.
- **Prévia do link**: o app é uma página só, então o WhatsApp e os outros robôs de prévia não veriam o
  nome da academia. A Vercel manda `/a/<slug>` pedido por um desses robôs (pelo `user-agent`, em
  `scripts/vercel-output.mjs`) para a API, que responde um HTML mínimo com o título e a descrição
  (`routed()` em `server/app.ts`). Pessoas recebem o app normal. Em dev não há prévia.
- `tests/trials.test.ts` cobre a página só quando ligada, o pedido, os limites, o aviso, o
  acompanhamento até virar aluno, a retenção e os números do Financeiro.

## Dependências

Menos pacotes, menos alertas de segurança para acompanhar. Antes de acrescentar um, ver se o Node, o
navegador ou o banco já fazem o trabalho.

- **Sem `ws`**: o driver do Neon fala com o banco por WebSocket e usa o que vem no Node 22 ou mais novo
  (`engines` no `package.json`; a Vercel roda Node 24). Conferido contra o Postgres do Docker.
- **Sem `@vercel/blob`**: as fotos de perfil ficam na tabela `avatars`. O pacote trazia 25 outros e
  quase um terço do código da função de produção, para guardar fotos de poucos KB de quem tem conta.
- **Fotos que ficaram no Blob**: cinco, do app antigo, e não foram copiadas (decisão do dono do
  projeto). A migração `0024` tira a foto do perfil de quem não tem a foto na tabela, para aparecerem as
  iniciais em vez de uma imagem quebrada. O Blob store foi apagado em 15/12/2026, depois de publicar o remake: ver
  [a ordem](#publicar-o-remake-em-produção-ordem).
- **Alertas que sobram no `npm audit`**: quatro moderados, de um `esbuild` antigo dentro do
  `drizzle-kit`. É ferramenta de linha de comando, só na máquina de quem desenvolve, e a falha é do
  servidor de desenvolvimento do esbuild, que o `drizzle-kit` não liga. `npm audit fix --force` não serve:
  rebaixa o `drizzle-kit` para uma versão de anos atrás.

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

- **Aula experimental** (mesma data), contra a API local com os dados demo, em desktop e 375×812: na
  página pública, enviar sem escolher aula (aviso), escolher e enviar (confirmação com o dia e a
  hora), endereço que não existe e a busca; como responsável, a lista com o pedido novo, o e-mail no
  log sem dados do visitante, a notificação que abre a tela, "Já confirmei", "Virou aluno" com o
  cadastro preenchido e a ficha criada, o visitante na chamada do dia, o cartão no Início e os números
  no Financeiro; sem transbordo horizontal. Não conferidos: a prévia do link num WhatsApp de verdade,
  o e-mail pelo Resend e a mensagem do WhatsApp (o link foi lido, não aberto).

- **Sem `ws` e sem Blob** (mesma data): contra o Postgres do Docker, num banco à parte, o driver
  conectou pelo WebSocket do Node 22, aplicou as 24 migrações, gravou numa transação e carregou os
  dados demo; a função empacotada da Vercel respondeu uma busca que lê o banco e a prévia de link de
  `/a/<slug>`.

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
