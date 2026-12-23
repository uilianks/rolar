// Public (no login): linked from the login screen and settings; required by the GDPR.
import { useLocale } from "@/lib/i18n";
import type { Locale } from "@/shared/i18n";
import { LegalPage } from "@/ui/legal-page";

const CONTACT = "contato@rolar.app";

const PT: [string, string][] = [
  [
    "Quem somos",
    `O rolar (rolar.app) é um projeto open source (AGPL-3.0), sem fins lucrativos, financiado por doações. Pelos dados de quem tem conta, o responsável pelo tratamento é Uilian Kidricki, contacto ${CONTACT}. Pelos dados dos alunos que uma academia registra, o responsável é a própria academia: o Rolar guarda-os por conta dela, como subcontratante.`,
  ],
  [
    "Que dados guardamos",
    "De quem tem conta (o responsável e os professores de uma academia, e o aluno que entra para ver a própria ficha): e-mail (para entrar), nome, nome de usuário, foto de perfil (se enviar uma; menores não podem), ano de nascimento, faixa e graus, as academias de cuja equipe faz parte e as denúncias que fizer. De uma academia: os contactos oficiais (morada, telefone, e-mail, site, Instagram), o papel de quem a cadastrou e a explicação dada, usados só para verificar o cadastro. Dos alunos, registrados pela academia: nome, faixa e graus, presenças nas aulas, graduações, eventos em que participam e resultados, plano e pagamentos de mensalidade, o código de quatro dígitos com que confirmam a presença, os meses em que a matrícula está trancada e, numa família, quem paga por quem; e, se a academia os preencher, data de nascimento, telefone, e-mail, nome e telefone de um contato de emergência, a data em que começou a treinar e observações da equipe. Dados de saúde do aluno (lesões, alergias, remédios) e medidas do corpo (peso, altura, massa muscular, gordura corporal) só são guardados se a academia registrar na ficha que o aluno autorizou. O app não cobra nem processa pagamentos. Não guardamos senha nem localização, nem dados de saúde de quem tem conta.",
  ],
  [
    "Para que usamos",
    "Só para o funcionamento do app: a gestão da academia por quem a dirige (alunos, chamada, eventos e mensalidades) e a consulta da própria ficha pelo aluno. Base legal para os dados das contas: execução do contrato, isto é, dos termos de uso (art. 6.º, n.º 1, al. b) do RGPD). Para os dados dos alunos, a base legal é a da academia que os registra, em regra o contrato de inscrição do aluno. Para os dados de saúde e as medidas do corpo, a base é o consentimento explícito do aluno (ou de quem responde por ele, se for menor), dado à academia (art. 9.º, n.º 2, al. a) do RGPD): a ficha guarda o dia em que foi dado, e a academia guarda a prova dele. Não vendemos dados, não mostramos anúncios e não usamos rastreadores de terceiros.",
  ],
  [
    "Quem vê",
    "As fichas dos alunos, com os dados de saúde e as medidas, são vistas pela equipe da academia que as criou: o responsável e os professores que ele aceitou. Os pagamentos de mensalidade só são vistos pelo responsável; que uma matrícula está trancada, a equipe vê. Quem entra no Rolar com o e-mail que a academia pôs numa ficha (o próprio aluno, ou o pai ou a mãe cujo e-mail está na ficha de um filho) vê dessa ficha: o nome, a faixa e as graduações, as presenças, os eventos e resultados, as medidas do corpo, o código da chamada e a mensalidade desse aluno com os pagamentos. Não vê os contactos, as observações da equipe nem as observações de saúde, e não vê nada dos outros alunos; vê também os horários e os próximos eventos da academia. A academia tira esse acesso ao tirar o e-mail da ficha. Se o responsável ligar esse aviso, o aparelho da chamada diz ao aluno que confirmou a presença com o próprio código que há uma mensalidade em aberto, sem valores; a quem entra pelo nome não diz nada. O nome, a cidade, a morada, o site e o Instagram de uma academia aprovada aparecem na busca para quem tem conta. O nome, a faixa e a foto de quem tem conta são vistos pela equipe das suas academias; a foto de perfil é acessível por link. O ano de nascimento nunca é mostrado. Menores de 18 anos não têm foto.",
  ],
  [
    "Se você é aluno",
    `Os seus dados são registrados pela academia onde treina. Se a academia pôs o seu e-mail na sua ficha, você pode criar conta com esse e-mail e ver a ficha (o que aparece está em “Quem vê”). Para ver o resto, corrigir ou apagar a sua ficha (ou a de um filho menor), ou para retirar a autorização dos dados de saúde, fale com a academia; se ela não responder, escreva para ${CONTACT} e encaminhamos o pedido. Se você teve conta de aluno numa versão anterior do Rolar, ela continua a existir: em Configurações pode baixar os seus dados antigos (treinos do diário incluídos) ou apagar a conta, o que apaga também a ficha criada a partir dela.`,
  ],
  [
    "Se você pediu uma aula experimental",
    "Quando o responsável por uma academia liga a página pública dela (rolar.app/a/…), essa página mostra a qualquer pessoa, sem conta, o nome, a morada, o telefone, o site e o Instagram da academia e as aulas abertas a visitantes. Quem pede ali uma aula experimental envia o nome de quem vai treinar, um telefone, a aula escolhida e, se quiser, uma observação; para um menor, quem pede é o responsável por ele. O responsável por esses dados é a academia: o Rolar guarda-os por conta dela, e só a equipe dela os vê, para combinar a aula (diligências pré-contratuais a seu pedido, art. 6.º, n.º 1, al. b) do RGPD). O pedido é apagado 90 dias depois da aula, a menos que você se torne aluno; a partir daí vale o que se diz sobre as fichas dos alunos. A academia pode apagá-lo antes, e você pode pedir isso a ela. Para travar abusos do formulário, guardamos com o pedido um código derivado do endereço de rede de quem o enviou (o endereço em si não é guardado), apagado com o pedido. O aviso de novo pedido que o responsável recebe por e-mail não leva o seu nome nem o seu telefone.",
  ],
  [
    "Onde ficam",
    "Banco de dados Neon (Postgres) e hospedagem Vercel. O e-mail de login é enviado pela Resend. O Rolar não envia mensagens aos alunos: quando o responsável toca em “Cobrar no WhatsApp”, o app abre o WhatsApp do aparelho dele com o telefone do aluno e um lembrete escrito (primeiro nome, meses e valor em aberto), e é ele quem envia, pelo WhatsApp. Se você entrar com o Google, o Google confirma o seu e-mail e nome. Pedimos a região da União Europeia sempre que o fornecedor permite; quando não permite, a transferência segue as cláusulas contratuais-tipo da Comissão Europeia.",
  ],
  [
    "Seus direitos",
    `Em Configurações você pode baixar todos os seus dados (portabilidade) e apagar a conta com tudo o que ela contém (apagamento). Para acesso, retificação, oposição ou dúvidas, escreva para ${CONTACT}; respondemos em até 30 dias. Você pode reclamar à CNPD (cnpd.pt) ou à autoridade de proteção de dados do seu país.`,
  ],
  ["Idade mínima", "É preciso ter 13 anos ou mais para criar conta. Os dados de alunos menores são registrados pela academia; a ficha de quem tem menos de 13 anos é vista pelo pai ou pela mãe, se a academia puser o e-mail dele ou dela na ficha."],
  [
    "Retenção",
    "Os dados da conta ficam enquanto a conta existir. Ao apagar a conta, eles são removidos do banco imediatamente; cópias de segurança cifradas expiram em até 30 dias. As fichas dos alunos ficam enquanto a academia as mantiver: o responsável pode apagar uma ficha com todo o histórico. Quando a academia registra que o aluno retirou a autorização, os dados de saúde e as medidas dele são apagados.",
  ],
  ["Alterações", "Se esta política mudar de forma relevante, avisamos no app antes de a mudança valer."],
];

const EN: [string, string][] = [
  [
    "Who we are",
    `rolar (rolar.app) is a non-profit open source project (AGPL-3.0), funded by donations. For the data of people with an account, the data controller is Uilian Kidricki, contact ${CONTACT}. For the data of the students an academy records, the controller is the academy itself: Rolar stores it on the academy's behalf, as a processor. This is a translation; if it differs from the Portuguese version, the Portuguese version prevails.`,
  ],
  [
    "What data we keep",
    "About people with an account (an academy's owner and coaches, and a student who signs in to see their own record): e-mail (to sign in), name, username, profile photo (if you upload one; minors cannot), year of birth, belt and stripes, the academies whose staff you are on and the reports you make. About an academy: its official contact details (address, phone, e-mail, website, Instagram), the role of whoever registered it and the explanation given, used only to verify the registration. About students, recorded by the academy: name, belt and stripes, attendance in classes, graduations, events they take part in and results, plan and membership payments, the four-digit code they confirm their attendance with, the months their membership is on hold and, in a family, who pays for whom; and, if the academy fills them in, date of birth, phone, e-mail, the name and phone of an emergency contact, the date they started training and notes from the staff. A student's health data (injuries, allergies, medication) and body measurements (weight, height, muscle mass, body fat) are kept only if the academy records on the student's record that the student agreed. The app does not charge or process payments. We do not keep passwords or location, nor health data about people with an account.",
  ],
  [
    "What we use it for",
    "Only to run the app: the management of the academy by the people who run it (students, roll call, events and fees) and a student reading their own record. Legal basis for account data: performance of a contract, that is, the terms of use (Art. 6(1)(b) GDPR). For students' data, the legal basis is that of the academy recording it, as a rule the student's enrolment contract. For health data and body measurements, the basis is the explicit consent of the student (or of whoever answers for a minor), given to the academy (Art. 9(2)(a) GDPR): the record keeps the day it was given, and the academy keeps the proof of it. We do not sell data, show ads or use third-party trackers.",
  ],
  [
    "Who sees it",
    "Students' records, with their health data and measurements, are seen by the staff of the academy that created them: the owner and the coaches the owner accepted. Membership payments are seen only by the owner; that a membership is on hold, the staff see. Whoever signs in to Rolar with the e-mail the academy put on a record (the student, or a parent whose e-mail is on a child's record) sees of that record: the name, belt and graduations, attendance, events and results, body measurements, the roll-call code and that student's fees with the payments. They do not see the contact details, the staff's notes or the health notes, and nothing about other students; they also see the academy's timetable and upcoming events. The academy ends that access by taking the e-mail off the record. If the owner turns that notice on, the roll-call device tells a student who confirmed their attendance with their own code that a fee is in open, with no amounts; to someone who came in by name it says nothing. The name, city, address, website and Instagram of an approved academy show up in search for people with an account. The name, belt and photo of people with an account are seen by the staff of their academies; the profile photo can be reached by link. Your year of birth is never shown. Under-18s have no photo.",
  ],
  [
    "If you are a student",
    `Your data is recorded by the academy where you train. If the academy put your e-mail on your record, you can create an account with that e-mail and see the record (what shows is under “Who sees it”). To see the rest, correct or erase your record (or that of a child), or to take back your agreement to health data, talk to the academy; if it does not answer, write to ${CONTACT} and we will pass the request on. If you had a student account in an earlier version of Rolar, it still exists: in Settings you can download your old data (the training diary included) or delete the account, which also erases the record created from it.`,
  ],
  [
    "If you asked for a trial class",
    "When an academy's owner turns on its public page (rolar.app/a/…), that page shows anyone, without an account, the academy's name, address, phone, website and Instagram and the classes open to visitors. Someone asking for a trial class there sends the name of who will train, a phone number, the class chosen and, if they wish, a note; for a minor, the request is made by their guardian. The controller of that data is the academy: Rolar stores it on the academy's behalf, and only its staff see it, to arrange the class (steps taken at your request before a contract, Art. 6(1)(b) GDPR). The request is erased 90 days after the class, unless you become a student; from then on, what is said about students' records applies. The academy can erase it earlier, and you can ask it to. To stop abuse of the form, we keep with the request a code derived from the network address of whoever sent it (the address itself is not kept), erased with the request. The notice of a new request that the owner gets by e-mail carries neither your name nor your phone number.",
  ],
  [
    "Where it is kept",
    "Neon database (Postgres) and Vercel hosting. The login e-mail is sent by Resend. Rolar sends no messages to students: when the owner taps “Remind on WhatsApp”, the app opens WhatsApp on the owner's device with the student's phone number and a reminder already written (first name, months and amount in open), and it is the owner who sends it, through WhatsApp. If you sign in with Google, Google confirms your e-mail and name. We choose the European Union region whenever the provider allows it; when it does not, the transfer follows the European Commission's standard contractual clauses.",
  ],
  [
    "Your rights",
    `In Settings you can download all your data (portability) and delete your account with everything in it (erasure). For access, rectification, objection or questions, write to ${CONTACT}; we reply within 30 days. You can complain to the CNPD (cnpd.pt) or to the data protection authority of your country.`,
  ],
  ["Minimum age", "You must be 13 or older to create an account. The data of students who are minors is recorded by the academy; the record of someone under 13 is seen by a parent, if the academy puts the parent's e-mail on it."],
  [
    "Retention",
    "Account data is kept while the account exists. When you delete the account, it is removed from the database immediately; encrypted backups expire within 30 days. Students' records are kept for as long as the academy keeps them: the owner can erase a record with all its history. When the academy records that a student took back the agreement, that student's health data and measurements are erased.",
  ],
  ["Changes", "If this policy changes in a meaningful way, we will tell you in the app before the change takes effect."],
];

const SECTIONS: Record<Locale, [string, string][]> = { pt: PT, en: EN };

export default function Privacy() {
  const { t, locale } = useLocale();
  return <LegalPage title={t.legal.privacyTitle} version={t.legal.version} sections={SECTIONS[locale]} />;
}
