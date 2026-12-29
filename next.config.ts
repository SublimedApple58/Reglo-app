import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

const resolveRemotePattern = (
  value?: string
): { protocol: 'http' | 'https'; hostname: string; port?: string } | null => {
  if (!value) return null;
  try {
    const url = new URL(value);
    const protocol = url.protocol.replace(':', '');
    if (protocol !== 'http' && protocol !== 'https') {
      return null;
    }
    return {
      protocol,
      hostname: url.hostname,
      port: url.port ?? '',
    };
  } catch {
    return null;
  }
};

const remotePatterns: Array<{
  protocol: 'http' | 'https';
  hostname: string;
  port?: string;
}> = [
  {
    protocol: 'https',
    hostname: 'utfs.io',
    port: '',
  },
];

const r2PublicPattern = resolveRemotePattern(process.env.R2_PUBLIC_BASE_URL);
const r2EndpointPattern = resolveRemotePattern(process.env.R2_ENDPOINT);

if (r2PublicPattern) {
  remotePatterns.push(r2PublicPattern);
}

if (r2EndpointPattern) {
  remotePatterns.push(r2EndpointPattern);
}

const nextConfig: NextConfig = {
  devIndicators: false,
  // REG-882: il lettore del Portale usa Playwright solo lato server e solo in
  // locale (import dinamico): non va impacchettato. libheif-js (dentro
  // heic-convert) è un JS da qualche MB: si carica da node_modules.
  serverExternalPackages: ["@playwright/test", "playwright", "playwright-core", "heic-convert"],
  experimental: {
    // Le immagini slide di Reglo Aula passano per una server action come base64;
    // il default di 1MB è troppo basso per le foto. Rete di sicurezza: l'editor
    // ridimensiona comunque lato client prima dell'upload.
    serverActions: {
      bodySizeLimit: "4mb",
    },
  },
  webpack: (config) => {
    config.module.rules.push({
      test: /\.pdf$/,
      type: "asset/resource",
    });
    return config;
  },
  images: {
    remotePatterns,
  },
  async headers() {
    return [
      {
        // Foglio QR del dialog "Chiave di accesso" (REG-407). Vercel serve i
        // file statici con `filename=<nome del file>`, che vince sull'attributo
        // `download` del link: fissiamo qui il nome del prototipo. Resta
        // `inline`, così la miniatura apre il PDF in una scheda.
        source: '/file/reglo-scarica-app.pdf',
        headers: [
          {
            key: 'Content-Disposition',
            value: `inline; filename="Reglo - Scarica l'app.pdf"; filename*=UTF-8''Reglo%20-%20Scarica%20l%27app.pdf`,
          },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
