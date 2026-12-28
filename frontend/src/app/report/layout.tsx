import type { Metadata } from "next";

export const metadata: Metadata = { title: { default: "Report a problem", template: "%s · NagrikSetu" } };

export default function Layout({ children }: { children: React.ReactNode }) { return children; }
