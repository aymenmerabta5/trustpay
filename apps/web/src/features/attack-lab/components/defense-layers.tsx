"use client";
import type * as React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DEFENSE_LAYER_GROUPS,
  isKnownDefenseLayer,
  type DefenseLayerCoverageReport,
  type DefenseLayerGroup,
} from "../model";

/**
 * Full defense surface of the active run: every known layer, grouped, with
 * how many steps it stopped and how many it only warned on. Idle layers stay
 * visible so the admin sees what did NOT fire as well as what did.
 */
export function DefenseLayers({
  report,
  loading,
}: {
  report: DefenseLayerCoverageReport;
  loading: boolean;
}): React.JSX.Element {
  const t = useTranslations("lab");
  const engaged = report.layers.filter((layer) => layer.steps > 0).length;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>{t("layersTitle")}</CardTitle>
          <Badge variant={engaged > 0 ? "default" : "secondary"}>
            {t("layersEngaged", { engaged, total: report.layers.length })}
          </Badge>
        </div>
        <CardDescription>{t("layersDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {loading ? (
          <p className="text-sm text-muted-foreground">{t("working")}</p>
        ) : !report.recorded ? (
          <p className="text-sm text-muted-foreground">{t("layersNotRecorded")}</p>
        ) : (
          <>
            {DEFENSE_LAYER_GROUPS.map((group: DefenseLayerGroup) => {
              const layers = report.layers.filter((layer) => layer.group === group);
              if (layers.length === 0) return null;
              return (
                <section key={group} className="flex flex-col gap-2">
                  <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    {t(`layerGroups.${group}` as never)}
                  </h3>
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {layers.map((layer) => (
                      <li
                        key={layer.id}
                        className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm"
                      >
                        <span
                          className={
                            layer.steps > 0
                              ? "font-medium"
                              : layer.warnings > 0
                                ? "text-foreground"
                                : "text-muted-foreground"
                          }
                          dir="auto"
                        >
                          {isKnownDefenseLayer(layer.id)
                            ? t(`layers.${layer.id}` as never)
                            : layer.id}
                        </span>
                        <span className="flex shrink-0 flex-wrap justify-end gap-1">
                          {layer.steps > 0 ? (
                            <Badge variant="default">
                              {t("layerCaught", { count: layer.steps })}
                            </Badge>
                          ) : null}
                          {layer.warnings > 0 ? (
                            <Badge variant="secondary">
                              {t("layerWarned", { count: layer.warnings })}
                            </Badge>
                          ) : null}
                          {layer.steps === 0 && layer.warnings === 0 ? (
                            <Badge variant="outline">{t("layerIdle")}</Badge>
                          ) : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
            {report.unattributed > 0 ? (
              <p className="text-sm text-muted-foreground">
                {t("layersUnattributed", { count: report.unattributed })}
              </p>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
