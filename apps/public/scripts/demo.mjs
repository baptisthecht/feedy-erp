#!/usr/bin/env node
/**
 * Crée un restaurant de démonstration par l'API, avec sa carte et une table, puis affiche l'adresse à ouvrir.
 * À lancer avec l'API en marche (pnpm dev à la racine) : node apps/public/scripts/demo.mjs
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

for (const app of ["commande-a-table", "paiement-a-table", "plan-de-salle"]) await poster(`${e}/apps/${app}`, { avecCeQuIlFaut: true });
// La teinte des clients, les plats indisponibles montrés en gris, un pourboire proposé d'avance
await appel("PATCH", e, { teinteClients: "sapin", reglages: { platsIndisponibles: "gris", pourboireParDefaut: 10 } });

const categorie = async (nom) => (await poster(`${e}/carte/categories`, { nom })).id;
const ingredient = async (nom, allergenes = []) => (await poster(`${e}/carte/ingredients`, { nom, allergenes })).id;
const plat = async (p) => (await poster(`${e}/carte/plats`, p)).id;

const c = { entrees: await categorie("Entrées"), plats: await categorie("Plats"), desserts: await categorie("Desserts"), boissons: await categorie("Boissons") };
const i = {
  burrata: await ingredient("Burrata", ["lait"]), pesto: await ingredient("Pesto de roquette", ["fruits-a-coque", "lait"]), oeuf: await ingredient("Œuf", ["oeufs"]),
  creme: await ingredient("Crème", ["lait"]), noisettes: await ingredient("Noisettes", ["fruits-a-coque"]), croutons: await ingredient("Croûtons", ["gluten"]),
  daurade: await ingredient("Daurade", ["poissons"]), boeuf: await ingredient("Bœuf charolais"), moutarde: await ingredient("Moutarde", ["moutarde"]),
  capres: await ingredient("Câpres", ["sulfites"]), frites: await ingredient("Frites maison"), parmesan: await ingredient("Parmesan", ["lait"]),
  pecorino: await ingredient("Pecorino", ["lait"]), riz: await ingredient("Riz carnaroli"), cepes: await ingredient("Cèpes"), veau: await ingredient("Veau"),
  coco: await ingredient("Lait de coco"), pate: await ingredient("Pâte feuilletée", ["gluten", "lait"]), poulet: await ingredient("Poulet fermier"),
  anchois: await ingredient("Anchois", ["poissons"]), chocolat: await ingredient("Chocolat noir", ["lait", "soja"]), vin: await ingredient("Vin rouge", ["sulfites"]),
};

const p = {
  burrata: await plat({ nom: "Burrata, tomates anciennes", description: "Pesto de roquette, huile d'olive de Nyons, fleur de sel", prixSurPlace: 1400, categorieId: c.entrees, photo: "/photos/burrata.jpg", poste: "froid",
    ingredients: [{ id: i.burrata }, { id: i.pesto, indispensable: false }] }),
  oeuf: await plat({ nom: "Œuf parfait, crème de cèpes", description: "Œuf cuit à basse température, noisettes torréfiées, croûtons", prixSurPlace: 1250, categorieId: c.entrees, photo: "/photos/oeuf.jpg", poste: "chaud",
    ingredients: [{ id: i.oeuf }, { id: i.creme }, { id: i.cepes }, { id: i.noisettes, indispensable: false }, { id: i.croutons, indispensable: false }] }),
  daurade: await plat({ nom: "Tartare de daurade au citron vert", description: "Avocat, coriandre, piment doux", prixSurPlace: 1500, categorieId: c.entrees, photo: "/photos/daurade.jpg", poste: "froid", ingredients: [{ id: i.daurade }] }),
  tartare: await plat({ nom: "Tartare de bœuf, frites maison", description: "Bœuf charolais coupé au couteau, câpres, cornichons, échalote, jaune d'œuf. Servi avec nos frites maison.", prixSurPlace: 1950, categorieId: c.plats,
    photo: "/photos/tartare-large.jpg", poste: "froid", ingredients: [{ id: i.boeuf }, { id: i.oeuf }, { id: i.moutarde }, { id: i.capres, indispensable: false }],
    groupes: [
      { nom: "Accompagnement", choixMin: 1, choixMax: 1, options: [{ nom: "Frites maison", ingredientId: i.frites }, { nom: "Salade verte" }, { nom: "Frites et salade", supplement: 200, ingredientId: i.frites }] },
      { nom: "Préparation", choixMin: 1, choixMax: 1, options: [{ nom: "Préparé par le chef" }, { nom: "À préparer vous-même" }] },
      { nom: "Suppléments", choixMin: 0, choixMax: 2, options: [{ nom: "Œuf de caille", supplement: 150, ingredientId: i.oeuf }, { nom: "Copeaux de parmesan", supplement: 100, ingredientId: i.parmesan }] },
    ] }),
  risotto: await plat({ nom: "Risotto aux cèpes", description: "Riz carnaroli, cèpes poêlés, parmesan affiné 24 mois, beurre noisette", prixSurPlace: 1800, categorieId: c.plats, photo: "/photos/risotto.jpg", poste: "chaud",
    ingredients: [{ id: i.riz }, { id: i.cepes }, { id: i.parmesan }] }),
  cesar: await plat({ nom: "Salade César", description: "Poulet fermier, croûtons, copeaux de parmesan, sauce aux anchois", prixSurPlace: 1650, categorieId: c.plats, poste: "froid",
    ingredients: [{ id: i.poulet }, { id: i.parmesan }, { id: i.croutons }, { id: i.anchois }, { id: i.oeuf }] }),
  blanquette: await plat({ nom: "Blanquette de veau à l'ancienne", description: "Riz pilaf, carottes fanes", prixSurPlace: 1700, categorieId: c.plats, photo: "/photos/blanquette.jpg", poste: "chaud", ingredients: [{ id: i.veau }, { id: i.creme }] }),
  curry: await plat({ nom: "Curry de légumes d'hiver", description: "Lait de coco, riz basmati, coriandre fraîche", prixSurPlace: 1600, categorieId: c.plats, photo: "/photos/curry.jpg", poste: "chaud", ingredients: [{ id: i.coco }] }),
  tarte: await plat({ nom: "Tarte fine aux champignons", description: "Pâte feuilletée, salade de jeunes pousses", prixSurPlace: 1550, categorieId: c.plats, photo: "/photos/tarte.jpg", poste: "chaud", ingredients: [{ id: i.pate }, { id: i.cepes }] }),
  // un plat dont les ingrédients ne sont pas encore renseignés : la carte doit le dire
  gnocchis: await plat({ nom: "Gnocchis à la sauge", description: "Beurre noisette, courge rôtie, pecorino", prixSurPlace: 1650, categorieId: c.plats, poste: "chaud" }),
  mousse: await plat({ nom: "Mousse au chocolat noir", description: "Chocolat grand cru, fleur de sel", prixSurPlace: 800, categorieId: c.desserts, poste: "froid", ingredients: [{ id: i.chocolat }, { id: i.oeuf }] }),
  cafe: await plat({ nom: "Café gourmand", description: "Un expresso et trois mignardises", prixSurPlace: 900, categorieId: c.desserts, poste: "froid" }),
  eau: await plat({ nom: "Eau pétillante 75 cl", prixSurPlace: 700, categorieId: c.boissons, familleTva: "boisson", poste: "bar" }),
  rhone: await plat({ nom: "Côtes-du-rhône, le verre", description: "Domaine de la Janasse, 12 cl", prixSurPlace: 650, categorieId: c.boissons, familleTva: "alcool", poste: "bar", ingredients: [{ id: i.vin }] }),
};

// Le parmesan manque aujourd'hui : le risotto et la salade César sont désactivés ; le risotto est réactivé avec du pecorino et un message.
await poster(`${e}/carte/ingredients/${i.parmesan}/rupture`);
await appel("PUT", `${e}/carte/plats/${p.risotto}/reactivation`, { ingredientId: i.parmesan, remplacantId: i.pecorino, message: "Aujourd'hui, le parmesan est remplacé par du pecorino." });

const table = await poster(`${e}/plan/tables`, { nom: "12", places: 4 });

console.log(`
Restaurant de démonstration créé : Le Comptoir des Halles, table 12.

  La carte du client   ${PUBLIC}/t/${table.jeton}

Pour agir comme l'équipe (faire avancer un plat en cuisine, par exemple) :
  compte               ${compteId}
  établissement        ${etablissement.id}
  jeton de session     ${session.jeton}
  e-mail du gérant     ${email}
`);
