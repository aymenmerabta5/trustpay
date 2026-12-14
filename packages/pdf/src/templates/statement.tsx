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
  dateCell: { width: "22%", paddingHorizontal: 4, fontSize: 8 },
  kindCell: { width: "24%", paddingHorizontal: 4, fontSize: 8 },
  amountCell: { width: "27%", paddingHorizontal: 4, fontSize: 8, textAlign: "right" },
  balanceCell: { width: "27%", paddingHorizontal: 4, fontSize: 8, textAlign: "right" },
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
    title: "Statement",
    opening: "Opening balance",
    closing: "Closing balance",
    in: "In",
    out: "Out",
    date: "Date",
    kind: "Kind",
    amount: "Amount",
    balanceAfter: "Balance after",
    footer: "Simulated — no real money. TrustPay statement.",
  },
  fr: {
    title: "Relevé",
    opening: "Solde d’ouverture",
    closing: "Solde de clôture",
    in: "Entrées",
    out: "Sorties",
    date: "Date",
    kind: "Type",
    amount: "Montant",
    balanceAfter: "Solde après",
    footer: "Simulé — aucun argent réel. Relevé TrustPay.",
  },
  ar: {
    title: "كشف حساب",
    opening: "الرصيد الافتتاحي",
    closing: "الرصيد الختامي",
    in: "الوارد",
    out: "الصادر",
    date: "التاريخ",
    kind: "النوع",
    amount: "المبلغ",
    balanceAfter: "الرصيد بعد",
    footer: "محاكاة — لا أموال حقيقية. كشف TrustPay.",
  },
} as const;

export interface StatementLineData {
  id: string;
  createdAt: Date;
  kind: string;
  amountMinor: number;
  balanceAfterMinor: number;
  referenceType?: string | null;
}

export interface StatementData {
  walletId: string;
  currency: string;
  from: Date;
  to: Date;
  openingMinor: number;
  closingMinor: number;
  totalsMinor: { inMinor: number; outMinor: number };
  lines: StatementLineData[];
}

export function StatementTemplate({
  data,
  locale = "en",
}: {
  data: StatementData;
  locale?: string;
}) {
  const resolvedLocale = normalizePdfLocale(locale);
  const copy = COPY[resolvedLocale];
  const tag = pdfLocaleTag(resolvedLocale);
  const formatDate = (value: Date) =>
    value.toLocaleDateString(tag, { year: "numeric", month: "short", day: "numeric" });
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
            <Text style={[styles.meta, { direction: pdfTextDirection(resolvedLocale) }]}>
              {formatDate(data.from)} — {formatDate(data.to)}
            </Text>
          </View>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>{copy.opening}</Text>
          <Text style={styles.value}>
            {formatAmountMinor(data.openingMinor, data.currency, tag)}
          </Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>{copy.in}</Text>
          <Text style={styles.value}>
            {formatAmountMinor(data.totalsMinor.inMinor, data.currency, tag)}
          </Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>{copy.out}</Text>
          <Text style={styles.value}>
            {formatAmountMinor(data.totalsMinor.outMinor, data.currency, tag)}
          </Text>
        </View>
        <View
          fixed
          style={[styles.tableHeader, { flexDirection: pdfRowDirection(resolvedLocale) }]}
        >
          <Text style={[styles.dateCell, { color: "#ffffff" }]}>{copy.date}</Text>
          <Text style={[styles.kindCell, { color: "#ffffff" }]}>{copy.kind}</Text>
          <Text style={[styles.amountCell, { color: "#ffffff" }]}>{copy.amount}</Text>
          <Text style={[styles.balanceCell, { color: "#ffffff" }]}>{copy.balanceAfter}</Text>
        </View>
        {data.lines.map((line) => (
          <View
            key={line.id}
            wrap={false}
            style={[styles.tableRow, { flexDirection: pdfRowDirection(resolvedLocale) }]}
          >
            <Text style={styles.dateCell}>{formatDate(line.createdAt)}</Text>
            <Text style={styles.kindCell}>{line.kind}</Text>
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
          <Text style={styles.label}>{copy.closing}</Text>
          <Text style={styles.totalValue}>
            {formatAmountMinor(data.closingMinor, data.currency, tag)}
          </Text>
        </View>
        <Text style={styles.footer}>{copy.footer}</Text>
      </Page>
    </Document>
  );
}
