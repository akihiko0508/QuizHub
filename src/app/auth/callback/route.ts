import { NextResponse, type NextRequest } from "next/server";
import { getAllowedAuthDestination, getSiteUrl } from "@/lib/supabase/site-url";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const siteUrl = getSiteUrl();
  const requestedDestination = request.nextUrl.searchParams.get("next");
  const destination = getAllowedAuthDestination(requestedDestination);
  const providerError = request.nextUrl.searchParams.get("error");

  if (providerError) {
    return NextResponse.redirect(new URL("/login?error=oauth", siteUrl));
  }

  const code = request.nextUrl.searchParams.get("code");
  if (!code) {
    return NextResponse.redirect(new URL("/login?error=callback", siteUrl));
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return NextResponse.redirect(new URL("/login?error=callback", siteUrl));
  }

  return NextResponse.redirect(new URL(destination, siteUrl));
}
