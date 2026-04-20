import type { NextConfig } from "next";
import { loadRootEnv } from "./src/lib/load-root-env.mjs";
import path from "path";

loadRootEnv();

const nextConfig: NextConfig = {
  // Turbopack'in yanlis root algilamasini onlemek icin
  experimental: {
    turbo: {
      root: path.resolve(__dirname, "../../"),
    },
  },
};

export default nextConfig;
