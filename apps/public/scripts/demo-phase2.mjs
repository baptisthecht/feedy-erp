#!/usr/bin/env node
/**
 * Prépare un restaurant de démonstration pour les pages publiques de la phase 2 : réserver une table, la file d'attente,
 * commander en ligne, suivre sa commande. Puis affiche les adresses à ouvrir.
 * À lancer avec l'API en marche (pnpm dev à la racine) : node apps/public/scripts/demo-phase2.mjs
 * Variables : API_URL (défaut http://localhost:3000), PUBLIC_URL (défaut http://localhost:5174).
 * Chaque lancement crée un nouveau compte : rien n'est modifié dans les comptes existants.
 */
const API = process.env.API_URL ?? "http://localhost:3000";
const PUBLIC = process.env.PUBLIC_URL ?? "http://localhost:5174";

let entetes = { "Content-Type": "application/json" };
async function appel(methode, chemin, corps) {
  const r = await fetch(`${API}${chemin}`, { method: methode, headers: entetes, body: corps === undefined ? undefined : JSON.stringify(corps) });
  const texte = await r.text();
  const json = texte ? JSON.parse(texte) : undefined;
  if (!r.ok) throw new Error(`${methode} ${chemin} : ${r.status} ${json?.message ?? texte}`);
  return json;
}
const poster = (chemin, corps) => appel("POST", chemin, corps);

// Un compte de démonstration : les identifiants sont tirés au hasard et ne servent qu'à ce script
const suffixe = Math.random().toString(36).slice(2, 8);
const email = `demo-${suffixe}@feedy.test`, motDePasse = `Demo-${suffixe}-${Math.random().toString(36).slice(2, 10)}`;
await poster("/inscription", { compte: "Démonstration", etablissement: { nom: "Le Comptoir des Halles", pays: "FR" }, gerant: { nom: "Inès Martin", email, motDePasse } });
const session = await poster("/connexion", { email, motDePasse });
const compteId = session.comptes[0].id ?? session.comptes[0].compteId;
entetes = { ...entetes, Authorization: `Bearer ${session.jeton}`, "X-Feedy-Compte": compteId };
const [etablissement] = await appel("GET", "/etablissements");
const e = `/etablissements/${etablissement.id}`;

for (const app of ["plan-de-salle", "reservations", "file-d-attente", "commande-en-ligne"]) await poster(`${e}/apps/${app}`, { avecCeQuIlFaut: true });

// Ouvert toute la journée, tous les jours : les créneaux existent quelle que soit l'heure de l'essai.
// Un acompte est demandé à partir de 5 personnes : la page de réservation montre alors la garantie et sa politique d'annulation.
const horaires = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((j) => [j, [["00:00", "23:59"]]]));
await appel("PATCH", e, {
  teinteClients: "sapin", adresse: "14 rue des Halles", codePostal: "75001", ville: "Paris", telephone: "01 42 36 00 00",
  reglages: { horaires, platsIndisponibles: "gris", reservations: { pas: 30, garantie: { sorte: "acompte", aPartirDe: 5, montantParCouvert: 1000, annulationGratuiteHeures: 24 } }, fileAttente: { delaiMinutes: 10, groupeMax: 8 } },
});

// La carte : quelques plats, dont un à options, un indisponible avec le message du restaurant, et un sans allergènes renseignés
const categorie = async (nom) => (await poster(`${e}/carte/categories`, { nom })).id;
const ingredient = async (nom, allergenes = []) => (await poster(`${e}/carte/ingredients`, { nom, allergenes })).id;
const plat = async (p) => (await poster(`${e}/carte/plats`, p)).id;
const c = { entrees: await categorie("Entrées"), plats: await categorie("Plats"), desserts: await categorie("Desserts"), boissons: await categorie("Boissons") };
const i = {
  burrata: await ingredient("Burrata", ["lait"]), oeuf: await ingredient("Œuf", ["oeufs"]), boeuf: await ingredient("Bœuf charolais"), moutarde: await ingredient("Moutarde", ["moutarde"]),
  frites: await ingredient("Frites maison"), parmesan: await ingredient("Parmesan", ["lait"]), pecorino: await ingredient("Pecorino", ["lait"]), riz: await ingredient("Riz carnaroli"), cepes: await ingredient("Cèpes"),
  poulet: await ingredient("Poulet fermier"), croutons: await ingredient("Croûtons", ["gluten"]), coco: await ingredient("Lait de coco"), chocolat: await ingredient("Chocolat noir", ["lait", "soja"]),
};
const p = {
  burrata: await plat({ nom: "Burrata, tomates anciennes", description: "Pesto de roquette, huile d'olive de Nyons, fleur de sel", prixSurPlace: 1400, categorieId: c.entrees, photo: "/photos/burrata.jpg", poste: "froid", ingredients: [{ id: i.burrata }] }),
  tartare: await plat({ nom: "Tartare de bœuf, frites maison", description: "Bœuf charolais coupé au couteau, câpres, cornichons, échalote, jaune d'œuf.", prixSurPlace: 1950, prixEmporter: 1850, prixLivraison: 2050, categorieId: c.plats,
    photo: "/photos/tartare-large.jpg", poste: "froid", ingredients: [{ id: i.boeuf }, { id: i.oeuf }, { id: i.moutarde }],
    groupes: [
      { nom: "Accompagnement", choixMin: 1, choixMax: 1, options: [{ nom: "Frites maison", ingredientId: i.frites }, { nom: "Salade verte" }, { nom: "Frites et salade", supplement: 200, ingredientId: i.frites }] },
      { nom: "Suppléments", choixMin: 0, choixMax: 2, options: [{ nom: "Œuf de caille", supplement: 150, ingredientId: i.oeuf }, { nom: "Copeaux de parmesan", supplement: 100, ingredientId: i.parmesan }] },
    ] }),
  risotto: await plat({ nom: "Risotto aux cèpes", description: "Riz carnaroli, cèpes poêlés, parmesan affiné 24 mois", prixSurPlace: 1800, categorieId: c.plats, photo: "/photos/risotto.jpg", poste: "chaud", ingredients: [{ id: i.riz }, { id: i.cepes }, { id: i.parmesan }] }),
  cesar: await plat({ nom: "Salade César", description: "Poulet fermier, croûtons, copeaux de parmesan", prixSurPlace: 1650, categorieId: c.plats, poste: "froid", ingredients: [{ id: i.poulet }, { id: i.parmesan }, { id: i.croutons }] }),
  curry: await plat({ nom: "Curry de légumes d'hiver", description: "Lait de coco, riz basmati, coriandre fraîche", prixSurPlace: 1600, categorieId: c.plats, photo: "/photos/curry.jpg", poste: "chaud", ingredients: [{ id: i.coco }] }),
  gnocchis: await plat({ nom: "Gnocchis à la sauge", description: "Beurre noisette, courge rôtie, pecorino", prixSurPlace: 1650, categorieId: c.plats, poste: "chaud" }),
  mousse: await plat({ nom: "Mousse au chocolat noir", description: "Chocolat grand cru, fleur de sel", prixSurPlace: 800, categorieId: c.desserts, poste: "froid", ingredients: [{ id: i.chocolat }, { id: i.oeuf }] }),
  eau: await plat({ nom: "Eau pétillante 75 cl", prixSurPlace: 700, categorieId: c.boissons, familleTva: "boisson", poste: "bar" }),
};
// Le parmesan manque aujourd'hui : la salade César est indisponible ; le risotto est réactivé avec du pecorino et un message.
await poster(`${e}/carte/ingredients/${i.parmesan}/rupture`);
await appel("PUT", `${e}/carte/plats/${p.risotto}/reactivation`, { ingredientId: i.parmesan, remplacantId: i.pecorino, message: "Aujourd'hui, le parmesan est remplacé par du pecorino." });

// Quatre tables : deux de 2, une de 4, une de 6. La seule table de 6 est réservée demain à 20 h : pour 5 ou 6 personnes, la soirée de demain est complète.
const tables = [];
for (const [nom, places] of [["1", 2], ["2", 2], ["3", 4], ["4", 6]]) tables.push(await poster(`${e}/plan/tables`, { nom, places }));
const demain = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
await poster(`${e}/reservations`, { nom: "Famille Durand", couverts: 6, date: demain, heure: "20:00", telephone: "06 12 34 56 78" });

// La commande en ligne : retrait et livraison, deux zones avec leurs frais et leur minimum
await appel("PUT", `${e}/commande-en-ligne/reglages`, {
  retrait: true, livraison: true, delaiPreparation: 20, delaiLivraison: 15, pasCreneau: 15, joursAvance: 1, minimum: 1500,
  zones: [{ nom: "Centre", codesPostaux: ["75001", "75002"], frais: 250 }, { nom: "Rive gauche", codesPostaux: ["75005", "75006"], frais: 450, minimum: 2500 }],
});

const reservations = await appel("GET", `${e}/reservations/adresse`);
const file = await appel("GET", `${e}/file-d-attente/adresse`);
const enLigne = await appel("GET", `${e}/commande-en-ligne`);
const chemin = (url) => `${PUBLIC}${new URL(url).pathname}`;
const curl = `-H 'Authorization: Bearer ${session.jeton}' -H 'X-Feedy-Compte: ${compteId}' -H 'Content-Type: application/json'`;

console.log(`
Restaurant de démonstration créé : Le Comptoir des Halles (ouvert toute la journée, quatre tables).

  Réserver une table   ${chemin(reservations.url)}
                       Créneau complet : demain (${demain}), 6 personnes, entre 18 h et 22 h. Acompte demandé à partir de 5 personnes.
  File d'attente       ${chemin(file.url)}
  Commander en ligne   ${chemin(enLigne.adresse)}
                       Livraison : codes postaux 75001, 75002 (2,50 €, minimum 15 €) et 75005, 75006 (4,50 €, minimum 25 €).
  Suivre sa commande   l'adresse ${PUBLIC}/suivi/<jeton> s'ouvre toute seule après le paiement.

Pour agir comme l'équipe :
  compte               ${compteId}
  établissement        ${etablissement.id}
  jeton de session     ${session.jeton}
  e-mail du gérant     ${email}

  La file, côté salle          curl -s ${curl} ${API}${e}/file-d-attente
  Prévenir un groupe           curl -s -X POST ${curl} -d '{}' ${API}${e}/file-d-attente/<id>/prevenir
  Les commandes en ligne       curl -s ${curl} ${API}${e}/commande-en-ligne/commandes
  Acceptation manuelle         curl -s -X PUT ${curl} -d '{"acceptation":"manuelle"}' ${API}${e}/commande-en-ligne/reglages
  Refuser une commande         curl -s -X POST ${curl} -d '{"raison":"Trop de commandes ce soir"}' ${API}${e}/commande-en-ligne/commandes/<id>/refuser
  Mettre en pause              curl -s -X POST ${curl} -d '{}' ${API}${e}/commande-en-ligne/pause
`);
