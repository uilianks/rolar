// Public (no login): the rules of use that moderation and account removal rely on; linked next to the privacy policy.
import { useLocale } from "@/lib/i18n";
import type { Locale } from "@/shared/i18n";
import { LegalPage } from "@/ui/legal-page";

const CONTACT = "contato@rolar.app";

const PT: [string, string][] = [
  [
    "O serviço",
    `O rolar (rolar.app) é uma ferramenta de gestão para academias de jiu-jitsu (alunos, chamada, eventos e mensalidades), grátis e open source (AGPL-3.0), mantida por Uilian Kidricki (${CONTACT}) e financiada por doações. Ao criar conta você aceita estes termos e a política de privacidade.`,
  ],
  ["Conta", "As contas são para quem gere uma academia: o responsável e os professores. É preciso ter 13 anos ou mais. A conta é pessoal: use o seu nome e o seu próprio e-mail ou conta Google, e não a partilhe."],
  [
    "Regras de convivência",
    "Respeite os outros como no tatame: nada de assédio, ofensas, discriminação, ameaças, conteúdo sexual, spam ou divulgação de dados de terceiros. Não se passe por outra pessoa nem por uma academia que não representa. Registre só presenças, graduações e resultados que aconteceram de verdade.",
  ],
  [
    "Academias",
    "Quem cadastra uma academia declara representá-la, e o cadastro é verificado antes de ficar visível. O responsável decide quem entra na equipe e responde pelos dados que a equipe registra sobre os alunos (nome, contacto, presenças, graduações, mensalidades): cabe à academia informar os alunos de que usa o Rolar, ter base legal para esses dados (e a autorização dos pais, no caso de menores, quando a lei a exigir) e atender aos pedidos deles. Dados de saúde e medidas do corpo só podem ser registrados com o consentimento explícito do aluno (ou de quem responde por ele): a academia guarda a prova desse consentimento e desmarca a autorização na ficha quando o aluno a retirar, o que apaga esses dados. Ao pôr um e-mail na ficha de um aluno, a academia abre essa ficha a quem entrar no Rolar com esse e-mail (a política de privacidade diz o que aparece): cabe a ela conferir o endereço. O Rolar não cobra mensalidades nem movimenta dinheiro; o registro de pagamentos é só um controle da academia. Ao ligar a página pública da academia, o responsável aceita que o nome, a morada, o telefone, o site e o Instagram dela fiquem visíveis a qualquer pessoa, e a academia compromete-se a usar os dados de quem pede uma aula experimental só para combinar essa aula.",
  ],
  [
    "O seu conteúdo",
    "O que você registra continua a ser seu e da sua academia. Você nos autoriza a guardá-lo, só para o app funcionar. Ao apagar a conta, os seus dados pessoais são apagados; os registros da academia (alunos, chamadas, pagamentos) continuam com ela.",
  ],
  [
    "Moderação",
    "Qualquer pessoa pode denunciar um perfil ou uma academia. Conteúdo que viole estas regras pode ser removido, e contas que as violem repetidamente ou gravemente podem ser suspensas ou apagadas. Se discordar de uma decisão, escreva para o contacto acima e ela é revista por uma pessoa.",
  ],
  [
    "Saúde e segurança",
    "O jiu-jitsu tem risco de lesão. O app é um registro administrativo: não substitui orientação médica nem a avaliação de um professor sobre quem pode treinar ou competir.",
  ],
  [
    "Doações",
    "As doações são voluntárias, não dão acesso a funções extra e não são reembolsáveis, exceto quando a lei o exigir. São feitas pelo GitHub Sponsors ou pelo Ko-fi, com as condições desses serviços.",
  ],
  [
    "Garantia e responsabilidade",
    "O app é oferecido como está, por voluntários, sem garantia de funcionar sempre ou sem erros. Na medida permitida por lei, não respondemos por perdas indiretas. Nada nestes termos limita os direitos que a lei do consumidor lhe dá.",
  ],
  [
    "Alterações e lei aplicável",
    "Se estes termos mudarem de forma relevante, avisamos no app antes de a mudança valer. Aplica-se a lei portuguesa, sem prejuízo das regras de proteção do consumidor do seu país de residência.",
  ],
];

const EN: [string, string][] = [
  [
    "The service",
    `rolar (rolar.app) is a management tool for jiu-jitsu academies (students, roll call, events and fees), free and open source (AGPL-3.0), maintained by Uilian Kidricki (${CONTACT}) and funded by donations. By creating an account you accept these terms and the privacy policy. This is a translation; if it differs from the Portuguese version, the Portuguese version prevails.`,
  ],
  ["Account", "Accounts are for the people who run an academy: the owner and the coaches. You must be 13 or older. Your account is personal: use your own name and your own e-mail or Google account, and do not share it."],
  [
    "Community rules",
    "Treat others as you would on the mat: no harassment, insults, discrimination, threats, sexual content, spam or sharing other people's data. Do not pretend to be someone else or an academy you do not represent. Record only attendance, graduations and results that really happened.",
  ],
  [
    "Academies",
    "Whoever registers an academy declares that they represent it, and the registration is checked before it becomes visible. The owner decides who joins the staff and is responsible for the data the staff record about the students (name, contact, attendance, graduations, fees): it is for the academy to tell its students that it uses Rolar, to have a legal basis for that data (and the parents' permission for minors, where the law requires it) and to answer their requests. Health data and body measurements may be recorded only with the explicit consent of the student (or of whoever answers for them): the academy keeps the proof of that consent and unticks the agreement on the record when the student takes it back, which erases that data. By putting an e-mail on a student's record, the academy opens that record to whoever signs in to Rolar with that e-mail (the privacy policy says what shows): it is for the academy to check the address. Rolar does not charge fees or move money; the payment log is only a record kept by the academy. By turning on the academy's public page, the owner accepts that its name, address, phone, website and Instagram become visible to anyone, and the academy undertakes to use the data of people asking for a trial class only to arrange that class.",
  ],
  [
    "Your content",
    "What you record remains yours and your academy's. You allow us to store it, only so the app can work. When you delete your account, your personal data is deleted; the academy's records (students, roll calls, payments) stay with it.",
  ],
  [
    "Moderation",
    "Anyone can report a profile or an academy. Content that breaks these rules may be removed, and accounts that break them repeatedly or seriously may be suspended or deleted. If you disagree with a decision, write to the contact above and a person will review it.",
  ],
  [
    "Health and safety",
    "Jiu-jitsu carries a risk of injury. The app is an administrative record: it does not replace medical advice or a coach's judgement on who may train or compete.",
  ],
  [
    "Donations",
    "Donations are voluntary, do not unlock extra features and are not refundable, except where the law requires it. They are made through GitHub Sponsors or Ko-fi, under those services' terms.",
  ],
  [
    "Warranty and liability",
    "The app is offered as is, by volunteers, with no guarantee that it will always work or be free of errors. To the extent permitted by law, we are not liable for indirect losses. Nothing in these terms limits the rights consumer law gives you.",
  ],
  [
    "Changes and governing law",
    "If these terms change in a meaningful way, we will tell you in the app before the change takes effect. Portuguese law applies, without prejudice to the consumer protection rules of your country of residence.",
  ],
];

const SECTIONS: Record<Locale, [string, string][]> = { pt: PT, en: EN };

export default function Terms() {
  const { t, locale } = useLocale();
  return <LegalPage title={t.legal.termsTitle} version={t.legal.version} sections={SECTIONS[locale]} />;
}
