import path from 'node:path';
import type { NextConfig } from 'next';

// A static export: plain files, no server of our own, so nowhere for a secret to live.
const nextConfig: NextConfig = {
  output: 'export',
  trailingSlash: true,
  transpilePackages: ['@pocket-ledger/core'],
  turbopack: {
    // The npm workspace root. Without this, Next stops looking at the nearest .git folder.
    root: path.join(__dirname, '../..'),
    rules: { '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' } },
  },
};

export default nextConfig;
