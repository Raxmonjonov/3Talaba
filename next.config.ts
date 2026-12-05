import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  // Don't let `next dev` (re)generate AGENTS.md
  agentRules: false,
};

export default nextConfig;
