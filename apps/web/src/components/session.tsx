"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { User } from "@/lib/types";
import { LoadError, Loading } from "./ui";

type Session = {
  user: User | null;
  loading: boolean;
  error: string | null;
  signedOut: boolean;
  refresh: () => void;
  setUser: (user: User | null) => void;
};
const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setSessionUser] = useState<User | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const explicitlySignedOut = useRef(false);
  const authCheck = useRef(0);
  const setUser = useCallback((value: User | null) => {
    explicitlySignedOut.current = value === null;
    authCheck.current += 1;
    setSignedOut(value === null);
    setLoading(false);
    setSessionUser(value);
  }, []);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    const check = ++authCheck.current;
    setLoading(true);
    setError(null);
    api<User>("/auth/me", { signal: controller.signal }).then(
      (value) => {
        if (!controller.signal.aborted && check === authCheck.current) {
          explicitlySignedOut.current = false;
          setSessionUser(value);
          setSignedOut(false);
          setLoading(false);
        }
      },
      (reason) => {
        if (controller.signal.aborted || check !== authCheck.current) return;
        setSessionUser(null);
        setSignedOut(explicitlySignedOut.current);
        if (!(reason instanceof ApiError && reason.status === 401))
          setError(errorMessage(reason));
        setLoading(false);
      },
    );
    return () => controller.abort();
  }, [version]);
  useEffect(() => {
    const expire = () => {
      if (explicitlySignedOut.current) return;
      authCheck.current += 1;
      setSessionUser(null);
      setSignedOut(false);
      setLoading(false);
      setError(null);
    };
    window.addEventListener("bcp:unauthenticated", expire);
    return () => window.removeEventListener("bcp:unauthenticated", expire);
  }, []);
  return (
    <SessionContext.Provider
      value={{ user, loading, error, refresh, signedOut, setUser }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error("SessionProvider required");
  return session;
}

export function Protected({ children }: { children: ReactNode }) {
  const { user, loading, error, refresh, signedOut } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (!loading && !error && !user) {
      const next =
        window.location.pathname +
        window.location.search +
        window.location.hash;
      router.replace(
        signedOut ? "/login" : `/login?next=${encodeURIComponent(next)}`,
      );
    }
  }, [user, loading, error, signedOut, router]);
  if (loading)
    return (
      <div className="page-wait">
        <Loading label="正在确认登录状态" />
      </div>
    );
  if (error)
    return (
      <div className="page-wait">
        <LoadError message={error} retry={refresh} />
      </div>
    );
  if (!user)
    return (
      <div className="page-wait">
        <Loading label="正在前往登录" />
      </div>
    );
  return children;
}
