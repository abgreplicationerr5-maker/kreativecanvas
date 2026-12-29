# KreativeCanvas

KreativeCanvas is a Figma and Canva design-to-production compiler and component studio. It reads real design sources, extracts design tokens, compiles typed React + Tailwind components and standalone HTML, renders them in a sandboxed viewport, saves every version to Supabase, and ships components to GitHub, Vercel, and Notion.

## Stack

- Next.js 15 App Router, React 19, TypeScript (strict), Tailwind CSS
- Supabase Postgres (`profiles`, `compiled_projects`, `compile_logs`)
- KreativeSearch OAuth 2.0 ("Log In with KreativeSearch") + Supabase email/password auth
- Figma REST API and Canva Connect API connectors
- GitHub, Vercel, and Notion REST APIs for shipping and documentation

## Views

- `/` Compiler Studio: source browser, sandboxed viewport (Desktop 1440 / Tablet 768 / Mobile 375, grid overlay), token + AST + code inspector, ship drawer
- `/library` Component Library: saved components with live previews, version history, copy and download
- `/deployments` Deployments & Exports: shipped repos, live deployments, Notion spec export
- `/account` Account & OAuth: KreativeSearch OAuth, email/password auth, connector tokens

## API

- `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `GET /api/auth/ks/start`, `GET /api/auth/ks/callback`
- `GET /api/sources/figma?fileKey=...&nodeId=...` or `?teamId=...`
- `GET /api/sources/canva` or `GET /api/sources/canva?designId=...`
- `POST /api/compile`, `GET/DELETE /api/projects`
- `POST /api/ship`, `GET /api/deployments`, `POST /api/export-notion`

## Environment variables

| Variable | Purpose |
| --- | --- |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_ANON_KEY` | Supabase anon key (password login) |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only database access |
| `KREATIVESEARCH_CLIENT_ID` | KreativeSearch OAuth client id |
| `KREATIVESEARCH_CLIENT_SECRET` | KreativeSearch OAuth client secret |
| `KREATIVESEARCH_BASE_URL` | KreativeSearch provider origin |
| `APP_JWT_SECRET` | Signs the session cookie |

Optional server-side connector defaults: `FIGMA_ACCESS_TOKEN`, `FIGMA_TEAM_ID`, `CANVA_ACCESS_TOKEN`, `GITHUB_TOKEN`, `GITHUB_OWNER`, `VERCEL_TOKEN`, `VERCEL_TEAM_ID`, `NOTION_TOKEN`, `NOTION_PARENT_PAGE_ID`. Users can also save their own tokens in `/account`; those stay in browser localStorage and are sent with request headers.

## Local development

```bash
npm install
npm run dev
```

## Database

```sql
create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  display_name text,
  kreative_sub text unique,
  created_at timestamptz not null default now()
);
create table public.compiled_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  source_type text not null check (source_type in ('figma','canva')),
  source_id text not null,
  source_name text not null,
  design_tokens jsonb not null default '{}'::jsonb,
  tsx_code text not null,
  html_code text not null,
  github_repo_url text,
  vercel_deploy_url text,
  created_at timestamptz not null default now()
);
create table public.compile_logs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.compiled_projects(id) on delete cascade,
  latency_ms integer not null,
  node_count integer not null,
  status text not null,
  created_at timestamptz not null default now()
);
```
