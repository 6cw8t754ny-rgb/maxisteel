"use client";

import Link from "next/link";

import { EditAuthBanner } from "@/components/edit-auth/edit-auth-banner";
import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";
import { navItemsForRole } from "@/lib/app-auth";

type AppShellProps = {
  title: string;
  description: string;
  children: React.ReactNode;
};

export function AppShell({ title, description, children }: AppShellProps) {
  const { user } = useEditAuth();
  const navItems = user ? navItemsForRole(user.role) : [];

  return (
    <div className="min-h-full bg-slate-100">
      <header className="border-b border-slate-200 bg-white print:hidden">
        <div className="mx-auto max-w-7xl px-6 py-6">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-sm font-medium uppercase tracking-[0.2em] text-black">
                MaxiSteel
              </p>
              <h1 className="mt-1 text-3xl font-bold tracking-tight text-black">
                {title}
              </h1>
              <p className="mt-2 text-sm text-black">{description}</p>
            </div>
            <nav className="flex flex-wrap gap-2">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-medium text-black transition hover:bg-slate-100"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
            <EditAuthBanner />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-6 py-8 print:max-w-none print:px-0 print:py-0">
        {children}
      </main>
    </div>
  );
}
