import { Button, Heading, Section, Text } from "react-email";
import EmailLayout from "./EmailLayout";
import type { EmailLocale } from "../locale";

const COPY = {
  en: {
    payout: { title: "Payout completed", body: "Your payout of {amount} completed." },
    refund: { title: "Refund created", body: "A refund of {amount} was created." },
    action: "View activity",
    detail: "Simulated — no real money was moved.",
  },
  fr: {
    payout: { title: "Versement terminé", body: "Votre versement de {amount} est terminé." },
    refund: { title: "Remboursement créé", body: "Un remboursement de {amount} a été créé." },
    action: "Voir l’activité",
    detail: "Simulé — aucun argent réel n’a été transféré.",
  },
  ar: {
    payout: { title: "اكتملت عملية السحب", body: "اكتمل سحبك بمبلغ {amount}." },
    refund: { title: "تم إنشاء استرداد", body: "تم إنشاء استرداد بمبلغ {amount}." },
    action: "عرض النشاط",
    detail: "محاكاة — لم يتم نقل أي أموال حقيقية.",
  },
} as const;

export type PayoutRefundNoticeKind = "payout" | "refund";

export default function PayoutRefundNoticeEmail({
  name,
  amount,
  kind = "payout",
  activityUrl = "/transactions",
  locale = "en",
}: {
  name?: string;
  amount: string;
  kind?: PayoutRefundNoticeKind;
  activityUrl?: string;
  locale?: EmailLocale;
}) {
  const copy = COPY[locale];
  const notice = copy[kind];
  return (
    <EmailLayout title={`TrustPay — ${notice.title}`} locale={locale}>
      <Section className="bg-card my-6 rounded-lg px-6 py-12 text-center">
        <Heading as="h1" className="text-primary mb-2 text-2xl font-bold">
          TrustPay
        </Heading>
        <Heading as="h2" className="text-foreground mb-4 text-3xl font-bold">
          {name ? `${notice.title}, ${name}` : notice.title}
        </Heading>
        <Text className="text-mutedForeground mb-6 text-base">
          {notice.body.replace("{amount}", amount)}
        </Text>
        <Button
          className="bg-primary rounded-lg px-6 py-3 font-semibold text-white"
          href={activityUrl}
        >
          {copy.action}
        </Button>
        <Text className="text-mutedForeground mt-6 text-sm">{copy.detail}</Text>
      </Section>
    </EmailLayout>
  );
}
