import * as React from "react";
import { View } from "react-native";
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
import { Text } from "@/components/ui/text";
import { useTranslations } from "@/lib/i18n";
import { roleLabelKey, type AdminRole, type AdminUser } from "../model";
import type { AdminOperations } from "../use-admin-operations";

type Confirmation = "role" | "ban" | null;

export function AdminUserRow({
  user,
  operations,
}: {
  user: AdminUser;
  operations: AdminOperations;
}): React.JSX.Element {
  const t = useTranslations("adminUsers");
  const [confirmation, setConfirmation] = React.useState<Confirmation>(null);
  const rolePending = operations.rolePendingId === user.id;
  const banPending = operations.banPendingId === user.id;
  const pending = confirmation === "role" ? rolePending : banPending;
  const nextRole: AdminRole = user.role === "admin" ? "user" : "admin";
  const changingRole = confirmation === "role";

  const title = changingRole
    ? t(nextRole === "admin" ? "dialogs.grantTitle" : "dialogs.removeTitle")
    : t(user.banned ? "dialogs.restoreTitle" : "dialogs.suspendTitle");
  const description = changingRole
    ? t("dialogs.roleDescription", {
        email: user.email,
        role: t(roleLabelKey(nextRole)),
      })
    : t(user.banned ? "dialogs.restoreDescription" : "dialogs.suspendDescription", {
        email: user.email,
        role: t(roleLabelKey(user.role)),
      });

  async function confirm(): Promise<void> {
    const succeeded = changingRole
      ? await operations.changeRole(user, nextRole)
      : await operations.toggleBan(user);
    if (succeeded) setConfirmation(null);
  }

  return (
    <View className="gap-3 rounded-xl border border-border bg-card p-3">
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1 gap-0.5">
          <Text className="font-semibold">{user.name ?? user.email}</Text>
          {user.name ? <Text className="text-sm text-muted-foreground">{user.email}</Text> : null}
        </View>
        <Badge variant={user.banned ? "destructive" : "outline"}>
          {t(user.banned ? "status.suspended" : "status.active")}
        </Badge>
      </View>
      <View className="flex-row flex-wrap items-center gap-2">
        <Badge variant="secondary">{t(roleLabelKey(user.role))}</Badge>
      </View>
      <View className="flex-row flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={rolePending || banPending}
          isLoading={rolePending}
          onPress={() => setConfirmation("role")}
        >
          {rolePending
            ? t("actions.updating")
            : t(user.role === "admin" ? "actions.demote" : "actions.promote")}
        </Button>
        <Button
          size="sm"
          variant={user.banned ? "outline" : "destructive"}
          disabled={rolePending || banPending}
          isLoading={banPending}
          onPress={() => setConfirmation("ban")}
        >
          {banPending
            ? t("actions.updating")
            : t(user.banned ? "actions.restore" : "actions.suspend")}
        </Button>
      </View>

      <Dialog
        open={confirmation !== null}
        onOpenChange={(open) => {
          if (!open && !pending) setConfirmation(null);
        }}
      >
        <DialogContent accessibilityLabel={title}>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={pending} onPress={() => setConfirmation(null)}>
              {t("dialogs.cancel")}
            </Button>
            <Button
              variant={!changingRole && !user.banned ? "destructive" : "default"}
              disabled={pending}
              isLoading={pending}
              onPress={() => void confirm()}
            >
              {pending
                ? t("dialogs.saving")
                : changingRole
                  ? t("dialogs.confirmRole")
                  : t(user.banned ? "dialogs.restoreAccount" : "dialogs.suspendAccount")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </View>
  );
}
