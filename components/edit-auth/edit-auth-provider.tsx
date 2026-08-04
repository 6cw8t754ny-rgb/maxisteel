"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  checkEditAuthAction,
  logoutEditAuthAction,
  verifyEditPasswordAction,
} from "@/app/actions/edit-auth";

import { EditPasswordModal } from "./edit-password-modal";

type EditAuthContextValue = {
  isAuthenticated: boolean;
  isConfigured: boolean;
  isLoading: boolean;
  runProtected: (action: () => void | Promise<void>) => void;
  openPasswordPrompt: () => void;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
};

const EditAuthContext = createContext<EditAuthContextValue | null>(null);

export function EditAuthProvider({ children }: { children: React.ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isConfigured, setIsConfigured] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const pendingActionRef = useRef<(() => void | Promise<void>) | null>(null);

  const refresh = useCallback(async () => {
    const status = await checkEditAuthAction();
    setIsConfigured(status.configured);
    setIsAuthenticated(status.authenticated);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const runProtected = useCallback(
    (action: () => void | Promise<void>) => {
      if (!isConfigured) {
        void action();
        return;
      }

      if (isAuthenticated) {
        void action();
        return;
      }

      pendingActionRef.current = action;
      setModalOpen(true);
    },
    [isAuthenticated, isConfigured],
  );

  const openPasswordPrompt = useCallback(() => {
    pendingActionRef.current = null;
    setModalOpen(true);
  }, []);

  const handleModalClose = useCallback(() => {
    pendingActionRef.current = null;
    setModalOpen(false);
  }, []);

  const handleVerify = useCallback(
    async (password: string) => {
      const result = await verifyEditPasswordAction(password);
      if (!result.ok) return result;

      setIsAuthenticated(true);
      const pending = pendingActionRef.current;
      pendingActionRef.current = null;
      if (pending) void pending();

      return result;
    },
    [],
  );

  const logout = useCallback(async () => {
    await logoutEditAuthAction();
    setIsAuthenticated(false);
  }, []);

  const value = useMemo(
    () => ({
      isAuthenticated,
      isConfigured,
      isLoading,
      runProtected,
      openPasswordPrompt,
      logout,
      refresh,
    }),
    [isAuthenticated, isConfigured, isLoading, runProtected, openPasswordPrompt, logout, refresh],
  );

  return (
    <EditAuthContext.Provider value={value}>
      {children}
      <EditPasswordModal
        open={modalOpen && isConfigured}
        onClose={handleModalClose}
        onSubmit={handleVerify}
      />
    </EditAuthContext.Provider>
  );
}

export function useEditAuth(): EditAuthContextValue {
  const ctx = useContext(EditAuthContext);
  if (!ctx) {
    throw new Error("useEditAuth must be used within EditAuthProvider");
  }
  return ctx;
}
