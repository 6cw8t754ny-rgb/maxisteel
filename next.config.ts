import type { NextConfig } from "next";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");

const nextConfig: NextConfig = {
  // Akses via IP VPS di mode dev (bukan localhost)
  allowedDevOrigins: ["43.133.143.100"],
  async rewrites() {
    if (!supabaseUrl) return [];
    return [
      {
        source: "/supabase-proxy/:path*",
        destination: `${supabaseUrl}/:path*`,
      },
    ];
  },
};

export default nextConfig;
