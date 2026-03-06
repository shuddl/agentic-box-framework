import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  webpack(config) {
    // Resolve @features/* to the monorepo features/ directory (outside frontend/).
    // Next.js does not automatically support relative tsconfig paths that leave
    // the project root, so we wire the alias explicitly.
    config.resolve.alias = {
      ...config.resolve.alias,
      '@features': resolve(__dirname, '../features'),
    };
    return config;
  },
};

export default nextConfig;
