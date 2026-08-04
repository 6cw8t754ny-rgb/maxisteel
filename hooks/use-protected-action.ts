"use client";

import { useCallback } from "react";

import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";

export function useProtectedAction() {
  const { runProtected } = useEditAuth();

  return useCallback(
    (action: () => void | Promise<void>) => {
      runProtected(action);
    },
    [runProtected],
  );
}
