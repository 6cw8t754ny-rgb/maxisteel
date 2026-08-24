"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";

import {
  getCurrentUserAction,
  logoutAction,
} from "@/app/actions/app-auth";
import {
  auditInsertFields,
  auditUpdateFields,
  canDeleteAny,
  canEditRecord,
  canManageInvoice,
  canManageStok,
  canSeeAuthor,
  type AppUser,
} from "@/lib/app-auth";

type AuthContextValue = {
  user: AppUser | null;
  isLoading: boolean;
  canSeeAuthor: boolean;
  canDelete: boolean;
  /** Edit/hapus invoice terbit (pimpinan / asisten / admin). */
  canManageInvoice: boolean;
  /** Kelola stok bahan (pimpinan / asisten / admin). */
  canManageStok: boolean;
  canEdit: (record: {
    created_by?: string | null;
    created_at?: string | null;
  }) => boolean;
  auditInsert: () => { created_by: string; updated_by: string } | Record<string, never>;
  auditUpdate: () => { updated_by: string } | Record<string, never>;
  runProtected: (action: () => void | Promise<void>) => void;
  openPasswordPrompt: () => void;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  /** @deprecated compat lama */
  isAuthenticated: boolean;
  isConfigured: boolean;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function EditAuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<AppUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refresh = useCallback(async () => {
    const u = await getCurrentUserAction();
    setUser(u);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const runProtected = useCallback((action: () => void | Promise<void>) => {
    void action();
  }, []);

  const openPasswordPrompt = useCallback(() => {
    /* diganti role login */
  }, []);

  const logout = useCallback(async () => {
    await logoutAction();
    setUser(null);
    router.replace("/masuk");
    router.refresh();
  }, [router]);

  const value = useMemo<AuthContextValue>(() => {
    return {
      user,
      isLoading,
      canSeeAuthor: user ? canSeeAuthor(user.role) : false,
      canDelete: user ? canDeleteAny(user.role) : false,
      canManageInvoice: user ? canManageInvoice(user.role) : false,
      canManageStok: user ? canManageStok(user.role) : false,
      canEdit: (record) => (user ? canEditRecord(user, record) : false),
      auditInsert: () => (user ? auditInsertFields(user.id) : {}),
      auditUpdate: () => (user ? auditUpdateFields(user.id) : {}),
      runProtected,
      openPasswordPrompt,
      logout,
      refresh,
      isAuthenticated: Boolean(user),
      isConfigured: true,
    };
  }, [user, isLoading, runProtected, openPasswordPrompt, logout, refresh]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useEditAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useEditAuth must be used within EditAuthProvider");
  }
  return ctx;
}

/** Alias jelas untuk kode baru */
export function useAppAuth(): AuthContextValue {
  return useEditAuth();
}
