"use client";

import * as React from "react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { getQueryClient } from "@/lib/query-client";
import { ThemeProvider } from "./theme-provider";
import { Toaster } from "@/components/ui/sonner";

import { QueryAuthCacheBoundary } from "./query-auth-boundary";

export interface AppProvidersProps {
  children: React.ReactNode;
  queryClient?: QueryClient;
}

export function AppProviders({ children, queryClient }: AppProvidersProps): React.JSX.Element {
  const client = queryClient ?? getQueryClient();
  return (
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <QueryAuthCacheBoundary queryClient={client}>
          {children}
          <Toaster richColors position="bottom-right" />
        </QueryAuthCacheBoundary>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export const Providers = AppProviders;
