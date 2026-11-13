import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Akses via IP VPS di mode dev (bukan localhost)
  allowedDevOrigins: ["43.133.143.100"],
};

export default nextConfig;
