"use client";
import type * as React from "react";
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
 * Assistant answers read as annotated document text; only the user's message
 * gets a filled bubble. `empty` renders the welcome/starters state.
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
    <MessageScrollerProvider autoScroll={messages.length > 0}>
      <MessageScroller className={className}>
        <MessageScrollerViewport>
          <MessageScrollerContent
            role="log"
            aria-live="polite"
            aria-label={t("conversationLabel")}
            className={cn(
              "mx-auto min-h-full w-full",
              compact ? "gap-5 p-3.5" : "max-w-3xl gap-7 px-4 py-6 sm:px-8",
            )}
          >
            {messages.length === 0 ? (
              <div className="w-full sm:my-auto">{empty}</div>
            ) : (
              messages.map((message) => {
                const isUser = message.role === "user";
                return (
                  <MessageScrollerItem
                    key={message.id}
                    messageId={message.id}
                    scrollAnchor={isUser}
                  >
                    <Message align={isUser ? "end" : "start"} className="w-full">
                      <MessageContent
                        className={cn(
                          "min-w-0 w-full max-w-full items-stretch gap-0",
                          isUser && "items-end",
                        )}
                      >
                        <MessageHeader
                          className={cn(
                            "mb-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground",
                            isUser && "w-full text-end",
                          )}
                        >
                          {isUser ? t("userRole") : t("assistantRole")}
                        </MessageHeader>
                        {isUser ? (
                          <Bubble
                            align="end"
                            variant="secondary"
                            className={cn(
                              "max-w-[85%] rounded-md border border-border px-3.5 py-2.5 text-foreground",
                              compact && "px-3 py-2",
                            )}
                          >
                            <BubbleContent className="whitespace-normal">
                              {message.parts.map((part, index) =>
                                part.type === "text" ? (
                                  <AgentMarkdown
                                    key={message.id + "-text-" + String(index)}
                                    text={part.text ?? ""}
                                    className={compact ? "text-sm leading-6" : undefined}
                                  />
                                ) : null,
                              )}
                            </BubbleContent>
                          </Bubble>
                        ) : (
                          <div className="w-full border-s-2 border-brand/25 ps-3.5 sm:ps-4">
                            {message.parts.map((part, index) =>
                              part.type === "text" ? (
                                <AgentMarkdown
                                  key={message.id + "-text-" + String(index)}
                                  text={part.text ?? ""}
                                  streaming={streaming}
                                  className={cn(compact ? "text-sm leading-6" : "max-w-[68ch]")}
                                />
                              ) : null,
                            )}
                          </div>
                        )}
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                );
              })
            )}
            {streaming ? (
              <MessageScrollerItem messageId="streaming">
                <Marker className="justify-start ps-4 sm:ps-5">
                  <MarkerContent className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                    <span
                      aria-hidden
                      className="size-1.5 animate-pulse bg-brand motion-reduce:animate-none"
                    />
                    {t("streaming")}
                  </MarkerContent>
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
