import { managedAccounts } from "@/lib/auth";
import { SignInForm } from "./sign-in-form";

export default function SignInPage() {
  return <SignInForm managed={managedAccounts()} />;
}
