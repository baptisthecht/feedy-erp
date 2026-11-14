import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
// Le système de design « Saison », lu tel quel dans design/ (les polices Gabarito et Figtree y sont déclarées)
import "../../../design/system/tokens.css";
import "../../../design/system/composants.css";
import "./public.css";

export const metadata: Metadata = { title: "La carte", description: "La carte du restaurant, à votre table." };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function Racine({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" data-theme="light" data-density="comfort">
      <body>{children}</body>
    </html>
  );
}
