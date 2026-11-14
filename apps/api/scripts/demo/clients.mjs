// Lot « clients » : fidélité, campagnes, soirées, événements privés, mise en place, hygiène, anti-gaspillage, dépenses, prévisions.
// Tout passe par l'API, comme le ferait un écran. Voir apps/api/scripts/demo/outils.mjs.
import { auHasard, instant, jour } from "./outils.mjs";

const NOMS = [
  ["Camille Dubois", "0471 23 45 61", 1], ["Thomas Lambert", "0472 11 22 33", 1], ["Sophie Peeters", "0473 45 67 89", 1], ["Nicolas Janssens", "0474 56 78 90", 1], ["Léa Maes", "0475 12 34 56", 1],
  ["Julien Willems", "0476 98 76 54", 1], ["Marie Claes", "0477 65 43 21", 1], ["Antoine Jacobs", "0478 32 10 98", 1], ["Emma Mertens", "0479 87 65 43", 1], ["Hugo Goossens", "0470 44 55 66", 1],
  ["Charlotte Wouters", "0471 77 88 99", 1], ["Maxime Dupont", "0472 90 12 34", 1], ["Laura De Smet", "0473 21 43 65", 1], ["Pierre Vandenberghe", "0474 10 20 30", 1], ["Inès Hendrickx", "0475 66 77 88", 1],
  ["Olivier Lemaire", "0476 13 57 90", 1], ["Julie Michiels", "0477 24 68 13", 1], ["Benoît Carlier", "02 511 42 17", 0],
];
const slug = (n) => n.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]+/g, ".");
const ajouterJours = (j, n) => new Date(Date.parse(j + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const isoMoisDe = (n) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };

export async function semer(ctx) {
  const { api, e, essai } = ctx;
  const R = {};
  const compte = (k, n = 1) => { R[k] = (R[k] ?? 0) + n; };
  const g = (chemin) => api("GET", e + chemin);
  const tentative = async (nom, k, fn) => { const r = await essai(nom, fn); if (r !== null) compte(k); return r; };

  // ---------- Base : les clients, la carte, les tables
  console.log("Clients");
  let fiches = await g("/clients");
  if (fiches.length < 15) {
    for (const [nom, tel, sms] of NOMS) {
      if (fiches.some((f) => f.nom === nom)) continue;
      const id = await essai(`client ${nom}`, async () => (await api("POST", `${e}/clients`, { nom, telephone: tel.replace(/ /g, ""), email: `${slug(nom)}@exemple.test`,
        etiquettes: auHasard([[], [], ["habitué"], ["VIP"], ["groupe"]]), allergies: auHasard([null, null, null, "Gluten", "Arachides", "Lactose"]) })).id);
      if (id) {
        await essai("accord e-mail", () => api("PUT", `${e}/clients/${id}/consentements/email`, { accord: true }));
        if (sms) await essai("accord sms", () => api("PUT", `${e}/clients/${id}/consentements/sms`, { accord: true }));
      }
    }
    fiches = await g("/clients");
  } else {
    // des fiches créées par un autre lot peuvent n'avoir aucun accord : on en donne aux deux tiers
    for (const f of fiches.slice(0, 12)) {
      await essai("accord e-mail", () => api("PUT", `${e}/clients/${f.id}/consentements/email`, { accord: true }));
      if (f.telephone) await essai("accord sms", () => api("PUT", `${e}/clients/${f.id}/consentements/sms`, { accord: true }));
    }
  }
  R.clients = fiches.length;
  const avecTel = fiches.filter((f) => f.telephone);

  const carte = await g("/carte");
  const plats = carte.filter((p) => !(p.groupes ?? []).some((x) => x.choixMin > 0));
  const platsCuisine = plats.filter((p) => p.prix.surPlace >= 1200);
  const plan = await g("/plan");
  const tables = (plan.tables ?? plan.zones?.flatMap((z) => z.tables) ?? []).filter((t) => t.nom);
  let tourTable = 0;

  // Une addition : une table, des plats, envoyée en cuisine. Rend { commandeId, total }.
  async function addition(nbCouverts = 2, nbPlats = 3) {
    let commandeId = null;
    for (let essais = 0; essais < tables.length && !commandeId; essais++) {
      const t = tables[tourTable++ % tables.length];
      try { commandeId = (await api("POST", `${e}/plan/tables/${t.id}/ouvrir`, { couverts: nbCouverts })).commandeId; } catch (err) { if (err.statut !== 409) throw err; }
    }
    if (!commandeId) throw new Error("aucune table libre");
    for (let i = 0; i < nbPlats; i++) await api("POST", `${e}/commandes/${commandeId}/lignes`, { platId: auHasard(platsCuisine.length ? platsCuisine : plats).id, quantite: 1 + (i % 2) });
    await api("POST", `${e}/commandes/${commandeId}/envoyer`, {});
    return commandeId;
  }
  const totalDe = async (cid) => { const c = await g(`/commandes/${cid}`); return c.addition?.reste ?? c.addition?.total ?? c.total; };
  const regler = async (cid, pourboire = 0) => { const reste = await totalDe(cid); await api("POST", `${e}/commandes/${cid}/paiements`, { montant: reste, moyen: auHasard(["carte", "especes"]), pourboire }); await api("POST", `${e}/commandes/${cid}/liberer`, {}); };

  // ---------- Fidélité
  console.log("Fidélité");
  await essai("réglages fidélité", () => api("PUT", `${e}/fidelite/reglages`, { mode: "points", pointsParEuro: 1, visiteMinimum: 1500, validiteMois: 1, carteValiditeMois: 12 }));
  const recs = {};
  for (const [nom, cout, sorte, valeur] of [["Un café offert", 40, "montant", 250], ["Un dessert offert", 80, "montant", 900], ["5 € de réduction", 100, "montant", 500], ["Un apéritif offert", 120, "montant", 800], ["10 % sur l'addition", 200, "pourcent", 10]]) {
    const r = await tentative(`récompense ${nom}`, "recompenses", () => api("POST", `${e}/fidelite/recompenses`, { nom, cout, sorte, valeur }));
    if (r) recs[nom] = r.id;
  }
  // des visites payées avec le client rattaché : les points arrivent quand l'addition est réglée
  const visites = [5, 4, 4, 3, 3, 3, 2, 2, 2, 1, 1, 1];
  const clientsFid = avecTel.slice(0, visites.length);
  for (const [i, f] of clientsFid.entries()) {
    for (let v = 0; v < visites[i]; v++) {
      await tentative(`visite de ${f.nom}`, "additionsFidelite", async () => {
        const cid = await addition(2 + (v % 3), 2 + (v % 3));
        await api("POST", `${e}/commandes/${cid}/fidelite/client`, { telephone: f.telephone, nom: f.nom });
        await regler(cid, v === 0 ? 300 : 0);
        return true;
      });
    }
  }
  await new Promise((r) => setTimeout(r, 2500)); // laisse le distributeur d'événements créditer les points
  // des récompenses utilisées sur de nouvelles additions
  for (const [i, f] of clientsFid.slice(0, 4).entries()) {
    const carteClient = await essai("carte fidélité", () => api("GET", `${e}/fidelite/carte?ficheId=${f.id}`));
    const recId = [recs["Un café offert"], recs["Un dessert offert"], recs["5 € de réduction"], recs["Un café offert"]][i];
    if (!carteClient || !recId) continue;
    await tentative(`récompense utilisée par ${f.nom}`, "recompensesUtilisees", async () => {
      const cid = await addition(2, 3);
      await api("POST", `${e}/commandes/${cid}/fidelite/recompense`, { ficheId: f.id, recompenseId: recId });
      await api("POST", `${e}/commandes/${cid}/fidelite/client`, { telephone: f.telephone, nom: f.nom });
      await regler(cid);
      return true;
    });
  }

  // anniversaires notés : un aujourd'hui, un cette semaine, les autres répartis
  const auj = new Date();
  const anniv = [[0, 0], [3, 0], [6, 0], [-5, 0], [20, 0], [45, 0], [75, 0], [130, 0], [200, 0], [290, 0]];
  for (const [i, [dec]] of anniv.entries()) {
    const f = fiches[i % fiches.length], d = new Date(auj.getTime() + dec * 86400000);
    await tentative(`anniversaire ${f.nom}`, "anniversaires", () => api("PUT", `${e}/clients/${f.id}/anniversaire`, { mois: d.getMonth() + 1, jour: d.getDate() }));
  }

  // cartes cadeaux : neuves, entamées, épuisées, une annulée
  const neuves = [[5000, "Margaux Delvaux", "Sophie Peeters", "Joyeux anniversaire, régale-toi !"], [10000, "Entreprise Delta", "Équipe commerciale", "Merci pour cette belle année."], [2500, "Noah Lejeune", "Emma Mertens", null]];
  for (const [valeur, acheteurNom, destinataireNom, message] of neuves) {
    await tentative(`carte cadeau ${valeur}`, "cartesCadeaux", () => api("POST", `${e}/cartes-cadeaux`, { valeur, acheteurNom, acheteurEmail: `${slug(acheteurNom)}@exemple.test`, destinataireNom, destinataireEmail: `${slug(destinataireNom)}@exemple.test`, message }));
  }
  const entamee = await tentative("carte cadeau entamée", "cartesCadeaux", () => api("POST", `${e}/cartes-cadeaux`, { valeur: 7500, acheteurNom: "Lucas Marchal", acheteurEmail: "lucas.marchal@exemple.test", destinataireNom: "Alice Marchal" }));
  if (entamee) await tentative("paiement par carte (partiel)", "cartesUtilisees", async () => { const cid = await addition(2, 3); await api("POST", `${e}/commandes/${cid}/carte-cadeau`, { code: entamee.code, montant: 2400 }); await regler(cid); return true; });
  const epuisee = await tentative("carte cadeau épuisée", "cartesCadeaux", () => api("POST", `${e}/cartes-cadeaux`, { valeur: 2000, acheteurNom: "Zoé Hermans", acheteurEmail: "zoe.hermans@exemple.test" }));
  if (epuisee) await tentative("paiement par carte (solde)", "cartesUtilisees", async () => { const cid = await addition(2, 3); await api("POST", `${e}/commandes/${cid}/carte-cadeau`, { code: epuisee.code }); await regler(cid); return true; });
  const annulee = await tentative("carte cadeau annulée", "cartesCadeaux", () => api("POST", `${e}/cartes-cadeaux`, { valeur: 3000, acheteurNom: "Victor Renard", acheteurEmail: "victor.renard@exemple.test" }));
  if (annulee) await essai("annulation carte", () => api("POST", `${e}/cartes-cadeaux/${annulee.id}/annuler`, { raison: "Vendue par erreur, remboursée au client" }));
  // une carte achetée en ligne, payée (prestataire simulé)
  const jetonPublic = (await essai("adresse publique", () => g("/reservations/adresse")))?.jeton;
  if (jetonPublic) await tentative("achat en ligne d'une carte", "cartesCadeaux", async () => {
    const a = await api("POST", `/cartes-cadeaux-public/${jetonPublic}/achat`, { valeur: 4000, acheteurNom: "Élodie Fontaine", acheteurEmail: "elodie.fontaine@exemple.test", destinataireNom: "Papa", message: "Bon appétit !" });
    return api("POST", `/cartes-cadeaux-public/${jetonPublic}/achat/${a.achatId}/confirmer`, {});
  });

  // des additions encore ouvertes pour montrer le rattachement en caisse
  for (let i = 0; i < 2; i++) await essai("addition ouverte", () => addition(2, 2));

  // ---------- Campagnes
  console.log("Campagnes");
  await essai("réglages d'envoi", () => api("PUT", `${e}/campagnes-reglages`, { expediteurNom: "Le Comptoir des Halles", adresseReponse: "bonjour@exemple.test", frequenceMax: 4, frequenceJours: 30 }));
  const modeles = [
    ["Nouveau menu de saison", "email", "Le menu d'automne est arrivé", "Bonjour {prenom}, nous avons mis à la carte la blanquette de veau et le risotto aux cèpes. Réservez votre table, nous serons ravis de vous retrouver."],
    ["On ne vous a pas vus depuis longtemps", "email", "Vous nous manquez", "Bonjour {prenom}, cela fait un moment ! Pour fêter vos retrouvailles, un café vous est offert à votre prochaine visite."],
    ["Joyeux anniversaire", "email", "Joyeux anniversaire {prenom}", "Toute l'équipe vous souhaite un très bel anniversaire. Un dessert vous est offert cette semaine, sur présentation de ce message."],
    ["Rappel de réservation", "sms", "", "Bonjour {prenom}, votre table vous attend. Répondez à ce message pour la modifier."],
    ["Soirée à thème", "sms", "", "{prenom}, notre prochaine soirée dégustation approche : il reste quelques places. Réservez vite !"],
  ];
  for (const [nom, canal, sujet, corps] of modeles) await tentative(`modèle ${nom}`, "modeles", () => api("POST", `${e}/campagnes-modeles`, { nom, canal, ...(sujet ? { sujet } : {}), corps }));
  const camp = (o) => api("POST", `${e}/campagnes`, o);
  await tentative("campagne brouillon", "campagnes", () => camp({ nom: "Menu de Noël", canal: "email", groupe: "habitues", parametre: 2, sujet: "Réservez votre repas de Noël", corps: "Bonjour {prenom}, nos menus de fêtes sont prêts. Les tables partent vite : réservez dès maintenant." }));
  await tentative("campagne brouillon sms", "campagnes", () => camp({ nom: "Dernières places Saint-Sylvestre", canal: "sms", groupe: "tous", corps: "{prenom}, il reste quelques tables pour le 31 décembre. Appelez-nous au 02 512 34 56." }));
  const prog = await tentative("campagne programmée", "campagnes", () => camp({ nom: "Soirée dégustation de vins", canal: "email", groupe: "tous", sujet: "Une soirée dégustation vous attend", corps: "Bonjour {prenom}, rejoignez-nous pour une soirée consacrée aux vins de Bourgogne, avec un menu en cinq temps." }));
  if (prog) await essai("programmer", () => api("POST", `${e}/campagnes/${prog.id}/programmer`, { quand: instant(4, 10, 0) }));
  const prog2 = await tentative("campagne programmée sms", "campagnes", () => camp({ nom: "Rappel soirée moules-frites", canal: "sms", groupe: "habitues", corps: "{prenom}, la soirée moules-frites c'est samedi. À très vite !" }));
  if (prog2) await essai("programmer sms", () => api("POST", `${e}/campagnes/${prog2.id}/programmer`, { quand: instant(2, 16, 30) }));
  const envoyee = await tentative("campagne envoyée e-mail", "campagnes", () => camp({ nom: "Ouverture de la terrasse", canal: "email", groupe: "tous", sujet: "La terrasse rouvre ce week-end", corps: "Bonjour {prenom}, la terrasse est de nouveau ouverte du jeudi au dimanche. Venez profiter des beaux jours." }));
  if (envoyee) await essai("envoi", () => api("POST", `${e}/campagnes/${envoyee.id}/envoyer`));
  const envoyee2 = await tentative("campagne envoyée sms", "campagnes", () => camp({ nom: "Offre de la semaine", canal: "sms", groupe: "tous", corps: "{prenom}, cette semaine le dessert est offert pour tout plat du jour commandé. À bientôt !" }));
  if (envoyee2) await essai("envoi sms", () => api("POST", `${e}/campagnes/${envoyee2.id}/envoyer`));
  const auto = await tentative("campagne automatique active", "campagnes", () => camp({ nom: "Joyeux anniversaire", canal: "email", groupe: "anniversaire", automatique: true, heure: 10, fenetreJours: 14, sujet: "Joyeux anniversaire {prenom} !", corps: "Toute l'équipe vous souhaite un très bel anniversaire. Un dessert vous est offert cette semaine." }));
  if (auto) await essai("activer", () => api("POST", `${e}/campagnes/${auto.id}/activer`));
  const autoPause = await tentative("campagne automatique en pause", "campagnes", () => camp({ nom: "Retrouvailles clients perdus de vue", canal: "email", groupe: "perdus", parametre: 3, automatique: true, heure: 11, fenetreJours: 21, sujet: "Vous nous manquez", corps: "Bonjour {prenom}, cela fait un moment. Un café vous attend à votre prochaine visite." }));
  if (autoPause) { await essai("activer", () => api("POST", `${e}/campagnes/${autoPause.id}/activer`)); await essai("pause", () => api("POST", `${e}/campagnes/${autoPause.id}/pause`)); }
  const autoSms = await tentative("campagne automatique sms active", "campagnes", () => camp({ nom: "SMS anniversaire", canal: "sms", groupe: "anniversaire", automatique: true, heure: 9, corps: "Bon anniversaire {prenom} ! Un dessert vous est offert cette semaine." }));
  if (autoSms) await essai("activer sms", () => api("POST", `${e}/campagnes/${autoSms.id}/activer`));
  const ann = await tentative("campagne annulée", "campagnes", () => camp({ nom: "Offre flash annulée", canal: "email", groupe: "tous", sujet: "Offre flash", corps: "Bonjour {prenom}, une offre flash rien que pour vous. Valable ce soir." }));
  if (ann) { await essai("programmer avant annulation", () => api("POST", `${e}/campagnes/${ann.id}/programmer`, { quand: instant(6, 9, 0) })); await essai("annuler campagne", () => api("POST", `${e}/campagnes/${ann.id}/annuler`)); }

  // ---------- Soirées à thème
  console.log("Soirées");
  const fin = (s) => ({ debut: s });
  const soiree = async (o, publier = true) => {
    const s = await api("POST", `${e}/soirees`, o);
    if (publier) await api("POST", `${e}/soirees/${s.id}/publier`);
    return s;
  };
  const acheteurs = ["Alice Renard", "Bruno Lecomte", "Chloé Vandamme", "David Lefèvre", "Elise Collard", "Frédéric Noël", "Gaëlle Dumont", "Henri Martens", "Isabelle Declercq", "Jérôme Pauwels", "Karine Bastin", "Louis Mathieu", "Mélanie Bodart", "Nathan Delcourt", "Océane Gilson", "Patrick Hubert"];
  let nAch = 0;
  // vend un billet par l'adresse publique : réservation, paiement simulé, confirmation. Rend le lien du billet.
  async function vendre(jeton, places, choix = []) {
    const nom = acheteurs[nAch++ % acheteurs.length];
    const r = await api("POST", `/soirees-public/${jeton}/billets`, { nom, email: `${slug(nom)}@exemple.test`, telephone: `0470${String(100000 + nAch * 137).slice(0, 6)}`, places, choix, accords: { email: true } });
    const lien = r.lien ?? r.jeton ?? r.billet?.lien ?? r.billetJeton;
    if (!lien) throw new Error("pas de lien de billet dans la réponse : " + JSON.stringify(r).slice(0, 200));
    await api("POST", `/billets-soiree/${lien}/simuler`, { resultat: "reussi" });
    await api("POST", `/billets-soiree/${lien}/confirmer`);
    return lien;
  }
  // la soirée « passée » : elle commence dans quelques secondes, on y vend des billets et on en valide à l'entrée
  const passee = await tentative("soirée passée", "soirees", () => soiree({ titre: "Soirée jazz et huîtres", description: "Un trio de jazz, des huîtres de Zélande et du vin blanc de Loire.", debut: new Date(Date.now() + 45000), menu: "Six huîtres, tartare de daurade, tarte fine aux pommes, une coupe de vin blanc.", prix: 4800, places: 20, finVentes: new Date(Date.now() + 40000), regle: "non-remboursable" }));
  const billetsPassee = [];
  if (passee) for (const p of [2, 2, 1, 2]) { const l = await essai("billet soirée passée", () => vendre(passee.jeton, p)); if (l) { billetsPassee.push(l); compte("billets"); } }
  if (passee && billetsPassee.length) await essai("valider à l'entrée", async () => {
    const parts = await g(`/soirees/${passee.id}/participants`);
    const codes = JSON.stringify(parts).match(/"code":"([^"]+)"/g)?.map((m) => m.slice(8, -1)) ?? [];
    for (const code of codes.slice(0, 2)) { await api("POST", `${e}/soirees/valider`, { code }); compte("billetsPointes"); }
  });

  const vins = await tentative("soirée en vente (vins)", "soirees", () => soiree({ titre: "Dégustation de vins de Bourgogne", description: "Cinq vins présentés par un vigneron, accompagnés d'un menu en quatre temps.", debut: instant(12, 19, 30), menu: "Gougères, œuf parfait aux cèpes, blanquette de veau, fromages affinés, tarte fine aux pommes.", prix: 6500, places: 40,
    options: [{ nom: "Accord mets et vins", supplement: 2200 }, { nom: "Menu végétarien", supplement: 0 }], regle: "remboursable", limiteAnnulation: instant(7, 12, 0) }));
  if (vins) for (const [p, c] of [[2, [{ nom: "Accord mets et vins", quantite: 2 }]], [4, [{ nom: "Accord mets et vins", quantite: 2 }, { nom: "Menu végétarien", quantite: 1 }]], [2, []], [3, [{ nom: "Menu végétarien", quantite: 1 }]], [2, [{ nom: "Accord mets et vins", quantite: 2 }]]]) {
    if (await essai("billet vins", () => vendre(vins.jeton, p, c))) compte("billets");
  }
  const moules = await tentative("soirée presque complète (moules-frites)", "soirees", () => soiree({ titre: "Soirée moules-frites à volonté", description: "La grande soirée de la rentrée, à partager entre amis.", debut: instant(6, 19, 0), menu: "Moules marinière, parfumées ou à la crème, frites maison à volonté, dessert du jour.", prix: 2900, places: 24, options: [{ nom: "Bière belge à volonté", supplement: 1500 }], regle: "non-remboursable" }));
  if (moules) for (const p of [4, 6, 4, 5, 3]) if (await essai("billet moules-frites", () => vendre(moules.jeton, p))) compte("billets");
  const complete = await tentative("soirée complète", "soirees", () => soiree({ titre: "Table du chef à six mains", description: "Trois chefs, un seul menu. Douze places autour de la table.", debut: instant(9, 20, 0), menu: "Sept services surprise, accords mets et vins compris.", prix: 11000, places: 12, regle: "non-remboursable" }));
  if (complete) { for (const p of [4, 4, 2, 2]) if (await essai("billet table du chef", () => vendre(complete.jeton, p))) compte("billets"); }
  const karaoke = await tentative("soirée en vente (karaoké)", "soirees", () => soiree({ titre: "Soirée karaoké et planches à partager", description: "Chantez, mangez, recommencez.", debut: instant(20, 20, 30), menu: "Planches de charcuteries et de fromages, mini-burgers, une boisson incluse.", prix: 2200, places: 60, regle: "remboursable", limiteAnnulation: instant(15, 12, 0) }));
  if (karaoke) {
    const l1 = await essai("billet karaoké", () => vendre(karaoke.jeton, 2)); if (l1) compte("billets");
    const l2 = await essai("billet karaoké à annuler", () => vendre(karaoke.jeton, 3)); if (l2) { compte("billets"); await tentative("annulation d'un billet", "billetsAnnules", () => api("POST", `/billets-soiree/${l2}/annuler`)); }
    for (const p of [2, 4, 2]) if (await essai("billet karaoké", () => vendre(karaoke.jeton, p))) compte("billets");
  }
  await tentative("soirée brouillon", "soirees", () => soiree({ titre: "Réveillon de la Saint-Sylvestre", description: "Un menu de fête en sept services, musique et coupe de minuit.", debut: instant(47, 20, 0), menu: "Foie gras maison, daurade au citron vert, tartare de bœuf, dessert au chocolat, coupe de minuit.", prix: 12000, places: 50,
    options: [{ nom: "Accord mets et vins", supplement: 3500 }], regle: "non-remboursable" }, false));
  const annSoiree = await tentative("soirée annulée", "soirees", () => soiree({ titre: "Soirée dansante années 80", description: "Une soirée pour danser sur les tubes d'hier.", debut: instant(14, 21, 0), menu: "Buffet froid, deux boissons incluses.", prix: 3500, places: 80, regle: "remboursable", limiteAnnulation: instant(10, 12, 0) }));
  if (annSoiree) { for (const p of [2, 3]) if (await essai("billet soirée annulée", () => vendre(annSoiree.jeton, p))) compte("billets"); await essai("annuler la soirée", () => api("POST", `${e}/soirees/${annSoiree.id}/annuler`, { raison: "Le DJ est malade. Tous les billets sont remboursés." })); }

  // ---------- Événements privés
  console.log("Événements privés");
  await essai("réglages événements", () => api("PUT", `${e}/evenements-reglages`, { acomptePourcent: 30, validiteDevisJours: 30, conditions: "Acompte de 30 % à la confirmation. Annulation gratuite jusqu'à 14 jours avant l'événement ; au-delà, l'acompte reste acquis. Menu et nombre de convives à confirmer 7 jours avant." }));
  const dems = [
    ["groupe", "Isabelle Wauters", "isabelle.wauters@exemple.test", "0471 44 52 10", 18, "Dîner d'anniversaire, plusieurs convives végétariens.", "demande"],
    ["traiteur", "Association Les Marolles", "contact@marolles-asso.exemple.test", "02 513 24 18", 80, "Buffet froid pour notre assemblée annuelle, livraison à la salle Horta.", "demande"],
    ["privatisation", "Cabinet Delvaux et associés", "secretariat@delvaux.exemple.test", "02 514 77 30", 45, "Cocktail dînatoire pour les vingt ans du cabinet.", "demande"],
    ["groupe", "Famille Lenoir", "pascale.lenoir@exemple.test", "0472 38 90 41", 12, "Repas de famille, deux enfants.", "demande"],
    ["groupe", "Équipe Alvéole", "rh@alveole.exemple.test", "0473 82 11 06", 24, "Déjeuner d'équipe, menu unique, deux allergies au gluten.", "devis-envoye"],
    ["privatisation", "Mariage Dubuisson-Aerts", "emilie.dubuisson@exemple.test", "0474 25 63 18", 60, "Repas de mariage, vin d'honneur sur la terrasse.", "devis-envoye"],
    ["traiteur", "Crèche Les Petits Pas", "direction@petitspas.exemple.test", "02 515 02 88", 35, "Goûter de fin d'année pour les parents.", "devis-envoye"],
    ["groupe", "Club de lecture de Saint-Gilles", "club@lecture.exemple.test", "0475 71 19 52", 15, "Dîner mensuel du club.", "devis-envoye"],
    ["privatisation", "Start-up Nimbus", "events@nimbus.exemple.test", "0476 54 08 33", 40, "Lancement de produit, soirée privée.", "annule"],
    ["traiteur", "Mairie de quartier", "evenements@mairie-quartier.exemple.test", "02 516 40 40", 120, "Réception des voeux, buffet debout.", "annule"],
  ];
  const evts = [];
  for (const [i, [sorte, nom, email, telephone, convives, message, cible]] of dems.entries()) {
    const date = jour(9 + i * 6), heure = sorte === "traiteur" ? "12:00" : "19:30";
    const r = await tentative(`événement ${nom}`, "evenements", () => api("POST", `${e}/evenements`, { sorte, nom, email, telephone, date, heure, convives, lieu: sorte === "traiteur" ? "Salle Horta, rue des Alexiens 12, 1000 Bruxelles" : null, message }));
    if (r) evts.push({ id: r.id, cible, convives, sorte, nom });
  }
  const lignesDevis = (ev) => {
    const choix = auHasard([0, 1, 2]);
    const l = [{ platId: plats[choix].id, quantite: ev.convives }, { platId: plats[(choix + 3) % plats.length].id, quantite: ev.convives }, { libelle: "Forfait boissons", quantite: ev.convives, prixUnitaire: 2800, taux: 21 }];
    if (ev.sorte === "privatisation") l.push({ libelle: "Privatisation de la salle (4 heures)", quantite: 1, prixUnitaire: 60000, taux: 21 });
    if (ev.sorte === "traiteur") l.push({ libelle: "Livraison et mise en place", quantite: 1, prixUnitaire: 15000, taux: 21 });
    return l;
  };
  for (const ev of evts) {
    if (ev.cible === "demande") continue;
    const d = await tentative(`devis ${ev.nom}`, "devis", () => api("POST", `${e}/evenements/${ev.id}/devis`, { lignes: lignesDevis(ev) }));
    const devisId = d?.id ?? d?.devisId;
    if (devisId) await essai("envoi du devis", () => api("POST", `${e}/devis/${devisId}/envoyer`, {}));
    // des tâches, cochées ou non
    for (const [k, [libelle, fait]] of [["Faire valider le menu par le client", true], ["Réserver le personnel de salle", false], ["Commander les produits frais", false]].entries()) {
      const t = await tentative(`tâche ${libelle}`, "tachesEvenements", () => api("POST", `${e}/evenements/${ev.id}/taches`, { libelle, echeance: jour(6 + k * 3) }));
      if (t && fait) await essai("cocher tâche", () => api("POST", `${e}/evenements-taches/${t.id}`, { fait: true }));
    }
    if (ev.cible === "annule") await essai("annuler événement", () => api("POST", `${e}/evenements/${ev.id}/annuler`, { raison: auHasard(["Le client a changé de date", "Budget revu à la baisse", "Le client a trouvé une autre salle"]) }));
  }
  // une demande à traiter reçoit des tâches aussi
  if (evts[0]) { const t = await essai("tâche", () => api("POST", `${e}/evenements/${evts[0].id}/taches`, { libelle: "Rappeler le client pour les régimes alimentaires", echeance: jour(2) })); if (t) { compte("tachesEvenements"); await essai("cocher", () => api("POST", `${e}/evenements-taches/${t.id}`, { fait: true })); } }

  // ---------- Stocks minimum pour l'anti-gaspillage et la mise en place (fiches, unités, stock suivi)
  console.log("Stocks suivis");
  const ingr = await g("/fiches-techniques/ingredients");
  const reglesIng = {
    "Burrata": ["piece", 190, 1], "Tomates": ["g", 420, 1000], "Œuf": ["piece", 38, 1], "Cèpes": ["g", 2800, 1000], "Daurade": ["g", 2900, 1000], "Bœuf charolais": ["g", 3800, 1000], "Pommes de terre": ["g", 150, 1000],
    "Riz carnaroli": ["g", 380, 1000], "Parmesan": ["g", 2600, 1000], "Veau": ["g", 2400, 1000], "Crème": ["ml", 310, 1000], "Lait de coco": ["ml", 280, 1000], "Chocolat": ["g", 1800, 1000], "Citron": ["piece", 45, 1], "Noisettes": ["g", 2200, 1000], "Moutarde": ["g", 650, 1000],
  };
  const parNom = new Map(ingr.map((i) => [i.nom, i]));
  const fournisseur = await essai("fournisseur", () => api("POST", `${e}/achats/fournisseurs`, { nom: "Halles du Sablon, grossiste", email: "commandes@halles-sablon.exemple.test", telephone: "02 517 20 20", joursCommande: [1, 4], joursLivraison: [2, 5], minimum: 15000 }));
  const lignesLivraison = [];
  const suivis = [];
  for (const [nom, [unite, centimes, pour]] of Object.entries(reglesIng)) {
    const i = parNom.get(nom);
    if (!i) continue;
    const ok = await essai(`unité de ${nom}`, async () => { await api("PUT", `${e}/fiches-techniques/ingredients/${i.id}`, { unite, prix: { centimes, pour } }); await api("PUT", `${e}/stocks/ingredients/${i.id}`, { suivi: true, seuil: unite === "piece" ? 6 : 1500 }); return true; });
    if (ok) { suivis.push({ nom, id: i.id, unite }); lignesLivraison.push({ ingredientId: i.id, recue: unite === "piece" ? 40 : unite === "ml" ? 6 : 9, prix: centimes, conditionnement: unite === "piece" ? "pièce" : pour === 1000 ? "kg" : "unité", facteur: unite === "piece" ? 1 : pour }); }
  }
  if (fournisseur && lignesLivraison.length) await essai("livraison de stock", () => api("POST", `${e}/achats/livraisons`, { fournisseurId: fournisseur.id, lignes: lignesLivraison }));
  compte("ingredientsSuivis", suivis.length);
  // des fiches techniques pour que la mise en place sache quoi préparer
  const quantite = { "Burrata": 1, "Tomates": 120, "Œuf": 1, "Cèpes": 60, "Daurade": 140, "Bœuf charolais": 180, "Pommes de terre": 250, "Riz carnaroli": 90, "Parmesan": 25, "Veau": 200, "Crème": 50, "Lait de coco": 120, "Chocolat": 70, "Citron": 1, "Noisettes": 20, "Moutarde": 8 };
  for (const p of carte) await essai(`fiche technique ${p.nom}`, async () => {
    const lignes = p.ingredients.filter((x) => suivis.some((s) => s.id === x.id)).map((x) => ({ id: x.id, quantite: quantite[x.nom] ?? 50 }));
    if (lignes.length) await api("PUT", `${e}/fiches-techniques/plats/${p.id}`, { ingredients: lignes });
  });

  // ---------- Mise en place
  console.log("Mise en place");
  await essai("conservation par défaut", () => api("PUT", `${e}/mise-en-place/reglages`, { conservationDefautHeures: 48 }));
  for (const [nom, heures, poste] of [["Crème", 72, "Froid"], ["Tomates", 24, "Froid"], ["Veau", 48, "Chaud"], ["Cèpes", 36, "Chaud"], ["Chocolat", 168, "Pâtisserie"], ["Noisettes", 720, "Pâtisserie"], ["Daurade", 24, "Froid"], ["Moutarde", 720, null]]) {
    const s = suivis.find((x) => x.nom === nom);
    if (s) await tentative(`préparation ${nom}`, "reglagesMiseEnPlace", () => api("PUT", `${e}/mise-en-place/preparations/${s.id}`, { conservationHeures: heures, poste }));
  }
  const etabActuel = (await essai("établissement", () => api("GET", "/etablissements")))?.find((x) => x.id === ctx.etablissement.id);
  if (etabActuel && !etabActuel.reglages?.horaires) await essai("horaires d'ouverture", () => api("PATCH", e, { reglages: { ...etabActuel.reglages, horaires: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((j) => [String(j), [["12:00", "14:30"], ["18:30", "22:30"]]])) } }));
  const nomsRes = ["Famille Vandevelde", "Société Orion", "Anniversaire de Léa", "Table d'amis", "Couple Hanssens", "Repas d'affaires", "Groupe de randonneurs", "Famille Mathy"];
  const reserver = async (date, nom, couverts, heure, tel) => api("POST", `${e}/reservations`, { nom, couverts, date, heure, telephone: tel, forcer: true });
  const joursEssayes = [jour(0), jour(7)];
  const heuresResa = ["12:00", "19:00", "12:30", "20:00", "13:00", "20:30", "19:30", "21:00"];
  for (const j of joursEssayes.slice(1)) for (const [i, nom] of nomsRes.entries()) await tentative(`réservation ${nom} le ${j}`, "reservationsPourLaMiseEnPlace", () => reserver(j, nom, 2 + (i % 3), heuresResa[i], `047${i}${String(200000 + i * 7919).slice(0, 6)}`));
  let listeVue = null;
  for (const j of joursEssayes) {
    const l = await essai(`liste ${j}`, () => api("POST", `${e}/mise-en-place/recalculer`, { jour: j }));
    if (l) {
      const lignes = l.lignes ?? l.postes?.flatMap((p) => p.lignes) ?? [];
      console.log(`  liste du ${j} : ${lignes.length} lignes${l.message ? " (" + l.message + ")" : ""}`);
      if (lignes.length && !listeVue) listeVue = { jour: j, lignes };
    }
  }
  if (listeVue) {
    const { jour: j, lignes } = listeVue;
    for (const l of lignes.slice(0, Math.ceil(lignes.length / 2))) await tentative("ligne cochée", "lignesCochees", () => api("POST", `${e}/mise-en-place/lignes/${l.id}/cocher`, { fait: true }));
    for (const l of lignes.slice(0, 4)) await tentative("ligne affectée", "lignesAffectees", () => api("PUT", `${e}/mise-en-place/lignes/${l.id}/affectation`, { membreId: ctx.membreId }));
    if (lignes[lignes.length - 1]) await tentative("étiquette", "etiquettes", () => api("POST", `${e}/mise-en-place/etiquettes`, { ligneId: lignes[lignes.length - 1].id }));
    await tentative("étiquette libre", "etiquettes", () => api("POST", `${e}/mise-en-place/etiquettes`, { produit: "Sauce au poivre", conservationHeures: 72 }));
    const resteIng = lignes.find((l) => l.ingredientId);
    if (resteIng) await tentative("reste noté", "restes", () => api("POST", `${e}/mise-en-place/restes`, { ingredientId: resteIng.ingredientId, quantite: Math.floor(resteIng.besoin / 3), jour: j }));
  }

  // ---------- Hygiène
  console.log("Hygiène");
  const appareils = {};
  for (const [nom, sorte, min, max] of [["Frigo cuisine", "frigo", 0, 4], ["Frigo bar", "frigo", 0, 7], ["Frigo poissons", "frigo", 0, 2], ["Chambre froide légumes", "frigo", 2, 8], ["Congélateur cuisine", "congelateur", -30, -18], ["Cellule de refroidissement", "congelateur", -40, -18], ["Friteuse 1", "friteuse", null, 25], ["Friteuse 2", "friteuse", null, 25]]) {
    const a = await tentative(`appareil ${nom}`, "appareils", () => api("POST", `${e}/hygiene/appareils`, { nom, sorte, ...(min !== null ? { seuilMin: min } : {}), seuilMax: max, heures: ["09:00", "17:00"] }));
    if (a) appareils[nom] = a.id;
  }
  const taches = [["Plan de travail et planche à découper", "Cuisine", ["11:30", "15:00", "22:30"], []], ["Sol de la cuisine", "Cuisine", ["15:30", "23:00"], []], ["Plonge et lave-vaisselle", "Plonge", ["23:00"], []], ["Tables et chaises", "Salle", ["15:00", "23:00"], []],
    ["Sanitaires clients", "Salle", ["12:00", "18:00", "22:00"], []], ["Hotte et filtres", "Cuisine", ["15:00"], [1]], ["Intérieur des frigos", "Cuisine", ["15:00"], [3]], ["Friteuses : vidange et nettoyage", "Cuisine", ["15:00"], [6]], ["Trancheuse", "Cuisine", ["15:00"], [2, 5]], ["Machine à café", "Bar", ["17:00"], [1, 4]], ["Poubelles et local déchets", "Arrière", ["22:30"], []]];
  const planIds = [];
  for (const [nom, zone, heures, jours] of taches) { const t = await tentative(`tâche ${nom}`, "tachesNettoyage", () => api("POST", `${e}/hygiene/plan`, { nom, zone, heures, jours })); if (t) planIds.push(t.id); }
  // relevés d'aujourd'hui : plusieurs par appareil, dont des hors norme avec action corrective
  const releve = (nom, valeur, extra = {}) => appareils[nom] ? tentative(`relevé ${nom}`, "releves", () => api("POST", `${e}/hygiene/appareils/${appareils[nom]}/releves`, { valeur, ...extra })) : null;
  await releve("Frigo cuisine", 3.2); await releve("Frigo cuisine", 3.8); await releve("Frigo cuisine", 4.6, { commentaire: "Porte restée ouverte pendant la livraison.", actionCorrective: "Porte fermée, température revérifiée une heure plus tard : 3,9 °C." });
  await releve("Frigo bar", 5.1); await releve("Frigo bar", 5.4); await releve("Frigo bar", 8.9, { commentaire: "Compresseur bruyant, température qui monte.", actionCorrective: "Boissons transférées dans le frigo de la cuisine, technicien appelé." });
  await releve("Frigo poissons", 0.8); await releve("Frigo poissons", 1.2); await releve("Chambre froide légumes", 4.5); await releve("Chambre froide légumes", 5.0);
  await releve("Congélateur cuisine", -21.5); await releve("Congélateur cuisine", -20.2); await releve("Congélateur cuisine", -14.8, { commentaire: "Givre important, porte mal fermée.", actionCorrective: "Dégivrage lancé, produits entamés jetés, contrôle demain matin." });
  await releve("Cellule de refroidissement", -32.0); await releve("Cellule de refroidissement", -30.4);
  await releve("Friteuse 1", 14, { huileChangee: false }); await releve("Friteuse 1", 19, { huileChangee: false }); await releve("Friteuse 2", 22.5, { huileChangee: false }); await releve("Friteuse 2", 28, { commentaire: "Huile très foncée, mousse.", actionCorrective: "Huile changée immédiatement.", huileChangee: true });
  for (const [i, id] of planIds.slice(0, 7).entries()) await tentative("nettoyage fait", "nettoyages", () => api("POST", `${e}/hygiene/plan/${id}/faits`, i === 3 ? { conforme: false, commentaire: "Produit de nettoyage épuisé.", actionCorrective: "Nettoyage refait avec le produit du bar, stock à recommander." } : {}));
  // refroidissements et remises en température sur dix jours (l'heure de fin donne la date du relevé)
  const produits = ["Blanquette de veau", "Fond de veau", "Velouté de cèpes", "Risotto de la veille", "Sauce tomate", "Curry de légumes", "Soupe du jour", "Purée de pommes de terre", "Crème pâtissière", "Jus de rôti"];
  const quand = (jPasse, h, m) => new Date(instant(-jPasse, h, m));
  for (const [i, p] of produits.entries()) {
    const jPasse = i, debut = quand(jPasse, 15, 0), horsNorme = i % 4 === 3;
    const fin = new Date(debut.getTime() + (horsNorme ? 175 : 70 + (i % 3) * 15) * 60000);
    await tentative(`refroidissement ${p}`, "refroidissements", () => api("POST", `${e}/hygiene/refroidissements`, { produit: p, tempDebut: 85, debutLe: debut.toISOString(), tempFin: horsNorme ? 14 : 8, finLe: fin.toISOString(),
      ...(horsNorme ? { commentaire: "Bac trop profond, refroidissement trop lent.", actionCorrective: "Produit réparti en bacs peu profonds, consommé dans la journée." } : {}) }));
  }
  for (const [i, p] of ["Blanquette de veau", "Curry de légumes", "Risotto", "Soupe du jour", "Sauce tomate", "Fond de veau", "Lasagnes"].entries()) {
    const debut = quand(i * 1.3, 11, 0), horsNorme = i === 2 || i === 5, fin = new Date(debut.getTime() + (horsNorme ? 40 : 25 + i * 3) * 60000);
    await tentative(`remise en température ${p}`, "remises", () => api("POST", `${e}/hygiene/remises-en-temperature`, { produit: p, temp: horsNorme ? 58 : 72, debutLe: debut.toISOString(), finLe: fin.toISOString(),
      ...(horsNorme ? { commentaire: "Four resté en veille.", actionCorrective: "Réchauffé à nouveau jusqu'à 75 °C, mesuré à cœur." } : {}) }));
  }
  // produits reçus : lots et dates limites (certains reliés à un ingrédient pour l'anti-gaspillage)
  const idDe = (nom) => suivis.find((s) => s.nom === nom)?.id ?? null;
  const recus = [["Burrata", "Burrata 125 g", "BU-24418", 2, "Fromagerie du Val", "12 pièces"], ["Daurade", "Daurade royale entière", "DA-77120", 1, "Poissonnerie Marée Nord", "6 kg"], ["Crème", "Crème fraîche 35 %", "CR-5530", 3, "Laiterie Hesbaye", "10 l"], ["Veau", "Épaule de veau", "VE-1182", 4, "Boucherie Dufrane", "9 kg"],
    ["Bœuf charolais", "Rumsteck charolais", "BO-9201", -1, "Boucherie Dufrane", "7 kg"], ["Tomates", "Tomates anciennes", "TO-3345", 2, "Halles du Sablon", "8 kg"], ["Œuf", "Œufs frais calibre L", "OE-6612", 12, "Ferme du Pré Vert", "180 pièces"], ["Parmesan", "Parmesan 24 mois", "PA-2208", 90, "Halles du Sablon", "3 kg"],
    ["Cèpes", "Cèpes surgelés", "CE-8801", 240, "Maison Sylvestre", "4 kg"], ["Citron", "Citrons verts", "CI-4417", 0, "Halles du Sablon", "3 kg"], ["Lait de coco", "Lait de coco", "LC-3050", 400, "Épicerie Orient", "12 briques"], [null, "Saumon fumé", "SF-6061", 5, "Poissonnerie Marée Nord", "2 kg"], [null, "Jambon blanc", "JB-1103", 6, "Boucherie Dufrane", "3 kg"], [null, "Yaourt grec", "YG-9922", 8, "Laiterie Hesbaye", "24 pots"]];
  for (const [nomIng, produit, lot, dlcJours, fournisseurNom, qte] of recus) await tentative(`produit reçu ${produit}`, "produitsRecus", () => api("POST", `${e}/hygiene/produits-recus`, { produit, lot, dlc: jour(dlcJours), fournisseur: fournisseurNom, quantite: qte, ingredientId: nomIng ? idDe(nomIng) : null }));

  // ---------- Anti-gaspillage
  console.log("Anti-gaspillage");
  const pertes = [["Tomates", 600, "perime", "Trop mûres, abîmées à la livraison"], ["Burrata", 3, "perime", null], ["Crème", 800, "trop-prepare", "Velouté en excès"], ["Bœuf charolais", 350, "erreur", "Tartare mal assaisonné, refait"], ["Pommes de terre", 2500, "trop-prepare", null], ["Riz carnaroli", 900, "trop-prepare", "Risotto du service du soir"],
    ["Veau", 1200, "retour-de-salle", "Blanquette retournée, trop salée"], ["Daurade", 450, "perime", "Dernière tranche, date limite dépassée"], ["Œuf", 6, "casse", "Plateau tombé"], ["Citron", 8, "perime", null], ["Cèpes", 180, "erreur", "Mauvaise cuisson"], ["Chocolat", 150, "casse", "Fondants brûlés"],
    ["Tomates", 1100, "perime", "Caisse oubliée en réserve"], ["Parmesan", 120, "retour-de-salle", null], ["Lait de coco", 400, "perime", "Brique ouverte depuis trois jours"], ["Crème", 500, "perime", null], ["Pommes de terre", 1800, "erreur", "Frites trop colorées"], ["Burrata", 2, "retour-de-salle", "Plat retourné"],
    ["Noisettes", 80, "casse", null], ["Bœuf charolais", 600, "perime", "Barquette ouverte depuis quatre jours"], ["Daurade", 300, "trop-prepare", "Tartare du déjeuner"], ["Veau", 700, "trop-prepare", "Reste de la blanquette du midi"]];
  for (const [nom, q, raison, commentaire] of pertes) {
    const id = idDe(nom);
    if (id) await tentative(`perte ${nom}`, "pertes", () => api("POST", `${e}/anti-gaspillage/pertes`, { ingredientId: id, quantite: q, raison, commentaire }));
  }

  // ---------- Dépenses
  console.log("Dépenses");
  const cats = await g("/depenses/categories");
  const cat = async (nom, sorte) => { const f = cats.find((c) => c.nom.toLowerCase() === nom.toLowerCase()); if (f) return f.id; const r = await essai(`catégorie ${nom}`, () => api("POST", `${e}/depenses/categories`, { nom, sorte })); if (r) compte("categories"); return r?.id; };
  const C = { loyer: await cat("Loyer", "fixe"), energie: await cat("Énergie", "fixe"), assurance: await cat("Assurances", "fixe"), abonnements: await cat("Abonnements", "fixe"), marchandises: await cat("Marchandises", "variable"), boissons: await cat("Boissons", "variable"),
    entretien: await cat("Entretien et réparations", "variable"), marketing: await cat("Communication", "variable"), fournitures: await cat("Fournitures", "variable"), honoraires: await cat("Honoraires comptables", "fixe") };
  const R2 = (nom, cle, montant, jourDuMois, frequence, debutMois) => C[cle] && tentative(`récurrente ${nom}`, "recurrentes", () => api("POST", `${e}/depenses/recurrentes`, { categorieId: C[cle], libelle: nom, montant, frequence, jourDuMois, debut: `${isoMoisDe(debutMois)}-01` }));
  await R2("Loyer du local", "loyer", 240000, 1, "mensuelle", -8); await R2("Électricité et gaz", "energie", 68000, 5, "mensuelle", -8); await R2("Assurance incendie et responsabilité", "assurance", 126000, 10, "trimestrielle", -8);
  await R2("Logiciels et abonnements", "abonnements", 8900, 3, "mensuelle", -8); await R2("Musique d'ambiance", "abonnements", 3500, 15, "mensuelle", -8); await R2("Comptable", "honoraires", 38000, 20, "mensuelle", -8); await R2("Assurance du matériel", "assurance", 54000, 12, "annuelle", -8);
  const modelesCharges = [["marchandises", "Commande Halles du Sablon", 84000, 120000], ["marchandises", "Boucherie Dufrane", 52000, 98000], ["marchandises", "Poissonnerie Marée Nord", 31000, 64000], ["boissons", "Brasserie artisanale, fûts", 28000, 46000], ["boissons", "Vins du Domaine, caisses", 39000, 72000],
    ["entretien", "Réparation du lave-vaisselle", 18500, 32000], ["entretien", "Remplacement du joint de la chambre froide", 9500, 14000], ["marketing", "Impression des menus", 12000, 21000], ["fournitures", "Produits d'entretien et serviettes", 7600, 15400], ["marketing", "Campagne sponsorisée", 15000, 25000]];
  for (let m = 0; m < 3; m++) for (const [i, [k, libelle, mini, maxi]] of modelesCharges.entries()) {
    if (!C[k]) continue;
    const j = Math.max(0, m * 30 + 2 + i * 3 - (m === 0 ? 2 : 0)), montant = mini + Math.floor(((i * 7919 + m * 104729) % (maxi - mini)) / 100) * 100;
    await tentative(`charge ${libelle}`, "charges", () => api("POST", `${e}/depenses/charges`, { categorieId: C[k], libelle: `${libelle}${m ? "" : " (ce mois-ci)"}`, montant, jour: jour(-j) }));
  }
  for (const n of [-1, -2]) await tentative(`paie ${isoMoisDe(n)}`, "moisDePaie", () => api("PUT", `${e}/depenses/personnel/${isoMoisDe(n)}`, { montant: n === -1 ? 1845000 : 1790000 }));
  await essai("solde de trésorerie", () => api("PUT", `${e}/depenses/solde`, { solde: 2735000, le: jour(0) }));

  // ---------- Prévisions
  console.log("Prévisions");
  for (const [dj, nom, effet] of [[3, "Marché de Noël sur la place", 25], [6, "Match des Diables Rouges", 35], [9, "Travaux dans la rue du Marché aux Herbes", -20], [11, "Jour férié", -30], [14, "Concert à la Grand-Place", 30], [18, "Salon professionnel au Palais des Expositions", 20], [22, "Grève des transports", -25], [27, "Illuminations de fin d'année", 15]])
    await tentative(`événement local ${nom}`, "evenementsLocaux", () => api("POST", `${e}/previsions/evenements`, { jour: jour(dj), nom, effet }));
  const prev = await essai("prévisions de la semaine", () => g("/previsions"));
  if (prev) compte("previsionsCalculees");
  return R;
}
