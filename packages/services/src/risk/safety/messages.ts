// Customer-facing safety copy for fraud reason codes (EN/FR/AR).
//
// Pure module: no `server-only`, DB, network or framework imports, so it can be
// unit-tested directly and reused by web, mobile or notification adapters.
//
// `formatAmount` is a deliberate manual formatter instead of `Intl.NumberFormat`
// so the same string is produced in every runtime (node, bun, browser, Hermes):
// Latin digits everywhere, grouping "," / U+202F / "." and decimal "." / "," /
// "," for en / fr / ar. The Arabic separators follow the Algerian (ar-DZ)
// convention (`1.000.000,00 DZD`). The currency code is kept as given,
// upper-cased, and follows the amount.

export type SafetyLocale = "en" | "fr" | "ar";
export type SafetySeverity = "info" | "warning" | "danger";

export interface SafetyMessage {
  code: string;
  severity: SafetySeverity;
  title: string;
  body: string;
}

export interface QrConfirmationInput {
  merchantName: string;
  amountDzd: number;
  currency: string;
  warnings: readonly string[];
  locale: SafetyLocale;
}

export interface QrConfirmationCopy {
  headline: string;
  amountLine: string;
  merchantLine: string;
  warningLines: string[];
  confirmLabel: string;
  cancelLabel: string;
  /**
   * False when the amount is not a finite positive number. The confirm label
   * stays localized, but the UI must disable confirmation while this is false.
   */
  canConfirm: boolean;
}

type LocalizedText = Record<SafetyLocale, string>;

interface MessageTemplate {
  severity: SafetySeverity;
  title: LocalizedText;
  body: LocalizedText;
}

const SAFETY_LOCALES: readonly SafetyLocale[] = ["en", "fr", "ar"];

function isSafetyLocale(value: string): value is SafetyLocale {
  return (SAFETY_LOCALES as readonly string[]).includes(value);
}

function resolveLocale(locale: SafetyLocale): SafetyLocale {
  return typeof locale === "string" && isSafetyLocale(locale) ? locale : "en";
}

// Neutral phrases used when a placeholder has no usable value. They keep the
// sentence grammatical and can never leak "undefined" to the customer.
const NEUTRAL_FALLBACKS: Record<string, LocalizedText> = {
  amount: { en: "This amount", fr: "Ce montant", ar: "هذا المبلغ" },
  merchant: { en: "This merchant", fr: "Ce commerçant", ar: "هذا التاجر" },
  count: { en: "several", fr: "plusieurs", ar: "عدة" },
};

const DEFAULT_NEUTRAL: LocalizedText = {
  en: "this payment",
  fr: "ce paiement",
  ar: "هذه الدفعة",
};

const PLACEHOLDER = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;

function isRenderableParam(value: string | number | null | undefined): value is string | number {
  if (value === null || value === undefined) return false;
  if (typeof value === "number") return Number.isFinite(value);
  const text = value.trim();
  return text.length > 0 && text !== "undefined" && text !== "null" && text !== "NaN";
}

function interpolate(
  template: string,
  params: Record<string, string | number> | undefined,
  locale: SafetyLocale,
): string {
  return template.replace(PLACEHOLDER, (_match, name: string) => {
    const value =
      params && Object.prototype.hasOwnProperty.call(params, name) ? params[name] : undefined;
    if (isRenderableParam(value)) return String(value).trim();
    return NEUTRAL_FALLBACKS[name]?.[locale] ?? DEFAULT_NEUTRAL[locale];
  });
}

// One entry per detector reason code. Copy is short, non-technical and
// actionable: it never mentions thresholds, scores, model names or features.
const SAFETY_MESSAGES: Record<string, MessageTemplate> = {
  RC_NEW_DEVICE: {
    severity: "warning",
    title: { en: "New device", fr: "Nouvel appareil", ar: "جهاز جديد" },
    body: {
      en: "We noticed a sign-in from a device we don't recognise. If this wasn't you, cancel and secure your account.",
      fr: "Nous avons remarqué une connexion depuis un appareil inconnu. Si ce n'était pas vous, annulez et sécurisez votre compte.",
      ar: "لاحظنا تسجيل دخول من جهاز لا نعرفه. إذا لم تكن أنت، ألغِ العملية وأمّن حسابك.",
    },
  },
  RC_VELOCITY_1H: {
    severity: "warning",
    title: { en: "Many payments", fr: "Nombreux paiements", ar: "دفعات كثيرة" },
    body: {
      en: "We saw {{count}} payments in the last hour. If this wasn't you, cancel and contact support.",
      fr: "Nous avons vu {{count}} paiements dans la dernière heure. Si ce n'était pas vous, annulez et contactez le support.",
      ar: "رأينا {{count}} دفعات خلال الساعة الأخيرة. إذا لم تكن أنت، ألغِ وتواصل مع الدعم.",
    },
  },
  RC_AMOUNT_ANOMALY: {
    severity: "warning",
    title: { en: "Unusual amount", fr: "Montant inhabituel", ar: "مبلغ غير معتاد" },
    body: {
      en: "{{amount}} is higher than usual for your account. Check it before you confirm.",
      fr: "{{amount}} est supérieur à votre habitude. Vérifiez avant de confirmer.",
      ar: "{{amount}} أعلى من المعتاد في حسابك. تحقق منه قبل التأكيد.",
    },
  },
  RC_FAILED_PINS: {
    severity: "warning",
    title: { en: "Incorrect PIN", fr: "Code incorrect", ar: "رمز خاطئ" },
    body: {
      en: "We saw {{count}} incorrect PIN attempts. If this wasn't you, change your PIN and contact support.",
      fr: "Nous avons vu {{count}} tentatives de code incorrectes. Si ce n'était pas vous, changez votre code et contactez le support.",
      ar: "رأينا {{count}} محاولات إدخال رمز خاطئة. إذا لم تكن أنت، غيّر رمزك وتواصل مع الدعم.",
    },
  },
  RC_IP_MISMATCH: {
    severity: "warning",
    title: {
      en: "New connection location",
      fr: "Nouveau lieu de connexion",
      ar: "موقع اتصال جديد",
    },
    body: {
      en: "This payment came from a different place than usual. If you don't recognise it, cancel.",
      fr: "Ce paiement vient d'un lieu inhabituel. Si vous ne le reconnaissez pas, annulez.",
      ar: "جاءت هذه الدفعة من مكان مختلف عن المعتاد. إذا لم تتعرف عليه، ألغِ العملية.",
    },
  },
  RC_GEO_MISMATCH: {
    severity: "warning",
    title: { en: "Location mismatch", fr: "Emplacements différents", ar: "موقعان مختلفان" },
    body: {
      en: "Your connection and the merchant are in different places. Confirm only if you trust this merchant.",
      fr: "Votre connexion et le commerçant sont à des endroits différents. Confirmez seulement si vous faites confiance à ce commerçant.",
      ar: "اتصالك والتاجر في مكانين مختلفين. أكّد فقط إذا كنت تثق بهذا التاجر.",
    },
  },
  RC_SIM_SWAP_PATTERN: {
    severity: "danger",
    title: { en: "Possible SIM swap", fr: "Échange de SIM possible", ar: "احتمال تبديل الشريحة" },
    body: {
      en: "Your phone number may have been taken over. Cancel, contact your operator, then TrustPay support.",
      fr: "Votre numéro a peut-être été détourné. Annulez, contactez votre opérateur, puis le support TrustPay.",
      ar: "قد يكون رقم هاتفك قد استُولي عليه. ألغِ، وتواصل مع مشغّلك ثم مع دعم TrustPay.",
    },
  },
  RC_PHISHING_CHANNEL: {
    severity: "danger",
    title: { en: "Possible phishing", fr: "Hameçonnage possible", ar: "احتمال تصيّد" },
    body: {
      en: "This looks like a phishing attempt. Never share your codes, and close any page that asks for them.",
      fr: "Ceci ressemble à une tentative d'hameçonnage. Ne partagez jamais vos codes et fermez toute page qui les demande.",
      ar: "يبدو هذا محاولة تصيّد. لا تشارك رموزك أبدًا وأغلق أي صفحة تطلبها.",
    },
  },
  RC_MERCHANT_RISK: {
    severity: "warning",
    title: { en: "Merchant to check", fr: "Commerçant à vérifier", ar: "تاجر يجب التحقق منه" },
    body: {
      en: "{{merchant}} has had unusual activity. Pay only if you know and trust them.",
      fr: "{{merchant}} a une activité inhabituelle. Payez seulement si vous le connaissez et lui faites confiance.",
      ar: "{{merchant}} لديه نشاط غير معتاد. ادفع فقط إذا كنت تعرفه وتثق به.",
    },
  },
  RC_MODEL_HIGH_SCORE: {
    severity: "danger",
    title: { en: "Payment flagged", fr: "Paiement signalé", ar: "تم الإشارة إلى الدفعة" },
    body: {
      en: "Our security checks flagged this payment. No money was taken. Try again later or contact support.",
      fr: "Nos contrôles de sécurité ont signalé ce paiement. Aucun argent n'a été pris. Réessayez plus tard ou contactez le support.",
      ar: "أشارت فحوصات الأمان إلى هذه الدفعة. لم يُخصم أي مبلغ. أعد المحاولة لاحقًا أو تواصل مع الدعم.",
    },
  },
  RC_BLACKLIST_MATCH: {
    severity: "danger",
    title: { en: "Payment not allowed", fr: "Paiement non autorisé", ar: "الدفعة غير مسموح بها" },
    body: {
      en: "This payment involves an account or device on our risk list. Contact support if you think this is a mistake.",
      fr: "Ce paiement implique un compte ou un appareil sur notre liste de risque. Contactez le support si vous pensez qu'il s'agit d'une erreur.",
      ar: "تشمل هذه الدفعة حسابًا أو جهازًا في قائمة المخاطر. تواصل مع الدعم إذا كنت تعتقد أن هذا خطأ.",
    },
  },
  RC_BURST_NEW_DEVICE: {
    severity: "warning",
    title: {
      en: "Several small payments",
      fr: "Plusieurs petits paiements",
      ar: "عدة دفعات صغيرة",
    },
    body: {
      en: "We saw {{count}} small payments from a new device. If this wasn't you, cancel now.",
      fr: "Nous avons vu {{count}} petits paiements depuis un nouvel appareil. Si ce n'était pas vous, annulez maintenant.",
      ar: "رأينا {{count}} دفعات صغيرة من جهاز جديد. إذا لم تكن أنت، ألغِ الآن.",
    },
  },
  RC_STEP_UP_CHALLENGE: {
    severity: "info",
    title: { en: "Confirm it's you", fr: "Confirmez votre identité", ar: "أكّد هويتك" },
    body: {
      en: "Complete the check to continue: enter the one-time code or use your fingerprint.",
      fr: "Complétez la vérification pour continuer : saisissez le code à usage unique ou utilisez votre empreinte.",
      ar: "أكمل التحقق للمتابعة: أدخل الرمز لمرة واحدة أو استخدم بصمتك.",
    },
  },
  RC_SETTLEMENT_HOLD: {
    severity: "warning",
    title: { en: "Payment on hold", fr: "Paiement en attente", ar: "الدفعة قيد الانتظار" },
    body: {
      en: "Your payment of {{amount}} is held while we check it. We'll notify you when it's released.",
      fr: "Votre paiement de {{amount}} est retenu pendant notre vérification. Nous vous préviendrons dès sa libération.",
      ar: "دفعة بقيمة {{amount}} معلّقة ريثما نتحقق منها. سنبلغك عند الإفراج عنها.",
    },
  },
  RC_EXPECTED_LOSS_BLOCK: {
    severity: "danger",
    title: { en: "Payment blocked", fr: "Paiement bloqué", ar: "تم حظر الدفعة" },
    body: {
      en: "We blocked this payment of {{amount}} to protect your money. Contact support if you need help.",
      fr: "Nous avons bloqué ce paiement de {{amount}} pour protéger votre argent. Contactez le support si besoin.",
      ar: "حظرنا دفعة بقيمة {{amount}} لحماية أموالك. تواصل مع الدعم إذا احتجت إلى مساعدة.",
    },
  },
  RC_QR_TAMPERED: {
    severity: "danger",
    title: { en: "QR code altered", fr: "QR code altéré", ar: "رمز QR معدّل" },
    body: {
      en: "This QR code's integrity check failed. It may have been edited or damaged. Do not pay it; ask the merchant for another code.",
      fr: "Le contrôle d'intégrité de ce QR code a échoué. Il a peut-être été modifié ou endommagé. Ne payez pas ; demandez un autre code au commerçant.",
      ar: "فشل التحقق من سلامة رمز QR. ربما تم تعديله أو تلفه. لا تدفع؛ اطلب رمزًا آخر من التاجر.",
    },
  },
  RC_QR_URL_SCHEME: {
    severity: "danger",
    title: {
      en: "Link instead of payment code",
      fr: "Lien au lieu d'un code de paiement",
      ar: "رابط بدل رمز الدفع",
    },
    body: {
      en: "This is a web link, not a merchant payment code. A link can point anywhere, so it is not accepted here.",
      fr: "Ceci est un lien web, pas un code de paiement marchand. Un lien peut pointer n'importe où, il n'est donc pas accepté ici.",
      ar: "هذا رابط ويب وليس رمز دفع تاجر. يمكن أن يشير الرابط إلى أي مكان، لذا لا يُقبل هنا.",
    },
  },
  RC_QR_COLLECT_REQUEST: {
    severity: "danger",
    title: { en: "Money request", fr: "Demande d'argent", ar: "طلب مبلغ" },
    body: {
      en: "This code asks you to send money, it does not charge you for a purchase. Do not pay it unless you really owe this person.",
      fr: "Ce code vous demande d'envoyer de l'argent, ce n'est pas un achat. Ne payez pas sauf si vous devez vraiment cet argent.",
      ar: "يطلب منك هذا الرمز إرسال مال، وليس دفع ثمن مشتريات. لا تدفع إلا إذا كنت مدينًا فعلاً لهذا الشخص.",
    },
  },
  RC_QR_NON_PAYMENT: {
    severity: "warning",
    title: { en: "Not a payment code", fr: "Pas un code de paiement", ar: "ليس رمز دفع" },
    body: {
      en: "This QR code is not a standard merchant payment code. Check what it opens before doing anything.",
      fr: "Ce QR code n'est pas un code de paiement marchand standard. Vérifiez ce qu'il ouvre avant d'agir.",
      ar: "رمز QR هذا ليس رمز دفع تجاري قياسيًا. تحقق مما يفتحه قبل أي إجراء.",
    },
  },
  RC_QR_UNKNOWN_MERCHANT: {
    severity: "danger",
    title: { en: "Unknown merchant", fr: "Commerçant inconnu", ar: "تاجر غير معروف" },
    body: {
      en: "This merchant is not registered with TrustPay. Do not pay this code; report it if someone insists.",
      fr: "Ce commerçant n'est pas enregistré chez TrustPay. Ne payez pas ce code ; signalez-le si quelqu'un insiste.",
      ar: "هذا التاجر غير مسجل في TrustPay. لا تدفع هذا الرمز؛ أبلغ عنه إذا أصرّ أحد.",
    },
  },
  RC_QR_SUSPENDED_MERCHANT: {
    severity: "danger",
    title: { en: "Merchant suspended", fr: "Commerçant suspendu", ar: "تاجر موقوف" },
    body: {
      en: "This merchant account is suspended and cannot take payments. Do not pay.",
      fr: "Ce compte marchand est suspendu et ne peut pas encaisser. Ne payez pas.",
      ar: "حساب التاجر هذا موقوف ولا يمكنه استلام الدفعات. لا تدفع.",
    },
  },
  RC_QR_MERCHANT_MISMATCH: {
    severity: "danger",
    title: { en: "Different merchant", fr: "Autre commerçant", ar: "تاجر مختلف" },
    body: {
      en: "The QR code belongs to a different merchant than this payment. It may have been swapped; do not pay.",
      fr: "Le QR code appartient à un autre commerçant que ce paiement. Il a peut-être été remplacé ; ne payez pas.",
      ar: "رمز QR يخص تاجرًا مختلفًا عن هذه الدفعة. ربما تم استبداله؛ لا تدفع.",
    },
  },
  RC_QR_MERCHANT_NAME_MISMATCH: {
    severity: "danger",
    title: { en: "Name does not match", fr: "Le nom ne correspond pas", ar: "الاسم لا يطابق" },
    body: {
      en: "The name printed next to the code does not match the merchant inside it. Confirm only if you are sure, otherwise cancel.",
      fr: "Le nom affiché à côté du code ne correspond pas au commerçant qu'il contient. Confirmez seulement si vous êtes sûr, sinon annulez.",
      ar: "الاسم المطبوع بجانب الرمز لا يطابق التاجر داخله. أكّد فقط إذا كنت متأكدًا، وإلا فألغِ.",
    },
  },
  RC_QR_AMOUNT_MISMATCH: {
    severity: "danger",
    title: {
      en: "Amount does not match",
      fr: "Le montant ne correspond pas",
      ar: "المبلغ لا يطابق",
    },
    body: {
      en: "The amount in the QR code differs from {{amount}}. Do not pay it; ask the merchant to regenerate the code.",
      fr: "Le montant du QR code diffère de {{amount}}. Ne payez pas ; demandez au commerçant de régénérer le code.",
      ar: "المبلغ في رمز QR يختلف عن {{amount}}. لا تدفع؛ اطلب من التاجر إعادة إنشاء الرمز.",
    },
  },
  RC_QR_AMOUNT_MISSING: {
    severity: "warning",
    title: { en: "Amount not bound", fr: "Montant non lié", ar: "المبلغ غير مرتبط" },
    body: {
      en: "The QR code does not bind an amount, so {{amount}} cannot be checked against it. Prefer a code that shows the amount.",
      fr: "Le QR code ne fixe pas de montant, donc {{amount}} ne peut pas être vérifié. Préférez un code qui affiche le montant.",
      ar: "رمز QR لا يحدد مبلغًا، لذا لا يمكن التحقق من {{amount}}. فضّل رمزًا يعرض المبلغ.",
    },
  },
  RC_QR_UNSUPPORTED_CURRENCY: {
    severity: "danger",
    title: { en: "Unsupported currency", fr: "Devise non prise en charge", ar: "عملة غير مدعومة" },
    body: {
      en: "This QR code uses a currency TrustPay does not accept for QR payments. Only DZD codes can be paid.",
      fr: "Ce QR code utilise une devise que TrustPay n'accepte pas pour les paiements QR. Seuls les codes en DZD sont payables.",
      ar: "رمز QR يستخدم عملة لا يقبلها TrustPay لدفعات QR. فقط رموز الدينار الجزائري قابلة للدفع.",
    },
  },
  RC_QR_STATIC_CODE: {
    severity: "info",
    title: { en: "Reusable code", fr: "Code réutilisable", ar: "رمز قابل لإعادة الاستخدام" },
    body: {
      en: "This is a static code: the amount is not fixed by it. Check the amount on your screen before confirming.",
      fr: "C'est un code statique : le montant n'y est pas fixé. Vérifiez le montant affiché avant de confirmer.",
      ar: "هذا رمز ثابت: المبلغ غير محدد فيه. تحقق من المبلغ على شاشتك قبل التأكيد.",
    },
  },
  RC_QR_GALLERY_SCAN: {
    severity: "warning",
    title: { en: "Image from gallery", fr: "Image depuis la galerie", ar: "صورة من المعرض" },
    body: {
      en: "This code came from an image, not the live camera. Images can be replayed or edited; scan the merchant's code directly if you can.",
      fr: "Ce code vient d'une image, pas de la caméra en direct. Une image peut être rejouée ou modifiée ; scannez le code du commerçant directement si possible.",
      ar: "جاء هذا الرمز من صورة وليس من الكاميرا المباشرة. يمكن إعادة استخدام الصور أو تعديلها؛ امسح رمز التاجر مباشرة إن أمكن.",
    },
  },
  RC_QR_NEW_MERCHANT: {
    severity: "warning",
    title: { en: "New merchant", fr: "Nouveau commerçant", ar: "تاجر جديد" },
    body: {
      en: "This merchant account is new. Check the shop name and the amount before paying, and pay only if you know the merchant.",
      fr: "Ce compte marchand est récent. Vérifiez le nom de la boutique et le montant avant de payer, et payez seulement si vous connaissez le commerçant.",
      ar: "حساب التاجر هذا جديد. تحقق من اسم المتجر والمبلغ قبل الدفع، وادفع فقط إذا كنت تعرف التاجر.",
    },
  },
  RC_QR_REPORTED_ACTIVITY: {
    severity: "danger",
    title: { en: "Merchant reported", fr: "Commerçant signalé", ar: "تم الإبلاغ عن التاجر" },
    body: {
      en: "Other customers have reported disputes or complaints about this merchant. Pay only if you are sure, otherwise cancel and contact support.",
      fr: "D'autres clients ont signalé des litiges ou des plaintes concernant ce commerçant. Payez seulement si vous êtes sûr, sinon annulez et contactez le support.",
      ar: "أبلغ عملاء آخرون عن نزاعات أو شكاوى بخصوص هذا التاجر. ادفع فقط إذا كنت متأكدًا، وإلا فألغِ وتواصل مع الدعم.",
    },
  },
  RC_UNKNOWN: {
    severity: "warning",
    title: { en: "Check before you pay", fr: "Vérifiez avant de payer", ar: "تحقق قبل الدفع" },
    body: {
      en: "We couldn't fully verify this payment. Review the details and contact support if something looks wrong.",
      fr: "Nous n'avons pas pu vérifier entièrement ce paiement. Relisez les détails et contactez le support si quelque chose semble anormal.",
      ar: "لم نتمكن من التحقق من هذه الدفعة بالكامل. راجع التفاصيل وتواصل مع الدعم إذا بدا شيء غير صحيح.",
    },
  },
};

/**
 * Localized, customer-facing explanation for a detector reason code.
 * Unknown (or empty) codes fall back to a generic cautious message, never to an
 * empty string. Placeholders are interpolated once; unusable or missing params
 * become a neutral phrase instead of "undefined".
 */
export function reasonCodeToSafetyMessage(
  code: string,
  locale: SafetyLocale,
  params?: Record<string, string | number>,
): SafetyMessage {
  const resolvedLocale = resolveLocale(locale);
  const normalized = typeof code === "string" ? code.trim().toUpperCase() : "";
  const template = SAFETY_MESSAGES[normalized] ?? SAFETY_MESSAGES.RC_UNKNOWN;
  return {
    code: normalized || "RC_UNKNOWN",
    severity: template.severity,
    title: interpolate(template.title[resolvedLocale], params, resolvedLocale),
    body: interpolate(template.body[resolvedLocale], params, resolvedLocale),
  };
}

const GROUP_SEPARATOR: Record<SafetyLocale, string> = {
  en: ",",
  fr: "\u202F", // narrow no-break space, as in French typography
  ar: ".", // Algerian convention (ar-DZ)
};

const DECIMAL_SEPARATOR: Record<SafetyLocale, string> = {
  en: ".",
  fr: ",",
  ar: ",",
};

function groupDigits(digits: string, separator: string): string {
  let grouped = "";
  for (let index = 0; index < digits.length; index += 1) {
    grouped += digits[index];
    const remaining = digits.length - index - 1;
    if (remaining > 0 && remaining % 3 === 0) grouped += separator;
  }
  return grouped;
}

/**
 * Deterministic DZD (major units) formatter with locale-aware grouping.
 * Non-finite amounts render as "-" instead of a misleading "0.00"; an empty
 * currency is DZD. Rounding happens in integer minor units with a relative
 * tolerance, so half a cent is never dropped at large magnitudes.
 */
export function formatAmount(amountDzd: number, currency: string, locale: SafetyLocale): string {
  if (!Number.isFinite(amountDzd)) return "-";
  const resolvedLocale = resolveLocale(locale);
  const negative = amountDzd < 0;
  // `toPrecision(12)` absorbs binary floating-point noise (10.075 * 100 is
  // 1007.4999...), unlike an absolute Number.EPSILON nudge which vanishes at
  // large magnitudes. Cents stay an integer, so the fraction is exact.
  const cents = Math.round(Number((Math.abs(amountDzd) * 100).toPrecision(12)));
  const whole = groupDigits(String(Math.floor(cents / 100)), GROUP_SEPARATOR[resolvedLocale]);
  const fraction = String(cents % 100).padStart(2, "0");
  const code = (typeof currency === "string" ? currency.trim().toUpperCase() : "") || "DZD";
  const sign = negative && cents > 0 ? "-" : "";
  return `${sign}${whole}${DECIMAL_SEPARATOR[resolvedLocale]}${fraction} ${code}`;
}

function isConfirmableAmount(amountDzd: number): boolean {
  return Number.isFinite(amountDzd) && amountDzd > 0;
}

const LABEL_SEPARATOR: Record<SafetyLocale, string> = {
  en: ": ",
  fr: " : ",
  ar: ": ",
};

interface QrCopy {
  headline: string;
  headlineWithWarnings: string;
  amountLabel: string;
  amountUnavailable: string;
  merchantLabel: string;
  unknownMerchant: string;
  confirmLabel: string;
  cancelLabel: string;
}

const QR_COPY: Record<SafetyLocale, QrCopy> = {
  en: {
    headline: "Check the payment details",
    headlineWithWarnings: "Careful: check this payment",
    amountLabel: "Amount",
    amountUnavailable: "unavailable",
    merchantLabel: "Merchant",
    unknownMerchant: "Unknown merchant",
    confirmLabel: "Confirm payment",
    cancelLabel: "Cancel",
  },
  fr: {
    headline: "Vérifiez les détails du paiement",
    headlineWithWarnings: "Attention : vérifiez ce paiement",
    amountLabel: "Montant",
    amountUnavailable: "indisponible",
    merchantLabel: "Commerçant",
    unknownMerchant: "Commerçant inconnu",
    confirmLabel: "Confirmer le paiement",
    cancelLabel: "Annuler",
  },
  ar: {
    headline: "تحقق من تفاصيل الدفعة",
    headlineWithWarnings: "تنبيه: تحقق من هذه الدفعة",
    amountLabel: "المبلغ",
    amountUnavailable: "غير متاح",
    merchantLabel: "التاجر",
    unknownMerchant: "تاجر غير معروف",
    confirmLabel: "تأكيد الدفعة",
    cancelLabel: "إلغاء",
  },
};

/**
 * Copy for the QR confirmation sheet. The headline changes when warnings are
 * present; amount and merchant are always shown; every warning code becomes a
 * localized line (unknown codes included) instead of being dropped. An amount
 * that is not a finite positive number renders an explicit "unavailable" line
 * and sets `canConfirm` to false, so the UI cannot confirm it by accident.
 */
export function buildQrConfirmation(input: QrConfirmationInput): QrConfirmationCopy {
  const locale = resolveLocale(input.locale);
  const copy = QR_COPY[locale];
  const separator = LABEL_SEPARATOR[locale];
  const warnings: readonly string[] = Array.isArray(input.warnings) ? input.warnings : [];
  const merchant =
    typeof input.merchantName === "string" && input.merchantName.trim().length > 0
      ? input.merchantName.trim()
      : copy.unknownMerchant;
  const canConfirm = isConfirmableAmount(input.amountDzd);
  return {
    headline: warnings.length > 0 ? copy.headlineWithWarnings : copy.headline,
    amountLine: `${copy.amountLabel}${separator}${
      canConfirm ? formatAmount(input.amountDzd, input.currency, locale) : copy.amountUnavailable
    }`,
    merchantLine: `${copy.merchantLabel}${separator}${merchant}`,
    warningLines: warnings.map((code) => {
      const message = reasonCodeToSafetyMessage(code, locale);
      return `${message.title}${separator}${message.body}`;
    }),
    confirmLabel: copy.confirmLabel,
    cancelLabel: copy.cancelLabel,
    canConfirm,
  };
}
