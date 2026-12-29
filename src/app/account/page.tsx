"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Check, Loader2, LogOut } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { CanvasMark } from "@/components/Logo";
import { getConnector, setConnector, type ConnectorKey } from "@/lib/client";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const AUTH_ERRORS: Record<string, string> = {
  access_denied: "KreativeSearch sign-in was cancelled.",
  invalid_state: "The sign-in request expired or did not match. Please try again.",
  token_exchange_failed: "KreativeSearch could not issue an access token. Please try again.",
  userinfo_failed: "KreativeSearch did not return your profile. Please try again.",
  userinfo_incomplete: "KreativeSearch returned an incomplete profile.",
  oauth_not_configured: "KreativeSearch OAuth is not configured on this deployment.",
  missing_code: "KreativeSearch did not return an authorization code.",
  oauth_failed: "KreativeSearch sign-in failed. Please try again.",
};

interface FieldDef {
  key: ConnectorKey;
  label: string;
  placeholder: string;
  secret?: boolean;
  optional?: boolean;
}

const SOURCE_FIELDS: FieldDef[] = [
  { key: "figmaToken", label: "Figma access token", placeholder: "figd_...", secret: true },
  { key: "figmaTeam", label: "Figma team id", placeholder: "1234567890", optional: true },
  { key: "canvaToken", label: "Canva access token", placeholder: "eyJ...", secret: true },
];

const SHIP_FIELDS: FieldDef[] = [
  { key: "githubToken", label: "GitHub token", placeholder: "ghp_... or github_pat_...", secret: true },
  { key: "githubOwner", label: "GitHub owner", placeholder: "your-username", optional: true },
  { key: "vercelToken", label: "Vercel token", placeholder: "vercel token", secret: true },
  { key: "vercelTeam", label: "Vercel team id", placeholder: "team_...", optional: true },
];

const DOCS_FIELDS: FieldDef[] = [
  { key: "notionToken", label: "Notion integration token", placeholder: "secret_... or ntn_...", secret: true },
  { key: "notionParent", label: "Notion parent page id", placeholder: "32 hex characters" },
];

function TokenGroup({ title, description, fields }: { title: string; description: string; fields: FieldDef[] }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const next: Record<string, string> = {};
    fields.forEach((field) => {
      next[field.key] = getConnector(field.key);
    });
    setValues(next);
  }, [fields]);

  const save = () => {
    fields.forEach((field) => setConnector(field.key, values[field.key] ?? ""));
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  };

  return (
    <section className="panel">
      <div className="flex flex-col gap-1 border-b border-line px-5 py-3.5 sm:flex-row sm:items-baseline sm:justify-between">
        <div>
          <h2 className="text-sm font-medium text-ink">{title}</h2>
          <p className="mt-0.5 text-[12px] text-muted">{description}</p>
        </div>
        <span className="shrink-0 font-mono text-[11px] text-muted">{fields.length} keys</span>
      </div>
      <div className="grid gap-3 p-5 sm:grid-cols-2">
        {fields.map((field) => (
          <div key={field.key} className={field.optional ? "" : "sm:col-span-2 sm:max-w-xl"}>
            <label className="label" htmlFor={`conn-${field.key}`}>
              {field.label}
              {field.optional && <span className="ml-1.5 normal-case tracking-normal text-zinc-400">optional</span>}
            </label>
            <input
              id={`conn-${field.key}`}
              type={field.secret ? "password" : "text"}
              className="input font-mono text-[12px]"
              value={values[field.key] ?? ""}
              onChange={(event) => {
                const value = event.target.value;
                setValues((current) => ({ ...current, [field.key]: value }));
                setSaved(false);
              }}
              placeholder={field.placeholder}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
        ))}
        <div className="flex items-center gap-3 sm:col-span-2">
          <button type="button" onClick={save} className="btn-secondary">
            Save {title.toLowerCase()}
          </button>
          {saved && (
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-emerald-700">
              <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
              Saved in this browser
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

function AuthCard({ notice, warning }: { notice: string | null; warning: string | null }) {
  const { refresh } = useAuth();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const cleanEmail = email.trim().toLowerCase();
    if (mode === "signup" && !fullName.trim()) {
      setError("Enter a display name.");
      return;
    }
    if (!EMAIL_RE.test(cleanEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (password.length < 8) {
      setError("The password must be at least 8 characters long.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(mode === "login" ? "/api/auth/login" : "/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "login" ? { email: cleanEmail, password } : { email: cleanEmail, password, full_name: fullName.trim() }
        ),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setError(json.error?.message ?? (mode === "login" ? "Could not log in." : "Could not create the account."));
        return;
      }
      setPassword("");
      await refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[420px] pt-6">
      <div className="mb-6">
        <CanvasMark className="h-6 w-6 text-ink" />
        <h1 className="mt-4 text-2xl font-semibold tracking-tightest text-ink">Account</h1>
        <p className="mt-1 text-sm text-muted">Sign in to compile designs, save components, and ship them.</p>
      </div>

      {notice && (
        <p className="mb-3 text-[13px] font-medium text-emerald-700" role="status">
          {notice}
        </p>
      )}
      {warning && (
        <p className="mb-3 text-[13px] text-red-600" role="alert">
          {warning}
        </p>
      )}

      <div className="panel p-6">
        <div className="mb-5 grid grid-cols-2 border-b border-line">
          {(["login", "signup"] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => {
                setMode(item);
                setError(null);
              }}
              className={`relative pb-2.5 text-[13px] font-medium transition-colors ${
                mode === item ? "text-ink" : "text-muted hover:text-ink"
              }`}
            >
              {mode === item && <span className="absolute inset-x-0 -bottom-px h-px bg-ink" />}
              {item === "login" ? "Log In" : "Sign Up"}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="space-y-3.5">
          {mode === "signup" && (
            <div>
              <label className="label" htmlFor="account-name">
                Display name
              </label>
              <input
                id="account-name"
                className="input"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                placeholder="Ada Lovelace"
                autoComplete="name"
              />
            </div>
          )}
          <div>
            <label className="label" htmlFor="account-email">
              Email
            </label>
            <input
              id="account-email"
              type="email"
              className="input"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="account-password">
              Password
            </label>
            <input
              id="account-password"
              type="password"
              className="input"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="At least 8 characters"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              required
            />
          </div>
          {error && (
            <p className="text-[13px] text-red-600" role="alert">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className="btn-primary w-full">
            {busy && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />}
            {mode === "login" ? "Log In" : "Create Account"}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3">
          <span className="h-px flex-1 bg-line" />
          <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-zinc-400">or</span>
          <span className="h-px flex-1 bg-line" />
        </div>

        <a href="/api/auth/ks/start" className="btn-primary w-full">
          Log In with KreativeSearch
          <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
        </a>
        <p className="mt-3 text-center font-mono text-[11px] leading-relaxed text-zinc-400">
          OAuth 2.0 authorization code flow with KreativeSearch.
        </p>
      </div>
    </div>
  );
}

function AccountInner() {
  const { user, ready, refresh } = useAuth();
  const searchParams = useSearchParams();
  const authError = searchParams.get("auth_error");
  const signedIn = searchParams.get("signed_in") === "1";
  const [loggingOut, setLoggingOut] = useState(false);

  if (!ready) {
    return (
      <div className="mx-auto max-w-[420px] space-y-4 pt-6">
        <div className="shimmer h-6 w-6 rounded" />
        <div className="shimmer h-7 w-40 rounded-md" />
        <div className="shimmer h-72 w-full rounded-lg" />
      </div>
    );
  }

  if (!user) {
    return (
      <AuthCard
        notice={null}
        warning={authError ? AUTH_ERRORS[authError] ?? "Sign-in failed. Please try again." : null}
      />
    );
  }

  const displayName = user.display_name?.trim() || user.email.split("@")[0];
  const initial = displayName.charAt(0).toUpperCase() || "K";
  const memberSince = (() => {
    try {
      return new Date(user.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    } catch {
      return user.created_at;
    }
  })();

  const logout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      await refresh();
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tightest text-ink">Account</h1>
          <p className="mt-1 text-sm text-muted">Profile, sign-in method, and connector tokens for this browser.</p>
        </div>
        <button type="button" onClick={() => void logout()} disabled={loggingOut} className="btn-secondary self-start">
          {loggingOut ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} /> : <LogOut className="h-4 w-4" strokeWidth={1.5} />}
          Log out
        </button>
      </div>

      {signedIn && (
        <p className="text-[13px] font-medium text-emerald-700" role="status">
          Signed in with KreativeSearch.
        </p>
      )}

      <section className="panel flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-paper font-mono text-sm font-medium text-ink">
          {initial}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-lg font-semibold tracking-tight text-ink">{displayName}</h2>
            <span className="chip">{user.kreative_sub ? "KreativeSearch OAuth" : "Email & password"}</span>
          </div>
          <p className="mt-0.5 truncate text-sm text-muted">{user.email}</p>
          <p className="mt-1 font-mono text-[11px] text-zinc-400">
            Member since {memberSince} · ID {user.id.slice(0, 8)}…
          </p>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">Connector tokens</h2>
        <p className="max-w-2xl text-[13px] leading-relaxed text-muted">
          Tokens are stored only in this browser (localStorage). They are sent to this app&apos;s API routes to call
          Figma, Canva, GitHub, Vercel, and Notion on your behalf, and are never saved to the database.
        </p>
      </section>

      <div className="space-y-4">
        <TokenGroup
          title="Design sources"
          description="Read Figma files and Canva designs in the Compiler Studio."
          fields={SOURCE_FIELDS}
        />
        <TokenGroup
          title="Shipping"
          description="Create GitHub repositories and deploy previews on Vercel."
          fields={SHIP_FIELDS}
        />
        <TokenGroup
          title="Docs"
          description="Write design specs to a Notion parent page."
          fields={DOCS_FIELDS}
        />
      </div>
    </div>
  );
}

export default function AccountPage() {
  return (
    <Suspense fallback={null}>
      <AccountInner />
    </Suspense>
  );
}
