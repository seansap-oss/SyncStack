# Stackwire Cloud — Product & Production Launch Specification

## 1. Overview
**Stackwire Cloud** is an all-in-one Backend-as-a-Service (BaaS), IT storefront, and AI-native developer platform built on **Next.js 15**, **Fastify**, and **PostgreSQL (Neon / self-hosted)**.

- **Studio Web App:** `https://web-topaz-one-56paatjo65.vercel.app`
- **API & MCP Server:** `https://api-six-nu-86.vercel.app`
- **Repository:** `https://github.com/seansap-oss/SyncStack`

---

## 2. Core Platform Capabilities
| Module | Status | Notes |
| :--- | :--- | :--- |
| **PostgreSQL Multi-Tenant Schemas** | Production | Isolated schema per project |
| **Table Editor** | Production | Slide-over designer, Private (`service_only`) default, Add Column, inline double-click edit, sorting, 25-row pagination, CSV Import & Export |
| **SQL Editor** | Production | CodeMirror 6 PostgreSQL highlighting, live table/column autocomplete, Saved Queries, Templates, Results Table/JSON & CSV Export |
| **Access Policies (RLS)** | Production | `public`, `authenticated`, `owner`, `service_only` per table & action |
| **Authentication** | Production | `scrypt` salted password hashing, JWT (`7d` Studio, `1h`/`30d` app users), roles (`authenticated`, `admin`, `teacher`, `student`, `staff`), delete user, password reset, optional Google OAuth |
| **Storage** | Production | Postgres-backed blob storage, public/private buckets, upload, preview, 1-hour Signed URLs, delete |
| **Realtime & Messaging** | Production (HTTP) / VPS (WS) | Publish & history inspector; persistent WebSockets when hosted via `Dockerfile` |
| **Edge Functions** | Production | Deploy, test invoke, delete |
| **Backups & Restore** | Production | Rolling 7-snapshot history per project, daily cron (`02:00 UTC`), manual snapshot, JSON download, one-click Restore |
| **Monitoring & Logs** | Production | Request count, 2xx success rate, 4xx/5xx error count, avg latency, recent request log |
| **One-Click Blueprints** | Production | `lms`, `erp`, `store`, `chat` (available in Studio UI, REST, and MCP) |
| **Universal AI Plugin Kit** | Production | `/.well-known/ai-plugin.json`, `/v1/mcp`, `/v1/mcp/manifest`, `/v1/openapi.json`, `/llms.txt` |
| **Storefront & Admin (`/studio`)** | Production | AUD/INR multi-currency checkout, UPI/QR, PayID, Stripe, branded receipts, hidden 5s footer `©` trigger |

---

## 3. Security Posture (Audited)
- **Secrets & Git:** Zero hardcoded secrets found; `.env`, `.env.local`, and `.env.*` (except `!.env.example`) are ignored in `.gitignore`.
- **Passwords:** Per-user random 16-byte salt + `scrypt` (64-byte key) + `timingSafeEqual` verification (`apps/api/src/utils/crypto.ts`).
- **XSS:** Zero `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `new Function` usage found in `apps/web/src`.
- **Security Headers:** Both `apps/web` (`next.config.ts`) and `apps/api` (`src/app.ts`) enforce `HSTS`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`. `poweredByHeader: false` enabled on Next.js.
- **Rate Limiting:** Global `300 req/min/IP` + strict `20 req/min/IP` on auth endpoints (`/login`, `/signup`, `/request-reset`, `/reset-password`).
- **Request Body Limit:** `10 MB` cap in Fastify.
- **CORS:** Configurable via `CORS_ALLOWED_ORIGINS` env allowlist on `apps/api`.
- **Default Table Access:** New tables default to **`Private (service_only)`** in Studio.
- **SQL Isolation:** System `_msb_*` tables blocked from project SQL endpoint.

---

## 4. Required Production Environment Variables

### `apps/api` (Vercel or VPS)
| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `DATABASE_URL` | **Yes** | PostgreSQL connection string (Neon `sin1` connected) |
| `JWT_SECRET` | **Yes** | Secret key for signing developer & app JWTs |
| `ADMIN_SECRET` | **Yes** | Protects `/v1/admin/*` and `/v1/platform/*` |
| `CRON_SECRET` | Recommended | Secures `/v1/cron/daily-backups` |
| `RESEND_API_KEY` | Recommended | Activates real password-reset & payment-receipt emails |
| `RESEND_FROM_EMAIL` | Optional | Verified sender domain for Resend |
| `CORS_ALLOWED_ORIGINS` | Recommended | Comma-separated allowlist (e.g. `https://web-topaz-one-56paatjo65.vercel.app`) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional | Enables Google OAuth sign-in |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | Optional | Enables live Stripe checkout & webhooks |

### `apps/web` (Vercel)
| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_API_URL` | **Yes** | Points to `https://api-six-nu-86.vercel.app` |

---

## 5. Pre-Launch Checklist (Manual Operator Steps)
- [ ] Set `RESEND_API_KEY` and `RESEND_FROM_EMAIL` on `api` in Vercel to activate automated emails.
- [ ] Set `CRON_SECRET` on `api` in Vercel for automated daily backup protection.
- [ ] Set `CORS_ALLOWED_ORIGINS` on `api` once your final custom domain is attached.
- [ ] Rotate `ADMIN_SECRET` if it was ever shared in screenshots/chat logs.
- [ ] *(Optional)* For persistent heavy WebSocket chat, deploy `apps/api` using the included `Dockerfile` on a VPS / Railway / Hostinger.
- [ ] *(Optional)* Connect your custom domain in Vercel and update Google OAuth redirect URI to `https://<your-api-domain>/v1/dev/google/callback`.
- [ ] *(Optional)* Run `npm login` and `npm publish --access public` inside `packages/sdk` to publish `@stackwire/js` to npm.

---

## 6. AI Plugin Endpoints
- **MCP Server:** `https://api-six-nu-86.vercel.app/v1/mcp` (Header: `x-api-key`)
- **MCP Discovery:** `https://api-six-nu-86.vercel.app/v1/mcp/manifest`
- **AI Plugin Manifest:** `https://api-six-nu-86.vercel.app/.well-known/ai-plugin.json`
- **OpenAPI 3.0 Spec:** `https://api-six-nu-86.vercel.app/v1/openapi.json`
- **AI Coder Docs:** `https://api-six-nu-86.vercel.app/llms.txt`
