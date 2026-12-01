import { redirect } from "next/navigation";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { getSupabaseClaims } from "@/lib/supabase/server";

export async function redirectIfAuthenticated() {
  if (!getSupabaseConfig()) {
    return;
  }

  const claims = await getSupabaseClaims();

  if (claims?.sub) {
    redirect("/dashboard");
  }
}

export async function requireAuthenticatedClaims() {
  if (!getSupabaseConfig()) {
    redirect("/login?error=setup");
  }

  const claims = await getSupabaseClaims();

  if (!claims?.sub) {
    redirect("/login?next=%2Fdashboard");
  }

  return claims;
}
