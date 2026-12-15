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
    "De quem tem conta (o responsável e os professores de uma academia): e-mail (para entrar), nome, nome de usuário, foto de perfil (se enviar uma; menores não podem), ano de nascimento, faixa e graus, as academias de cuja equipe faz parte e as denúncias que fizer. De uma academia: os contactos oficiais (morada, telefone, e-mail, site, Instagram), o papel de quem a cadastrou e a explicação dada, usados só para verificar o cadastro. Dos alunos, registrados pela academia: nome, faixa e graus, data de nascimento e telefone (opcionais), presenças nas aulas, graduações, eventos em que participam e resultados, plano e pagamentos de mensalidade. O app não cobra nem processa pagamentos. Não guardamos senha, localização nem dados de saúde.",
  ],
  [
    "Para que usamos",
    "Só para o funcionamento do app: a gestão da academia por quem a dirige (alunos, chamada, eventos e mensalidades). Base legal para os dados das contas: execução do contrato, isto é, dos termos de uso (art. 6.º, n.º 1, al. b) do RGPD). Para os dados dos alunos, a base legal é a da academia que os registra, em regra o contrato de inscrição do aluno. Não vendemos dados, não mostramos anúncios e não usamos rastreadores de terceiros.",
  ],
  [
    "Quem vê",
    "As fichas dos alunos só são vistas pela equipe da academia que as criou: o responsável e os professores que ele aceitou. Os pagamentos de mensalidade só são vistos pelo responsável. O nome, a cidade, a morada, o site e o Instagram de uma academia aprovada aparecem na busca para quem tem conta. O nome, a faixa e a foto de quem tem conta são vistos pela equipe das suas academias; a foto de perfil é acessível por link. O ano de nascimento nunca é mostrado. Menores de 18 anos não têm foto.",
  ],
  [
    "Se você é aluno",
    `Alunos não têm conta: os seus dados são registrados pela academia onde treina. Para ver, corrigir ou apagar a sua ficha (ou a de um filho menor), fale com a academia; se ela não responder, escreva para ${CONTACT} e encaminhamos o pedido. Se você teve conta de aluno numa versão anterior do Rolar, ela continua a existir: em Configurações pode baixar os seus dados antigos (treinos do diário incluídos) ou apagar a conta, o que apaga também a ficha criada a partir dela.`,
  ],
  [
    "Onde ficam",
    "Banco de dados Neon (Postgres) e hospedagem Vercel. O e-mail de login é enviado pela Resend. Se você entrar com o Google, o Google confirma o seu e-mail e nome. Pedimos a região da União Europeia sempre que o fornecedor permite; quando não permite, a transferência segue as cláusulas contratuais-tipo da Comissão Europeia.",
  ],
  [
    "Seus direitos",
    `Em Configurações você pode baixar todos os seus dados (portabilidade) e apagar a conta com tudo o que ela contém (apagamento). Para acesso, retificação, oposição ou dúvidas, escreva para ${CONTACT}; respondemos em até 30 dias. Você pode reclamar à CNPD (cnpd.pt) ou à autoridade de proteção de dados do seu país.`,
  ],
  ["Idade mínima", "É preciso ter 13 anos ou mais para criar conta. Alunos não criam conta; os dados de alunos menores são registrados pela academia."],
  [
    "Retenção",
    "Os dados da conta ficam enquanto a conta existir. Ao apagar a conta, eles são removidos do banco imediatamente; cópias de segurança cifradas expiram em até 30 dias. As fichas dos alunos ficam enquanto a academia as mantiver: o responsável pode apagar uma ficha com todo o histórico.",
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
    "About people with an account (an academy's owner and coaches): e-mail (to sign in), name, username, profile photo (if you upload one; minors cannot), year of birth, belt and stripes, the academies whose staff you are on and the reports you make. About an academy: its official contact details (address, phone, e-mail, website, Instagram), the role of whoever registered it and the explanation given, used only to verify the registration. About students, recorded by the academy: name, belt and stripes, date of birth and phone (optional), attendance in classes, graduations, events they take part in and results, plan and membership payments. The app does not charge or process payments. We do not keep passwords, location or health data.",
  ],
  [
    "What we use it for",
    "Only to run the app: the management of the academy by the people who run it (students, roll call, events and fees). Legal basis for account data: performance of a contract, that is, the terms of use (Art. 6(1)(b) GDPR). For students' data, the legal basis is that of the academy recording it, as a rule the student's enrolment contract. We do not sell data, show ads or use third-party trackers.",
  ],
  [
    "Who sees it",
    "Students' records are seen only by the staff of the academy that created them: the owner and the coaches the owner accepted. Membership payments are seen only by the owner. The name, city, address, website and Instagram of an approved academy show up in search for people with an account. The name, belt and photo of people with an account are seen by the staff of their academies; the profile photo can be reached by link. Your year of birth is never shown. Under-18s have no photo.",
  ],
  [
    "If you are a student",
    `Students have no account: your data is recorded by the academy where you train. To see, correct or erase your record (or that of a child), talk to the academy; if it does not answer, write to ${CONTACT} and we will pass the request on. If you had a student account in an earlier version of Rolar, it still exists: in Settings you can download your old data (the training diary included) or delete the account, which also erases the record created from it.`,
  ],
  [
    "Where it is kept",
    "Neon database (Postgres) and Vercel hosting. The login e-mail is sent by Resend. If you sign in with Google, Google confirms your e-mail and name. We choose the European Union region whenever the provider allows it; when it does not, the transfer follows the European Commission's standard contractual clauses.",
  ],
  [
    "Your rights",
    `In Settings you can download all your data (portability) and delete your account with everything in it (erasure). For access, rectification, objection or questions, write to ${CONTACT}; we reply within 30 days. You can complain to the CNPD (cnpd.pt) or to the data protection authority of your country.`,
  ],
  ["Minimum age", "You must be 13 or older to create an account. Students do not create accounts; the data of students who are minors is recorded by the academy."],
  [
    "Retention",
    "Account data is kept while the account exists. When you delete the account, it is removed from the database immediately; encrypted backups expire within 30 days. Students' records are kept for as long as the academy keeps them: the owner can erase a record with all its history.",
  ],
  ["Changes", "If this policy changes in a meaningful way, we will tell you in the app before the change takes effect."],
];

const SECTIONS: Record<Locale, [string, string][]> = { pt: PT, en: EN };

export default function Privacy() {
  const { t, locale } = useLocale();
  return <LegalPage title={t.legal.privacyTitle} version={t.legal.version} sections={SECTIONS[locale]} />;
}
