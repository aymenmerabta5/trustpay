import { Button, Heading, Section, Text } from "react-email";
import EmailLayout from "./EmailLayout";
import type { EmailLocale } from "../locale";

const COPY = {
  en: {
    title: "Security verification required",
    body: "We flagged recent activity on your TrustPay account and paused it for verification. {detail}",
    action: "Review account security",
    detail:
      "Simulated security alert — no real money was moved. If this was not you, review your account now.",
  },
  fr: {
    title: "Vérification de sécurité requise",
    body: "Nous avons signalé une activité récente sur votre compte TrustPay et l’avons mise en pause pour vérification. {detail}",
    action: "Vérifier la sécurité du compte",
    detail:
      "Alerte de sécurité simulée — aucun argent réel n’a été transféré. Si ce n’était pas vous, vérifiez votre compte maintenant.",
  },
  ar: {
    title: "يلزم التحقق الأمني",
    body: "رصدنا نشاطًا حديثًا في حساب TrustPay الخاص بك وأوقفناه مؤقتًا للتحقق. {detail}",
    action: "مراجعة أمان الحساب",
    detail: "تنبيه أمني تجريبي — لم يتم نقل أي أموال حقيقية. إذا لم تكن أنت، فراجع حسابك الآن.",
  },
} as const;

export default function SecurityAlertEmail({
  name,
  detail,
  securityUrl = "/settings",
  locale = "en",
  challenge = false,
}: {
  name?: string;
  detail?: string;
  securityUrl?: string;
  locale?: EmailLocale;
  challenge?: boolean;
}) {
  const copy = COPY[locale];
  const body = copy.body.replace("{detail}", detail?.trim() || copy.detail);
  return (
    <EmailLayout title={`TrustPay — ${copy.title}`} locale={locale}>
      <Section className="bg-card my-6 rounded-lg px-6 py-12 text-center">
        <Heading as="h1" className="text-primary mb-2 text-2xl font-bold">
          TrustPay
        </Heading>
        <Heading as="h2" className="text-foreground mb-4 text-3xl font-bold">
          {name ? `${copy.title}, ${name}` : copy.title}
        </Heading>
        <Text className="text-mutedForeground mb-6 text-base">{body}</Text>
        {challenge ? (
          <Text className="text-mutedForeground mb-6 text-sm">{copy.detail}</Text>
        ) : null}
        <Button
          className="bg-primary rounded-lg px-6 py-3 font-semibold text-white"
          href={securityUrl}
        >
          {copy.action}
        </Button>
      </Section>
    </EmailLayout>
  );
}
