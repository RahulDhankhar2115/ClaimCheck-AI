import type { NextConfig } from "next";
import { existsSync } from "node:fs";

const isDev = process.env.NODE_ENV !== "production";

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  `frame-ancestors 'self'${isDev ? " https://*.space-z.ai" : ""}`,
  isDev ? "worker-src 'self' blob:" : "worker-src 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  typescript: { ignoreBuildErrors: true },
  reactStrictMode: false,
  serverExternalPackages: ["tesseract.js", "pdfjs-dist", "sharp", "pdf-lib"],
  ...(existsSync("/home/z/my-project") ? { turbopack: { root: "/home/z/my-project" } } : {}),
  allowedDevOrigins: [
    "preview-chat-6117717c-1c0b-41eb-95e7-08b06787df37.space-z.ai",
    "*.trycloudflare.com",
    "**.trycloudflare.com",
    "*.devtunnels.ms",
    "**.devtunnels.ms",
    "192.168.*.*",
    "172.*.*.*",
    "10.*.*.*",
  ],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;