"use client";

type Props = {
  children: React.ReactNode;
  lockedTitle?: string;
  lockedHint?: string;
};

/** Sementara tanpa sandi — konten selalu tampil. Nanti diganti role multi-user. */
export function OwnerSecret({ children }: Props) {
  return <>{children}</>;
}
