// Crée un restaurant de démonstration complet par l'API : carte, ingrédients, tables, une table en cours.
// Usage : node apps/api/scripts/demo.mjs   (l'API doit tourner sur le port 3000 : pnpm dev)
// Les identifiants ci-dessous ne servent qu'en développement, sur votre machine.
const API = process.env.API_URL ?? "http://localhost:3000";
const EMAIL = process.env.DEMO_EMAIL ?? `demo-${Date.now()}@exemple.test`;
const MOT_DE_PASSE = "demonstration-feedy";

let entetes = { "content-type": "application/json" };
async function api(methode, chemin, corps) {
  const r = await fetch(API + chemin, { method: methode, headers: entetes, body: corps === undefined ? undefined : JSON.stringify(corps) });
  const texte = await r.text();
  if (!r.ok) throw new Error(`${methode} ${chemin} : ${r.status} ${texte}`);
  return texte ? JSON.parse(texte) : null;
}
const i = await api("POST", "/inscription", { compte: "Le Comptoir des Halles", etablissement: { nom: "Le Comptoir des Halles", pays: "BE" }, gerant: { nom: "Inès Laurent", email: EMAIL, motDePasse: MOT_DE_PASSE } });
const c = await api("POST", "/connexion", { email: EMAIL, motDePasse: MOT_DE_PASSE });
entetes = { ...entetes, authorization: `Bearer ${c.jeton}`, "x-feedy-compte": i.compteId };
const e = `/etablissements/${i.etablissementId}`;
for (const app of ["commande-a-table", "paiement-a-table", "service", "plan-de-salle", "materiel", "import"]) await api("POST", `${e}/apps/${app}`, { avecCeQuIlFaut: true });
await api("PATCH", e, { adresse: "Rue du Marché aux Herbes 14", codePostal: "1000", ville: "Bruxelles", telephone: "02 512 34 56", numeroEntreprise: "BE 0123.456.789", reglages: { pourboireParDefaut: 10 } });

const cat = {}, ing = {};
for (const nom of ["Entrées", "Plats", "Desserts", "Boissons"]) cat[nom] = (await api("POST", `${e}/carte/categories`, { nom })).id;
const ingredients = { "Burrata": ["lait"], "Tomates": [], "Œuf": ["oeufs"], "Cèpes": [], "Daurade": ["poissons"], "Bœuf charolais": [], "Moutarde": ["moutarde"], "Pommes de terre": [], "Riz carnaroli": [], "Parmesan": ["lait"], "Pecorino": ["lait"],
  "Veau": [], "Crème": ["lait"], "Lait de coco": [], "Pâte feuilletée": ["gluten", "lait"], "Noisettes": ["fruits-a-coque"], "Chocolat": ["lait", "soja"], "Citron": [] };
for (const [nom, allergenes] of Object.entries(ingredients)) ing[nom] = (await api("POST", `${e}/carte/ingredients`, { nom, allergenes })).id;
const plat = (nom, prix, categorie, o = {}) => api("POST", `${e}/carte/plats`, { nom, prixSurPlace: prix, categorieId: cat[categorie], ...o, ingredients: (o.ingredients ?? []).map((n) => ({ id: ing[n] })) });
const p = {
  burrata: await plat("Burrata, tomates anciennes", 1400, "Entrées", { description: "Pesto de roquette, huile d'olive de Nyons", photo: "/photos/burrata.jpg", poste: "froid", ingredients: ["Burrata", "Tomates"] }),
  oeuf: await plat("Œuf parfait, crème de cèpes", 1250, "Entrées", { description: "Noisettes torréfiées, croûtons", photo: "/photos/oeuf.jpg", poste: "chaud", ingredients: ["Œuf", "Cèpes", "Crème", "Noisettes"] }),
  daurade: await plat("Tartare de daurade au citron vert", 1500, "Entrées", { description: "Avocat, coriandre, piment doux", photo: "/photos/daurade.jpg", poste: "froid", ingredients: ["Daurade", "Citron"] }),
  tartare: await plat("Tartare de bœuf, frites maison", 1950, "Plats", { description: "Bœuf charolais coupé au couteau, câpres, cornichons, échalote, jaune d'œuf.", photo: "/photos/tartare.jpg", poste: "froid", prixEmporter: 1850, ingredients: ["Bœuf charolais", "Œuf", "Moutarde"],
    groupes: [{ nom: "Accompagnement", choixMin: 1, options: [{ nom: "Frites maison", ingredientId: ing["Pommes de terre"] }, { nom: "Salade verte" }, { nom: "Frites et salade", supplement: 200, ingredientId: ing["Pommes de terre"] }] },
      { nom: "Suppléments", choixMax: 2, options: [{ nom: "Œuf de caille", supplement: 150, ingredientId: ing["Œuf"] }, { nom: "Copeaux de parmesan", supplement: 100, ingredientId: ing["Parmesan"] }] }] }),
  risotto: await plat("Risotto aux cèpes", 1800, "Plats", { description: "Riz carnaroli, parmesan affiné 24 mois", photo: "/photos/risotto.jpg", poste: "chaud", ingredients: ["Riz carnaroli", "Cèpes", "Parmesan"] }),
  blanquette: await plat("Blanquette de veau à l'ancienne", 1700, "Plats", { description: "Riz pilaf, carottes fanes", photo: "/photos/blanquette.jpg", poste: "chaud", ingredients: ["Veau", "Crème"] }),
  curry: await plat("Curry de légumes d'hiver", 1600, "Plats", { description: "Lait de coco, riz basmati", photo: "/photos/curry.jpg", poste: "chaud", ingredients: ["Lait de coco"] }),
  tarte: await plat("Tarte fine aux pommes", 800, "Desserts", { description: "Pâte feuilletée, crème crue", photo: "/photos/tarte.jpg", poste: "patisserie", ingredients: ["Pâte feuilletée", "Crème"] }),
  fondant: await plat("Fondant au chocolat, praliné", 900, "Desserts", { poste: "patisserie", ingredients: ["Chocolat", "Noisettes", "Œuf"] }),
  eau: await plat("Eau pétillante 75 cl", 700, "Boissons", { familleTva: "boisson", poste: "bar" }),
  vin: await plat("Côtes-du-rhône, le verre", 650, "Boissons", { familleTva: "alcool", poste: "bar" }),
};
const zone = (await api("POST", `${e}/plan/zones`, { nom: "Salle" })).id, terrasse = (await api("POST", `${e}/plan/zones`, { nom: "Terrasse" })).id;
const tables = {};
for (const [k, nom] of ["3", "5", "7", "9", "12", "15"].entries()) tables[nom] = await api("POST", `${e}/plan/tables`, { nom, places: k % 2 ? 4 : 2, zoneId: zone, x: 40 + (k % 3) * 180, y: 40 + Math.floor(k / 3) * 160, forme: k % 2 ? "rectangle" : "carree" });
for (const [k, nom] of ["T1", "T2"].entries()) tables[nom] = await api("POST", `${e}/plan/tables`, { nom, places: 2, zoneId: terrasse, x: 40 + k * 180, y: 40, forme: "ronde" });
await api("POST", `${e}/appareils`, { nom: "Imprimante de la cuisine", sorte: "imprimante", usage: "bons-cuisine" });

// Une table en cours : la 12, trois couverts, 88,50 € envoyés en cuisine
const carte = await api("GET", `${e}/carte`);
const option = (nom) => carte.flatMap((x) => x.groupes.flatMap((g) => g.options)).find((o) => o.nom === nom).id;
const { commandeId } = await api("POST", `${e}/plan/tables/${tables["12"].id}/ouvrir`, { couverts: 3 });
for (const l of [{ platId: p.burrata.id }, { platId: p.tartare.id, options: [option("Frites et salade")], couvert: 1 }, { platId: p.blanquette.id, couvert: 2 }, { platId: p.curry.id, couvert: 3 }, { platId: p.eau.id }, { platId: p.vin.id, quantite: 2 }])
  await api("POST", `${e}/commandes/${commandeId}/lignes`, l);
await api("POST", `${e}/commandes/${commandeId}/envoyer`, {});

console.log(`
Restaurant de démonstration créé.
  Équipe   : http://localhost:5173   e-mail ${EMAIL}   mot de passe ${MOT_DE_PASSE}
  Clients  : http://localhost:5174/t/${tables["7"].jeton}   (table 7, libre)
             http://localhost:5174/t/${tables["12"].jeton}   (table 12, 88,50 € en cours)
`);
