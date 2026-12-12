"use client";

// ClaimCheck AI — client auth layer.
//  • Loads session state on mount (GET /api/auth/session).
//  • login/register/logout talk to /api/auth/* endpoints (httpOnly cookies).
//  • Listens for "claimcheck:unauthorized" (emitted by the api-client when any
//    data endpoint returns 401) so revoked/expired sessions bounce to sign-in.
//  • Idle session guard: 30 minutes without interaction signs the user out.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { apiGet, apiPost } from "@/lib/api-client";
import type { SessionStateDTO, UserDTO } from "@/lib/types";

export type AuthStatus = "loading" | "authenticated" | "guest";

export interface AuthContextValue {
  status: AuthStatus;
  user: UserDTO | null;
  /** true while the deployment has no account (first-run setup mode). */
  setupRequired: boolean;
  login: (email: string, password: string) => Promise<UserDTO>;
  register: (name: string, email: string, password: string) => Promise<UserDTO>;
  /** Adopt a user that just authenticated (lets views play success animations first). */
  adoptUser: (user: UserDTO) => void;
  logout: (options?: { silent?: boolean }) => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
const IDLE_CHECK_INTERVAL_MS = 30 * 1000; // check every 30s

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<UserDTO | null>(null);
  const [setupRequired, setSetupRequired] = useState(false);
  const lastActivityRef = useRef<number>(Date.now());

  const applyState = useCallback((state: SessionStateDTO) => {
    setSetupRequired(state.setupRequired);
    if (state.authenticated && state.user) {
      setUser(state.user);
      setStatus("authenticated");
    } else {
      setUser(null);
      setStatus("guest");
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const state = await apiGet<SessionStateDTO>("/api/auth/session");
      applyState(state);
    } catch {
      setStatus("guest");
      setUser(null);
    }
  }, [applyState]);

  // Initial session load.
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback(async (email: string, password: string): Promise<UserDTO> => {
    const data = await apiPost<{ user: UserDTO }>("/api/auth/login", { email, password });
    return data.user;
  }, []);

  const register = useCallback(
    async (name: string, email: string, password: string): Promise<UserDTO> => {
      const data = await apiPost<{ user: UserDTO }>("/api/auth/register", {
        name,
        email,
        password,
      });
      return data.user;
    },
    []
  );

  const adoptUser = useCallback((nextUser: UserDTO) => {
    setUser(nextUser);
    setSetupRequired(false);
    setStatus("authenticated");
  }, []);

  const logout = useCallback(async (options?: { silent?: boolean }) => {
    try {
      await apiPost("/api/auth/logout");
    } catch {
      // best-effort — clearing local state below is what matters client-side
    }
    setUser(null);
    setStatus("guest");
    if (!options?.silent) {
      toast.success("Signed out", {
        description: "Your session was securely closed on this device.",
      });
    }
  }, []);

  // Any data-endpoint 401 → the session died server-side (revoked, expired,
  // password rotated elsewhere). Return to the sign-in screen with context.
  useEffect(() => {
    const onUnauthorized = () => {
      setStatus((prev) => {
        if (prev === "authenticated") {
          setUser(null);
          toast.info("Session ended", {
            description: "Your session was signed out. Please sign in again.",
          });
          return "guest";
        }
        return prev;
      });
    };
    window.addEventListener("claimcheck:unauthorized", onUnauthorized);
    return () => window.removeEventListener("claimcheck:unauthorized", onUnauthorized);
  }, []);

  // Idle session guard — user interaction keeps the session alive; total
  // inactivity for 30 minutes performs a clean sign-out.
  useEffect(() => {
    if (status !== "authenticated") return;
    lastActivityRef.current = Date.now();

    const track = () => {
      lastActivityRef.current = Date.now();
    };
    const events: (keyof WindowEventMap)[] = ["pointerdown", "keydown", "wheel", "pointermove"];
    events.forEach((e) => window.addEventListener(e, track, { passive: true }));

    const timer = setInterval(() => {
      if (Date.now() - lastActivityRef.current >= IDLE_TIMEOUT_MS) {
        void logout({ silent: true });
        toast.info("Signed out after inactivity", {
          description: "Sessions end automatically after 30 idle minutes.",
        });
      }
    }, IDLE_CHECK_INTERVAL_MS);

    return () => {
      events.forEach((e) => window.removeEventListener(e, track));
      clearInterval(timer);
    };
  }, [status, logout]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      setupRequired,
      login,
      register,
      adoptUser,
      logout,
      refresh,
    }),
    [status, user, setupRequired, login, register, adoptUser, logout, refresh]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
