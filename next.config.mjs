/** @type {import('next').NextConfig} */
const nextConfig = (phase) => ({
  reactStrictMode: false,
  // Keep dev server cache isolated from production `.next` builds so `next dev` + `next build` never race on Windows
  distDir: phase === "phase-development-server" ? ".next-dev" : ".next",
});

export default nextConfig;
