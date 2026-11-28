import { getT } from "@/i18n/server";
import { requireOrg } from "@/lib/tenant";
import { PasswordForm } from "./password-form";

export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("settings.password.title")} · BioLIMS` };
}

export default async function PasswordPage() {
  await requireOrg();
  return <PasswordForm />;
}
