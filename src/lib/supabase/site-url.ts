const DEFAULT_SITE_URL = "http://localhost:3000";

export function getSiteUrl() {
  const value = process.env.NEXT_PUBLIC_SITE_URL ?? DEFAULT_SITE_URL;
  const url = new URL(value);

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("NEXT_PUBLIC_SITE_URL must use HTTP or HTTPS.");
  }

  return url.origin;
}

export function getAuthRedirectUrl(path: string) {
  return new URL(path, getSiteUrl()).toString();
}

export function getAllowedAuthDestination(
  value: string | null | undefined,
) {
  if (value === "/dashboard" || value === "/reset-password") {
    return value;
  }

  return "/dashboard";
}
