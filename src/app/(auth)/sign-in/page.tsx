import { managedAccounts } from "@/lib/auth";
import { deploymentFor } from "@/lib/deployment";
import { getT } from "@/i18n/server";
import { SignInForm } from "./sign-in-form";

export default async function SignInPage() {
  const t = await getT();
  return <SignInForm managed={managedAccounts()} deployment={deploymentFor(t.locale)} />;
}
