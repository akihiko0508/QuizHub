This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Supabase

The Supabase browser and server clients are available under `src/lib/supabase`.
To use them, provide `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in a root `.env.local` file. Do not put
service-role or secret keys in client-side code.

The landing page does not require Supabase configuration. The request proxy
refreshes auth cookies only when both public variables are set.

### Authentication setup

Set `NEXT_PUBLIC_SITE_URL=http://localhost:3000` in `.env.local` for local
development. In Supabase Authentication URL Configuration, set the Site URL to
`http://localhost:3000` and add `http://localhost:3000/auth/callback` to the
allowed Redirect URLs. In the Google OAuth console, configure the Supabase
project callback URL shown by the Google provider settings as an authorized
redirect URI.

Run the SQL migration in `supabase/migrations` once in the Supabase SQL Editor
before opening the dashboard. It creates the `profiles` table, owner-only RLS
policies, and triggers for profile creation and `updated_at`.

The authentication routes are `/login`, `/register`, `/forgot-password`,
`/reset-password`, and `/auth/callback`; authenticated users are directed to
`/dashboard`.

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
