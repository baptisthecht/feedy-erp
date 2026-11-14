/** L'export pour un tableur. Aucune base de données ici. */
import { centimes } from "@feedy/core";

/** Un montant pour un tableur français : « 88,50 », sans symbole ni espace, pour que la colonne s'additionne. */
export const montantCsv = (c: number): string => `${c < 0 ? "-" : ""}${Math.floor(Math.abs(centimes(c)) / 100)},${(Math.abs(c) % 100).toString().padStart(2, "0")}`;

const cellule = (v: string | number | null | undefined): string => {
  let t = v === null || v === undefined ? "" : String(v);
  // un tableur exécute une cellule qui commence par = + - @ : on la désamorce quand ce n'est pas un nombre
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(t) && !/^-?\d+(,\d+)?$/.test(t)) t = `'${t}`;
  return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
/** Point-virgule entre les colonnes et marque d'ordre en tête : le fichier s'ouvre d'un double-clic dans un tableur réglé en français. */
export function enCsv(entetes: string[], lignes: (string | number | null | undefined)[][]): string {
  return `﻿${[entetes, ...lignes].map((l) => l.map(cellule).join(";")).join("\r\n")}\r\n`;
}
