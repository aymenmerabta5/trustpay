"use client";

import type * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { actionStatusLabelKey } from "../model";
import type { RiskActionStatus } from "../types";
import type { ApprovalsViewProps } from "../use-approvals";
import { ApprovalCard } from "./approval-card";
import { EmptyPanel, ErrorPanel, LoadingPanel } from "./shared";

const STATUS_FILTERS: readonly (RiskActionStatus | "all")[] = [
  "all",
  "proposed",
  "approved",
  "executing",
  "executed",
  "denied",
  "revoked",
  "expired",
  "superseded",
  "failed",
];

export interface ApprovalInboxProps extends ApprovalsViewProps {
  locale: string;
}

/** Approvals tab: status filter plus one disclosure card per action. */
export function ApprovalInbox(approvals: ApprovalInboxProps): React.JSX.Element {
  const { translate, items, status, setStatus, locale } = approvals;
  const statusItems = STATUS_FILTERS.map((value) => ({
    value,
    label:
      value === "all" ? translate("approvals.allStatuses") : translate(actionStatusLabelKey(value)),
  }));
  return (
    <Card>
      <CardHeader className="gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <CardTitle as="h2">{translate("approvals.title")}</CardTitle>
            <CardDescription>{translate("approvals.description")}</CardDescription>
          </div>
          <div className="flex min-w-48 flex-col gap-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {translate("approvals.filterStatus")}
            </span>
            <Select
              items={statusItems}
              value={status === "" ? "all" : status}
              onValueChange={(value) =>
                setStatus(value === "all" ? "" : (value as RiskActionStatus))
              }
            >
              <SelectTrigger aria-label={translate("approvals.filterStatus")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {statusItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {approvals.loadErrorText ? (
          <ErrorPanel
            title={translate("approvals.errorTitle")}
            message={approvals.loadErrorText}
            retryLabel={translate("common.retry")}
            onRetry={approvals.retry}
          />
        ) : approvals.isLoading ? (
          <LoadingPanel label={translate("common.loading")} />
        ) : items.length === 0 ? (
          <EmptyPanel
            title={translate("approvals.empty")}
            description={translate("approvals.description")}
          >
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                if (status !== "") {
                  setStatus("");
                  return;
                }
                approvals.retry();
              }}
            >
              {status !== "" ? translate("approvals.allStatuses") : translate("common.refresh")}
            </Button>
          </EmptyPanel>
        ) : (
          <ul className="flex flex-col gap-3">
            {items.map((action) => (
              <ApprovalCard key={action.id} action={action} approvals={approvals} locale={locale} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
