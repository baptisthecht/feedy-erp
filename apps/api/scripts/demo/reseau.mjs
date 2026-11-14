// Lot « reseau » : Paie, Groupe, Connexions, Plateformes de livraison, Marques virtuelles, Livraison, Bornes, Hôtels, Site du restaurant.
// Tout passe par l'API, comme le ferait un écran. Voir apps/api/scripts/demo/outils.mjs pour ce que contient ctx.
import { jour } from "./outils.mjs";

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const eur = (c) => `${(c / 100).toFixed(2).replace(".", ",")} €`;
/** Le dernier morceau d'une adresse : le lien, le jeton… */
const dernier = (url) => String(url).replace(/[?#].*$/, "").split("/").filter(Boolean).pop();
/** Un instant à Bruxelles : heure d'été du 29 mars au 25 octobre 2026. */
const iso = (j, h = 12, m = 0) => {
  const off = j >= "2026-03-29" && j < "2026-10-25" ? "+02:00" : "+01:00";
  return `${j}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00${off}`;
};
const ajouter = (j, n) => new Date(Date.parse(`${j}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const joursDe = (debut, fin) => { const l = []; for (let j = debut; j <= fin; j = ajouter(j, 1)) l.push(j); return l; };
const joursSemaine = (j) => new Date(`${j}T12:00:00Z`).getUTCDay(); // 0 = dimanche
const lundiDe = (j) => ajouter(j, -((joursSemaine(j) + 6) % 7));

/** Une ligne de commande pour ce plat, avec la première option de chaque choix obligatoire (le tartare demande son accompagnement). */
const ligne = (p, quantite = 1) => ({ platId: p.id, quantite, options: (p.groupes ?? []).filter((g) => (g.choixMin ?? 0) >= 1).flatMap((g) => g.options.slice(0, g.choixMin).map((o) => o.id)) });

export async function semer(ctx) {
  const { api, essai, e, etablissement } = ctx;
  const bilan = {};
  /** Tente une action qui ne rend rien et dit si elle a réussi. */
  const ok = async (nom, fn) => (await essai(nom, async () => { await fn(); return true; })) === true;
  const compte = (cle, n = 1) => { bilan[cle] = (bilan[cle] ?? 0) + n; };
  const aujourdhui = jour(0);

  // ---- ce qui existe déjà
  const carte = await api("GET", `${e}/carte`);
  const plat = (debut) => carte.find((p) => p.nom.startsWith(debut));
  const P = {
    burrata: plat("Burrata"), oeuf: plat("Œuf"), daurade: plat("Tartare de daurade"), tartare: plat("Tartare de bœuf"), risotto: plat("Risotto"), blanquette: plat("Blanquette"),
    curry: plat("Curry"), tarte: plat("Tarte"), fondant: plat("Fondant"), eau: plat("Eau"), vin: plat("Côtes"),
  };

  // ---------- 0. Connexions : les adresses de messages automatiques d'abord, pour qu'elles reçoivent ce que le reste du script fait
  const urlActive = "https://exemple.test/feedy/evenements", urlPause = "https://exemple.test/hooks/cuisine";
  const actif = await essai("message automatique (comptabilité)", () => api("POST", `${e}/connexions/abonnements`, { url: urlActive, types: ["paie.mois.cloture", "groupe.prix.pousses", "hotels.addition.portee"] }));
  const enPause = await essai("message automatique (cuisine, à mettre en pause)", () => api("POST", `${e}/connexions/abonnements`, { url: urlPause, types: ["ecran-cuisine.plat.pret", "commande-en-ligne.commande.recue", "addition.reglee"] }));
  if (actif) compte("webhooks");
  if (enPause) compte("webhooks");

  // ---------- 1. Équipe de démonstration (pour la Paie et la Livraison)
  const equipe = {};
  const personnes = [
    ["maxime", { nom: "Maxime Dubois", poste: "Chef de cuisine", secteur: "cuisine", contrat: "CDI temps plein", tauxHoraire: 2150, minutesSemaine: 2280, telephone: "0478 21 34 56", email: "maxime.dubois@exemple.test", debut: "2022-03-01" }],
    ["lea", { nom: "Léa Vandenberghe", poste: "Commis de cuisine", secteur: "cuisine", contrat: "CDI temps plein", tauxHoraire: 1620, minutesSemaine: 2280, telephone: "0479 45 12 78", email: "lea.vandenberghe@exemple.test", debut: "2023-09-11" }],
    ["yanis", { nom: "Yanis Haddad", poste: "Serveur", secteur: "salle", contrat: "CDI temps partiel", tauxHoraire: 1580, minutesSemaine: 1800, telephone: "0470 33 18 90", email: "yanis.haddad@exemple.test", debut: "2024-01-15", auxPourboires: true }],
    ["camille", { nom: "Camille Lambert", poste: "Serveuse", secteur: "salle", contrat: "CDD", tauxHoraire: 1560, minutesSemaine: 2280, telephone: "0471 66 02 41", email: "camille.lambert@exemple.test", debut: "2026-05-04", fin: "2027-04-30", auxPourboires: true }],
    ["thomas", { nom: "Thomas Peeters", poste: "Barman", secteur: "salle", contrat: "CDI temps plein", tauxHoraire: 1700, minutesSemaine: 2280, telephone: "0472 80 55 13", email: "thomas.peeters@exemple.test", debut: "2021-06-01", auxPourboires: true }],
    ["chloe", { nom: "Chloé Martens", poste: "Runner (étudiante)", secteur: "salle", contrat: null, tauxHoraire: 1250, minutesSemaine: 900, telephone: "0473 14 27 68", email: "chloe.martens@exemple.test", debut: "2026-09-01" }],
    ["karim", { nom: "Karim Benali", poste: "Livreur", secteur: "salle", contrat: "Contrat étudiant", tauxHoraire: 1300, minutesSemaine: 1200, telephone: "0474 90 12 33", email: "karim.benali@exemple.test", debut: "2026-02-02" }],
    ["sofia", { nom: "Sofia Janssens", poste: "Livreuse", secteur: "salle", contrat: "Contrat étudiant", tauxHoraire: 1300, minutesSemaine: 1200, telephone: "0475 61 08 94", email: "sofia.janssens@exemple.test", debut: "2026-03-09" }],
    ["noah", { nom: "Noah Willems", poste: "Livreur", secteur: "salle", contrat: "Flexi-job", tauxHoraire: 1350, minutesSemaine: 900, telephone: "0476 37 45 20", email: "noah.willems@exemple.test", debut: "2026-06-15" }],
  ];
  for (const [cle, f] of personnes) {
    const r = await essai(`fiche ${f.nom}`, () => api("POST", `${e}/equipe/fiches`, f));
    if (r) { equipe[cle] = r.id; compte("fiches"); }
  }

  // ---------- 2. Paie : les heures pointées (octobre clôturé, novembre en cours), les congés, les variables
  const MOIS_PREC = "2026-10", MOIS = "2026-11";
  const poste = { maxime: [10, 30, 15, 30], lea: [10, 30, 15, 0], yanis: [17, 30, 23, 30], camille: [17, 0, 23, 0], thomas: [16, 30, 23, 45], chloe: [18, 0, 22, 30], karim: [18, 0, 22, 0], sofia: [18, 0, 22, 0], noah: [18, 30, 22, 30] };
  const travaille = (cle, j) => {
    const d = joursSemaine(j); // 0 dim, 1 lun… 6 sam
    if (cle === "maxime" || cle === "lea") return d >= 2 && d <= 6 && !(cle === "lea" && d === 2);
    if (cle === "chloe") return d === 5 || d === 6;
    if (["karim", "sofia", "noah"].includes(cle)) return d === 5 || d === 6 || d === 0;
    return d >= 3 && d <= 6;
  };
  const heures = (cle, j) => {
    const [h1, m1, h2, m2] = poste[cle];
    const ecart = (j.charCodeAt(9) + cle.length) % 4 === 0 ? 20 : 0; // un léger écart, pour que les heures ne soient pas toutes identiques
    const fin = new Date(Date.parse(iso(j, h2, m2)) + ecart * 60000);
    const sansPause = ["chloe", "karim", "sofia", "noah"].includes(cle);
    return essai(`pointage ${cle} ${j}`, () => api("POST", `${e}/pointage/pointages`, { ficheId: equipe[cle], arrivee: iso(j, h1, m1), depart: fin.toISOString(), pauseMinutes: sansPause ? 0 : 30, motif: "Heures saisies par la gérante (démonstration)" }));
  };
  const cles = Object.keys(equipe);
  let pointages = 0;
  for (const cle of cles) {
    for (const j of joursDe(`${MOIS_PREC}-01`, `${MOIS_PREC}-31`)) if (travaille(cle, j) && j.charCodeAt(9) % 5 !== 0) { if (await heures(cle, j)) pointages++; }
    for (const j of joursDe(`${MOIS}-02`, `${MOIS}-13`)) if (travaille(cle, j) && j !== "2026-11-11") { if (await heures(cle, j)) pointages++; }
  }
  compte("pointages", pointages);
  // deux personnes pointent à l'instant : le mois en cours a des pointages sans départ
  for (const cle of ["yanis", "thomas"]) if (equipe[cle]) await essai(`arrivée de ${cle}`, () => api("POST", `${e}/pointage/fiches/${equipe[cle]}`, { action: "arrivee" }));
  // les semaines validées : tout octobre pour tout le monde, novembre jusqu'à la semaine du 2, et la semaine du 9 pour une partie de l'équipe seulement
  for (const cle of cles) {
    for (const lundi of ["2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02"]) await essai(`validation ${cle} ${lundi}`, () => api("POST", `${e}/pointage/semaines/${lundi}/validation`, { ficheId: equipe[cle] }));
    if (!["camille", "chloe", "yanis", "thomas"].includes(cle)) await essai(`validation ${cle} 2026-11-09`, () => api("POST", `${e}/pointage/semaines/2026-11-09/validation`, { ficheId: equipe[cle] }));
  }
  // les congés
  const conge = async (cle, sorte, du, au, motif, decision) => {
    const r = await essai(`congé ${cle}`, () => api("POST", `${e}/equipe/conges`, { ficheId: equipe[cle], sorte, du, au, motif }));
    if (r) compte("conges");
  };
  await conge("lea", "conge", "2026-10-13", "2026-10-16", "Voyage en famille", true);
  await conge("yanis", "maladie", "2026-10-21", "2026-10-22", "Grippe", true);
  await conge("camille", "recuperation", "2026-10-08", "2026-10-08", "Récupération des heures du 31 août", true);
  await conge("thomas", "conge", "2026-11-18", "2026-11-22", "Week-end prolongé", true);
  await conge("maxime", "conge", "2026-12-23", "2026-12-31", "Fêtes de fin d'année", undefined);
  await conge("chloe", "absence", "2026-11-05", "2026-11-05", "Examen à l'université", true);
  // le prestataire, les variables
  await essai("prestataire de paie", () => api("PUT", `${e}/paie/reglages`, { prestataire: "Secrétariat social (essai)" }));
  const variable = async (cle, mois, sorte, quantite, libelle) => { if (await essai(`variable ${sorte} ${cle}`, () => api("POST", `${e}/paie/variables`, { ficheId: equipe[cle], mois, sorte, quantite, libelle }))) compte("variables"); };
  for (const [cle, nuit, repas, prime] of [["maxime", 0, 18, 15000], ["lea", 0, 14, 5000], ["yanis", 420, 12, 0], ["camille", 360, 10, 2500], ["thomas", 780, 16, 7500], ["chloe", 0, 6, 0], ["karim", 300, 6, 0], ["sofia", 240, 6, 0], ["noah", 180, 4, 0]]) {
    if (nuit) await variable(cle, MOIS_PREC, "nuit", nuit, "Heures après minuit");
    if (repas) await variable(cle, MOIS_PREC, "repas", repas, "Repas pris sur place");
    if (prime) await variable(cle, MOIS_PREC, "prime", prime, cle === "maxime" ? "Prime de fin de saison" : "Prime d'objectif");
  }
  for (const [cle, nuit, repas, ferie, prime] of [["maxime", 0, 8, 1, 0], ["lea", 0, 6, 1, 0], ["yanis", 240, 6, 1, 0], ["camille", 180, 5, 0, 3000], ["thomas", 420, 7, 1, 0], ["karim", 120, 3, 0, 0], ["sofia", 60, 3, 0, 0]]) {
    if (nuit) await variable(cle, MOIS, "nuit", nuit, "Heures après minuit");
    if (repas) await variable(cle, MOIS, "repas", repas, "Repas pris sur place");
    if (ferie) await variable(cle, MOIS, "ferie", ferie, "Armistice, mercredi 11 novembre");
    if (prime) await variable(cle, MOIS, "prime", prime, "Prime exceptionnelle");
  }
  const controle = await essai("contrôle de la paie d'octobre", () => api("GET", `${e}/paie/mois/${MOIS_PREC}/controle`));
  if (controle && !controle.pret) console.log(`  (paie d'octobre pas prête : ${controle.anomalies.map((a) => a.message).join(" | ").slice(0, 300)})`);
  if (await essai("clôture d'octobre", () => api("POST", `${e}/paie/mois/${MOIS_PREC}/cloture`, {}))) bilan.moisClotures = [MOIS_PREC];

  // ---------- 3. Groupe : deux autres établissements, la carte copiée, un prix poussé, des ventes
  const nouveaux = [];
  for (const [nom, adresse, codePostal, tel] of [["Le Comptoir du Sablon", "Rue de la Régence 31", "1000", "02 513 40 28"], ["Le Comptoir du Châtelain", "Chaussée du Châtelain 142", "1050", "02 514 22 61"]]) {
    const r = await essai(`établissement ${nom}`, () => api("POST", "/etablissements", { nom, pays: "BE" }));
    if (!r) continue;
    const e2 = `/etablissements/${r.id}`;
    for (const a of await api("GET", `${e2}/apps`)) await api("POST", `${e2}/apps/${a.cle}`, { avecCeQuIlFaut: true }).catch(() => undefined);
    await essai(`coordonnées ${nom}`, () => api("PATCH", e2, { adresse, codePostal, ville: "Bruxelles", telephone: tel }));
    nouveaux.push({ id: r.id, nom, e: e2 });
  }
  bilan.etablissementsAjoutes = nouveaux.length;
  const copies = [];
  for (const n of nouveaux) {
    const r = await essai(`copie de la carte vers ${n.nom}`, () => api("POST", `${e}/groupe/copie-de-carte`, { de: etablissement.id, vers: n.id }));
    if (r) copies.push(r.copies);
  }
  bilan.platsCopies = copies;
  if (nouveaux.length) {
    await essai("prix poussé : tartare de bœuf", () => api("POST", `${e}/groupe/prix`, { nom: "Tartare de bœuf, frites maison", prixSurPlace: 2050, prixEmporter: 1950, vers: nouveaux.map((n) => n.id) }));
    await essai("prix poussé : risotto", () => api("POST", `${e}/groupe/prix`, { nom: "Risotto aux cèpes", prixSurPlace: 1900, vers: [nouveaux[0].id] }));
  }
  // des ventes réglées dans chaque établissement
  const vendre = async (E, repetitions) => {
    let plan = await api("GET", `${E}/plan`);
    if (!plan.tables.length) {
      const zone = await api("POST", `${E}/plan/zones`, { nom: "Salle" });
      for (const [k, nom] of ["1", "2", "3", "4", "5", "6"].entries()) await essai(`table ${nom}`, () => api("POST", `${E}/plan/tables`, { nom, places: k % 2 ? 4 : 2, zoneId: zone.id, x: 40 + (k % 3) * 180, y: 40 + Math.floor(k / 3) * 160, forme: k % 2 ? "rectangle" : "carree" }));
      plan = await api("GET", `${E}/plan`);
    }
    const cartes = await api("GET", `${E}/carte`);
    const un = (d) => cartes.find((p) => p.nom.startsWith(d));
    const menus = [["Burrata", "Tartare de bœuf", "Tarte"], ["Œuf", "Risotto", "Fondant", "Eau"], ["Tartare de daurade", "Blanquette", "Côtes"], ["Burrata", "Curry", "Eau", "Tarte"], ["Œuf", "Tartare de bœuf", "Côtes", "Côtes"]];
    const libres = plan.tables.filter((t) => t.etat === "libre");
    let n = 0;
    for (let i = 0; i < repetitions; i++) {
      const table = libres[i % libres.length];
      if (!table) break;
      const o = await essai(`ouvrir table ${table.nom}`, () => api("POST", `${E}/plan/tables/${table.id}/ouvrir`, { couverts: 2 + (i % 3) }));
      if (!o) continue;
      for (const d of menus[i % menus.length]) { const p = un(d); if (p) await essai(`ligne ${d}`, () => api("POST", `${E}/commandes/${o.commandeId}/lignes`, ligne(p))); }
      await essai("envoyer en cuisine", () => api("POST", `${E}/commandes/${o.commandeId}/envoyer`, {}));
      const c = await essai("lire la commande", () => api("GET", `${E}/commandes/${o.commandeId}`));
      const total = c?.addition?.reste ?? c?.reste ?? c?.total;
      if (total > 0 && await essai("encaisser", () => api("POST", `${E}/commandes/${o.commandeId}/paiements`, { montant: total, moyen: i % 3 === 0 ? "carte" : "especes", pourboire: i % 2 ? 200 : 0 }))) {
        await essai("libérer la table", () => api("POST", `${E}/commandes/${o.commandeId}/liberer`, {}));
        n++;
      }
    }
    return n;
  };
  bilan.ventesReglees = {};
  for (const n of nouveaux) bilan.ventesReglees[n.nom] = (await essai(`ventes ${n.nom}`, () => vendre(n.e, 6))) ?? 0;
  bilan.ventesReglees["Le Comptoir des Halles"] = (await essai("ventes du siège", () => vendre(e, 4))) ?? 0;

  // ---------- 4. La commande en ligne (pour la Livraison)
  // ouvert toute la journée, tous les jours : les créneaux de commande existent quelle que soit l'heure
  await essai("horaires d'ouverture", () => api("PATCH", e, { reglages: { pourboireParDefaut: 10, horaires: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((j) => [j, [["00:00", "23:59"]]])) } }));
  await essai("réglages de la commande en ligne", () => api("PUT", `${e}/commande-en-ligne/reglages`, {
    retrait: true, livraison: true, delaiPreparation: 0, delaiLivraison: 0, pasCreneau: 5, joursAvance: 1, minimum: 1500, acceptation: "auto",
    zones: [{ nom: "Centre-ville", codesPostaux: ["1000", "1050", "1060"], frais: 300 }, { nom: "Périphérie", codesPostaux: ["1040", "1070", "1180"], frais: 500, minimum: 2500 }],
  }));
  const enLigne = await essai("adresse de commande en ligne", () => api("GET", `${e}/commande-en-ligne`));
  const lien = enLigne ? dernier(enLigne.adresse ?? enLigne.url) : null;
  const adresses = [["Rue Haute 120", "1000"], ["Avenue Louise 250", "1050"], ["Rue du Marché au Charbon 8", "1000"], ["Chaussée de Waterloo 540", "1050"], ["Rue Defacqz 44", "1060"], ["Rue de Flandre 62", "1000"], ["Avenue de la Toison d'Or 12", "1050"], ["Rue de la Victoire 98", "1060"], ["Rue du Midi 77", "1000"], ["Place Flagey 5", "1050"], ["Avenue Brugmann 301", "1180"], ["Rue Américaine 30", "1060"]];
  const clients = [["Élise Maes", "0472 11 22 33"], ["Pierre Lemaire", "0473 44 55 66"], ["Nadia Bouzid", "0474 77 88 99"], ["Hugo Janssen", "0475 12 34 56"], ["Marie Wouters", "0476 98 76 54"], ["Julien Declercq", "0477 65 43 21"], ["Anaïs Colin", "0478 24 68 13"], ["Mehdi Alaoui", "0479 13 57 24"], ["Sarah Goossens", "0470 86 42 97"], ["Louis Verhaegen", "0471 53 19 80"], ["Clara Dumont", "0472 97 31 64"], ["Antoine Mertens", "0473 28 46 10"]];
  const ids = async (commandeId) => { const c = await api("GET", `${e}/commandes/${commandeId}`); return (c.lignes ?? []).filter((l) => l.etat !== "annulee").map((l) => l.id); };
  const prete = async (commandeId) => { const l = await ids(commandeId); if (l.length) await api("POST", `${e}/cuisine/avancer`, { lignes: l, etat: "prete" }); };
  const mailDe = (nom) => `${nom.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z]+/g, ".")}@exemple.test`;
  const livraisons = [];
  const nouvelleLivraison = async (i) => {
    const [rue, codePostal] = adresses[i % adresses.length], [nom, telephone] = clients[i % clients.length];
    const menus = [[P.burrata, P.tartare], [P.risotto, P.eau, P.eau], [P.curry, P.fondant], [P.blanquette, P.vin], [P.daurade, P.tarte, P.eau]];
    const c = await api("POST", `/c/${lien}/commandes`, { mode: "livraison", lignes: menus[i % menus.length].filter(Boolean).map((p) => ligne(p)), client: { nom, telephone, email: mailDe(nom) }, adresse: { rue, codePostal, ville: "Bruxelles" } });
    await api("POST", `/suivi/${c.suivi}/paiement/simuler`, { resultat: "reussi" });
    await api("POST", `/suivi/${c.suivi}/paiement/confirmer`);
    const x = (await api("GET", `${e}/commande-en-ligne/commandes`)).find((y) => y.numero === c.numero);
    return { numero: c.numero, commandeId: x.id, suivi: c.suivi, nom };
  };
  if (lien) for (let i = 0; i < 11; i++) { const l = await essai(`commande en livraison ${i + 1}`, () => nouvelleLivraison(i)); if (l) livraisons.push(l); }
  bilan.commandesEnLigneLivraison = livraisons.length;
  for (let i = 0; i < 3 && lien; i++) {
    await essai(`commande à emporter ${i + 1}`, async () => {
      const [nom, telephone] = clients[(i + 5) % clients.length];
      const c = await api("POST", `/c/${lien}/commandes`, { mode: "retrait", lignes: [ligne(i % 2 ? P.risotto : P.tartare)], client: { nom, telephone, email: mailDe(nom) } });
      await api("POST", `/suivi/${c.suivi}/paiement/simuler`, { resultat: "reussi" });
      await api("POST", `/suivi/${c.suivi}/paiement/confirmer`);
    });
  }
  if (lien && enLigne) bilan.adresseCommandeEnLigne = enLigne.adresse ?? enLigne.url;

  // ---------- 5. Livraison : réglages, livreurs, planning publié aujourd'hui, courses
  await essai("réglages de la livraison", () => api("PUT", `${e}/livraison/reglages`, { parTournee: 3, delaiParCourse: 12 }));
  const livreurs = {};
  for (const cle of ["karim", "sofia", "noah"]) {
    if (!equipe[cle]) continue;
    const r = await essai(`livreur ${cle}`, () => api("POST", `${e}/livraison/livreurs`, { ficheId: equipe[cle], vehicule: { karim: "Vélo électrique", sofia: "Scooter", noah: "Vélo cargo" }[cle] }));
    if (r) { livreurs[cle] = r.id; compte("livreurs"); }
    await essai(`créneau de ${cle}`, () => api("POST", `${e}/planning/creneaux`, { ficheId: equipe[cle], poste: "Livraison", debut: new Date(Date.now() - 2 * 3600000).toISOString(), fin: new Date(Date.now() + 9 * 3600000).toISOString() }));
  }
  await essai("publication du planning de la semaine", () => api("POST", `${e}/planning/semaines/${lundiDe(aujourdhui)}/publier`, {}));
  const L = livraisons;
  const courses = { livrees: 0, echecs: 0, parties: 0, tournees: 0, attribuees: 0 };
  const livrerAvecCode = async (l, livreur, note) => {
    const att = await api("POST", `${e}/livraison/commandes/${l.commandeId}/attribuer`, { livreurId: livreurs[livreur] });
    await prete(l.commandeId);
    const d = await api("POST", `${e}/livraison/courses/${att.id}/partir`);
    const suivi = await api("GET", `/livraison/${dernier(d.liens[0])}`);
    await api("POST", `${e}/livraison/courses/${att.id}/livrer`, note ? { note } : { code: suivi.codeRemise });
  };
  if (L[0] && livreurs.karim && await ok("course livrée 1", () => livrerAvecCode(L[0], "karim"))) courses.livrees++;
  if (L[1] && livreurs.sofia && await ok("course livrée 2", () => livrerAvecCode(L[1], "sofia"))) courses.livrees++;
  if (L[2] && livreurs.karim && await ok("course livrée 3 (preuve par une note)", () => livrerAvecCode(L[2], "karim", "Remis à la voisine du 3e étage, le client était absent"))) courses.livrees++;
  if (L[3] && livreurs.noah) await essai("course en échec", async () => {
    const att = await api("POST", `${e}/livraison/commandes/${L[3].commandeId}/attribuer`, { livreurId: livreurs.noah });
    await prete(L[3].commandeId);
    const d = await api("POST", `${e}/livraison/courses/${att.id}/partir`);
    bilan.suiviLivraisonEnEchec = `/livraison/${dernier(d.liens[0])}`;
    await api("POST", `${e}/livraison/courses/${att.id}/echec`, { raison: "Personne à l'adresse, téléphone sans réponse" });
    courses.echecs++;
  });
  if (L[4] && livreurs.sofia) await essai("course partie", async () => {
    const att = await api("POST", `${e}/livraison/commandes/${L[4].commandeId}/attribuer`, { livreurId: livreurs.sofia });
    await prete(L[4].commandeId);
    const d = await api("POST", `${e}/livraison/courses/${att.id}/partir`);
    bilan.suiviLivraison = `/livraison/${dernier(d.liens[0])}`;
    courses.parties++;
  });
  if (L[5] && L[6] && livreurs.karim) await essai("tournée composée", async () => {
    await prete(L[5].commandeId); await prete(L[6].commandeId);
    await api("POST", `${e}/livraison/tournees`, { livreurId: livreurs.karim, commandeIds: [L[5].commandeId, L[6].commandeId] });
    courses.tournees++;
  });
  if (L[7] && livreurs.noah) await essai("course confiée", async () => {
    const att = await api("POST", `${e}/livraison/commandes/${L[7].commandeId}/attribuer`, { livreurId: livreurs.noah });
    await prete(L[7].commandeId);
    await api("PUT", `${e}/livraison/courses/${att.id}/arrivee`, { arrivee: new Date(Date.now() + 25 * 60000).toISOString() });
    courses.attribuees++;
  });
  for (const i of [8, 9]) if (L[i]) await essai(`commande prête à confier ${i}`, () => prete(L[i].commandeId));
  bilan.courses = courses;
  const aLivrer = await essai("à livrer", () => api("GET", `${e}/livraison/a-livrer`));
  bilan.livraisonsAConfier = aLivrer?.filter((x) => !x.course).length;

  // ---------- 6. Plateformes de livraison
  const relie = await essai("plateforme simulée reliée", () => api("POST", `${e}/plateformes`, { plateforme: "simulee", libelle: "Plateforme simulée", commissionBp: 2500, delaiPreparation: 25, acceptationAuto: false, avecCarte: true, accord: true }));
  const lienPlateforme = relie?.id ?? null;
  const plateformes = { recues: 0, acceptees: 0, refusees: 0, remises: 0 };
  if (lienPlateforme) {
    for (const [p, prix] of [[P.burrata, 1600], [P.oeuf, 1450], [P.tartare, 2250], [P.risotto, 2050], [P.blanquette, 1950], [P.curry, 1850], [P.fondant, 1050], [P.eau, 800]]) if (p) await essai(`prix plateforme ${p.nom}`, () => api("PUT", `${e}/plateformes/${lienPlateforme}/plats/${p.id}`, { prix }));
    for (const p of [P.vin, P.daurade]) if (p) await essai(`plat retiré de la plateforme ${p.nom}`, () => api("PUT", `${e}/plateformes/${lienPlateforme}/plats/${p.id}`, { propose: false }));
    const proposes = [P.burrata, P.oeuf, P.tartare, P.risotto, P.blanquette, P.curry, P.fondant, P.eau].filter(Boolean);
    const recues = [];
    for (let i = 0; i < 15; i++) {
      const [nom, telephone] = clients[(i + 3) % clients.length];
      const lignes = [ligne(proposes[i % proposes.length], 1 + (i % 2)), ligne(proposes[(i + 3) % proposes.length])];
      const r = await essai(`commande de plateforme ${i + 1}`, () => api("POST", `${e}/plateformes/${lienPlateforme}/commande-d-essai`, { reference: `SIM-${4800 + i * 7}`, client: { nom, telephone }, lignes }));
      if (r) recues.push({ id: r.id, i });
    }
    plateformes.recues = recues.length;
    const raisons = ["Cuisine débordée ce soir", "Plat épuisé : la blanquette est terminée", "Livraison impossible à cette adresse"];
    for (const { id, i } of recues) {
      if (i < 4) continue; // les quatre premières restent à accepter
      if (i < 11) { if (await essai(`accepter ${i}`, () => api("POST", `${e}/plateformes/commandes/${id}/acceptation`, { delaiMinutes: 15 + (i % 3) * 10 }))) plateformes.acceptees++; }
      else if (await essai(`refuser ${i}`, () => api("POST", `${e}/plateformes/commandes/${id}/refus`, { raison: raisons[i % raisons.length] }))) plateformes.refusees++;
    }
    const liste = await essai("commandes de plateforme", () => api("GET", `${e}/plateformes/commandes?statut=acceptee`));
    for (const [k, c] of (liste ?? []).entries()) {
      if (!c.commandeId) continue;
      if (k < 3) { await essai("prête (plateforme)", () => prete(c.commandeId)); if (await ok("remise au livreur", () => api("POST", `${e}/plateformes/livraisons/${c.commandeId}/remise`))) plateformes.remises++; }
      else if (k < 5) await essai("prête (plateforme)", () => prete(c.commandeId));
    }
  }
  bilan.plateformes = plateformes;

  // ---------- 7. Marques virtuelles
  const horairesTous = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((j) => [j, [["00:00", "23:59"]]]));
  const marques = {};
  const defs = [
    ["Bowl & Co", { emballage: "Bol carton kraft avec couvercle, couverts en bois, serviette. Sac papier brun agrafé.", consignes: "Sauces à part dans un petit pot. Ne pas mélanger les ingrédients.",
      plats: [[P.curry, "Bowl curry de légumes", 1450], [P.burrata, "Bowl burrata et tomates", 1350], [P.daurade, "Bowl poke de daurade", 1590], [P.risotto, "Bowl risotto aux cèpes", 1590]] }],
    ["La Frite Belge", { emballage: "Cornet kraft, mayonnaise en barquette, sac papier. Pas de couvercle sur les frites.", consignes: "Frites en dernier, juste avant le départ du livreur. Barquette de sauce séparée.",
      plats: [[P.tartare, "Tartare et sa grande frite", 1790], [P.blanquette, "Blanquette, frites maison", 1690], [P.oeuf, "Œuf parfait, mouillettes", 1150], [P.eau, "Eau pétillante 75 cl", 650]] }],
    ["Pasta Presto", { emballage: "Boîte aluminium fermée, parmesan en sachet, fourchette en bois.", consignes: "Pâtes très chaudes : fermer la boîte tout de suite. Fromage à part.",
      plats: [[P.risotto, "Risotto aux cèpes à emporter", 1650], [P.curry, "Penne, légumes d'hiver", 1390], [P.fondant, "Fondant au chocolat", 790], [P.tarte, "Tarte fine aux pommes", 650]] }],
  ];
  const marquesBilan = { commandes: 0, bonsTermines: 0, bonsEnPreparation: 0 };
  for (const [nom, d] of defs) {
    const m = await essai(`enseigne ${nom}`, () => api("POST", `${e}/marques`, { nom, horaires: horairesTous, emballage: d.emballage, consignes: d.consignes, plateformes: ["simulee"] }));
    if (!m) continue;
    marques[nom] = m.id;
    for (const [p, nomPlat, prix] of d.plats) if (p) await essai(`plat ${nomPlat}`, () => api("PUT", `${e}/marques/${m.id}/plats/${p.id}`, { nom: nomPlat, prix }));
    const choisis = d.plats.map(([p]) => p).filter(Boolean);
    for (let i = 0; i < 5; i++) {
      const [cn, tel] = clients[(i * 2 + nom.length) % clients.length];
      const c = await essai(`commande ${nom} ${i + 1}`, () => api("POST", `${e}/marques/${m.id}/commandes`, { canal: i % 3 === 2 ? "emporter" : "livraison", client: { nom: cn, telephone: tel }, lignes: [ligne(choisis[i % choisis.length], 1 + (i % 2)), ligne(choisis[(i + 1) % choisis.length])] }));
      if (!c) continue;
      marquesBilan.commandes++;
      if (i < 2) { if (await ok("bon terminé", () => prete(c.commandeId))) marquesBilan.bonsTermines++; }
      else if (i === 2) { const l = await ids(c.commandeId); if (await ok("bon en préparation", () => api("POST", `${e}/cuisine/avancer`, { lignes: l, etat: "en-preparation" }))) marquesBilan.bonsEnPreparation++; }
    }
  }
  bilan.marques = { enseignes: Object.keys(marques).length, ...marquesBilan };

  // ---------- 8. Bornes
  await essai("réglages des bornes", () => api("PUT", `${e}/bornes/reglages`, { suggestions: true, langues: ["fr", "nl", "en"], inactiviteSecondes: 90, surPlace: true, aEmporter: true }));
  const bornes = [];
  for (const nom of ["Borne de l'entrée", "Borne du comptoir", "Borne de la terrasse"]) {
    const b = await essai(`borne ${nom}`, () => api("POST", `${e}/bornes`, { nom }));
    if (b) bornes.push({ ...b, nom });
  }
  if (bornes[2]) await essai("borne hors service", () => api("PUT", `${e}/bornes/${bornes[2].id}/service`, { horsService: true, message: "Terminal de paiement en panne : merci de commander au comptoir." }));
  const bornesBilan = { commandesPayees: 0 };
  const paniers = [[P.burrata, P.tartare, P.tarte], [P.risotto, P.eau], [P.curry, P.fondant, P.eau], [P.blanquette, P.vin], [P.oeuf, P.tartare, P.eau, P.eau], [P.daurade, P.tarte]];
  for (const [i, lot] of paniers.entries()) {
    const b = bornes[i % 2];
    if (!b) continue;
    await essai(`commande à la borne ${i + 1}`, async () => {
      const c = await api("POST", `/borne/${b.jeton}/commandes`, { lieu: i % 3 === 0 ? "emporter" : "sur-place", lignes: lot.filter(Boolean).map((p) => ligne(p)), langue: i === 3 ? "nl" : "fr" });
      if (i === 5) return; // une commande abandonnée avant le paiement
      await api("POST", `/borne/${b.jeton}/commandes/${c.commandeId}/paiement/simuler`, { resultat: "reussi" });
      await api("POST", `/borne/${b.jeton}/commandes/${c.commandeId}/paiement/confirmer`);
      bornesBilan.commandesPayees++;
    });
  }
  bilan.bornes = { ...bornesBilan, adresses: bornes.map((b) => `${b.nom} : ${b.adresse}`) };

  // ---------- 9. Hôtels
  const chambres = {};
  for (const numero of ["101", "102", "103", "104", "105", "201", "202", "203", "204", "205", "301", "302"]) {
    const c = await essai(`chambre ${numero}`, () => api("POST", `${e}/hotels/chambres`, { numero }));
    if (c) chambres[numero] = c;
  }
  const sejours = {};
  const sejour = async (numero, client, dA, dD, formule, personnes) => {
    if (!chambres[numero]) return;
    const s = await essai(`séjour ${client}`, () => api("POST", `${e}/hotels/sejours`, { chambreId: chambres[numero].id, client, arrivee: jour(dA), depart: jour(dD), formule, personnes }));
    if (s) sejours[numero] = s.id;
  };
  await sejour("101", "Marc Janssens", -1, 2, "chambre-seule", 2);
  await sejour("102", "Éloïse de Vries", -2, 1, "petit-dejeuner", 2);
  await sejour("103", "Famille Vandenbroucke", -1, 4, "demi-pension", 4);
  await sejour("104", "Giulia Conti", 0, 3, "pension-complete", 2);
  await sejour("201", "Peter Hendrickx", -3, 0, "demi-pension", 1);
  await sejour("202", "Aïcha Benhamou", -4, 0, "petit-dejeuner", 2);
  await sejour("203", "Olivier Lefèvre", -6, -3, "chambre-seule", 1);
  await sejour("204", "Katrien De Smet", 2, 5, "demi-pension", 2);
  await sejour("205", "Jean-Paul Rousseau", 4, 7, "petit-dejeuner", 2);
  await sejour("301", "Sven Claes", 7, 10, "chambre-seule", 1);
  await sejour("302", "Famille Delvaux", 1, 3, "pension-complete", 3);
  bilan.sejours = Object.keys(sejours).length;
  const hotelCommandes = [];
  const commanderChambre = async (numero, d) => {
    if (!chambres[numero]) return null;
    const r = await essai(`commande de chambre ${numero}`, () => api("POST", `/hotel/${chambres[numero].jeton}/commandes`, { lignes: d.plats.filter(Boolean).map((p) => ligne(p)), lieu: d.lieu ?? "chambre", repas: d.repas }));
    if (r) hotelCommandes.push({ numero, ...r });
    return r;
  };
  const marc = await commanderChambre("101", { plats: [P.tartare, P.eau] });
  const eloise = await commanderChambre("102", { plats: [P.oeuf], repas: "petit-dejeuner" });
  await commanderChambre("103", { plats: [P.risotto, P.blanquette, P.curry], repas: "diner" });
  await commanderChambre("103", { plats: [P.vin, P.vin, P.tarte] }); // en supplément : reste à payer, en cours
  const giulia = await commanderChambre("104", { plats: [P.burrata, P.risotto], repas: "dejeuner", lieu: "restaurant" });
  const giulia2 = await commanderChambre("104", { plats: [P.vin, P.vin, P.fondant] });
  const peter = await commanderChambre("201", { plats: [P.daurade, P.blanquette], repas: "diner" });
  await commanderChambre("202", { plats: [P.tarte, P.eau], repas: "petit-dejeuner", lieu: "restaurant" });
  if (marc) {
    await essai("addition portée sur la chambre 101", () => api("POST", `${e}/commandes/${marc.commandeId}/porter-chambre`, { chambre: "101", nom: "Janssens" }));
    await essai("commande de la 101 servie", () => api("POST", `${e}/hotels/commandes/${marc.commandeId}/servir`));
  }
  if (giulia2) await essai("addition portée sur la chambre 104", () => api("POST", `${e}/commandes/${giulia2.commandeId}/porter-chambre`, { chambre: "104", nom: "Giulia Conti" }));
  for (const c of [eloise, giulia, peter]) if (c) await essai("repas compris servi", () => api("POST", `${e}/hotels/commandes/${c.commandeId}/servir`));
  // les clients des chambres 201, 202 et 203 sont partis
  for (const n of ["201", "202", "203"]) if (sejours[n]) await essai(`séjour de la ${n} terminé`, () => api("POST", `${e}/hotels/sejours/${sejours[n]}/terminer`));
  bilan.commandesDeChambre = hotelCommandes.length;
  bilan.chambres = Object.keys(chambres).length;
  bilan.adressesChambres = Object.entries(chambres).slice(0, 3).map(([n, c]) => `${n} : ${c.adresse}`);
  const noteSejour = sejours["101"] ? await essai("note de séjour", () => api("GET", `${e}/hotels/sejours/${sejours["101"]}/note`)) : null;
  if (noteSejour) bilan.noteChambre101 = eur(noteSejour.total ?? 0);

  // ---------- 10. Site du restaurant
  const photosSite = [["/photos/burrata.jpg", "La burrata, tomates anciennes"], ["/photos/tartare-large.jpg", "Notre tartare de bœuf coupé au couteau"], ["/photos/risotto.jpg", "Le risotto aux cèpes"], ["/photos/blanquette.jpg", "La blanquette à l'ancienne"], ["/photos/curry.jpg", "Le curry de légumes d'hiver"], ["/photos/tarte.jpg", "La tarte fine aux pommes"], ["/photos/daurade.jpg", "Tartare de daurade au citron vert"], ["/photos/oeuf.jpg", "L'œuf parfait, crème de cèpes"]];
  let slug = `comptoir-des-halles-${Date.now().toString(36).slice(-4)}`;
  const dispo = await essai("adresse du site libre ?", () => api("GET", `${e}/site/adresse?slug=${slug}`));
  if (dispo?.disponible === false) slug += "-bxl";
  await essai("réglages du site", () => api("PUT", `${e}/site`, {
    slug, actif: true, logo: "/photos/burrata.jpg", cuisine: "Cuisine bruxelloise de saison, produits de petits producteurs",
    presentation: "Le Comptoir des Halles est une brasserie de quartier au cœur de Bruxelles. On y vient pour une cuisine généreuse, faite à la minute avec des produits de saison : un tartare coupé au couteau, un risotto aux cèpes, une blanquette comme à la maison.\n\nLa carte change avec les saisons et les arrivages. Réservez en ligne, ou passez au comptoir : il y a toujours une place pour un verre.",
    histoire: "Le Comptoir des Halles a ouvert ses portes en mars 2019, dans l'ancienne droguerie de la rue du Marché aux Herbes. Inès Laurent, passée par plusieurs cuisines de la ville, voulait un lieu simple où l'on mange bien sans cérémonie.\n\nDepuis, la salle a gardé son carrelage d'origine et son grand comptoir en zinc. L'équipe a grandi, la carte aussi, mais l'idée n'a pas changé : de bons produits, peu de choses dans l'assiette, et un service qui prend le temps.",
    equipe: [{ nom: "Inès Laurent", role: "Gérante et cheffe", photo: "/photos/tarte.jpg" }, { nom: "Maxime Dubois", role: "Chef de cuisine", photo: "/photos/tartare.jpg" }, { nom: "Léa Vandenberghe", role: "Commis de cuisine", photo: "/photos/curry.jpg" },
      { nom: "Thomas Peeters", role: "Barman", photo: "/photos/oeuf.jpg" }, { nom: "Camille Lambert", role: "Cheffe de salle", photo: "/photos/risotto.jpg" }, { nom: "Yanis Haddad", role: "Serveur", photo: "/photos/blanquette.jpg" }],
    photos: photosSite.map(([url, legende]) => ({ url, legende })),
    pages: ["accueil", "carte", "horaires", "contact", "histoire", "equipe", "photos"], langues: ["fr", "nl", "en"],
    traductions: {
      nl: { description: "Brasserie in het hart van Brussel, seizoensgebonden keuken.", presentation: "Le Comptoir des Halles is een buurtbrasserie in het hart van Brussel. Hier komt u voor een rijkelijke keuken, à la minute bereid met seizoensproducten: een met het mes gesneden tartaar, een risotto met eekhoorntjesbrood, een blanquette zoals thuis.", histoire: "Le Comptoir des Halles opende in maart 2019 zijn deuren in de voormalige drogisterij van de Kruidenstraat. Inès Laurent wilde een eenvoudige plek waar men goed eet zonder plichtplegingen." },
      en: { description: "A neighbourhood brasserie in the heart of Brussels, seasonal cooking.", presentation: "Le Comptoir des Halles is a neighbourhood brasserie in the heart of Brussels. Come for generous food made to order with seasonal produce: a hand-cut beef tartare, a porcini risotto, a blanquette like at home.", histoire: "Le Comptoir des Halles opened in March 2019 in the former drugstore on rue du Marché aux Herbes. Inès Laurent wanted a simple place where you eat well without ceremony." },
    },
  }));
  for (const a of [
    { sorte: "fermeture", titre: "Fermé le 25 décembre et le 1er janvier", texte: "Le restaurant ferme ses portes les 25 décembre et 1er janvier. Réouverture le 2 janvier à midi. Joyeuses fêtes à tous.", debut: jour(10), fin: "2027-01-02" },
    { sorte: "soiree", titre: "Soirée dégustation de vins naturels, le 28 novembre", texte: "Cinq vignerons, six verres, une planche à partager. Sur réservation, 38 € par personne. Places limitées à 24.", debut: jour(0), fin: "2026-11-28" },
    { sorte: "menu", titre: "Le menu de saison est arrivé", texte: "Entrée, plat et dessert pour 34 € : œuf parfait aux cèpes, blanquette de veau, tarte fine aux pommes. Du mardi au vendredi, midi et soir.", debut: jour(-3), fin: "2026-12-20" },
  ]) if (await essai(`annonce ${a.titre}`, () => api("POST", `${e}/site/annonces`, a))) compte("annonces");
  const reglagesSite = await essai("lecture du site", () => api("GET", `${e}/site`));
  bilan.site = reglagesSite ? { slug: reglagesSite.slug, actif: reglagesSite.actif, adresse: reglagesSite.adresse ?? reglagesSite.url ?? `/site/${reglagesSite.slug}` } : null;

  // ---------- 11. Connexions : les clés d'accès, les services reliés, les envois
  const jetons = [];
  for (const [nom, portee] of [["Tableau de bord du comptable", "lecture"], ["Application de réservation partenaire", "ecriture"], ["Ancien script de synchronisation", "ecriture"]]) {
    const j = await essai(`clé d'accès ${nom}`, () => api("POST", `${e}/connexions/jetons`, { nom, portee }));
    if (j) jetons.push(j);
  }
  if (jetons[2]) await essai("clé révoquée", () => api("DELETE", `${e}/connexions/jetons/${jetons[2].id}`));
  if (lienPlateforme) if (await essai("plateforme en pause", () => api("POST", `${e}/plateformes/${lienPlateforme}/pause`, { raison: "Cuisine débordée : plus de commandes jusqu'à 21 h" }))) bilan.plateformeEnPause = true;
  const listeConnexions = await essai("connexions", () => api("GET", `${e}/connexions`));
  bilan.connexions = { cles: jetons.length, revoquees: jetons[2] ? 1 : 0, services: listeConnexions?.connexions?.map((c) => `${c.libelle} (${c.etat})`) };

  // le serveur envoie les messages automatiques chaque minute : on attend qu'il ait essayé, et que l'adresse « cuisine » ait été arrêtée après ses échecs
  if (enPause) {
    const fin = Date.now() + 170000;
    let ab = [];
    while (Date.now() < fin) {
      ab = (await essai("adresses de messages automatiques", () => api("GET", `${e}/connexions/abonnements`))) ?? [];
      if (ab.find((x) => x.id === enPause.id)?.actif === false) break;
      await pause(5000);
    }
    if (ab.find((x) => x.id === enPause.id)?.actif !== false) console.log("  (l'adresse de la cuisine n'a pas été arrêtée dans le délai : le serveur envoie ses messages une fois par minute)");
    bilan.messagesAutomatiques = ab.map((x) => `${x.url} : ${x.actif ? "actif" : "en pause"} (${x.echecsConsecutifs} échecs de suite)`);
    for (const [nom, a] of [["adresseActive", actif], ["adresseEnPause", enPause]]) {
      if (!a) continue;
      const envois = await essai(`envois ${nom}`, () => api("GET", `${e}/connexions/abonnements/${a.id}/envois`));
      bilan[`envois_${nom}`] = Array.isArray(envois) ? envois.length : envois?.envois?.length ?? null;
    }
  }
  return bilan;
}
