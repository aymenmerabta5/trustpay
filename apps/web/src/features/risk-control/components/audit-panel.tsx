"use client";

import type * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { eventSubject } from "../model";
import type { MissionControlViewProps } from "../use-mission-control";
import { EmptyPanel, ErrorPanel, LoadingPanel, SeverityBadge, formatTimestamp } from "./shared";

/**
 * Audit tab: the append-only control event ledger as a table. There is no
 * export procedure in the shipped contract, so no export control is rendered
 * (and no client-side file is fabricated).
 */

export interface AuditPanelProps {
  mission: MissionControlViewProps;
}

export function AuditPanel({ mission }: AuditPanelProps): React.JSX.Element {
  const t = mission.translate;
  return (
    <Card>
      <CardHeader className="gap-3">
        <div className="flex flex-col gap-1">
          <CardTitle as="h2">{t("audit.title")}</CardTitle>
          <CardDescription>{t("audit.description")}</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {mission.loadErrorText ? (
          <ErrorPanel
            title={t("events.errorTitle")}
            message={mission.loadErrorText}
            retryLabel={t("common.retry")}
            onRetry={mission.retry}
          />
        ) : mission.isLoading ? (
          <LoadingPanel label={t("common.loading")} />
        ) : mission.events.length === 0 ? (
          <EmptyPanel title={t("events.empty")} description={t("feed.description")}>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => mission.setActiveTab("controls")}
            >
              {t("tabs.controls")}
            </Button>
          </EmptyPanel>
        ) : (
          <Table>
            <TableCaption>{t("audit.description")}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t("events.seq")}</TableHead>
                <TableHead scope="col">{t("events.severity")}</TableHead>
                <TableHead scope="col">{t("events.title")}</TableHead>
                <TableHead scope="col">{t("events.subject")}</TableHead>
                <TableHead scope="col">{t("events.actor")}</TableHead>
                <TableHead scope="col">{t("events.createdAt")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {mission.events.map((event) => {
                const subject = eventSubject(event);
                return (
                  <TableRow key={event.id}>
                    <TableCell className="tabular-nums">#{event.seq}</TableCell>
                    <TableCell>
                      <SeverityBadge severity={event.severity} translate={t} />
                    </TableCell>
                    <TableCell className="min-w-0">
                      <span className="flex flex-col gap-1">
                        <span className="text-sm font-medium">{event.title}</span>
                        <code dir="ltr" className="text-xs text-muted-foreground">
                          {event.type}
                        </code>
                      </span>
                    </TableCell>
                    <TableCell>{t(`events.${subject.type}`)}</TableCell>
                    <TableCell>
                      <span className="font-mono text-xs">{event.actorType}</span>
                    </TableCell>
                    <TableCell>
                      <time dateTime={event.createdAt} className="tabular-nums">
                        {formatTimestamp(event.createdAt, mission.locale)}
                      </time>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
