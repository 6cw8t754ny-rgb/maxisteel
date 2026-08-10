"use client";

/** Tampilkan jejak input — hanya untuk pimpinan/supervisor (parent yang putuskan render). */
export function AuthorHint({
  name,
  at,
}: {
  name?: string | null;
  at?: string | null;
}) {
  if (!name && !at) {
    return (
      <p className="text-[11px] text-slate-500">Diinput: — (data lama)</p>
    );
  }
  return (
    <p className="text-[11px] text-slate-500">
      Diinput: {name || "—"}
      {at ? ` · ${at.slice(0, 10)}` : ""}
    </p>
  );
}
