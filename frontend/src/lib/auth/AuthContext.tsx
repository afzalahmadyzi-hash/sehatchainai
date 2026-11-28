"use client";

import * as React from "react";
import { Role } from "../../../types/contract";
import { useRouter, usePathname } from "next/navigation";

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  hospital_id?: string;
  hospital_name?: string;
}

export const DEMO_USERS: Record<Role, User> = {
  ADMIN: {
    id: "usr-admin-001",
    email: "admin@sehatchain.gov.pk",
    name: "Dr. Tariq Khan (Director IT)",
    role: "ADMIN",
  },
  HOSPITAL: {
    id: "usr-hosp-001",
    email: "kth@sehatchain.gov.pk",
    name: "Khyber Teaching Hospital (Peshawar)",
    role: "HOSPITAL",
    hospital_id: "11111111-1111-1111-1111-111111111111",
    hospital_name: "Khyber Teaching Hospital",
  },
  AUDITOR: {
    id: "usr-audit-001",
    email: "auditor@sehatchain.gov.pk",
    name: "Sobia Rehman (Lead Medical Auditor)",
    role: "AUDITOR",
  },
  PATIENT: {
    id: "usr-patient-001",
    email: "patient@sehatchain.gov.pk",
    name: "Patient Public Portal",
    role: "PATIENT",
  },
};

interface AuthContextValue {
  user: User | null;
  token: string | null;
  login: (role: Role) => void;
  logout: () => void;
  isLoading: boolean;
}

const AuthContext = React.createContext<AuthContextValue | undefined>(undefined);

const AUTH_STORAGE_KEY = "sehatchain_session_user";
const TOKEN_STORAGE_KEY = "sehatchain_token";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<User | null>(null);
  const [token, setToken] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const router = useRouter();
  const pathname = usePathname();

  const isMockMode = process.env.NEXT_PUBLIC_USE_MOCKS !== "false";
  const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

  const authenticateLive = React.useCallback(
    async (role: Role): Promise<{ user: User; token: string } | null> => {
      if (role === "PATIENT") {
        return { user: DEMO_USERS.PATIENT, token: "patient-public-portal" };
      }
      const creds: Record<Exclude<Role, "PATIENT">, { email: string; password: string }> = {
        ADMIN: { email: "admin@sehatchain.gov.pk", password: process.env.NEXT_PUBLIC_DEMO_ADMIN_PASSWORD || "Admin@2026!" },
        AUDITOR: { email: "auditor@sehatchain.gov.pk", password: process.env.NEXT_PUBLIC_DEMO_AUDITOR_PASSWORD || "Auditor@2026!" },
        HOSPITAL: { email: "kth@sehatchain.gov.pk", password: process.env.NEXT_PUBLIC_DEMO_HOSPITAL_PASSWORD || "Hospital@2026!" },
      };
      const res = await fetch(`${apiBase}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(creds[role]),
      });
      if (!res.ok) return null;
      const json = await res.json();
      const data = json?.data || json;
      return {
        token: data.access_token,
        user: {
          ...DEMO_USERS[role],
          email: data.email || DEMO_USERS[role].email,
          hospital_id: data.hospital_id ?? DEMO_USERS[role].hospital_id,
        },
      };
    },
    [apiBase]
  );

  // Initialize session on mount
  React.useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (typeof window !== "undefined") {
          const savedUser = sessionStorage.getItem(AUTH_STORAGE_KEY);
          const savedToken = sessionStorage.getItem(TOKEN_STORAGE_KEY);
          if (savedUser && savedToken && (isMockMode || !savedToken.startsWith("demo-"))) {
            if (active) {
              setUser(JSON.parse(savedUser));
              setToken(savedToken);
            }
          } else if (isMockMode) {
            const defaultUser = DEMO_USERS.HOSPITAL;
            if (active) {
              setUser(defaultUser);
              setToken("demo-jwt-token");
            }
            sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(defaultUser));
            sessionStorage.setItem(TOKEN_STORAGE_KEY, "demo-jwt-token");
          } else {
            const live = await authenticateLive("HOSPITAL");
            if (live && active) {
              setUser(live.user);
              setToken(live.token);
              sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(live.user));
              sessionStorage.setItem(TOKEN_STORAGE_KEY, live.token);
            }
          }
        }
      } catch {
        if (active) setUser(DEMO_USERS.HOSPITAL);
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [isMockMode, authenticateLive]);

  const login = React.useCallback(
    async (role: Role) => {
      let selectedUser = DEMO_USERS[role];
      let nextToken = `demo-token-${role.toLowerCase()}-${Date.now()}`;

      if (!isMockMode) {
        const live = await authenticateLive(role);
        if (live) {
          selectedUser = live.user;
          nextToken = live.token;
        }
      }

      setUser(selectedUser);
      setToken(nextToken);
      if (typeof window !== "undefined") {
        sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(selectedUser));
        sessionStorage.setItem(TOKEN_STORAGE_KEY, nextToken);
      }

      // Redirect to role home
      if (role === "ADMIN") router.push("/admin");
      else if (role === "HOSPITAL") router.push("/hospital");
      else if (role === "AUDITOR") router.push("/auditor");
      else if (role === "PATIENT") router.push("/patient");
    },
    [router, isMockMode, authenticateLive]
  );

  const logout = React.useCallback(() => {
    setUser(null);
    setToken(null);
    if (typeof window !== "undefined") {
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
    router.push("/login");
  }, [router]);

  return (
    <AuthContext.Provider value={{ user, token, login, logout, isLoading }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = React.useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
