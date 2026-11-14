// Lot « salle » : carte étoffée, menus, fiches techniques, stocks et achats, service vivant, accueil, commande en ligne, factures.
// Tout passe par l'API (comme un écran). Voir apps/api/scripts/demo/outils.mjs pour le contexte.
import { auHasard, jour } from "./outils.mjs";

const alea = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const prixConditionnement = (u) => Math.round((u.cent * u.facteur) / u.pour);

// ---------------------------------------------------------------- Ingrédients : [nom, allergènes, unité, centimes, pour, conditionnement, contenu, fournisseur, lieu, nb conditionnements reçus, sous le seuil]
const INGREDIENTS = [
  ["Burrata", ["lait"], "piece", 180, 1, "carton de 12", 12, "cr", "Frigo", 3, false],
  ["Tomates", [], "g", 450, 1000, "cagette de 5 kg", 5000, "ma", "Frigo", 3, false],
  ["Œuf", ["oeufs"], "piece", 30, 1, "boîte de 30", 30, "ma", "Frigo", 4, false],
  ["Cèpes", [], "g", 2800, 1000, "barquette de 500 g", 500, "ma", "Frigo", 4, true],
  ["Daurade", ["poissons"], "g", 2400, 1000, "caisse de 3 kg", 3000, "po", "Frigo", 1, true],
  ["Bœuf charolais", [], "g", 2900, 1000, "colis de 5 kg", 5000, "bo", "Frigo", 2, false],
  ["Moutarde", ["moutarde"], "g", 600, 1000, "pot de 1 kg", 1000, "gr", "Réserve sèche", 3, false],
  ["Pommes de terre", [], "g", 120, 1000, "sac de 25 kg", 25000, "ma", "Réserve sèche", 2, false],
  ["Riz carnaroli", [], "g", 380, 1000, "sac de 5 kg", 5000, "gr", "Réserve sèche", 2, false],
  ["Parmesan", ["lait"], "g", 2200, 1000, "pièce de 1 kg", 1000, "cr", "Frigo", 2, false],
  ["Pecorino", ["lait"], "g", 1900, 1000, "pièce de 1 kg", 1000, "cr", "Frigo", 1, false],
  ["Veau", [], "g", 2600, 1000, "colis de 5 kg", 5000, "bo", "Frigo", 1, false],
  ["Crème", ["lait"], "ml", 350, 1000, "carton de 6 L", 6000, "cr", "Frigo", 2, false],
  ["Lait de coco", [], "ml", 400, 1000, "carton de 12 x 400 ml", 4800, "gr", "Réserve sèche", 1, false],
  ["Pâte feuilletée", ["gluten", "lait"], "g", 500, 1000, "carton de 10 x 250 g", 2500, "gr", "Congélateur", 2, false],
  ["Noisettes", ["fruits-a-coque"], "g", 1800, 1000, "sachet de 1 kg", 1000, "gr", "Réserve sèche", 2, false],
  ["Chocolat", ["lait", "soja"], "g", 1600, 1000, "sac de 2 kg", 2000, "gr", "Réserve sèche", 2, false],
  ["Citron", [], "piece", 40, 1, "cagette de 20", 20, "ma", "Frigo", 2, false],
  ["Potiron", [], "g", 180, 1000, "caisse de 10 kg", 10000, "ma", "Réserve sèche", 1, false],
  ["Crevettes grises", ["crustaces"], "g", 5200, 1000, "barquette de 500 g", 500, "po", "Frigo", 3, true],
  ["Farine", ["gluten"], "g", 90, 1000, "sac de 10 kg", 10000, "gr", "Réserve sèche", 1, false],
  ["Fromage de chèvre", ["lait"], "g", 1800, 1000, "bûche de 1 kg", 1000, "cr", "Frigo", 2, false],
  ["Salade", [], "g", 500, 1000, "caisse de 3 kg", 3000, "ma", "Frigo", 1, false],
  ["Miel", [], "g", 1400, 1000, "pot de 1 kg", 1000, "gr", "Réserve sèche", 1, false],
  ["Pain de campagne", ["gluten"], "g", 350, 1000, "carton de 5 kg", 5000, "gr", "Réserve sèche", 1, false],
  ["Moules", ["mollusques"], "g", 450, 1000, "seau de 5 kg", 5000, "po", "Frigo", 12, false],
  ["Céleri", ["celeri"], "g", 300, 1000, "botte de 1 kg", 1000, "ma", "Frigo", 1, false],
  ["Beurre", ["lait"], "g", 900, 1000, "plaque de 1 kg", 1000, "cr", "Frigo", 3, false],
  ["Poulet fermier", [], "g", 1100, 1000, "colis de 5 kg", 5000, "bo", "Frigo", 1, false],
  ["Poireaux", [], "g", 200, 1000, "botte de 5 kg", 5000, "ma", "Frigo", 1, false],
  ["Bière brune", ["gluten"], "ml", 250, 1000, "fût de 20 L", 20000, "br", "Cave", 1, false],
  ["Pain d'épices", ["gluten"], "g", 700, 1000, "carton de 2 kg", 2000, "gr", "Réserve sèche", 1, false],
  ["Bar", ["poissons"], "g", 3200, 1000, "caisse de 3 kg", 3000, "po", "Frigo", 1, true],
  ["Pâtes", ["gluten", "oeufs"], "g", 280, 1000, "carton de 10 kg", 10000, "gr", "Réserve sèche", 1, false],
  ["Pain brioché", ["gluten", "lait", "oeufs"], "piece", 45, 1, "carton de 48", 48, "gr", "Congélateur", 2, false],
  ["Cheddar", ["lait"], "g", 1400, 1000, "bloc de 2 kg", 2000, "cr", "Frigo", 1, false],
  ["Glace vanille", ["lait", "oeufs"], "ml", 600, 1000, "bac de 5 L", 5000, "cr", "Congélateur", 1, false],
  ["Sucre", [], "g", 110, 1000, "sac de 10 kg", 10000, "gr", "Réserve sèche", 1, false],
  ["Mascarpone", ["lait"], "g", 1100, 1000, "pot de 2 kg", 2000, "cr", "Frigo", 1, false],
  ["Spéculoos", ["gluten"], "g", 600, 1000, "carton de 3 kg", 3000, "gr", "Réserve sèche", 1, true],
  ["Bière blonde", ["gluten"], "ml", 180, 1000, "fût de 30 L", 30000, "br", "Cave", 2, false],
  ["Café en grains", [], "g", 2200, 1000, "paquet de 1 kg", 1000, "gr", "Réserve sèche", 3, false],
];

const FOURNISSEURS = {
  cr: { nom: "Crémerie du Sablon", email: "commandes@cremerie-sablon.exemple.test", telephone: "02 511 22 33", joursCommande: [1, 4], joursLivraison: [2, 5], minimum: 8000, note: "Livraison avant 9 h. Fromages affinés sur commande 48 h à l'avance." },
  ma: { nom: "Les Jardins de Hal", email: "ferme@jardins-de-hal.exemple.test", telephone: "0472 33 18 44", joursCommande: [1, 3, 5], joursLivraison: [2, 4, 6], minimum: 5000, note: "Maraîcher, légumes de saison." },
  bo: { nom: "Boucherie Dewit & Fils", email: "boucherie@dewit.exemple.test", telephone: "02 538 40 21", joursCommande: [2, 5], joursLivraison: [3, 6], minimum: 15000, note: "Viande charolaise, veau de lait." },
  po: { nom: "Marée du Nord", email: "criee@maree-du-nord.exemple.test", telephone: "059 70 12 90", joursCommande: [1, 3, 5], joursLivraison: [2, 4, 6], minimum: 10000, note: "Arrivages de la côte, commande avant 16 h." },
  gr: { nom: "Épicerie Fine Dubois", email: "pro@epicerie-dubois.exemple.test", telephone: "02 522 77 08", joursCommande: [1], joursLivraison: [3], minimum: 12000, note: "Épicerie sèche, surgelés." },
  br: { nom: "Brasserie des Marolles", email: "livraisons@brasserie-marolles.exemple.test", telephone: "02 511 90 13", joursCommande: [2], joursLivraison: [4], minimum: 6000, note: "Fûts de bière blonde et brune." },
};

// ---------------------------------------------------------------- Plats ajoutés : [nom, prix, catégorie, poste, description, {ingrédient: quantité}, extras]
const PLATS = [
  ["Velouté de potiron, noisettes", 1100, "Entrées", "chaud", "Crème, noisettes torréfiées", { Potiron: 200, Crème: 50, Noisettes: 10 }],
  ["Croquettes de crevettes grises", 1650, "Entrées", "chaud", "Deux pièces, persil frit, citron", { "Crevettes grises": 60, Farine: 30, Œuf: 1, Crème: 20 }],
  ["Chèvre chaud sur toast, miel", 1350, "Entrées", "chaud", "Salade de saison, miel de fleurs", { "Fromage de chèvre": 80, Salade: 50, Miel: 15, "Pain de campagne": 40 }],
  ["Moules marinières, frites", 2100, "Plats", "chaud", "Moules de Zélande, céleri, frites maison", { Moules: 1000, Céleri: 30, "Pommes de terre": 300, Beurre: 20 }],
  ["Waterzooi de poulet gantois", 2000, "Plats", "chaud", "Poulet fermier, poireaux, crème, pommes vapeur", { "Poulet fermier": 200, Crème: 80, Poireaux: 80, "Pommes de terre": 150 }],
  ["Carbonade flamande, frites", 2000, "Plats", "chaud", "Mijotée à la bière brune, pain d'épices", { "Bœuf charolais": 220, "Bière brune": 150, "Pain d'épices": 20, "Pommes de terre": 300 }],
  ["Filet de bar, beurre blanc", 2400, "Plats", "chaud", "Poireaux fondants", { Bar: 180, Beurre: 40, Poireaux: 60 }],
  ["Tagliatelles aux champignons", 1700, "Plats", "chaud", "Cèpes, crème, parmesan", { Pâtes: 120, Cèpes: 60, Parmesan: 20, Crème: 50 }],
  ["Burger du Comptoir", 1850, "Plats", "chaud", "Bœuf charolais, cheddar, pain brioché, frites", { "Bœuf charolais": 180, "Pain brioché": 1, Cheddar: 30, Salade: 20 }, {
    groupes: [{ nom: "Cuisson", choixMin: 1, choixMax: 1, options: [{ nom: "Saignant" }, { nom: "À point" }, { nom: "Bien cuit" }] }] }],
  ["Boulettes sauce tomate, frites (enfant)", 1000, "Plats", "chaud", "Pour les moins de 12 ans", { "Bœuf charolais": 100, Tomates: 80, "Pommes de terre": 150 }],
  ["Pâtes au beurre (enfant)", 800, "Plats", "chaud", "Pour les moins de 12 ans", { Pâtes: 100, Beurre: 15 }],
  ["Dame blanche", 900, "Desserts", "patisserie", "Glace vanille, chocolat chaud, crème fouettée", { "Glace vanille": 150, Chocolat: 40, Crème: 40 }],
  ["Gaufre de Bruxelles, sucre glace", 800, "Desserts", "patisserie", "Pâte levée, servie chaude", { Farine: 80, Œuf: 1, Beurre: 20, Sucre: 20 }],
  ["Tiramisu au spéculoos", 850, "Desserts", "patisserie", "Mascarpone, café, spéculoos", { Mascarpone: 80, Spéculoos: 30, Œuf: 1 }],
  ["Bière blonde pression 25 cl", 380, "Boissons", "bar", "", { "Bière blonde": 250 }, { familleTva: "alcool" }],
  ["Limonade maison", 450, "Boissons", "bar", "Citron pressé, sucre de canne", { Citron: 1, Sucre: 30 }, { familleTva: "boisson" }],
  ["Café", 280, "Boissons", "bar", "", { "Café en grains": 8 }, { familleTva: "boisson" }],
  ["Eau plate 75 cl", 700, "Boissons", "bar", "", {}, { familleTva: "boisson" }],
];
// Les recettes des plats déjà à la carte (quantités par portion)
const RECETTES_EXISTANTES = {
  "Burrata, tomates anciennes": { Burrata: 1, Tomates: 120 },
  "Œuf parfait, crème de cèpes": { Œuf: 1, Cèpes: 40, Crème: 40, Noisettes: 10 },
  "Tartare de daurade au citron vert": { Daurade: 130, Citron: 1 },
  "Tartare de bœuf, frites maison": { "Bœuf charolais": 180, Œuf: 1, Moutarde: 10 },
  "Risotto aux cèpes": { "Riz carnaroli": 90, Cèpes: 50, Parmesan: 25 },
  "Blanquette de veau à l'ancienne": { Veau: 200, Crème: 60 },
  "Curry de légumes d'hiver": { "Lait de coco": 150 },
  "Tarte fine aux pommes": { "Pâte feuilletée": 80, Crème: 30 },
  "Fondant au chocolat, praliné": { Chocolat: 70, Noisettes: 15, Œuf: 1 },
};
const OPTIONS_TARTARE = { "Frites maison": 300, "Frites et salade": 300, "Œuf de caille": 1, "Copeaux de parmesan": 15 };
const ETAPES = {
  "Tartare de bœuf, frites maison": ["Hacher le bœuf au couteau, assaisonner à la commande.", "Dresser avec le jaune d'œuf, les câpres et l'échalote.", "Servir avec les frites très chaudes."],
  "Risotto aux cèpes": ["Nacrer le riz, mouiller au bouillon louche par louche.", "Finir hors du feu avec le parmesan et le beurre.", "Poêler les cèpes à part et dresser."],
  "Moules marinières, frites": ["Rincer les moules, les jeter dans la cocotte avec le céleri.", "Couvrir 5 minutes à feu vif.", "Servir dans la cocotte avec les frites."],
};

// ---------------------------------------------------------------- Clients
const PRENOMS = ["Sophie", "Thomas", "Camille", "Nicolas", "Julie", "Maxime", "Laura", "Antoine", "Marie", "Pierre", "Émilie", "Olivier", "Charlotte", "Vincent", "Élodie", "Sébastien", "Aurélie", "Benoît", "Manon", "Quentin", "Fatima", "Karim", "Sarah", "Jonathan", "Isabelle", "Michel", "Nathalie", "David", "Anne", "Luc", "Céline", "Hugo", "Léa", "Mathieu", "Valérie", "Bruno", "Amélie", "Gilles", "Inès", "Stéphane"];
const NOMS = ["Dubois", "Peeters", "Janssens", "Lambert", "Maes", "Jacobs", "Willems", "Claes", "Goossens", "Wouters", "Mertens", "De Smet", "Dupont", "Leroy", "Simon", "Renard", "Lecomte", "Hubert", "Collard", "Vandenberghe", "Declercq", "Lejeune", "Charlier", "Bastin", "Thiry", "Van Damme", "Stevens", "Hermans", "Michiels", "Pauwels", "Laurent", "Dumont", "Gilson", "Rousseau", "Delvaux", "Marchal", "Vervoort", "Mathieu", "Evrard", "Baudouin"];
const ALLERGIES = ["Gluten", "Fruits à coque", "Lait (intolérance au lactose)", "Crustacés", "Œufs", "Arachides", "Poisson", "Moutarde", "Végétarien strict"];
const PREFERENCES = ["Table au calme", "Prend toujours le menu du midi", "Aime les vins nature", "Préfère la terrasse", "Fête son anniversaire ici chaque année", "Déjeune en semaine, toujours pressé", "Vient avec une poussette", "Cherche la table 5", "Café serré avec l'addition"];
const NOTES = ["A félicité le chef pour le tartare.", "Réclamation sur l'attente du 12 octobre : geste commercial fait (dessert offert).", "Directeur d'une entreprise voisine, organise des repas d'équipe.", "Allergique aux noix : prévenir la cuisine à chaque venue.", "Demande toujours une chaise bébé.", "Préfère être servi par Inès.", "Journaliste gastronomie, ne pas mentionner dans les avis.", "Offre une bouteille au personnel à Noël.", "Paie toujours en espèces."];
const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "");
const telBE = (i) => `04${[70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99][i % 30]} ${String(10 + (i * 7) % 90).padStart(2, "0")} ${String(10 + (i * 13) % 90).padStart(2, "0")} ${String(10 + (i * 29) % 90).padStart(2, "0")}`;

export async function semer(ctx) {
  const { api, essai, e } = ctx;
  const r = { };
  const compte = (cle, n = 1) => { r[cle] = (r[cle] ?? 0) + n; };
  const ok = async (cle, nom, fn) => { const x = await essai(nom, fn); if (x !== null && x !== undefined) compte(cle); return x; };

  // ============================================================ Réglages de l'établissement : ouvert toute la journée
  const horaires = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((j) => [j, [["11:30", "23:30"]]]));
  await essai("horaires et réservations", () => api("PATCH", ctx.e.replace("/etablissements/", "/etablissements/"), {
    reglages: { horaires, platsIndisponibles: "gris", reservations: { pas: 30 }, fileAttente: { delaiMinutes: 10, groupeMax: 8 } } }));

  // ============================================================ Carte : catégories, ingrédients, plats
  const cats = Object.fromEntries((await api("GET", `${e}/carte/categories`)).map((c) => [c.nom, c.id]));
  const ing = Object.fromEntries((await api("GET", `${e}/carte/ingredients`)).map((i) => [i.nom, i.id]));
  for (const [nom, allerg] of INGREDIENTS) {
    if (ing[nom]) continue;
    const x = await essai(`ingrédient ${nom}`, () => api("POST", `${e}/carte/ingredients`, { nom, allergenes: allerg }));
    if (x) { ing[nom] = x.id; compte("ingredients"); }
  }
  let carte = await api("GET", `${e}/carte`);
  const plat = Object.fromEntries(carte.map((p) => [p.nom, p]));
  const existe = (nom) => !!plat[nom];
  for (const [nom, prix, cat, poste, description, comp, extra] of PLATS) {
    if (existe(nom)) continue;
    const x = await essai(`plat ${nom}`, () => api("POST", `${e}/carte/plats`, { nom, prixSurPlace: prix, categorieId: cats[cat], poste, description: description || undefined, ...(extra ?? {}),
      ingredients: Object.keys(comp).map((n) => ({ id: ing[n] })) }));
    if (x) compte("plats");
  }
  carte = await api("GET", `${e}/carte`);
  for (const p of carte) plat[p.nom] = p;
  const id = (nom) => plat[nom]?.id;
  const optionDe = (platNom, optNom) => plat[platNom]?.groupes?.flatMap((g) => g.options).find((o) => o.nom === optNom)?.id;
  // un plat sans photo reste correct ; quelques plats gardent une description plus riche
  await essai("traductions", async () => {
    await api("PUT", `${e}/carte/traductions/plat/${id("Moules marinières, frites")}/nl`, { nom: "Mosselen met friet", description: "Zeeuwse mosselen, selder, huisgemaakte frietjes" });
    await api("PUT", `${e}/carte/traductions/plat/${id("Burger du Comptoir")}/en`, { nom: "House burger", description: "Charolais beef, cheddar, brioche bun, fries" });
    compte("traductions", 2);
  });

  // ============================================================ Menus et formules
  const formules = {};
  const etape = (nom, plats, choix = 1) => ({ nom, choix, plats: plats.map(([n, s]) => ({ platId: id(n), supplement: s })) });
  const defs = [
    ["Menu du midi", { description: "Entrée et plat, du lundi au vendredi à midi.", prixSurPlace: 2200, prixEmporter: 2000, disponibilite: { jours: [1, 2, 3, 4, 5], de: "11:30", a: "14:30" },
      etapes: [etape("Entrée", [["Velouté de potiron, noisettes"], ["Chèvre chaud sur toast, miel"], ["Croquettes de crevettes grises", 300]]),
        etape("Plat", [["Tagliatelles aux champignons"], ["Waterzooi de poulet gantois"], ["Burger du Comptoir", 200]])] }],
    ["Menu dégustation", { description: "Trois temps choisis par le chef, pour toute la table.", prixSurPlace: 5800, etapes: [
      etape("Entrée", [["Œuf parfait, crème de cèpes"], ["Burrata, tomates anciennes"], ["Tartare de daurade au citron vert", 300]]),
      etape("Plat", [["Blanquette de veau à l'ancienne"], ["Risotto aux cèpes"], ["Filet de bar, beurre blanc", 400], ["Tartare de bœuf, frites maison"]]),
      etape("Dessert", [["Fondant au chocolat, praliné"], ["Tarte fine aux pommes"], ["Dame blanche"]])] }],
    ["Formule enfant", { description: "Un plat, un dessert et une boisson, pour les moins de 12 ans.", prixSurPlace: 1400, prixEmporter: 1300, etapes: [
      etape("Plat", [["Boulettes sauce tomate, frites (enfant)"], ["Pâtes au beurre (enfant)"]]),
      etape("Dessert", [["Gaufre de Bruxelles, sucre glace"], ["Dame blanche"]]),
      etape("Boisson", [["Limonade maison"], ["Eau plate 75 cl"]])] }],
  ];
  for (const [nom, d] of defs) {
    const x = await ok("formules", `formule ${nom}`, () => api("POST", `${e}/carte/formules`, { nom, ...d }));
    if (x) formules[nom] = await essai(`lire ${nom}`, () => api("GET", `${e}/carte/formules/${x.id}`));
  }

  // ============================================================ Fiches techniques
  const nomsIng = Object.fromEntries(Object.entries(ing).map(([n, i]) => [i, n]));
  for (const [nom, , unite, cent, pour, cond, contenu] of INGREDIENTS) {
    if (!ing[nom]) continue;
    await ok("ingredientsRegles", `unité de ${nom}`, async () => { await api("PUT", `${e}/fiches-techniques/ingredients/${ing[nom]}`, { unite, prix: { centimes: cent, pour }, achat: { nom: cond, facteur: contenu } }); return true; });
  }
  const recettes = { ...RECETTES_EXISTANTES, ...Object.fromEntries(PLATS.map((p) => [p[0], p[5]])) };
  for (const [nom, comp] of Object.entries(recettes)) {
    if (!id(nom)) continue;
    const corps = { ingredients: Object.entries(comp).map(([n, quantite]) => ({ id: ing[n], quantite })) };
    if (nom === "Tartare de bœuf, frites maison") corps.options = Object.entries(OPTIONS_TARTARE).map(([n, quantite]) => ({ optionId: optionDe(nom, n), quantite })).filter((o) => o.optionId);
    if (ETAPES[nom]) corps.etapes = ETAPES[nom].map((texte) => ({ texte }));
    await ok("fiches", `fiche ${nom}`, async () => { await api("PUT", `${e}/fiches-techniques/plats/${id(nom)}`, corps); return true; });
  }
  for (const [cat, marge] of [["Entrées", 75], ["Plats", 70], ["Desserts", 80], ["Boissons", 85]]) await essai(`marge ${cat}`, () => api("PUT", `${e}/fiches-techniques/marges`, { categorieId: cats[cat], marge }));

  // ============================================================ Stocks : lieux, suivi, fournisseurs, achats
  const lieux = {};
  for (const nom of ["Réserve sèche", "Frigo", "Congélateur", "Cave"]) { const x = await ok("lieux", `lieu ${nom}`, () => api("POST", `${e}/stocks/lieux`, { nom })); if (x) lieux[nom] = x.id; }
  const niveau = {};
  for (const [nom, , , , , , contenu, , lieu, nb, bas] of INGREDIENTS) {
    if (!ing[nom]) continue;
    niveau[nom] = nb * contenu;
    const seuil = bas ? Math.round(nb * contenu * 1.4) : Math.round(nb * contenu * 0.3);
    await ok("stocksSuivis", `suivi ${nom}`, async () => { await api("PUT", `${e}/stocks/ingredients/${ing[nom]}`, { suivi: true, seuil, aRecommander: contenu, lieuId: lieux[lieu] ?? null }); return true; });
  }
  const f = {};
  for (const [cle, d] of Object.entries(FOURNISSEURS)) { const x = await ok("fournisseurs", `fournisseur ${d.nom}`, () => api("POST", `${e}/achats/fournisseurs`, d)); if (x) f[cle] = x.id; }
  const ancien = await essai("fournisseur supprimé", () => api("POST", `${e}/achats/fournisseurs`, { nom: "Primeurs Lemaire (arrêté)", telephone: "02 400 10 20", note: "Ne livre plus depuis septembre." }));
  if (ancien) await ok("fournisseursSupprimes", "supprimer ancien fournisseur", async () => { await api("DELETE", `${e}/achats/fournisseurs/${ancien.id}`); return true; });
  const parFournisseur = {};
  for (const [nom, , unite, cent, pour, cond, contenu, cle, , nb] of INGREDIENTS) {
    if (!ing[nom] || !f[cle]) continue;
    const prix = prixConditionnement({ cent, pour, facteur: contenu });
    await ok("catalogue", `catalogue ${nom}`, async () => { await api("PUT", `${e}/achats/fournisseurs/${f[cle]}/catalogue/${ing[nom]}`, { reference: `${cle.toUpperCase()}-${String(100 + Object.keys(ing).indexOf(nom))}`, conditionnement: cond, facteur: contenu, prix }); return true; });
    (parFournisseur[cle] ??= []).push({ nom, ingredientId: ing[nom], quantite: nb, prix, facteur: contenu });
  }
  // Une commande reçue par fournisseur, avec un écart chez les deux premiers, puis facturée
  const mois = jour(-6).slice(0, 7);
  let numFacture = 4100;
  for (const [cle, ls] of Object.entries(parFournisseur)) {
    const c = await essai(`commande ${cle}`, () => api("POST", `${e}/achats/commandes`, { fournisseurId: f[cle], lignes: ls.map((l) => ({ ingredientId: l.ingredientId, quantite: l.quantite })), note: "Commande de la semaine" }));
    if (!c) continue;
    await essai(`passer ${cle}`, () => api("POST", `${e}/achats/commandes/${c.id}/passer`));
    const det = await essai(`lire commande ${cle}`, () => api("GET", `${e}/achats/commandes/${c.id}`));
    if (!det) continue;
    const ecart = ["cr", "po"].includes(cle);
    let montant = 0;
    const recues = det.lignes.map((l, i) => {
      const voulue = l.quantite ?? l.commandee ?? 1;
      const recue = ecart && i === 0 ? Math.max(0, voulue - 1) : voulue;
      const ref = ls.find((x) => x.ingredientId === l.ingredientId);
      montant += recue * (ref?.prix ?? 0);
      return { ligneId: l.id, recue };
    });
    const rec = await ok("commandesRecues", `réception ${cle}`, async () => { await api("POST", `${e}/achats/commandes/${c.id}/reception`, { lignes: recues }); return true; });
    if (rec) await ok("facturesFournisseurs", `facture ${cle}`, async () => { await api("PUT", `${e}/achats/commandes/${c.id}/facture`, { numero: `${cle.toUpperCase()}-${mois}-${numFacture++}`, date: jour(-alea(1, 5)), montant }); return true; });
  }
  // Les commandes de la semaine : un brouillon, deux à recevoir, une annulée, une livraison sans commande
  const modele = async (cle, noms, quantite = 1) => ({ fournisseurId: f[cle], lignes: noms.filter((n) => ing[n]).map((n) => ({ ingredientId: ing[n], quantite })) });
  const brouillon = await ok("commandesBrouillon", "brouillon maraîcher", () => modele("ma", ["Tomates", "Salade", "Poireaux", "Citron", "Potiron"], 2).then((c) => api("POST", `${e}/achats/commandes`, { ...c, note: "À passer lundi avant 10 h" })));
  for (const [cle, noms, qte] of [["bo", ["Bœuf charolais", "Veau", "Poulet fermier"], 2], ["po", ["Moules", "Bar", "Daurade"], 1]]) {
    const c = await essai(`commande à recevoir ${cle}`, async () => api("POST", `${e}/achats/commandes`, await modele(cle, noms, qte)));
    if (c) await ok("commandesPassees", `passer ${cle}`, async () => { await api("POST", `${e}/achats/commandes/${c.id}/passer`); return true; });
  }
  const annulee = await essai("commande annulée", async () => api("POST", `${e}/achats/commandes`, await modele("cr", ["Mascarpone", "Cheddar"], 1)));
  if (annulee) { await essai("passer annulée", () => api("POST", `${e}/achats/commandes/${annulee.id}/passer`)); await ok("commandesAnnulees", "annuler", async () => { await api("POST", `${e}/achats/commandes/${annulee.id}/annuler`); return true; }); }
  await ok("livraisonsSansCommande", "livraison sans commande", () => api("POST", `${e}/achats/livraisons`, { fournisseurId: f.br, lignes: [{ ingredientId: ing["Bière blonde"], recue: 1 }] }));
  void brouillon;

  // Premier inventaire, clôturé : quelques écarts
  const inv1 = await essai("inventaire clôturé", async () => {
    const { id: inv } = await api("POST", `${e}/stocks/inventaire`);
    for (const [nom, q] of Object.entries(niveau)) {
      const compte = Math.max(0, Math.round(q * (0.9 + Math.random() * 0.14)));
      await essai(`comptage ${nom}`, () => api("PUT", `${e}/stocks/inventaires/${inv}/comptages`, { ingredientId: ing[nom], quantite: compte }));
    }
    await api("POST", `${e}/stocks/inventaires/${inv}/cloture`);
    return inv;
  });
  if (inv1) compte("inventairesClotures");
  // Pertes, casse, repas du personnel
  for (const [nom, sorte, quantite, raison] of [["Tomates", "perte", 800, "Abîmées à la livraison"], ["Crème", "casse", 1000, "Bidon tombé en réserve"], ["Œuf", "casse", 6, "Boîte renversée"], ["Salade", "perte", 600, "Fanée, jetée"], ["Moules", "perte", 1500, "Moules ouvertes non consommables"],
    ["Pommes de terre", "repas-personnel", 2000, "Repas du personnel du midi"], ["Pâtes", "repas-personnel", 1500, "Repas du personnel du soir"], ["Burrata", "perte", 2, "Date dépassée"], ["Bar", "perte", 400, "Chute au parage"]])
    await ok("sorties", `sortie ${nom}`, () => api("POST", `${e}/stocks/mouvements`, { ingredientId: ing[nom], sorte, quantite, raison }));

  // ============================================================ Salle : le plan, un service vivant
  const plan = await api("GET", `${e}/plan`);
  const zones = Object.fromEntries(plan.zones.map((z) => [z.nom, z.id]));
  const table = Object.fromEntries(plan.tables.map((t) => [t.nom, t]));
  const nouvelles = [["1", 2, "Salle", 40, 360, "carree"], ["2", 2, "Salle", 220, 360, "carree"], ["4", 4, "Salle", 400, 200, "rectangle"], ["6", 4, "Salle", 400, 360, "rectangle"], ["8", 6, "Salle", 580, 40, "rectangle"], ["10", 8, "Salle", 580, 200, "rectangle"], ["11", 2, "Salle", 580, 360, "ronde"],
    ["Bar 1", 1, "Salle", 40, 520, "comptoir"], ["Bar 2", 1, "Salle", 140, 520, "comptoir"]];
  for (const [nom, places, zone, x, y, forme] of nouvelles) {
    if (table[nom]) continue;
    const t = await ok("tables", `table ${nom}`, () => api("POST", `${e}/plan/tables`, { nom, places, zoneId: zones[zone], x, y, forme }));
    if (t) table[nom] = t;
  }
  const tousPlats = Object.keys(plat);
  // plats qu'on ne commande pas dans les services (épuisés ou en rupture plus bas)
  const horsService = new Set(["Carbonade flamande, frites", "Filet de bar, beurre blanc", "Tiramisu au spéculoos", "Tagliatelles aux champignons", "Burrata, tomates anciennes"]);
  const commandables = tousPlats.filter((n) => !horsService.has(n) && !n.includes("(enfant)"));
  const entrees = ["Velouté de potiron, noisettes", "Croquettes de crevettes grises", "Chèvre chaud sur toast, miel", "Œuf parfait, crème de cèpes", "Tartare de daurade au citron vert"];
  const platsPrincipaux = ["Tartare de bœuf, frites maison", "Risotto aux cèpes", "Blanquette de veau à l'ancienne", "Curry de légumes d'hiver", "Moules marinières, frites", "Waterzooi de poulet gantois", "Burger du Comptoir"];
  const desserts = ["Tarte fine aux pommes", "Fondant au chocolat, praliné", "Dame blanche", "Gaufre de Bruxelles, sucre glace"];
  const boissons = ["Bière blonde pression 25 cl", "Limonade maison", "Café", "Eau plate 75 cl", "Eau pétillante 75 cl", "Côtes-du-rhône, le verre"];
  void commandables;
  const optionsAuto = (nom) => nom === "Burger du Comptoir" ? [optionDe(nom, auHasard(["Saignant", "À point", "Bien cuit"]))] : nom === "Tartare de bœuf, frites maison" ? [optionDe(nom, auHasard(["Frites maison", "Frites et salade"]))] : [];
  const ligne = (nom, o = {}) => ({ platId: id(nom), quantite: o.quantite, options: (o.options ?? optionsAuto(nom)).filter(Boolean), note: o.note, couvert: o.couvert });

  /** Ouvre une table, y met des plats, et rend l'identifiant de la commande et des lignes. */
  const servir = async (nomTable, couverts, specs, { envoyer = true } = {}) => {
    const t = table[nomTable];
    if (!t) throw new Error(`table ${nomTable} absente`);
    const { commandeId } = await api("POST", `${e}/plan/tables/${t.id}/ouvrir`, { couverts });
    const ids = [];
    for (const s of specs) { const x = await essai(`ajouter ${s.platId}`, () => api("POST", `${e}/commandes/${commandeId}/lignes`, s)); if (x) ids.push(x.id); }
    if (envoyer) await api("POST", `${e}/commandes/${commandeId}/envoyer`, {});
    return { commandeId, ids };
  };
  const reste = async (commandeId) => {
    const s = await api("GET", `${e}/service`);
    const c = [...s.enCours, ...(s.libres ?? [])].map((t) => t.commande).find((x) => x?.id === commandeId);
    return c?.reste ?? 0;
  };
  const avancer = (ids, etat) => api("POST", `${e}/cuisine/avancer`, { lignes: ids, etat });

  const commandesPayees = [];
  // ---- Le service en cours : une table à chaque stade
  const sansEchec = async (cle, nom, fn) => ok(cle, nom, fn);
  // T3 : commande prise, pas encore envoyée
  await sansEchec("tablesEnCours", "table 3, commande prise", () => servir("3", 2, [ligne("Velouté de potiron, noisettes", { couvert: 1 }), ligne("Chèvre chaud sur toast, miel", { couvert: 2 }), ligne("Waterzooi de poulet gantois", { couvert: 1 }), ligne("Burger du Comptoir", { couvert: 2, note: "sans oignons" }), ligne("Bière blonde pression 25 cl", { quantite: 2 })], { envoyer: false }));
  // 5 : en cuisine, un plat en préparation
  const t5 = await sansEchec("tablesEnCours", "table 5, en cuisine", () => servir("5", 4, [ligne("Croquettes de crevettes grises", { quantite: 2 }), ligne("Œuf parfait, crème de cèpes", { quantite: 2 }), ligne("Moules marinières, frites", { quantite: 2 }), ligne("Risotto aux cèpes"), ligne("Blanquette de veau à l'ancienne"), ligne("Côtes-du-rhône, le verre", { quantite: 4 })]));
  if (t5) { await essai("préparation table 5", () => avancer(t5.ids.slice(0, 2), "en-preparation")); await essai("allergies table 5", () => api("PATCH", `${e}/commandes/${t5.commandeId}`, { allergies: "Un convive allergique aux fruits à coque" })); }
  // 12 : déjà en cuisine (créée par la démonstration de base) ; deux plats en préparation, un prêt
  const s0 = await api("GET", `${e}/service`);
  const c12 = s0.enCours.find((t) => t.nom === "12")?.commande;
  if (c12) {
    const bons = await api("GET", `${e}/cuisine/bons`);
    const l12 = bons.filter((b) => b.commandeId === c12.id).flatMap((b) => b.lignes.map((l) => l.id));
    await essai("table 12 en préparation", () => avancer(l12.slice(0, 3), "en-preparation"));
    await essai("table 12 plat prêt", () => avancer(l12.slice(0, 1), "prete"));
    compte("tablesEnCours");
  }
  // 9 : plats prêts à servir
  const t9 = await sansEchec("tablesEnCours", "table 9, plats prêts", () => servir("9", 3, [ligne("Chèvre chaud sur toast, miel"), ligne("Velouté de potiron, noisettes"), ligne("Curry de légumes d'hiver", { couvert: 3 }), ligne("Eau pétillante 75 cl")]));
  if (t9) await essai("plats prêts table 9", () => avancer(t9.ids, "prete"));
  // 7 : tout est servi, le client demande l'addition
  const t7 = await sansEchec("tablesEnCours", "table 7, addition demandée", () => servir("7", 2, [ligne("Tartare de daurade au citron vert"), ligne("Œuf parfait, crème de cèpes"), ligne("Burger du Comptoir"), ligne("Risotto aux cèpes"), ligne("Dame blanche"), ligne("Café", { quantite: 2 })]));
  if (t7) {
    await essai("servir table 7", async () => { await avancer(t7.ids, "prete"); await api("POST", `${e}/commandes/${t7.commandeId}/servir`, { lignes: t7.ids }); });
    await essai("addition demandée table 7", () => api("POST", `/t/${table["7"].jeton}/appels`, { sorte: "addition" }));
  }
  // 15 : partiellement payée (deux convives sur quatre ont réglé leur part), avec un menu dégustation
  const t15 = await sansEchec("tablesEnCours", "table 15, partiellement payée", () => servir("15", 4, [ligne("Moules marinières, frites", { couvert: 1 }), ligne("Waterzooi de poulet gantois", { couvert: 2 }), ligne("Tartare de bœuf, frites maison", { couvert: 3 }), ligne("Burger du Comptoir", { couvert: 4 }), ligne("Bière blonde pression 25 cl", { quantite: 4 }), ligne("Gaufre de Bruxelles, sucre glace", { quantite: 2 })]));
  if (t15) {
    await essai("servir table 15", async () => { await avancer(t15.ids, "prete"); await api("POST", `${e}/commandes/${t15.commandeId}/servir`, { lignes: t15.ids }); });
    await essai("paiement partiel table 15", async () => { const reste15 = await reste(t15.commandeId); await api("POST", `${e}/commandes/${t15.commandeId}/paiements`, { montant: Math.round(reste15 / 2), moyen: "Bancontact", pourboire: 300 }); });
    await essai("addition demandée table 15", () => api("POST", `/t/${table["15"].jeton}/appels`, { sorte: "addition" }));
  }
  // T1 : on appelle le serveur ; T2 : un menu dégustation et un menu enfant à la tablée
  await sansEchec("tablesEnCours", "terrasse 1, appel serveur", async () => {
    const x = await servir("T1", 2, [ligne("Limonade maison", { quantite: 2 }), ligne("Chèvre chaud sur toast, miel", { quantite: 2 })]);
    await api("POST", `/t/${table.T1.jeton}/appels`, { sorte: "serveur", message: "On voudrait changer de table, il y a du soleil." });
    return x;
  });
  await sansEchec("tablesEnCours", "terrasse 2, menus", async () => {
    const x = await servir("T2", 3, [], { envoyer: false });
    const deg = formules["Menu dégustation"], enf = formules["Formule enfant"];
    const pick = (fo, noms) => fo.etapes.map((et, i) => ({ etapeId: et.id, platId: id(noms[i]) }));
    await api("POST", `${e}/commandes/${x.commandeId}/formules`, { formuleId: deg.id, quantite: 2, choix: pick(deg, ["Œuf parfait, crème de cèpes", "Risotto aux cèpes", "Fondant au chocolat, praliné"]) });
    await api("POST", `${e}/commandes/${x.commandeId}/formules`, { formuleId: enf.id, choix: pick(enf, ["Pâtes au beurre (enfant)", "Gaufre de Bruxelles, sucre glace", "Limonade maison"]) });
    await api("POST", `${e}/commandes/${x.commandeId}/envoyer`, {});
    return x;
  });
  // 4 : un couple, commande prise en deux fois (une partie envoyée, le dessert pas encore)
  await sansEchec("tablesEnCours", "table 4, commande en deux temps", async () => {
    const x = await servir("4", 2, [ligne("Croquettes de crevettes grises"), ligne("Moules marinières, frites"), ligne("Waterzooi de poulet gantois", { note: "sans poireaux" })]);
    await api("POST", `${e}/commandes/${x.commandeId}/lignes`, ligne("Dame blanche"));
    await api("POST", `${e}/commandes/${x.commandeId}/lignes`, ligne("Café", { quantite: 2 }));
    return x;
  });
  // Bar : un client seul
  await sansEchec("tablesEnCours", "bar 1", () => servir("Bar 1", 1, [ligne("Bière blonde pression 25 cl"), ligne("Croquettes de crevettes grises")]));

  // ---- Une vingtaine d'additions réglées aujourd'hui, sur les tables « de passage »
  const libres = ["6", "8", "10", "11", "2", "1"];
  const moyens = ["Bancontact", "Visa", "Espèces", "Mastercard", "Bancontact", "Chèques repas", "Bancontact", "Apple Pay"];
  let abandonnee = 0;
  for (let n = 1; n <= 24; n++) {
    const nomTable = libres[n % libres.length], couverts = auHasard([1, 2, 2, 2, 3, 4, 4, 5, 6]);
    const specs = [];
    for (let k = 0; k < couverts; k++) {
      if (Math.random() < 0.6) specs.push(ligne(auHasard(entrees), { couvert: k + 1 }));
      specs.push(ligne(auHasard(platsPrincipaux), { couvert: k + 1 }));
      if (Math.random() < 0.5) specs.push(ligne(auHasard(desserts), { couvert: k + 1 }));
    }
    specs.push(ligne(auHasard(boissons), { quantite: Math.max(1, couverts - alea(0, 1)) }));
    if (couverts > 2) specs.push(ligne("Côtes-du-rhône, le verre", { quantite: couverts }));
    const x = await essai(`service ${n}`, () => servir(nomTable, couverts, specs, { envoyer: n !== 19 }));
    if (!x) continue;
    if (n === 19) { // table abandonnée avant l'envoi
      await ok("commandesAbandonnees", "abandon", async () => { await api("POST", `${e}/commandes/${x.commandeId}/liberer`, { abandonnerNonEnvoye: true }); abandonnee++; return true; });
      continue;
    }
    await essai("cuisine", async () => { await avancer(x.ids, "en-preparation"); await avancer(x.ids, "prete"); await api("POST", `${e}/commandes/${x.commandeId}/servir`, { lignes: x.ids }); });
    if (n === 11) await ok("annulations", "annulation d'un plat envoyé", async () => { await api("DELETE", `${e}/commandes/${x.commandeId}/lignes/${x.ids[x.ids.length - 1]}`, { raison: "Le client a changé d'avis après l'envoi" }); return true; });
    if (n === 3 || n === 14) await ok("remises", "remise", async () => { await api("POST", `${e}/commandes/${x.commandeId}/remises`, n === 3 ? { sorte: "pourcent", valeur: 10, raison: "Anniversaire du client" } : { sorte: "montant", valeur: 500, raison: "Attente trop longue en salle" }); return true; });
    if (n === 7 || n === 16) await ok("offerts", "plat offert", async () => { await api("PUT", `${e}/commandes/${x.commandeId}/lignes/${x.ids[0]}/offert`, { raison: n === 7 ? "Erreur de cuisson, geste commercial" : "Dessert offert à une table d'habitués" }); return true; });
    const total = await reste(x.commandeId);
    const moyen = moyens[n % moyens.length], pourboire = n % 3 === 0 ? 0 : auHasard([100, 150, 200, 300, 500]);
    const reglee = await essai(`paiement ${n}`, async () => {
      if (n % 6 === 0 && total > 1000) { // addition partagée entre deux moyens
        const part = Math.round(total * 0.4);
        await api("POST", `${e}/commandes/${x.commandeId}/paiements`, { montant: part, moyen: "Espèces", pourboire: 0 });
        await api("POST", `${e}/commandes/${x.commandeId}/paiements`, { montant: total - part, moyen: "Visa", pourboire });
      } else await api("POST", `${e}/commandes/${x.commandeId}/paiements`, { montant: total, moyen, pourboire });
      return true;
    });
    if (reglee) {
      await essai("libérer", () => api("POST", `${e}/commandes/${x.commandeId}/liberer`, {}));
      commandesPayees.push(x.commandeId); compte("additionsReglees");
    }
  }
  void abandonnee;

  // ============================================================ Accueil : clients, réservations, file d'attente
  const clients = [];
  for (let i = 0; i < 40; i++) {
    const nom = `${PRENOMS[i]} ${NOMS[i]}`, mail = `${slug(PRENOMS[i])}.${slug(NOMS[i])}@exemple.test`;
    const x = await essai(`client ${nom}`, () => api("POST", `${e}/clients`, { nom, email: i % 9 === 8 ? null : mail, telephone: i % 7 === 6 ? null : telBE(i),
      allergies: i % 5 === 2 ? ALLERGIES[i % ALLERGIES.length] : null, preferences: i % 4 === 1 ? PREFERENCES[i % PREFERENCES.length] : null,
      etiquettes: i < 8 ? ["habitué"] : i % 11 === 3 ? ["vip"] : i % 13 === 5 ? ["entreprise"] : [] }));
    if (!x) continue;
    compte("clients");
    clients.push({ id: x.id, nom, email: mail, telephone: telBE(i), i });
    if (i % 3 !== 2) await essai("consentement e-mail", () => api("PUT", `${e}/clients/${x.id}/consentements/email`, { accord: true }));
    if (i % 2 === 0) await essai("consentement SMS", () => api("PUT", `${e}/clients/${x.id}/consentements/sms`, { accord: true }));
    if (i % 4 === 0) await essai("note", () => api("POST", `${e}/clients/${x.id}/notes`, { texte: NOTES[(i / 4) % NOTES.length] }));
  }
  // Réservations : le carnet d'hier, d'aujourd'hui (midi et soir) et des jours à venir
  const cl = (k) => clients[k] ?? { nom: `${PRENOMS[k]} ${NOMS[k]}`, email: `${slug(PRENOMS[k])}.${slug(NOMS[k])}@exemple.test`, telephone: telBE(k), i: k };
  const resa = async (k, j, heure, couverts, o = {}) => {
    const c = cl(k);
    return essai(`réservation ${c.nom} ${jour(j)} ${heure}`, () => api("POST", `${e}/reservations`, { nom: c.nom, couverts, date: jour(j), heure, email: c.email, telephone: c.telephone, demandes: o.demandes, accords: { email: true, sms: k % 2 === 0 }, listeAttente: o.listeAttente, forcer: true }));
  };
  const marquer = async (res, etat) => res && essai(`marquer ${etat}`, () => api("PUT", `${e}/reservations/${res.id ?? res.reservationId}/etat`, { etat }));
  // L'API refuse une réservation dont l'heure est passée : pas de carnet d'hier ni de passages anciens. Aujourd'hui, on prend les créneaux encore à venir.
  const maintenant = new Date();
  let debut = Math.ceil((maintenant.getHours() * 60 + maintenant.getMinutes() + 20) / 30) * 30;
  const creneauxDuJour = [];
  for (let m = debut; m <= 22 * 60 + 30; m += 30) creneauxDuJour.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  const duJour = [[16, 2, null], [17, 3, null], [18, 2, "Table calme si possible"], [19, 5, "Une chaise haute pour un bébé"], [20, 2, null], [21, 4, "Anniversaire de mariage"], [22, 2, "Allergie aux fruits à coque"], [23, 6, "Repas d'équipe, une seule addition"], [24, 2, null], [25, 8, "Groupe, menus dégustation pour tous"], [26, 3, null], [27, 4, null]];
  const resJour = [];
  if (creneauxDuJour.length) for (const [i, [k, n, d]] of duJour.entries()) {
    const x = await resa(k, 0, creneauxDuJour[i % creneauxDuJour.length], n, d ? { demandes: d } : {});
    if (x) { resJour.push(x); compte("reservationsAujourdhui"); }
  }
  await marquer(resJour[0], "arrivee"); await marquer(resJour[1], "arrivee");
  if (resJour[4]) await essai("annuler", async () => { await api("PUT", `${e}/reservations/${resJour[4].id ?? resJour[4].reservationId}/etat`, { etat: "annulee" }); compte("reservationsAnnulees"); });
  if (creneauxDuJour.length) { await resa(32, 0, creneauxDuJour[Math.min(2, creneauxDuJour.length - 1)], 4, { listeAttente: true }) && compte("listeAttente"); await resa(33, 0, creneauxDuJour[0], 3, { listeAttente: true }) && compte("listeAttente"); }
  // Les jours à venir
  const avenir = [[1, 34, "12:30", 2], [1, 35, "19:30", 4], [1, 36, "20:00", 2], [1, 37, "20:30", 5], [2, 38, "12:00", 3], [2, 39, "19:30", 2], [2, 0, "20:00", 4], [3, 1, "19:00", 6], [3, 2, "20:30", 2], [3, 13, "12:30", 2], [4, 3, "20:00", 8], [4, 14, "19:30", 3],
    [5, 4, "20:00", 2], [5, 15, "20:30", 4], [5, 8, "19:30", 2], [6, 5, "12:30", 6], [6, 9, "20:00", 2], [7, 10, "19:00", 4], [7, 11, "20:00", 2], [8, 12, "12:30", 3]];
  const futures = [];
  for (const [j, k, h, n] of avenir) { const x = await resa(k, j, h, n, n >= 6 ? { demandes: n === 8 ? "Repas de famille, une personne en fauteuil" : "Table ensemble" } : {}); if (x) { futures.push(x); compte("reservationsAVenir"); } }
  await resa(16, 2, "20:00", 4, { listeAttente: true }) && compte("listeAttente");
  if (futures[3]) await essai("annulation à venir", async () => { await api("PUT", `${e}/reservations/${futures[3].id ?? futures[3].reservationId}/etat`, { etat: "annulee" }); compte("reservationsAnnulees"); });
  // File d'attente : quelques groupes maintenant
  const file = [];
  for (const [nom, n, tel, sms] of [["Famille Verhaegen", 4, "0478 21 43 65", true], ["Mme Lecocq", 2, "0495 33 12 08", true], ["Les collègues de Marc", 5, null, false], ["M. Bertrand", 1, "0471 80 91 22", true], ["Camille et Léo", 2, "0486 55 70 14", true], ["Famille Aksoy", 6, "0472 66 18 03", false]]) {
    const x = await ok("fileAttente", `file ${nom}`, () => api("POST", `${e}/file-d-attente`, { nom, couverts: n, telephone: tel, accordSms: sms }));
    if (x) file.push(x);
  }
  if (file[0]) await essai("prévenir", () => api("POST", `${e}/file-d-attente/${file[0].id}/prevenir`, {}));
  if (file[5]) await essai("quitter la file", () => api("DELETE", `${e}/file-d-attente/${file[5].id}`));

  // ============================================================ Commande en ligne
  await essai("réglages commande en ligne", () => api("PUT", `${e}/commande-en-ligne/reglages`, {
    retrait: true, livraison: true, delaiPreparation: 20, delaiLivraison: 20, pasCreneau: 15, parCreneau: null, joursAvance: 2, minimum: 1500, acceptation: "manuelle",
    zones: [{ nom: "Bruxelles-Ville", codesPostaux: ["1000", "1020"], frais: 300 }, { nom: "Ixelles, Saint-Gilles, Etterbeek", codesPostaux: ["1050", "1060", "1040"], frais: 450, minimum: 2500 }, { nom: "Schaerbeek, Uccle", codesPostaux: ["1030", "1180"], frais: 600, minimum: 3000 }] }));
  const boutique = await essai("lien de commande", () => api("GET", `${e}/commande-en-ligne`));
  const lien = boutique?.lien;
  const prenomsEnLigne = [["Lucie Renaud", "0473 11 22 33"], ["Hamid Benali", "0486 40 50 60"], ["Sandra Pirotte", "0479 70 80 90"], ["Yannick Delcourt", "0496 12 34 12"], ["Margaux Lemaire", "0471 22 33 44"], ["Arnaud Staelens", "0485 66 77 88"], ["Tiphaine Bovy", "0474 90 80 70"], ["Joris Vermeulen", "0498 31 41 51"],
    ["Nadia El Amrani", "0477 16 18 20"], ["Paul Delhaye", "0489 98 76 54"], ["Clara Maertens", "0472 54 32 10"], ["Éric Hannecart", "0495 01 02 03"], ["Salomé Wauters", "0484 65 43 21"], ["Rémi Dethier", "0470 19 28 37"]];
  const enLigne = [];
  const platsEnLigne = [...entrees.slice(0, 3), ...platsPrincipaux.filter((n) => n !== "Risotto aux cèpes"), ...desserts];
  for (const [k, [nom, tel]] of prenomsEnLigne.entries()) {
    const livraison = k % 3 === 2;
    const corps = { mode: livraison ? "livraison" : "retrait", client: { nom, telephone: tel, email: `${slug(nom)}@exemple.test` }, allergies: k === 4 ? "Allergique aux crustacés" : undefined,
      lignes: [ligne(auHasard(platsEnLigne)), ligne(auHasard(platsEnLigne), { quantite: alea(1, 2) }), ligne(auHasard(desserts))].map((l) => ({ ...l, couvert: undefined })),
      ...(livraison ? { adresse: auHasard([{ rue: "Rue Haute 120", codePostal: "1000" }, { rue: "Chaussée d'Ixelles 85", codePostal: "1050" }, { rue: "Avenue Louise 210", codePostal: "1050" }, { rue: "Rue de Livourne 14", codePostal: "1060" }, { rue: "Avenue de Roodebeek 33", codePostal: "1030" }]) } : {}) };
    if (k === 6) corps.formules = []; // pas de formule : le panier est fait de plats
    const x = await essai(`commande en ligne ${nom}`, () => api("POST", `/c/${lien}/commandes`, corps));
    if (!x) continue;
    // k === 12 : le paiement est refusé ; k === 13 : le client abandonne avant de payer
    if (k === 13) { enLigne.push({ k, suivi: x.suivi, numero: x.numero, paye: false }); compte("commandesEnLigneNonPayees"); continue; }
    const resultat = k === 12 ? "echoue" : "reussi";
    await essai("paiement simulé", async () => { await api("POST", `/suivi/${x.suivi}/paiement/simuler`, { resultat }); if (resultat === "reussi") await api("POST", `/suivi/${x.suivi}/paiement/confirmer`); });
    enLigne.push({ k, suivi: x.suivi, numero: x.numero, paye: resultat === "reussi" });
    compte("commandesEnLigne");
  }
  // Le tri : les premières restent « à accepter » ; les suivantes sont acceptées, préparées, prêtes, retirées, refusées
  const liste = await essai("liste en ligne", () => api("GET", `${e}/commande-en-ligne/commandes`));
  const toutes = Array.isArray(liste) ? liste : [...Object.values(liste ?? {}).flat()];
  const parNumero = Object.fromEntries(toutes.map((c) => [c.numero, c]));
  const payees = enLigne.filter((c) => c.paye);
  const cible = (i) => parNumero[payees[i]?.numero];
  const bons = async () => api("GET", `${e}/cuisine/bons`);
  for (const i of [4, 5, 6, 7, 8, 9, 10]) { const c = cible(i); if (c) await essai(`accepter ${c.numero}`, () => api("POST", `${e}/commande-en-ligne/commandes/${c.id}/accepter`)); }
  const bs = await essai("bons", bons);
  const lignesDe = (c) => (bs ?? []).filter((b) => b.commandeId === c?.id).flatMap((b) => b.lignes.map((l) => l.id));
  for (const i of [5, 6]) { const ids = lignesDe(cible(i)); if (ids.length) await essai("en préparation", () => avancer(ids, "en-preparation")); }
  for (const i of [7, 8, 9, 10]) { const ids = lignesDe(cible(i)); if (ids.length) await essai("prête", () => avancer(ids, "prete")); }
  for (const i of [9, 10]) { const c = cible(i); if (c) await ok("commandesEnLigneRetirees", "retirer", async () => { await api("POST", `${e}/commandes-pretes/${c.id}/retirer`); return true; }); }
  for (const [i, raison] of [[2, "Plat épuisé ce soir, nous sommes désolés"], [3, "Trop de commandes en cuisine, créneau impossible"]]) { const c = cible(i); if (c) await ok("commandesEnLigneRefusees", "refuser", async () => { await api("POST", `${e}/commande-en-ligne/commandes/${c.id}/refuser`, { raison }); return true; }); }
  await essai("écran commande prête", () => api("PUT", `${e}/commandes-pretes/reglages`, { afficher: "prenom", son: true }));

  // ============================================================ Factures : quelques additions réglées, un avoir
  const clientsFacture = [
    { nom: "Cabinet Delvigne & Associés", adresse: "Avenue Louise 54", codePostal: "1050", ville: "Bruxelles", pays: "BE", numeroTva: "BE0412345678", email: "compta@delvigne.exemple.test" },
    { nom: "Agence Pixel Nord SRL", adresse: "Rue Dansaert 72", codePostal: "1000", ville: "Bruxelles", pays: "BE", numeroTva: "BE0876543210", email: "factures@pixelnord.exemple.test" },
    { nom: "Mme Véronique Dusart", adresse: "Rue de la Loi 200", codePostal: "1040", ville: "Etterbeek", pays: "BE", email: "veronique.dusart@exemple.test" },
    { nom: "Fondation Les Amis du Sablon", adresse: "Place du Grand Sablon 9", codePostal: "1000", ville: "Bruxelles", pays: "BE", numeroTva: "BE0555666777", email: "tresorerie@amis-sablon.exemple.test" },
    { nom: "Bureau d'études Marchal SA", adresse: "Boulevard du Souverain 280", codePostal: "1160", ville: "Auderghem", pays: "BE", numeroTva: "BE0233445566", email: "admin@marchal-etudes.exemple.test" },
  ];
  const emises = [];
  for (const [k, cf] of clientsFacture.entries()) {
    if (!commandesPayees[k * 3]) continue;
    const x = await ok("factures", `facture ${cf.nom}`, () => api("POST", `${e}/commandes/${commandesPayees[k * 3]}/facture`, cf));
    if (x) emises.push(x);
  }
  if (emises[1]) await ok("avoirs", "avoir", () => api("POST", `${e}/factures/${emises[1].id ?? emises[1].factureId}/avoir`, { raison: "Plat refusé par le client : erreur de commande, restaurant remboursé" }));
  if (emises[0]) await essai("envoyer la facture", () => api("POST", `${e}/factures/${emises[0].id ?? emises[0].factureId}/envoyer`, {}));

  // ============================================================ Carte : ruptures et épuisements (en dernier, pour ne pas bloquer les services ci-dessus)
  for (const nom of ["Carbonade flamande, frites", "Filet de bar, beurre blanc", "Tiramisu au spéculoos"]) await ok("platsEpuises", `épuiser ${nom}`, async () => { await api("PUT", `${e}/carte/plats/${id(nom)}/epuise`, { epuise: true }); return true; });
  await ok("ruptures", "rupture du parmesan", () => api("POST", `${e}/carte/ingredients/${ing["Parmesan"]}/rupture`));
  await ok("platsReactives", "risotto réactivé", () => api("PUT", `${e}/carte/plats/${id("Risotto aux cèpes")}/reactivation`, { ingredientId: ing["Parmesan"], remplacantId: ing["Pecorino"], message: "Aujourd'hui, le parmesan est remplacé par du pecorino." }));

  // Deuxième inventaire : en cours, à moitié compté
  const inv2 = await essai("inventaire en cours", async () => {
    const { id: inv } = await api("POST", `${e}/stocks/inventaire`);
    for (const nom of ["Tomates", "Crème", "Bœuf charolais", "Œuf", "Beurre", "Moules", "Farine", "Café en grains"]) await essai(`comptage ${nom}`, () => api("PUT", `${e}/stocks/inventaires/${inv}/comptages`, { ingredientId: ing[nom], quantite: Math.round((niveau[nom] ?? 1000) * 0.6) }));
    return inv;
  });
  if (inv2) compte("inventairesEnCours");
  return r;
}
