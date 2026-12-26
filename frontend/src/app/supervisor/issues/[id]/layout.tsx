import type { Metadata } from "next";

export const metadata: Metadata = { title: { default: "Moderate complaint", template: "%s · NagrikSetu" } };

export default function Layout({ children }: { children: React.ReactNode }) { return children; }
