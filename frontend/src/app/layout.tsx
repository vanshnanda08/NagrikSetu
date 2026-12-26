import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";

/** Ticket references only; everything else uses the system font. */
const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-plex-mono",
  display: "swap",
});

export const viewport: Viewport = { colorScheme: "light", themeColor: "#d3e8f6" };

export const metadata: Metadata = {
  title: { default: "NagrikSetu", template: "%s · NagrikSetu" },
  description:
    "Citizens report. The city answers. Report a civic problem and follow what your municipality does about it.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={plexMono.variable}
    >
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
