# Project Beta

Next.js Pages Router and React implementation of the supplied Project Beta storefront and member portal. The original stylesheet, responsive breakpoints, typography, course tiles, member sidebar and mobile tab bar are retained.

## Run locally

Use Node.js 22.12+ or 24 and a configured Supabase project.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000. The public client defaults to the Supabase project in the prototype. Override both public environment variables to use staging. Server secrets belong in the deployment environment. A Supabase dashboard password is never an application setting.

```sh
npm test
npm run build
npm start
```

## Set up Supabase

1. Use the Supabase CLI with a project-management session and link to the intended project. For the original project the ref is `uyipuarbwsxgzjfbsmex`. Review pending migrations using `supabase db push --dry-run`, then apply them with `supabase db push`. On an existing installation review versions and take a backup first. With SQL Editor access, run each file under `supabase/migrations` once in filename order.
2. In Authentication, set the Site URL to the actual application origin. Allow the app’s confirmation and password-reset destinations, including the member and checkout routes used for post-login returns. Configure the equivalent localhost routes for development. Enable email confirmations, configure production SMTP, verify delivery and optionally enable Google OAuth with your Google client credentials. The login screen checks the configured providers.
3. The migrations preserve existing purchases, switch off the prototype's automatic tester-grant trigger and create a private `course-media` bucket. Review earlier rows with purchase reference `tester`, and test sessions and slots from the original prototype before launch. Existing access is preserved. Confirm the media bucket is private if it already existed.
4. Upload owned recordings and resources to the private bucket. Set `lesson_material.video_path` and `resource_path` to their object names. Each catalogue lesson has a database row. Written study material ships for the non-interview lessons; original interview recordings and statements about real interviewees must come from the owner. Add approved people to `interview_profiles` with a position from 1 to 10 and set `approved` after consent. Public video and policy URL settings are in the environment example. Rebuild when changing public settings.
5. Use Table Editor to add sessions and review slots, and to review waitlist, download and support records in `member_requests`. Resolve the stored user ID against Authentication for the contact address. Each user has one editable support request. The cohort is waitlist-first, as in the prototype; grant accepted members a `cohort` purchase. Set each session start as a timestamp with timezone. Meeting links become readable ten minutes before a session. Bookings are serialized so a conflicting reschedule preserves the earlier booking.
6. Five original three-question starter tests are released. Five additional test slots are scheduled for later publication by the owner. Populate questions and their private zero-indexed keys before marking a test published. Treat a published set as immutable after learners start it. Drafts and final scores are stored per member.

## Configure checkout

Razorpay Payment Links was selected for the original INR, UPI and card flow. Checkout validates the Supabase user and computes prices in PostgreSQL. A signed `payment_link.paid` webhook grants course access. The browser return URL only displays status. One-time totals are ₹499/₹799 for placement, ₹499 for communication, ₹599 for editing, ₹899 for the pair and ₹1,299 for all three. A qualifying purchase within seven days applies the ₹200 discount to communication automatically. A link reservation lasts 30 minutes. Accounts with overlapping course ownership are asked to choose a different product.

**Next.js server deployment.** Set the variables in `.env.example` on the host, including the server-only Supabase service-role key, Razorpay key pair, webhook secret and canonical `SITE_URL`. Start the production Next.js build. Register the HTTPS webhook endpoint `/api/billing?action=webhook` for `payment_link.paid`.

**Static hosting.** Build using `npm run build:static` and serve `out/` with clean URLs. The private preview uses this layout. Static pages use the same billing handler through Supabase Edge Functions. Set `SITE_URL`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` in Supabase Edge Function secrets. Run `supabase functions deploy billing` against the linked project and register `https://<project-ref>.supabase.co/functions/v1/billing?action=webhook`. Gateway JWT verification is disabled only for this dual-purpose endpoint. The checkout action verifies the member JWT and the webhook action verifies its HMAC. A private preview may require a fresh host sign-in after leaving it for OAuth or payment.

Run a Razorpay test-mode transaction before enabling live payments. Confirm exactly one paid order and all included entitlements, then replay its signed webhook and confirm counts are unchanged. Manual course grants appear in purchase history separately from payment orders. Refunds, chargebacks and emailed tax invoices require an operator workflow.

## Verification and launch priorities

`npm test` runs database migrations in an isolated PostgreSQL-compatible PGlite instance with test Auth and Storage schemas. Tests exercise permissions, scoring, rescheduling, checkout pricing and repeat notifications. The HTTP handler tests use local notifications. These tests do not send emails or charge a card.

1. Finish the original media, consented interview profiles, cohort dates, assessment bank and owner-approved refund, privacy and access terms.
2. Exercise hosted signup, confirmation, recovery, Google login, paid course delivery and booking with two staging learners. Include mobile Safari and Android and a real provider test payment.
3. Add admin roles and an editorial console with staged publishing, approval history and a support queue before delegating dashboard access.
4. Add payment reconciliation, refund handling, alerts for failed webhooks, a backup-restore drill and concurrency/load testing against the expected launch traffic. Retain financial records according to the policy you adopt before enabling account deletion in production.
