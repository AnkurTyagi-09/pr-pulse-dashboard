# PR Pulse Backend

Next.js API routes + Supabase Postgres, implementing the backend spec: auth,
workspaces, projects, feeds, article matching/scoring, Creative Lab AI
generation, saved items, and settings — all workspace-isolated via Row Level
Security.

This is a **separate project** from the `pr-pulse-dashboard` Vite frontend.
It exposes a JSON API at `/api/*` that the frontend calls over HTTP (CORS is
already configured for it in `next.config.js`).

---

## Step 1 — Create the Supabase project

1. Go to [supabase.com](https://supabase.com) → New Project.
2. Once it's up, go to **Project Settings → API** and copy:
   - Project URL
   - `anon` public key
   - `service_role` key (keep this one secret — server only)

## Step 2 — Install the Supabase CLI and link your project

```bash
npm install -g supabase
supabase login
cd pr-pulse-backend
supabase link --project-ref YOUR_PROJECT_REF
```

`YOUR_PROJECT_REF` is in your Supabase project URL: `https://<ref>.supabase.co`.

## Step 3 — Run the database migrations

All schema + RLS policies are in `supabase/migrations/`, numbered in the
order they must run:

```bash
supabase db push
```

This creates every table described in the backend spec (`profiles`,
`workspaces`, `projects`, `feed_sources`, `articles`, `article_matches`,
`opportunities`, `pr_directions`, `saved_items`, settings tables, etc.) and
enables Row Level Security on all of them so one workspace can never see
another's data.

If you'd rather run it locally first: `supabase start` spins up a local
Postgres + Supabase stack (needs Docker), then `supabase db reset` applies
all migrations against it.

## Step 4 — Configure environment variables

```bash
cp .env.example .env.local
```

Fill in:
- `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` — from Step 1
- `FRONTEND_ORIGIN` — where your Vite frontend runs (`http://localhost:5173` in dev)
- `AI_PROVIDER` + the matching API key (`OPENAI_API_KEY` or `GOOGLE_API_KEY`) — powers Creative Lab generation
- `CRON_SECRET` — any long random string; protects the feed-sync cron endpoint

## Step 5 — Install dependencies and run

```bash
npm install
npm run dev
```

The API is now live at `http://localhost:3000/api/*`.

## Step 6 — Frontend integration (already built)

The `pr-pulse-dashboard` Vite frontend already has this wired in — nothing
left to build here, just point both projects at the same Supabase project:

- **`src/lib/supabaseClient.ts`** — Supabase client for auth only
- **`src/lib/api.ts`** — every backend call goes through here; it reads the
  current Supabase session and attaches the access token as
  `Authorization: Bearer <token>` on each request
- **`src/contexts/AuthContext.tsx`** — tracks the session and calls
  `POST /api/workspace/bootstrap` automatically after login to resolve/create
  the user's workspace
- **`AppLayout.tsx`** — redirects to `/login` when there's no session

**Why Bearer tokens and not cookies:** the frontend (`localhost:5173`) and
this API (`localhost:3000`) are different origins, so a cookie set by one
is never sent to the other. `lib/supabase/server.ts` validates whatever
token arrives on the `Authorization` header per-request instead of reading
cookies — that's why there's no `middleware.ts` in this project.

Every page below is already fetching from these routes (no more mock data
anywhere in the frontend):

| Frontend page      | Backend routes |
|---------------------|----------------|
| Login               | `supabase.auth.signInWithPassword` / `signUp` directly, then `POST /api/workspace/bootstrap` |
| Dashboard            | `GET /api/dashboard`, `POST /api/creative-lab/generate` (from "Develop PR directions") |
| Projects              | `GET/POST /api/projects`, `GET /api/projects/:id/health` |
| Project Detail (not yet built as a page) | `GET/PATCH /api/projects/:id`, `/keywords`, `/exclusions`, `/entities`, `/sources`, `/spokespersons`, `/proof-points` — routes exist, no frontend page consumes them yet |
| Feeds & Sources        | `GET/POST /api/feeds`, `POST /api/feeds/validate`, `PATCH/DELETE /api/feeds/:id` |
| Signal Feed / matches   | Folded into `GET /api/dashboard`; standalone `GET /api/matches` also available |
| PR Opportunity detail   | `GET /api/opportunities/:id`, `POST /api/opportunities/:id/save`, `POST /api/opportunities/:id/feedback` — routes exist, no dedicated detail page yet (Dashboard's Opportunity Workspace panel covers the summary) |
| Creative Lab           | `GET /api/opportunities?projectId=`, `POST /api/creative-lab/generate` |
| Saved                | `GET /api/saved` (enriched with a preview of the underlying story/opportunity/direction), `DELETE /api/saved/:id` |
| Settings              | `GET/PATCH /api/settings/preferences` (timezone, dashboard period), `GET/PATCH /api/settings/project/:id` (relevance threshold, AI classification toggle) |

A few Settings controls (feed refresh preference, opportunity email alerts,
workspace rename, data export, account deletion) are still local UI state
only — there's no backend route for those yet.

## Step 7 — Set up scheduled feed collection

Feeds don't sync themselves — something has to hit `/api/cron/feed-sync`
on a schedule.

**On Vercel (recommended):** `vercel.json` already defines a cron that hits
it every 30 minutes once deployed. Vercel signs the request with
`CRON_SECRET` automatically — nothing else to configure.

**Running locally / anywhere else:** call it yourself on a schedule, e.g.:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/feed-sync
```

Wire that into any scheduler you like (a simple cron job, GitHub Actions on
a schedule, etc.) if you're not deploying to Vercel.

## Step 8 — Deploy

```bash
vercel
```

Add the same env vars from `.env.local` in the Vercel project settings
(Project → Settings → Environment Variables), and update `FRONTEND_ORIGIN`
to your deployed frontend's real URL once that's live too.

---

## Folder structure

```
pr-pulse-backend/
├── .env.example
├── next.config.js          # CORS for the separate Vite frontend
├── package.json
├── tsconfig.json
├── vercel.json             # cron schedule for feed sync
├── supabase/
│   └── migrations/
│       ├── 001_core.sql              # profiles, workspaces, workspace_members
│       ├── 002_projects.sql          # projects + keywords/exclusions/entities/spokespeople/proof points
│       ├── 003_feeds.sql             # feed_sources, project_sources, sync logs, job queue
│       ├── 004_articles_matches.sql  # articles, article_matches, opportunities, feedback
│       ├── 005_creative_lab.sql      # pr_directions, versions, generation_sources, ai_usage
│       ├── 006_saved.sql             # saved_items, tags, notes, status history
│       ├── 007_settings.sql          # user/project/workspace settings, audit log
│       └── 008_rls.sql               # Row Level Security policies for every table above
└── src/
    ├── types/
    │   └── database.ts      # hand-written types mirroring the schema
    ├── lib/
    │   ├── auth.ts                  # requireUser / requireWorkspaceRole / error handling
    │   ├── scoring.ts               # relevance scoring engine (spec's weighted factors)
    │   ├── supabase/
    │   │   ├── server.ts            # validates the Bearer token on each request (RLS-scoped)
    │   │   └── admin.ts             # service-role client, background jobs ONLY
    │   └── ai/
    │       ├── provider.ts          # OpenAI/Google call abstraction
    │       └── prompt.ts            # controlled Creative Lab prompt builder
    ├── jobs/
    │   ├── feedSync.ts       # fetch due feeds, dedupe, save articles
    │   └── matchArticles.ts  # score new articles against active projects
    └── app/
        ├── layout.tsx / page.tsx   # placeholder (API-only project)
        └── api/
            ├── workspace/bootstrap/route.ts
            ├── dashboard/route.ts
            ├── projects/
            │   ├── route.ts                       # GET list, POST create
            │   └── [projectId]/
            │       ├── route.ts                   # GET/PATCH/DELETE(archive)
            │       ├── health/route.ts             # setup completeness, active sources, etc.
            │       ├── keywords/route.ts + [keywordId]/route.ts
            │       ├── exclusions/route.ts + [exclusionId]/route.ts
            │       ├── entities/route.ts + [entityId]/route.ts
            │       ├── sources/route.ts + [sourceId]/route.ts
            │       ├── spokespersons/route.ts
            │       └── proof-points/route.ts
            ├── feeds/
            │   ├── route.ts             # GET list, POST add (validates the URL)
            │   ├── validate/route.ts     # dry-run URL check for the Add Source modal
            │   └── [sourceId]/route.ts   # PATCH pause/enable, DELETE
            ├── matches/route.ts          # Signal Feed data
            ├── opportunities/
            │   ├── route.ts
            │   └── [opportunityId]/
            │       ├── route.ts          # facts / matching / project context / recommendation
            │       ├── save/route.ts
            │       └── feedback/route.ts # relevant / not_relevant
            ├── creative-lab/
            │   ├── generate/route.ts     # the AI generation endpoint
            │   └── [directionId]/route.ts
            ├── saved/
            │   ├── route.ts
            │   └── [savedItemId]/route.ts
            ├── settings/
            │   ├── preferences/route.ts        # personal
            │   ├── project/[projectId]/route.ts # per-project
            │   └── workspace/route.ts           # workspace (owners/admins only)
            └── cron/
                └── feed-sync/route.ts    # runs feedSync.ts then matchArticles.ts
```

## Design notes worth knowing before you extend this

- **Auth is Bearer-token, not cookie-based**, because the frontend and this
  API are different origins. Every route handler calls
  `createSupabaseServerClient(request)`, which reads the `Authorization`
  header and scopes all queries to that user — RLS policies still apply
  exactly as if you'd queried Postgres directly with that user's JWT.
- **Nothing bypasses RLS except `src/jobs/*`.** Those use the service-role
  client (`lib/supabase/admin.ts`) because background jobs run with no
  logged-in user. Never import `admin.ts` into a route handler that responds
  to a normal user request.
- **Scoring lives in code, not a DB function** (`lib/scoring.ts`), so you can
  unit test it and swap the "PR relevance" heuristic for a real classifier
  later without touching SQL.
- **Creative Lab always creates a new `pr_direction`** per generation rather
  than overwriting — `pr_direction_versions` is the edit/regenerate history.
- **AI usage limits are enforced server-side** in `/api/creative-lab/generate`,
  reading `workspace_settings.ai_usage_limit_per_week` — changing this in
  Settings takes effect immediately, nothing to redeploy.
- **Articles never store full body text** — only headline, excerpt,
  publication, author, timestamps, and both the original + canonical URL, per
  the spec's requirement to link back rather than republish.
