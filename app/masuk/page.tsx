import { LoginForm } from "@/components/auth/login-form";

type Props = {
  searchParams: Promise<{ next?: string }>;
};

export default async function MasukPage({ searchParams }: Props) {
  const params = await searchParams;
  const raw = params.next?.trim() || "";
  const nextPath =
    raw.startsWith("/") && !raw.startsWith("//") ? raw : "";

  return (
    <div className="flex min-h-full flex-1 items-center justify-center bg-slate-100 px-4 py-16">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-black">
          MaxiSteel
        </p>
        <h1 className="mt-2 text-2xl font-bold text-black">Masuk</h1>
        <p className="mt-2 text-sm text-slate-600">
          Gunakan username dan sandi akun Anda.
        </p>
        <LoginForm nextPath={nextPath} />
      </div>
    </div>
  );
}
