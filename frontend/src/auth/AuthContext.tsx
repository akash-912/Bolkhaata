import axios from "axios";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

type AuthState = "loading" | "setup_required" | "locked" | "authenticated";

interface AuthContextValue {
  state: AuthState;
  setup(pin: string): Promise<void>;
  login(pin: string): Promise<void>;
  lock(): Promise<void>;
}

interface AuthStatusResponse {
  setupRequired: boolean;
  authenticated: boolean;
}

const api = axios.create({
  baseURL: "/api",
  withCredentials: true,
});

const AuthContext = createContext<AuthContextValue | null>(null);

export function getAuthError(error: unknown): string {
  if (axios.isAxiosError<{ error?: string }>(error)) {
    return error.response?.data.error ?? "Unable to connect. Please try again.";
  }
  return "Something went wrong. Please try again.";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>("loading");

  useEffect(() => {
    let active = true;
    api
      .get<AuthStatusResponse>("/auth/status")
      .then(({ data }) => {
        if (!active) return;
        setState(
          data.setupRequired
            ? "setup_required"
            : data.authenticated
              ? "authenticated"
              : "locked",
        );
      })
      .catch((error: unknown) => {
        console.error("Unable to load authentication status:", error);
        if (active) setState("locked");
      });

    return () => {
      active = false;
    };
  }, []);

  const setup = useCallback(async (pin: string) => {
    await api.post("/auth/setup", { pin });
    setState("authenticated");
  }, []);

  const login = useCallback(async (pin: string) => {
    await api.post("/auth/login", { pin });
    setState("authenticated");
  }, []);

  const lock = useCallback(async () => {
    try {
      await api.post("/auth/logout");
    } finally {
      setState("locked");
    }
  }, []);

  const value = useMemo(() => ({ state, setup, login, lock }), [state, setup, login, lock]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
