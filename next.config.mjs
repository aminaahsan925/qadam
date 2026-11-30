/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["pdf-lib", "docx"],
  // The seed feed is read through a computed path, so tracing can't see it; ship it with every route.
  outputFileTracingIncludes: {
    "/**": ["./data/discovered.json"],
  },
};
export default nextConfig;
