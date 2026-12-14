"use client";
import type * as React from "react";
import { Sparkles } from "lucide-react";
import {
  Bubble,
  BubbleContent,
  Marker,
  MarkerContent,
  Message,
  MessageContent,
  MessageHeader,
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/chat";
import { cn } from "@/lib/utils";
import { useSurfaceTranslations } from "@/lib/translations";
import { AgentMarkdown } from "./agent-markdown";

export interface AgentMessage {
  id: string;
  role: string;
  parts: readonly { type: string; text?: string }[];
}

/**
 * Scrollable transcript shared by the full page and the floating assistant.
 * `empty` renders the welcome/starters state; `compact` tightens spacing for
 * the floating panel without changing the message structure.
 */
export function AgentTranscript({
  messages,
  streaming,
  empty = null,
  compact = false,
  className,
}: {
  messages: readonly AgentMessage[];
  streaming: boolean;
  empty?: React.ReactNode;
  compact?: boolean;
  className?: string;
}): React.JSX.Element {
  const t = useSurfaceTranslations("agent");
  return (
    <MessageScrollerProvider autoScroll>
      <MessageScroller className={className}>
        <MessageScrollerViewport>
          <MessageScrollerContent
            role="log"
            aria-live="polite"
            aria-label={t("conversationLabel")}
            className={cn(
              "mx-auto min-h-full w-full",
              compact ? "gap-4 p-3" : "max-w-3xl gap-5 px-4 py-4 sm:px-8 sm:py-5",
            )}
          >
            {messages.length === 0 ? (
              <div className="my-auto w-full">{empty}</div>
            ) : (
              messages.map((message) => {
                const isUser = message.role === "user";
                return (
                  <MessageScrollerItem
                    key={message.id}
                    messageId={message.id}
                    scrollAnchor={isUser}
                  >
                    <Message align={isUser ? "end" : "start"} className="gap-3">
                      {isUser ? null : (
                        <span
                          aria-hidden
                          className={cn(
                            "flex shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand ring-1 ring-brand/20",
                            compact ? "size-7" : "size-8",
                          )}
                        >
                          <Sparkles className={compact ? "size-3.5" : "size-4"} />
                        </span>
                      )}
                      <MessageContent
                        className={cn(
                          "min-w-0",
                          isUser ? "items-end" : "items-start",
                          compact ? "max-w-[85%]" : "max-w-[86%]",
                        )}
                      >
                        <MessageHeader className="px-1 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground/80">
                          {isUser ? t("userRole") : t("assistantRole")}
                        </MessageHeader>
                        <Bubble
                          align={isUser ? "end" : "start"}
                          variant={isUser ? "default" : "muted"}
                          className={cn(
                            "rounded-2xl border",
                            isUser
                              ? "border-primary/20 bg-primary text-primary-foreground"
                              : "border-border/60 bg-muted/40",
                            compact ? "px-3 py-2" : "px-4 py-3",
                          )}
                        >
                          <BubbleContent className="whitespace-normal">
                            {message.parts.map((part, index) =>
                              part.type === "text" ? (
                                <AgentMarkdown
                                  key={message.id + "-text-" + String(index)}
                                  text={part.text ?? ""}
                                  streaming={streaming && !isUser}
                                  className={compact ? "text-sm leading-6" : undefined}
                                />
                              ) : null,
                            )}
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                );
              })
            )}
            {streaming ? (
              <MessageScrollerItem messageId="streaming">
                <Marker className="justify-start ps-11">
                  <MarkerContent className="shimmer text-xs">{t("streaming")}</MarkerContent>
                </Marker>
              </MessageScrollerItem>
            ) : null}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        {messages.length > 0 ? <MessageScrollerButton /> : null}
      </MessageScroller>
    </MessageScrollerProvider>
  );
}
