import { Button, Heading, Section, Text } from "react-email";
import EmailLayout from "./EmailLayout";
import type { EmailLocale } from "../locale";

const COPY = {
  en: {
    title: "Payment received",
    body: "You received {amount}.",
    action: "View activity",
    detail: "Simulated — no real money was moved.",
  },
  fr: {
    title: "Paiement reçu",
    body: "Vous avez reçu {amount}.",
    action: "Voir l’activité",
    detail: "Simulé — aucun argent réel n’a été transféré.",
  },
  ar: {
    title: "تم استلام دفعة",
    body: "لقد استلمت {amount}.",
    action: "عرض النشاط",
    detail: "محاكاة — لم يتم نقل أي أموال حقيقية.",
  },
} as const;

export default function PaymentReceivedEmail({
  name,
  amount,
  activityUrl = "/transactions",
  locale = "en",
}: {
  name?: string;
  amount: string;
  activityUrl?: string;
  locale?: EmailLocale;
}) {
  const copy = COPY[locale];
  return (
    <EmailLayout title={`TrustPay — ${copy.title}`} locale={locale}>
      <Section className="bg-card my-6 rounded-lg px-6 py-12 text-center">
        <Heading as="h1" className="text-primary mb-2 text-2xl font-bold">
          TrustPay
        </Heading>
        <Heading as="h2" className="text-foreground mb-4 text-3xl font-bold">
          {name ? `${copy.title}, ${name}` : copy.title}
        </Heading>
        <Text className="text-mutedForeground mb-6 text-base">
          {copy.body.replace("{amount}", amount)}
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
