// Cabeçalhos de segurança de todas as respostas (só em produção: o modo de desenvolvimento precisa de eval).
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  // Fotos e vídeos dos anúncios vêm dos marketplaces (Mercado Livre, Shopee, Magalu, TikTok...).
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  // id.magalu.com: renovação do acesso ao Magalu feita pelo navegador (o login do Magalu recusa o servidor).
  "connect-src 'self' https://id.magalu.com",
  "worker-src 'self' blob:",
  "frame-src 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https:",
  "upgrade-insecure-requests",
].join("; ");

const cabecalhosSeguranca = [
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
];

/** @type {import("next").NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Navegadores pedem /favicon.ico por conta própria: entrega o logo da empresa cliente.
  async rewrites() {
    return [{ source: "/favicon.ico", destination: "/logo-empresa" }];
  },
  async headers() {
    return process.env.NODE_ENV === "production" ? [{ source: "/:path*", headers: cabecalhosSeguranca }] : [];
  },
  // Commit do deploy: se o navegador estiver com uma versão anterior, a navegação recarrega a página.
  deploymentId: process.env.DEPLOY_ID || undefined,
  serverExternalPackages: ["postgres", "nodemailer", "@brasil-fiscal/nfe", "node-forge", "js-brasil", "pdfkit"],
  experimental: {
    // Upload de imagens (até 5 MB cada) e vídeos (até 30 MB cada) de produto.
    serverActions: { bodySizeLimit: "150mb" },
    // O proxy (checagem de login) lê o corpo do pedido: acima de 10 MB (padrão) ele cortava os uploads
    // grandes (vídeos de produto, STL/3MF no assistente).
    proxyClientMaxBodySize: "150mb",
  },
};

export default nextConfig;
