import type { Metadata } from "next";
import { RecoveryForm } from "@/components/RecoveryForm";

export const metadata: Metadata = { title: "Choose a new password" };

export default function ResetPasswordPage() { return <RecoveryForm reset />; }
