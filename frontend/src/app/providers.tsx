"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { AuthProvider } from "@/lib/auth";
import { retryDelay, shouldRetry } from "@/lib/serverWake";
import { ComposerProvider } from "@/lib/composer";
import { SignInProvider } from "@/lib/signInDialog";
import { OutboxSync } from "@/components/OutboxSync";
import { PwaInstallProvider } from "@/lib/pwaInstall";

/**
 * Client-side providers.
 *
 * The QueryClient is created inside component state rather than at module
 * scope. At module scope it would be shared across requests on the server,
 * which leaks one user's cached data into another user's render -- the classic
 * way this goes wrong.
 */
export function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    try { localStorage.removeItem("theme"); } catch { /* Storage may be unavailable. */ }
  }, []);
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // A citizen outdoors on a weak connection retries by hand; three
            // silent retries just make the failure take longer to appear.
            // The exception is a server that is still starting, which is retried
            // visibly: see lib/serverWake.ts and WakingNotice.
            retry: shouldRetry,
            retryDelay,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={client}>
      <AuthProvider>
        <OutboxSync />
        {/* Inside AuthProvider, because the dialog calls signIn. */}
        <PwaInstallProvider>
          <SignInProvider>
            <ComposerProvider>{children}</ComposerProvider>
          </SignInProvider>
        </PwaInstallProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
