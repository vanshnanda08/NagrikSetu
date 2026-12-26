import type { Metadata } from "next";

export const metadata: Metadata = { title: { default: "Complaint", template: "%s · NagrikSetu" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
