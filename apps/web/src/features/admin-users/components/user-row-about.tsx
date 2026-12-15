"use client";

import { useLocale } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RISK_LEVEL_BADGE_VARIANTS, formatDzdMinor, spendToIncomeRatio } from "../models";
import type { AdminUsersMessageKey, AdminUsersTranslate } from "../translations";
import type { AdminUser, AdminUserRiskLevel } from "../types";
import { SuspicionIndex } from "./suspicion-index";

const RISK_LABEL_KEYS: Record<AdminUserRiskLevel, AdminUsersMessageKey> = {
  normal: "about.riskNormal",
  low_suspicion: "about.riskLowSuspicion",
  high_suspicion: "about.riskHighSuspicion",
};

const RISK_DESCRIPTION_KEYS: Record<AdminUserRiskLevel, AdminUsersMessageKey> = {
  normal: "about.riskNormalDescription",
  low_suspicion: "about.riskLowSuspicionDescription",
  high_suspicion: "about.riskHighSuspicionDescription",
};

export interface UserRowAboutDialogProps {
  open: boolean;
  user: AdminUser;
  onClose(): void;
  translate: AdminUsersTranslate;
}

export function UserRowAboutDialog({
  open,
  user,
  onClose,
  translate,
}: UserRowAboutDialogProps): React.JSX.Element {
  const locale = useLocale();
  const ratio = spendToIncomeRatio(user.incomeMinor, user.monthlySpendMinor);
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{translate("about.title")}</DialogTitle>
          <DialogDescription>{translate("about.description")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">{translate("about.riskLabel")}</span>
            <Badge variant={RISK_LEVEL_BADGE_VARIANTS[user.riskLevel]}>
              {translate(RISK_LABEL_KEYS[user.riskLevel])}
            </Badge>
          </div>
          <SuspicionIndex suspicion={user.suspicion} translate={translate} />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t pt-4 text-sm">
            <dt className="text-muted-foreground">{translate("about.income")}</dt>
            <dd className="text-end font-medium">{formatDzdMinor(user.incomeMinor, locale)}</dd>
            <dt className="text-muted-foreground">{translate("about.spend")}</dt>
            <dd className="text-end font-medium">
              {formatDzdMinor(user.monthlySpendMinor, locale)}
            </dd>
            <dt className="text-muted-foreground">{translate("about.ratio")}</dt>
            <dd className="text-end font-medium">
              {ratio === null
                ? translate("about.ratioNoIncome")
                : new Intl.NumberFormat(locale, {
                    style: "percent",
                    maximumFractionDigits: 0,
                  }).format(ratio)}
            </dd>
          </dl>
          <p className="text-sm leading-6 text-muted-foreground">
            {translate(RISK_DESCRIPTION_KEYS[user.riskLevel])}
          </p>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {translate("about.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
