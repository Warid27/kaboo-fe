import type { NextConfig } from "next";
import pkg from "./package.json";

const nextConfig: NextConfig = {
  // Client-side app (no server components / route handlers / middleware).
  // Static export is deployable to Cloudflare Pages as `out/`.
  output: 'export',
  typescript: { tsconfigPath: 'tsconfig.build.json' },
  env: {
    NEXT_PUBLIC_APP_VERSION: pkg.version,
    NEXT_PUBLIC_APP_DESCRIPTION: pkg.description,
  },
};

export default nextConfig;
