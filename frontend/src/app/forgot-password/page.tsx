import type { Metadata } from "next";
import { RecoveryForm } from "@/components/RecoveryForm";

export const metadata: Metadata = { title: "Reset your password" };

export default function ForgotPasswordPage() { return <RecoveryForm />; }
