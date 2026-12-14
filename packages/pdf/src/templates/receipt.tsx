import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import { formatAmountMinor } from "@repo/kernel";
import {
  normalizePdfLocale,
  pdfLocaleTag,
  pdfRowDirection,
  pdfTextAlign,
  pdfTextDirection,
} from "../lib/locale";

const styles = StyleSheet.create({
  page: {
    fontFamily: "DejaVu Sans",
    fontSize: 9,
    padding: 32,
    backgroundColor: "#ffffff",
    color: "#1e293b",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 24,
    borderBottomWidth: 2,
    borderBottomColor: "#0f172a",
    paddingBottom: 12,
  },
  brand: { fontFamily: "DejaVu Sans Bold", fontSize: 18, color: "#0f172a" },
  title: {
    fontFamily: "DejaVu Sans Bold",
    fontSize: 22,
    color: "#0f172a",
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  meta: { fontSize: 8, color: "#64748b", marginTop: 4 },
  label: { fontSize: 8, color: "#64748b", textTransform: "uppercase" },
  value: { fontFamily: "DejaVu Sans Bold", fontSize: 9 },
  row: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6 },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#0f172a",
    color: "#ffffff",
    padding: 6,
    borderRadius: 4,
    marginTop: 16,
  },
  tableRow: {
    flexDirection: "row",
    padding: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  cell: { width: "40%", paddingHorizontal: 4, fontSize: 8 },
  amountCell: { width: "30%", paddingHorizontal: 4, fontSize: 8, textAlign: "right" },
  balanceCell: { width: "30%", paddingHorizontal: 4, fontSize: 8, textAlign: "right" },
  totalBox: { marginTop: 12, alignItems: "flex-end" },
  totalValue: { fontFamily: "DejaVu Sans Bold", fontSize: 16, color: "#0f172a" },
  footer: {
    marginTop: 24,
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
    paddingTop: 12,
    fontSize: 7,
    color: "#94a3b8",
    textAlign: "center",
  },
});

const COPY = {
  en: {
    title: "Receipt",
    amount: "Amount",
    line: "Line",
    balanceAfter: "Balance after",
    kind: "Kind",
    footer: "Simulated — no real money. TrustPay receipt.",
  },
  fr: {
    title: "Reçu",
    amount: "Montant",
    line: "Ligne",
    balanceAfter: "Solde après",
    kind: "Type",
    footer: "Simulé — aucun argent réel. Reçu TrustPay.",
  },
  ar: {
    title: "إيصال",
    amount: "المبلغ",
    line: "السطر",
    balanceAfter: "الرصيد بعد",
    kind: "النوع",
    footer: "محاكاة — لا أموال حقيقية. إيصال TrustPay.",
  },
} as const;

export interface ReceiptLineData {
  walletId: string;
  amountMinor: number;
  balanceAfterMinor: number;
  kind: string;
  sequence: number;
}

export interface ReceiptData {
  paymentId: string;
  kind: string;
  currency: string;
  createdAt: Date;
  referenceType?: string | null;
  referenceId?: string | null;
  lines: ReceiptLineData[];
}

export function ReceiptTemplate({ data, locale = "en" }: { data: ReceiptData; locale?: string }) {
  const resolvedLocale = normalizePdfLocale(locale);
  const copy = COPY[resolvedLocale];
  const tag = pdfLocaleTag(resolvedLocale);
  const totalMinor = data.lines.reduce((sum, line) => sum + line.amountMinor, 0);
  const headlineMinor = data.lines.find((line) => line.amountMinor < 0)?.amountMinor ?? totalMinor;
  return (
    <Document>
      <Page size="A4" style={[styles.page, { textAlign: pdfTextAlign(resolvedLocale) }]}>
        <View
          wrap={false}
          style={[styles.header, { flexDirection: pdfRowDirection(resolvedLocale) }]}
        >
          <View style={{ width: "58%" }}>
            <Text style={styles.brand}>TrustPay</Text>
            <Text style={styles.meta}>{copy.footer}</Text>
          </View>
          <View
            style={{
              width: "38%",
              alignItems: resolvedLocale === "ar" ? "flex-start" : "flex-end",
            }}
          >
            <Text style={styles.title}>{copy.title}</Text>
            <Text style={styles.meta}>#{data.paymentId}</Text>
          </View>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>{copy.kind}</Text>
          <Text style={styles.value}>{data.kind}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>{copy.amount}</Text>
          <Text style={[styles.value, { direction: pdfTextDirection(resolvedLocale) }]}>
            {data.createdAt.toLocaleDateString(tag, {
              year: "numeric",
              month: "long",
              day: "numeric",
            })}
          </Text>
        </View>
        <View
          fixed
          style={[styles.tableHeader, { flexDirection: pdfRowDirection(resolvedLocale) }]}
        >
          <Text style={[styles.cell, { color: "#ffffff" }]}>{copy.line}</Text>
          <Text style={[styles.amountCell, { color: "#ffffff" }]}>{copy.amount}</Text>
          <Text style={[styles.balanceCell, { color: "#ffffff" }]}>{copy.balanceAfter}</Text>
        </View>
        {data.lines.map((line) => (
          <View
            key={line.sequence}
            wrap={false}
            style={[styles.tableRow, { flexDirection: pdfRowDirection(resolvedLocale) }]}
          >
            <Text style={styles.cell}>{line.kind}</Text>
            <Text style={styles.amountCell}>
              {formatAmountMinor(line.amountMinor, data.currency, tag)}
            </Text>
            <Text style={styles.balanceCell}>
              {formatAmountMinor(line.balanceAfterMinor, data.currency, tag)}
            </Text>
          </View>
        ))}
        <View
          wrap={false}
          style={[
            styles.totalBox,
            { alignItems: resolvedLocale === "ar" ? "flex-start" : "flex-end" },
          ]}
        >
          <Text style={styles.label}>{copy.amount}</Text>
          <Text style={styles.totalValue}>
            {formatAmountMinor(Math.abs(headlineMinor), data.currency, tag)}
          </Text>
        </View>
        <Text style={styles.footer}>{copy.footer}</Text>
      </Page>
    </Document>
  );
}
