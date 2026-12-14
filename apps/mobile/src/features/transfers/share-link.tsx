import type * as React from "react";
import { useCopy } from "@/hooks/use-copy";
import { ShareLinkView } from "./components/share-link";

export function ShareLink({
  link,
  t,
  compact,
}: {
  link: string;
  t: (key: string) => string;
  compact?: boolean;
}): React.JSX.Element {
  const { copy, copied } = useCopy();
  return (
    <ShareLinkView
      link={link}
      t={t}
      compact={compact}
      copied={copied}
      onCopy={() => void copy(link)}
    />
  );
}
