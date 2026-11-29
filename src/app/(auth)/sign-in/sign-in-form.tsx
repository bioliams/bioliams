"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { authClient } from "@/lib/auth-client";
import { useT } from "@/i18n/client";
import { authError } from "@/i18n/labels";
import { LanguageSwitcher } from "@/components/language-switcher";
import { DeployedFor, type DeploymentInfo } from "@/components/deployed-for";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// Set on deployments that run a shared demo lab; self-hosted installs leave it
// unset and the shortcut never renders.
const DEMO_EMAIL = process.env.NEXT_PUBLIC_DEMO_EMAIL;
const DEMO_PASSWORD = process.env.NEXT_PUBLIC_DEMO_PASSWORD;

export function SignInForm({
  managed,
  deployment,
}: {
  managed: boolean;
  deployment: DeploymentInfo | null;
}) {
  const router = useRouter();
  const t = useT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    // One box takes either: an address signs in by email, anything else is a
    // username an admin handed out.
    const id = email.trim();
    const { error } = id.includes("@")
      ? await authClient.signIn.email({ email: id, password })
      : await authClient.signIn.username({ username: id, password });
    if (error) {
      setError(authError(t, error, t("auth.signInFailed")));
      setPending(false);
      return;
    }
    router.push("/");
    router.refresh();
  }

  async function signInDemo() {
    if (!DEMO_EMAIL || !DEMO_PASSWORD) return;
    setEmail(DEMO_EMAIL);
    setPassword(DEMO_PASSWORD);
    setPending(true);
    setError(null);
    const { error } = await authClient.signIn.email({
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
    });
    if (error) {
      setError(authError(t, error, t("auth.signInFailed")));
      setPending(false);
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      {/* The brand side: a deep wash of the two colours, a drawn molecule,
          and what this place is for. Hidden on phones, where the form leads. */}
      <aside className="relative hidden overflow-hidden bg-[linear-gradient(150deg,color-mix(in_oklab,var(--primary)_92%,black)_0%,color-mix(in_oklab,var(--primary)_70%,var(--brand-2))_55%,color-mix(in_oklab,var(--brand-2)_85%,black)_100%)] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <svg aria-hidden className="pointer-events-none absolute inset-0 size-full opacity-[0.14]" viewBox="0 0 600 800" preserveAspectRatio="xMidYMid slice">
          <defs>
            <pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1.3" fill="white" />
            </pattern>
          </defs>
          <rect width="600" height="800" fill="url(#dots)" opacity="0.5" />
          <g fill="none" stroke="white" strokeWidth="2">
            <path d="M380 170 l60 -35 l60 35 v70 l-60 35 l-60 -35 z" />
            <path d="M500 240 l60 35 M440 275 v70 l-60 35 M380 380 v70 l60 35 l60 -35" />
            <path d="M120 560 l52 -30 l52 30 v60 l-52 30 l-52 -30 z" />
            <path d="M224 590 l60 -20 M172 650 v70" />
          </g>
          <g fill="white">
            <circle cx="440" cy="135" r="7" /><circle cx="560" cy="275" r="6" /><circle cx="380" cy="450" r="7" />
            <circle cx="284" cy="570" r="6" /><circle cx="172" cy="720" r="7" /><circle cx="500" cy="485" r="5" />
          </g>
        </svg>
        <div className="relative flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-white/95 shadow-lg">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={deployment?.icon ?? "/brand-mark.png"} alt="" className="size-7 object-contain" />
          </span>
          <span dir="auto" className="text-xl font-semibold tracking-tight">{deployment?.name ?? "BioLIMS"}</span>
        </div>
        <div className="relative max-w-md space-y-6">
          <h1 className="text-4xl font-semibold leading-tight tracking-tight text-white">{t("auth.heroTitle")}</h1>
          <ul className="space-y-3 text-[15px] text-white/85">
            {[t("auth.heroPoint1"), t("auth.heroPoint2"), t("auth.heroPoint3")].map((point) => (
              <li key={point} className="flex items-start gap-3">
                <span className="mt-1.5 size-2 shrink-0 rounded-full bg-white/80 shadow-[0_0_0_4px_rgb(255_255_255/0.15)]" />
                {point}
              </li>
            ))}
          </ul>
        </div>
        {deployment ? (
          <div className="relative flex items-center gap-4 rounded-2xl bg-white/95 p-4 text-foreground shadow-xl">
            {deployment.logo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={deployment.logo} alt={deployment.name} className="h-12 w-auto max-w-[11rem] object-contain" />
            )}
            <p className="text-sm leading-snug text-[#3d424b]">
              {t("auth.deployedFor")}{" "}
              <span className="font-semibold text-[#1b1e24]">{deployment.name}</span>
            </p>
          </div>
        ) : (
          <p className="relative text-sm text-white/70">{t("auth.openSource")}</p>
        )}
      </aside>

      {/* The form side. */}
      <main className="relative flex flex-col items-center justify-center gap-8 overflow-hidden px-6 py-12">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_70%_50%_at_50%_0%,color-mix(in_oklab,var(--primary)_10%,transparent),transparent_70%)]"
        />
        {/* On a phone the brand panel is gone: the deployment's own logo stands in. */}
        <div className="flex flex-col items-center gap-4 lg:hidden">
          {deployment ? (
            <DeployedFor deployment={deployment} variant="sign-in" />
          ) : (
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand-mark.png" alt="" className="size-10" />
              <span className="text-2xl font-semibold tracking-tight">BioLIMS</span>
            </div>
          )}
        </div>
        <div className="w-full max-w-sm space-y-7">
          <div className="space-y-1.5">
            <h2 className="text-2xl font-semibold tracking-tight">{t("auth.welcomeBack")}</h2>
            <p className="text-sm text-muted-foreground">{t("auth.signInDesc")}</p>
          </div>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">{t("auth.emailOrUsername")}</Label>
              <Input
                id="email"
                type="text"
                dir="ltr"
                autoComplete="username"
                autoCapitalize="none"
                className="h-11 rounded-xl px-3.5 text-[15px]"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">{t("auth.password")}</Label>
              <Input
                id="password"
                type="password"
                className="h-11 rounded-xl px-3.5 text-[15px]"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            {error && (
              <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>
            )}
            <Button type="submit" className="h-11 w-full rounded-xl text-[15px] shadow-[var(--shadow-soft)]" disabled={pending}>
              {pending ? t("auth.signingIn") : t("auth.signIn")}
            </Button>
            {DEMO_EMAIL && DEMO_PASSWORD && (
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full rounded-xl"
                disabled={pending}
                onClick={signInDemo}
              >
                {t("auth.demo")}
              </Button>
            )}
            {managed ? (
              <p className="text-center text-sm text-muted-foreground">{t("auth.askAdmin")}</p>
            ) : (
              <p className="text-center text-sm text-muted-foreground">
                {t("auth.noAccount")}{" "}
                <Link href="/sign-up" className="underline">
                  {t("auth.createOne")}
                </Link>
              </p>
            )}
          </form>
        </div>
        <LanguageSwitcher />
      </main>
    </div>
  );
}
