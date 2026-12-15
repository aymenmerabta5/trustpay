"use client";

import type * as React from "react";
import { MoreHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TableCell, TableRow } from "@/components/ui/table";
import { UserRowAboutDialog } from "./user-row-about";
import { UserRowConfirmationDialog } from "./user-row-confirmation";
import { RISK_LEVEL_BADGE_VARIANTS, RISK_LEVEL_DOT_CLASSES, userInitials } from "../models";
import type { AdminUsersMessageKey, AdminUsersTranslate } from "../translations";
import type { AdminUserRiskLevel } from "../types";
import type { AdminUserActionOptions, useAdminUserAction } from "../use-admin-user-action";

const RISK_LABEL_KEYS: Record<AdminUserRiskLevel, AdminUsersMessageKey> = {
  normal: "risk.normal",
  low_suspicion: "risk.lowSuspicion",
  high_suspicion: "risk.highSuspicion",
};

export interface UserRowProps
  extends
    Pick<AdminUserActionOptions, "user" | "rolePending" | "banPending">,
    ReturnType<typeof useAdminUserAction> {
  translate: AdminUsersTranslate;
}

export function UserRow({
  user,
  rolePending,
  banPending,
  confirmation,
  canManage,
  pending,
  aboutOpen,
  chooseRole,
  chooseBan,
  showAbout,
  closeAbout,
  cancel,
  confirmAction,
  translate,
}: UserRowProps): React.JSX.Element {
  const actionPending = rolePending || banPending;
  return (
    <>
      <TableRow>
        <TableCell>
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
            >
              {userInitials(user.name, user.email)}
            </span>
            <div className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{user.name ?? user.email}</span>
              <span className="truncate text-xs text-muted-foreground">{user.email}</span>
            </div>
          </div>
        </TableCell>
        <TableCell>
          <Badge variant="secondary">
            {translate(user.role === "admin" ? "roles.admin" : "roles.user")}
          </Badge>
        </TableCell>
        <TableCell>
          <Badge variant={user.banned ? "destructive" : "outline"}>
            {translate(user.banned ? "status.suspended" : "status.active")}
          </Badge>
        </TableCell>
        <TableCell>
          <Badge variant={RISK_LEVEL_BADGE_VARIANTS[user.riskLevel]} className="gap-1.5">
            <span
              aria-hidden
              className={`size-1.5 rounded-full ${RISK_LEVEL_DOT_CLASSES[user.riskLevel]}`}
            />
            {translate(RISK_LABEL_KEYS[user.riskLevel])}
          </Badge>
        </TableCell>
        <TableCell>
          <div
            className="flex justify-end"
            onFocusCapture={(event) =>
              event.target.scrollIntoView({ block: "nearest", inline: "nearest" })
            }
          >
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-9"
                    aria-label={translate("actions.menuLabel")}
                  />
                }
              >
                <MoreHorizontal aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem disabled={!canManage || actionPending} onClick={chooseRole}>
                  {rolePending
                    ? translate("actions.updating")
                    : translate(user.role === "admin" ? "actions.demote" : "actions.promote")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  variant={user.banned ? "default" : "destructive"}
                  disabled={!canManage || actionPending}
                  onClick={chooseBan}
                >
                  {banPending
                    ? translate("actions.updating")
                    : translate(user.banned ? "actions.restore" : "actions.suspend")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={showAbout}>
                  {translate("actions.about")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </TableCell>
      </TableRow>

      <UserRowConfirmationDialog
        translate={translate}
        confirmation={confirmation}
        user={user}
        pending={pending}
        canManage={canManage}
        onCancel={cancel}
        onConfirm={() => void confirmAction()}
      />

      <UserRowAboutDialog open={aboutOpen} user={user} onClose={closeAbout} translate={translate} />
    </>
  );
}
