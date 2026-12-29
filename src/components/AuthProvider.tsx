"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Profile } from "@/lib/types";

type AuthMethod = "password" | "kreative" | null;

interface AuthContextValue {
  user: Profile | null;
  method: AuthMethod;
  ready: boolean;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  method: null,
  ready: false,
  refresh: async () => undefined,
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Profile | null>(null);
  const [method, setMethod] = useState<AuthMethod>(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) {
        setUser(null);
        setMethod(null);
        return;
      }
      const json = (await res.json()) as { user: Profile | null; method?: AuthMethod };
      setUser(json.user ?? null);
      setMethod(json.method ?? null);
    } catch {
      setUser(null);
      setMethod(null);
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo(() => ({ user, method, ready, refresh }), [user, method, ready, refresh]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
