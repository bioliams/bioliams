import { redirect } from "next/navigation";
import { managedAccounts } from "@/lib/auth";
import { SignUpForm } from "./sign-up-form";

export default function SignUpPage() {
  // Accounts are handed out by an admin; there's nothing to sign up for.
  if (managedAccounts()) redirect("/sign-in");
  return <SignUpForm />;
}
