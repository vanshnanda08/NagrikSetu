import type { Metadata } from "next";
import ProfileSettings from "@/components/account/ProfileSettings";
import SecuritySettings from "@/components/account/SecuritySettings";

export const metadata: Metadata = { title: "Account settings" };

export default async function AccountSettingsPage({ searchParams }: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  return tab === "security" ? <SecuritySettings /> : <ProfileSettings />;
}
