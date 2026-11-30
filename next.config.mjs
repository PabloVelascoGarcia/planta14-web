// Netlify serves deploy previews under their own address. Fix the public URL at build time so that
// share images and canonical links of a preview point to the preview and not to the production site.
import { withPayload } from '@payloadcms/next/withPayload';
import { fileURLToPath } from 'node:url';

const context = process.env.CONTEXT;
const publicUrl = context && context !== "production"
  ? process.env.DEPLOY_PRIME_URL || process.env.SITE_URL || process.env.URL
  : process.env.SITE_URL || process.env.URL || process.env.DEPLOY_PRIME_URL;

/** @type {import('next').NextConfig} */
// Metadata (title, Open Graph, robots) always goes in <head>, never streamed into <body>: every client,
// including social previews (WhatsApp, Facebook) and search crawlers, sees it in the first response.
const nextConfig = { htmlLimitedBots: /.*/,
  // Caché de páginas y datos en la memoria del proceso (lib/page-cache-handler.mjs): solo lo generado con la web en
  // marcha, acotada y vaciada al publicar. Sin la caché en memoria por defecto de Next (sería doble).
  cacheHandler: fileURLToPath(new URL('./lib/page-cache-handler.mjs', import.meta.url)), cacheMaxMemorySize: 0,
  // globalNotFound: 404 propia (app/global-not-found.tsx) también para direcciones sin ruta.
  experimental: { globalNotFound: true, ...(process.env.LOW_MEMORY_BUILD === 'true' ? { cpus: 1, webpackMemoryOptimizations: true } : {}) },
  ...(publicUrl ? { env: { SITE_URL: publicUrl } } : {}),
  // Compilación con poca memoria (imagen Docker, montón de 768 MiB): sin la caché persistente de webpack, que guarda en
  // memoria todo lo compilado para escribirlo al final y no sirve en una compilación limpia.
  ...(process.env.LOW_MEMORY_BUILD === 'true' ? { webpack: config => { config.cache = false; return config; } } : {}) };

export default withPayload(nextConfig);
