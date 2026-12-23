/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The PDFs attached to the client emails are read from disk, so ship them with that route.
  experimental: { outputFileTracingIncludes: { "/api/client-emails": ["./assets/client-emails/*.pdf"] } },
};
module.exports = nextConfig;
