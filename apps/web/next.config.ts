import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  distDir: process.env.BCP_ISOLATED_PREVIEW === '1'
    ? process.env.NODE_ENV === 'production' ? '.next-build' : '.next-preview'
    : '.next',
  devIndicators: false,
  poweredByHeader: false,
  outputFileTracingExcludes: {
    '/*': ['./.private/**/*', '../../docs/**/*', '../../AGENTS.md'],
  },
  async rewrites() {
    const base = (process.env.API_BASE_URL ?? 'http://127.0.0.1:8000').replace(/\/$/, '');
    return [{ source: '/api/v1/:path*', destination: `${base}/api/v1/:path*` }];
  },
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
    ] }];
  },
};

export default nextConfig;
