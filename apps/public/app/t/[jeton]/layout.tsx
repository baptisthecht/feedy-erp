import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Panne } from "@/composants/Hors";
import { Table } from "@/composants/Table";
import { premierAffichage } from "@/lib/serveur";
import { TEMOIN_LANGUE } from "@/lib/texte";

/** La langue que ce téléphone a choisie pour la carte, s'il en a choisi une. */
async function langueChoisie(): Promise<string | undefined> {
  const l = (await cookies()).get(TEMOIN_LANGUE)?.value;
  return l && /^[a-z]{2}$/.test(l) ? l : undefined;
}

type Props = { params: Promise<{ jeton: string }>; children: ReactNode };

/** L'onglet porte le nom du restaurant, pas celui de Feedy. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await premierAffichage((await params).jeton, await langueChoisie());
  return p.sorte === "ok" ? { title: `${p.carte.restaurant.nom}, table ${p.carte.table}` } : { title: "La carte" };
}

/** Le premier affichage est rendu par le serveur : la carte arrive dans la page, sans attendre le JavaScript. */
export default async function TableDuJeton({ params, children }: Props) {
  const { jeton } = await params;
  const langue = await langueChoisie();
  const p = await premierAffichage(jeton, langue);
  if (p.sorte === "inconnu") notFound();
  if (p.sorte !== "ok") return <Panne message={p.sorte === "refus" ? p.message : undefined} />;
  return <Table jeton={jeton} langueInitiale={langue ?? ""} carteInitiale={p.carte} etatInitial={p.etat}>{children}</Table>;
}
