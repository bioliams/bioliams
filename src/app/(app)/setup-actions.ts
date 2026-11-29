"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { SETUP_HIDDEN_COOKIE } from "@/lib/services/setup";

/** Hide the getting-started checklist on this browser, for a year. */
export async function hideSetupAction() {
  (await cookies()).set(SETUP_HIDDEN_COOKIE, "1", {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  revalidatePath("/");
}
