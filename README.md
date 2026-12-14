# PizzaHub API

Express 5, TypeScript, native mongodb, Better Auth and its MongoDB adapter, jose, Zod, cors, helmet, express-rate-limit, dotenv, multer and Stripe. Nodemon runs tsx. See package.json for the complete manifest.

Key npm packages: `express`, `mongodb`, `better-auth`, `@better-auth/mongo-adapter`, `jose`, `zod`, `cors`, `helmet`, `express-rate-limit`, `dotenv`, `multer` and `stripe`. Development and verification packages: `typescript`, `tsx`, `nodemon`, `mongodb-memory-server-core`, `prettier`, `@types/node`, `@types/express`, `@types/cors` and `@types/multer`.

Run npm run typecheck and npm test. Tests compile and start a disposable local MongoDB replica set via mongodb-memory-server-core. First run downloads MongoDB. Stripe lifecycle tests use offline fixtures with locally signed payloads. Set UPLOAD_TEST_FILE only when deliberately uploading a permitted PNG to the configured ImgBB account. Run npm audit separately.

## API inventory

Under /api, public GET health and menu, and Better Auth under auth. Private endpoints require the matching cookie. Mutations require the trusted Origin except signed Stripe events.

| Route | Methods and scope |
| --- | --- |
| me, onboard, profile | GET identity, POST first role, PATCH own profile |
| menu/:id | GET active dish after sign-in |
| items | GET own or admin list, POST vendor multipart creation |
| items/:id | PUT vendor edits, PATCH availability, DELETE owner or admin |
| review/:id | PATCH admin decision |
| orders, orders/:id | POST customer order, GET scoped lists/details, PATCH pending decision |
| stats, users, transactions | GET scoped counts, admin directory and read-only invoices |
| checkout, stripe/webhook | POST vendor Checkout or signature-verified Stripe event |

## Storage

Better Auth owns users and internal auth data. Business references use ObjectId. users has a unique email index. menuItems indexes vendor/status and status/category/price. Activation writes a vendor lock inside a transaction. On expiry the next business request keeps the oldest three approved available dishes and makes excess items inactive. orders has a vendor/status index and partial unique customer/item/deliveryDate index for pending and accepted orders. Delivery uses UTC calendar dates. Item snapshots survive deletion. Transactions use unique sparse invoice and vendor/date indexes. Each renewal may share the original Checkout session. Amounts are Stripe minor units.

## How the pieces fit

PizzaHub lets customers discover approved local dishes, order for a delivery date and follow decisions. Restaurants publish menus, respond to orders and upgrade to Premium. Administrators moderate dishes and inspect users and invoices. Customer orders have no online payment.

Live site: pending deployment.

- Client repository: https://github.com/Junaid-redart/pizzahub-client
- Server repository: https://github.com/Junaid-redart/pizzahub-server

Never upload private environment files or examiner credentials.

## Local setup

Use Node 24, npm, a MongoDB replica set (Atlas is suitable) and separate terminals. Run npm ci in each checkout. Keep existing private settings. If missing, copy the server .env.example to .env and the client .env.example to .env.local. Run npm run dev in the server first, then in the client. Visit http://localhost:3000 using localhost consistently. GET http://localhost:5000/api/health should return connected. Run npm run build and npm start in each checkout for built mode, after stopping development servers.

- Client API_ORIGIN points to Express on http://localhost:5000. Next proxies /api/* and checks private routes through src/proxy.ts. Configure the target at build and runtime. No client secrets.
- Server PORT defaults to 5000. CLIENT_ORIGIN is http://localhost:3000 without a trailing slash. It also sets the Better Auth base URL, trusted origin and JWT issuer/audience. Supply MONGODB_URI with read/write and index privileges for pizzahub. Set BETTER_AUTH_SECRET to at least 32 securely random characters and keep it stable across instances. The local fallback is ephemeral.
- Google web OAuth needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET on Express. Register the client origin and http://localhost:5000/api/auth/callback/google. Use the equivalent HTTPS client callback in production. First login requires one-time Customer or Vendor selection. Returning users keep their role.
- Set IMGBB_API_KEY on Express. Vendors upload one to four JPEG, PNG or WebP files up to 4 MiB each. An edit without files preserves existing photos. Edits reset approval. Profile image URLs are optional HTTPS links.
- To create a private examiner account, register a new customer you control, complete onboarding and confirm the account identity and users._id in MongoDB. In a private server shell set ADMIN_EMAIL and ADMIN_USER_ID for that account only. Run npm run promote, clear those variables, sign out and sign back in. Never promote an unknown registrant by email alone.

## Challenges

1. GET /api/menu?q=basil&category=Classic%20Pizzas&location=Dhaka&sort=price_asc combines escaped literal case-insensitive matching on dish, description, location and vendor with exact category and area text. Use price_desc to reverse numeric sorting. With no sort, eligible Premium dishes lead. Reset clears the URL.
2. Better Auth stores the session in an HttpOnly cookie. authenticateUser resolves that session and obtains a short-lived Better Auth JWT or validates the supplied bearer token. jose checks EdDSA against local JWKS, issuer, audience, expiry, subject and session binding. MongoDB supplies current role and block state. Express restricts each resource by role and owner. A JWT alone cannot replace a revoked session.
3. The original illustrated hero, warm light and dark palettes, reduced-motion-aware Motion transitions, responsive cards, chart summaries, keyboard-accessible navigation drawer and dated order timeline share one design system.

## Local demo data workflow

Use a development database. Create two vendors, set distinct restaurant names and submit three items per vendor through Add Menu Item with permitted photos. Cover the six categories once, vary locations and prices, and give one item two photos. As admin approve all six. Confirm all appear on Home. A fourth active dish for one Free restaurant should be refused. Sign in as a separate customer to order. Startup never seeds data.

The optional seed.cjs utility is for an isolated development database only. Do not run it on the populated demo. After building and starting both apps, node seed.cjs --apply resumes with the original ignored private account file. It matches vendors by login, items by owner and name, and orders by demo message. Only use --apply --fresh for an empty database with no prior file. It creates accounts including a local examiner admin, uploads photos and writes sample orders. Keep the private file secure. Never run concurrent seeds or use this script in production.

## Stripe test setup

Use only test keys locally. Create a nonzero recurring price and set STRIPE_PRICE_ID and STRIPE_SECRET_KEY on Express. Run stripe listen --all-snapshot --forward-to localhost:5000/api/stripe/webhook and set STRIPE_WEBHOOK_SECRET to that listener's signing secret. Restart Express. As a Free vendor open Subscription and upgrade. Use a Stripe test card such as 4242 4242 4242 4242 with future expiry and a valid-format test CVC in test mode only. Check the signed event, invoice record and account plan. Exercise cancellation, decline, retries, renewal and expiration with test subscriptions. A browser redirect cannot activate Premium.

Subscribe to checkout.session.completed, invoice.paid, invoice.payment_failed, customer.subscription.updated and customer.subscription.deleted. Use a matching current Stripe API event schema with invoice.parent.subscription_details and subscription item periods. For production register the HTTPS Express webhook separately and replace the signing secret. Pass the raw body unchanged.

## Release checklist

After explicit permission, configure HTTPS, the public client origin, proxy target, MongoDB network access, Google callback, upload limits and Stripe webhook. Ensure the hosting proxy forwards cookies and Origin, respects request sizes and does not cache private responses. Verify every deep link and refresh with each role, logout and forbidden URLs, landing and 404, both themes and mobile layouts. Check CORS and timeout logs, live uploads, admin access, Checkout and webhook retries. Add verified live and repository links. Submit those links, working admin email/password privately, and test instructions. Do not publish credentials.

## Optional sandbox verification

With the Stripe CLI already forwarding snapshot events to localhost:5000/api/stripe/webhook, set STRIPE_SANDBOX_TEST=1 for one npm test run only. Requires the sandbox secret, signing secret and active $10 USD monthly price in the server environment. The disposable database gets a temporary vendor. This test creates a real sandbox Checkout session, verifies reuse and the unpaid Free status, then expires it. Watch the local API for the verified checkout.session.expired event. Clear the flag to run the default offline billing fixtures. Those fixtures do not demonstrate a paid hosted checkout.

To finish interactive verification, sign in as a separate development vendor, complete hosted test Checkout, check the signed events and confirm both Premium and a single paid invoice in the admin dashboard. Do not use a live card.
