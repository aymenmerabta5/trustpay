"use client";

import { FieldGroup } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import type { RiskTranslate } from "../translations";
import type { FraudScorerViewProps } from "../use-fraud-scorer";

const CHANNELS = ["tpe", "internet", "mobile", "p2p"] as const;
const DEVICE_OS = ["android", "ios", "feature_phone"] as const;
const QR_SOURCES = ["camera", "gallery", "url"] as const;

export interface ScorerFormProps {
  translate: RiskTranslate;
  form: FraudScorerViewProps["form"];
}

/** The payment fields the C1 detector accepts. */
export function ScorerForm({ translate, form }: ScorerFormProps): React.JSX.Element {
  const channelOptions = CHANNELS.map((value) => ({
    value,
    label: translate(`scorer.channels.${value}`),
  }));
  const deviceOptions = DEVICE_OS.map((value) => ({
    value,
    label: translate(`scorer.deviceOsValues.${value}`),
  }));
  const qrSourceOptions = QR_SOURCES.map((value) => ({
    value,
    label: translate(`scorer.qrSourceValues.${value}`),
  }));
  return (
    <form.AppForm>
      <Form form={form}>
        <FieldGroup>
          <div className="grid gap-4 sm:grid-cols-2">
            <form.AppField name="channel">
              {(field) => (
                <field.SelectField label={translate("scorer.channel")} options={channelOptions} />
              )}
            </form.AppField>
            <form.AppField name="amountDzd">
              {(field) => (
                <field.TextField label={translate("scorer.amount")} inputMode="decimal" />
              )}
            </form.AppField>
            <form.AppField name="merchantWilaya">
              {(field) => <field.TextField label={translate("scorer.merchantWilaya")} />}
            </form.AppField>
            <form.AppField name="payerHomeWilaya">
              {(field) => <field.TextField label={translate("scorer.payerHomeWilaya")} />}
            </form.AppField>
            <form.AppField name="ipWilaya">
              {(field) => <field.TextField label={translate("scorer.ipWilaya")} />}
            </form.AppField>
            <form.AppField name="deviceOs">
              {(field) => (
                <field.SelectField label={translate("scorer.deviceOs")} options={deviceOptions} />
              )}
            </form.AppField>
            <form.AppField name="deviceAgeDays">
              {(field) => (
                <field.TextField label={translate("scorer.deviceAgeDays")} inputMode="numeric" />
              )}
            </form.AppField>
            <form.AppField name="failedPins1h">
              {(field) => (
                <field.TextField label={translate("scorer.failedPins")} inputMode="numeric" />
              )}
            </form.AppField>
            <form.AppField name="payerTxnCount1h">
              {(field) => (
                <field.TextField label={translate("scorer.payerTxnCount")} inputMode="numeric" />
              )}
            </form.AppField>
            <form.AppField name="deviceTxnCount1h">
              {(field) => (
                <field.TextField label={translate("scorer.deviceTxnCount")} inputMode="numeric" />
              )}
            </form.AppField>
            <form.AppField name="merchantTxnCount1h">
              {(field) => (
                <field.TextField label={translate("scorer.merchantTxnCount")} inputMode="numeric" />
              )}
            </form.AppField>
            <form.AppField name="qrPayload">
              {(field) => <field.TextField label={translate("scorer.qrPayload")} />}
            </form.AppField>
            <form.AppField name="qrSource">
              {(field) => (
                <field.SelectField label={translate("scorer.qrSource")} options={qrSourceOptions} />
              )}
            </form.AppField>
            <p className="text-xs text-muted-foreground">{translate("scorer.qrSourceHint")}</p>
          </div>
          <form.SubmitButton pendingLabel={translate("common.loading")}>
            {translate("scorer.submit")}
          </form.SubmitButton>
        </FieldGroup>
      </Form>
    </form.AppForm>
  );
}
