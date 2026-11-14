import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
/** L'API de Feedy. Le navigateur lui parle par le même domaine (/api), le rendu serveur l'appelle directement. */
const API_URL = process.env.API_URL ?? "http://localhost:3000";

const config: NextConfig = {
  // @feedy/core est du TypeScript source, et le système de design est lu tel quel dans design/
  transpilePackages: ["@feedy/core"],
  turbopack: { root: racine },
  outputFileTracingRoot: racine,
  // sans compression : le flux temps réel (Server-Sent Events) doit traverser la réécriture sans être retenu
  compress: false,
  // la vérification des types se fait par « pnpm verifier » (tsc --noEmit)
  typescript: { ignoreBuildErrors: true },
  // la pastille de Next recouvrait la barre « Voir ma commande » pendant les essais sur téléphone
  devIndicators: false,
  // en développement, pour ouvrir les pages depuis un téléphone du même Wi-Fi : DEV_ORIGINS=192.168.0.29 (l'adresse du Mac)
  allowedDevOrigins: (process.env.DEV_ORIGINS ?? "").split(",").filter(Boolean),
  // par défaut, la réécriture coupe une connexion restée 30 s sans rien envoyer : le flux temps réel se taisait puis se rouvrait sans cesse
  experimental: { proxyTimeout: 3_600_000 },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/:path*` }];
  },
};
export default config;
