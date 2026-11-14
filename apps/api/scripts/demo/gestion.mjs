// Lot « gestion » : Équipe (fiches, planning, pointage, tâches, annonces, pourboires), Caisse, Chiffres / Contrôle / Analyse / Brief (historique),
// Comptabilité, Avis, Abonnement, Matériel et mise en forme du ticket. Tout passe par l'API, sauf trois exceptions dites en tête de chaque bloc :
//   1. on lit les e-mails d'invitation et de demande d'avis dans la table `messages` (c'est « ouvrir sa boîte mail » : le lien n'existe que là) ;
//   2. on antidate en SQL les commandes de salle réglées de l'historique (pour que les écrans de gestion aient plusieurs semaines) ;
//   3. rien d'autre : ni le journal, ni la chaîne fiscale de la caisse, ni les tickets de caisse ne sont touchés.
import pg from "pg";
import { API, MOT_DE_PASSE } from "./outils.mjs";

const BASE = process.env.DEMO_DB ?? "postgres://feedy:feedy@localhost:5433/feedy";
const TZ = "Europe/Brussels";

// ---------- Petits outils : hasard reproductible, dates à l'heure de Bruxelles
let graine = 20261114;
const hasard = () => { graine = (graine + 0x6d2b79f5) | 0; let t = Math.imul(graine ^ (graine >>> 15), 1 | graine); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const entre = (a, b) => a + Math.floor(hasard() * (b - a + 1));
const choix = (l) => l[Math.floor(hasard() * l.length)];
const pondere = (paires) => { let r = hasard() * paires.reduce((a, [, p]) => a + p, 0); for (const [v, p] of paires) { r -= p; if (r < 0) return v; } return paires[0][0]; };
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

const jourBru = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const ajouterJ = (j, n) => { const d = new Date(`${j}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const jourSem = (j) => ((new Date(`${j}T12:00:00Z`).getUTCDay() + 6) % 7) + 1; // 1 = lundi
const lundiDe = (j) => ajouterJ(j, 1 - jourSem(j));
const decalageBru = (t) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(t)).map((x) => [x.type, x.value])); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - t; };
/** L'instant (ISO) où il est `hhmm` à Bruxelles le jour `j`. */
const bru = (j, hhmm) => { const [y, m, d] = j.split("-").map(Number), [h, mi] = hhmm.split(":").map(Number); let t = Date.UTC(y, m - 1, d, h, mi); t -= decalageBru(t); t = Date.UTC(y, m - 1, d, h, mi) - decalageBru(t); return new Date(t).toISOString(); };
const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const versMin = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

// ---------- Connexion d'un membre de l'équipe (même mot de passe de démonstration que la gérante)
async function connecterMembre(email) {
  let entetes = { "content-type": "application/json" };
  const api = async (methode, chemin, corps) => {
    const r = await fetch(API + chemin, { method: methode, headers: entetes, body: corps === undefined ? undefined : JSON.stringify(corps) });
    const texte = await r.text();
    if (!r.ok) throw Object.assign(new Error(`${methode} ${chemin} : ${r.status} ${texte.slice(0, 300)}`), { statut: r.status });
    return texte ? JSON.parse(texte) : null;
  };
  const c = await api("POST", "/connexion", { email, motDePasse: MOT_DE_PASSE });
  entetes = { ...entetes, authorization: `Bearer ${c.jeton}`, "x-feedy-compte": c.comptes[0].compteId };
  return { api, email, membreId: c.comptes[0].membreId };
}
/** Appel public, sans compte (le lien d'un e-mail). */
async function publique(methode, chemin, corps) {
  const r = await fetch(API + chemin, { method: methode, headers: { "content-type": "application/json" }, body: corps === undefined ? undefined : JSON.stringify(corps) });
  const texte = await r.text();
  if (!r.ok) throw new Error(`${methode} ${chemin} : ${r.status} ${texte.slice(0, 300)}`);
  return texte ? JSON.parse(texte) : null;
}

// ---------- Les gens
const SERVEURS = [
  { cle: "lea", nom: "Léa Dumont", tel: "0471 22 18 40", poste: "Salle", secteur: "salle", role: "serveur", contrat: "CDI", taux: 1480, minutes: 2280, debut: "2024-03-04", comp: ["Service en salle", "Vin"] },
  { cle: "hugo", nom: "Hugo Peeters", tel: "0472 55 09 13", poste: "Salle", secteur: "salle", role: "serveur", contrat: "CDI", taux: 1520, minutes: 2280, debut: "2023-09-18", comp: ["Service en salle", "Caisse"] },
  { cle: "camille", nom: "Camille Janssens", tel: "0494 31 76 02", poste: "Salle", secteur: "salle", role: "serveur", contrat: "CDD", taux: 1450, minutes: 1824, debut: "2026-05-04", fin: "2026-12-31", comp: ["Service en salle"] },
  { cle: "noah", nom: "Noah Maes", tel: "0486 90 14 77", poste: "Bar", secteur: "salle", role: "serveur", contrat: "Étudiant", taux: 1320, minutes: 960, debut: "2026-09-12", fin: "2027-06-30", comp: ["Bar", "Cocktails"] },
  { cle: "sarah", nom: "Sarah Willems", tel: "0475 63 28 91", poste: "Salle", secteur: "salle", role: "serveur", contrat: "CDI", taux: 1450, minutes: 1824, debut: "2025-02-10", finEssai: null, comp: ["Service en salle", "Terrasse"] },
  { cle: "karim", nom: "Karim Benali", tel: "0477 18 45 36", poste: "Salle", secteur: "salle", role: "responsable", contrat: "CDI", taux: 1950, minutes: 2280, debut: "2022-06-01", comp: ["Responsable de salle", "Caisse", "Vin", "Réservations"] },
];
const CUISINE = [
  { cle: "mathieu", nom: "Mathieu Claes", tel: "0473 40 52 66", poste: "Cuisine", secteur: "cuisine", role: "cuisine", contrat: "CDI", taux: 2150, minutes: 2280, debut: "2021-11-02", comp: ["Chef de cuisine", "Sauces", "Commandes fournisseurs"] },
  { cle: "julie", nom: "Julie Goossens", tel: "0495 27 83 14", poste: "Cuisine", secteur: "cuisine", role: "cuisine", contrat: "CDI", taux: 1680, minutes: 2280, debut: "2024-01-15", comp: ["Chaud", "Poissons"] },
  { cle: "antoine", nom: "Antoine Lambert", tel: "0478 36 91 25", poste: "Cuisine", secteur: "cuisine", role: "cuisine", contrat: "CDD", taux: 1590, minutes: 1824, debut: "2026-09-01", fin: "2026-12-04", finEssai: "2026-12-01", comp: ["Froid", "Pâtisserie"] },
  { cle: "bruno", nom: "Bruno Vandenberghe", tel: "0485 14 60 72", poste: "Plonge", secteur: "cuisine", role: null, contrat: "Extra", taux: 1280, minutes: 1140, debut: "2025-10-06", comp: ["Plonge"] },
];
const COMPTABLE = { cle: "elodie", nom: "Élodie Hermans", tel: "02 640 21 18", poste: null, secteur: null, role: "comptable", contrat: "Indépendante", taux: null, minutes: null, debut: "2023-01-09", comp: ["Comptabilité"] };
const TOUS = [...SERVEURS, ...CUISINE, COMPTABLE];

// Planning type : [personne, poste, jours (1 = lundi), début, fin, pause en minutes]. Le restaurant ferme le lundi.
const MODELE = [
  ["karim", "Salle", [2, 3, 4, 5, 6], "17:00", "23:30", 30],
  ["lea", "Salle", [2, 4, 5, 6, 7], "11:30", "15:30", 30],
  ["hugo", "Salle", [3, 4, 5, 6, 7], "17:30", "23:00", 30],
  ["camille", "Salle", [2, 5, 6, 7], "17:30", "23:00", 30],
  ["noah", "Bar", [5, 6, 7], "18:00", "23:30", 0],
  ["sarah", "Salle", [2, 3, 6, 7], "11:30", "15:30", 30],
  ["mathieu", "Cuisine", [2, 3, 4, 5, 6], "10:00", "15:00", 30],
  ["mathieu", "Cuisine", [3, 4, 5, 6], "17:00", "22:30", 0],
  ["julie", "Cuisine", [3, 4, 5, 6, 7], "16:30", "23:00", 30],
  ["antoine", "Cuisine", [2, 3, 4, 5, 6], "10:30", "15:00", 30],
  ["bruno", "Plonge", [4, 5, 6, 7], "18:00", "23:00", 0],
  ["bruno", "Plonge", [6, 7], "12:00", "15:00", 0],
];

// ---------- Les plats et les ventes
const PRENOMS = ["Aurélie", "Bastien", "Chloé", "David", "Émilie", "François", "Gaëlle", "Hakim", "Isabelle", "Julien", "Karine", "Laurent", "Manon", "Nicolas", "Océane", "Pierre", "Quentin", "Rachel", "Sébastien", "Tiffany", "Ulysse", "Valérie", "William", "Xavier", "Yasmine", "Zoé", "Adrien", "Béatrice", "Cédric", "Delphine"];
const NOMS = ["Lemaire", "Renard", "Vermeulen", "Dubois", "Lambrechts", "Michiels", "Verhoeven", "Collin", "Hendrickx", "Delvaux", "Moreau", "Stevens", "Bauwens", "Claessens", "Pirotte", "Legrand", "Van Damme", "Thys", "Wauters", "Marchal", "Delcourt", "Georges", "Mathieu", "Denis", "Jacobs", "Simon", "Fontaine", "Laurent", "Bastin", "Dupont"];

function carteVente(carte) {
  const par = (re) => carte.filter((p) => re.test(p.nom) && !p.groupes.some((g) => g.choixMin > 0));
  const tartare = carte.find((p) => /Tartare de bœuf/.test(p.nom));
  return {
    entrees: par(/Burrata|Œuf parfait|daurade/), plats: par(/Risotto|Blanquette|Curry/), tartare, desserts: par(/Tarte|Fondant/), boissons: par(/Eau|Côtes/),
    tout: carte,
  };
}
/** Les lignes d'une table : à chacun son menu, avec les écarts de goût qu'on voit en vrai (le tartare plaît, le curry moins). */
function panier(v, couverts, optionTartare) {
  const l = [];
  for (let i = 1; i <= couverts; i++) {
    if (hasard() < 0.55) l.push({ platId: pondere(v.entrees.map((p, k) => [p.id, [5, 3, 4][k] ?? 3])), couvert: i });
    if (v.tartare && optionTartare && hasard() < 0.38) l.push({ platId: v.tartare.id, options: [optionTartare], couvert: i });
    else l.push({ platId: pondere(v.plats.map((p, k) => [p.id, [4, 3, 1.5][k] ?? 2])), couvert: i });
    if (hasard() < 0.42) l.push({ platId: pondere(v.desserts.map((p, k) => [p.id, [3, 4][k] ?? 3])), couvert: i });
  }
  const boissons = Math.max(1, Math.round(couverts * (0.8 + hasard())));
  for (let b = 0; b < boissons; b++) l.push({ platId: hasard() < 0.5 ? v.boissons[0].id : v.boissons[1].id, quantite: entre(1, 2) });
  return l;
}

export async function semer(ctx) {
  const resume = {};
  const { api, essai, e } = ctx;
  const aujourdhui = jourBru();
  const lundi0 = lundiDe(aujourdhui);
  const semaine = (n) => ajouterJ(lundi0, 7 * n);
  const db = new pg.Client({ connectionString: BASE });
  await db.connect();
  try {
    // ================================================================= Réglages de l'établissement (horaires, seuils des écrans de gestion)
    const liste = await api("GET", "/etablissements");
    const etab = liste.find((x) => x.id === ctx.etablissement.id) ?? liste[0];
    const h = Object.fromEntries([2, 3, 4, 5, 6, 7].map((j) => [String(j), j === 7 ? [["12:00", "15:00"], ["18:30", "22:30"]] : [["12:00", "14:30"], ["19:00", "22:00"]]]));
    await essai("réglages de l'établissement (horaires, objectifs, seuils du contrôle, brief)", () => api("PATCH", e, { telephone: "02 512 34 56", email: "bonjour@comptoir-des-halles.exemple.test", reglages: {
      ...(etab.reglages ?? {}), horaires: h, pourboireParDefaut: 10, tempsViseCuisine: 14,
      chiffres: { objectifJour: 220000, objectifTicketMoyen: 4200, coupure: "16:00" },
      controle: { annulationsPourcent: 4, remisesPourcent: 8, offertsPourcent: 4, tableSansCommandeMinutes: 20, additionsRouvertes: 1 },
      brief: { matin: "08:00", soir: "23:30", destinataires: [ctx.email] }, analyse: { jours: 60 },
    } }));

    const roles = Object.fromEntries((await api("GET", "/roles")).map((r) => [r.cle, r.id]));
    const carte = await api("GET", `${e}/carte`);
    const v = carteVente(carte);
    const optionTartare = v.tartare?.groupes?.[0]?.options?.find((o) => /Salade/.test(o.nom))?.id;
    const plan = await api("GET", `${e}/plan`);
    const tables = Object.fromEntries(plan.tables.map((t) => [t.nom, t]));

    // ================================================================= ÉQUIPE : fiches
    const suffixe = ctx.compteId.slice(0, 4);
    const fiche = {}, membre = {};
    const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]+/g, ".");
    for (const p of TOUS) {
      p.email = `${slug(p.nom)}.${suffixe}@exemple.test`;
      const corps = { nom: p.nom, telephone: p.tel, poste: p.poste, secteur: p.secteur, competences: p.comp, contrat: p.contrat, tauxHoraire: p.taux, minutesSemaine: p.minutes, debut: p.debut, fin: p.fin ?? null, finEssai: p.finEssai ?? null,
        auxPourboires: p.secteur !== null && p.cle !== "bruno", ...(p.role && { acces: { email: p.email, roleId: roles[p.role] } }), ...(!p.role && { email: `${slug(p.nom)}.${suffixe}@exemple.test` }),
        adresse: choix(["Rue Haute 112, 1000 Bruxelles", "Avenue Louise 240, 1050 Ixelles", "Chaussée de Waterloo 88, 1060 Saint-Gilles", "Rue de Flandre 31, 1000 Bruxelles", "Avenue de la Couronne 150, 1050 Ixelles", "Rue Américaine 20, 1060 Saint-Gilles"]) };
      const r = await essai(`fiche ${p.nom}`, () => api("POST", `${e}/equipe/fiches`, corps));
      if (r) fiche[p.cle] = r.id;
    }
    // la gérante a déjà sa fiche : on la complète
    const moi = await essai("fiche de la gérante", () => api("GET", `${e}/equipe/moi`));
    if (moi) { fiche.ines = moi.id; await essai("compléter la fiche de la gérante", () => api("PATCH", `${e}/equipe/fiches/${moi.id}`, { poste: "Gérante", telephone: "0476 20 31 45", contrat: "Indépendante", competences: ["Gestion", "Réservations", "Achats"], auxPourboires: false, debut: "2019-04-01" })); }
    // quelques documents reçus (les autres restent « à fournir »)
    const docs = await essai("documents attendus", () => api("GET", `${e}/equipe/fiches/${fiche.lea}`));
    for (const cle of Object.keys(fiche)) for (const d of (docs?.documents ?? []).slice(0, hasard() < 0.7 ? 3 : 1)) await essai(`document ${d.cle} de ${cle}`, () => api("PUT", `${e}/equipe/fiches/${fiche[cle]}/documents/${d.cle}`, { recu: true }));
    await essai("alertes de fin de contrat", () => api("PUT", `${e}/equipe/alertes`, { jours: 45 }));
    resume.fiches = Object.keys(fiche).length;

    // les membres se connectent : on lit leur invitation dans la boîte (messages) et ils choisissent leur mot de passe
    const session = {};
    const invites = TOUS.filter((p) => p.role);
    const lienDe = async (email) => {
      for (let i = 0; i < 20; i++) {
        const r = await db.query(`SELECT corps FROM messages WHERE destinataire = $1 AND modele = 'invitation' ORDER BY id DESC LIMIT 1`, [email]);
        const m = r.rows[0]?.corps.match(/mot-de-passe\/([\w-]+)/);
        if (m) return m[1];
        await dormir(300);
      }
      return null;
    };
    for (const p of invites) await essai(`connexion de ${p.nom}`, async () => {
      const jeton = await lienDe(p.email);
      if (!jeton) throw new Error("pas d'invitation");
      await publique("POST", "/mot-de-passe/choisir", { jeton, motDePasse: MOT_DE_PASSE });
      session[p.cle] = await connecterMembre(p.email);
      p.membreId = session[p.cle].membreId;
    });
    const qui = (cle) => session[cle] ?? ctx;
    resume.membresConnectes = Object.keys(session).length;

    // ================================================================= ÉQUIPE : planning
    const creneauDe = {}; // `${semaine}|${personne}|${jour}|${début}` -> id
    const creerCreneaux = async (lundi, { sauf = () => false } = {}) => {
      let n = 0;
      for (const [cle, poste, jours, de, a, pause] of MODELE) {
        if (!fiche[cle]) continue;
        for (const j of jours) {
          if (sauf(cle, j, de)) continue;
          const date = ajouterJ(lundi, j - 1), fin = versMin(a) > versMin(de) ? date : ajouterJ(date, 1);
          const r = await essai(`créneau ${cle} ${date}`, () => api("POST", `${e}/planning/creneaux`, { ficheId: fiche[cle], poste, debut: bru(date, de), fin: bru(fin, a), pauseMinutes: pause }));
          if (r) { creneauDe[`${lundi}|${cle}|${j}|${de}`] = r.id; n++; }
        }
      }
      return n;
    };
    await essai("réglages du planning", () => api("PUT", `${e}/planning/reglages`, { postes: ["Salle", "Cuisine", "Bar", "Plonge"], partVisee: 32 }));
    let creneaux = 0;
    for (const n of [-2, -1, 0]) {
      creneaux += await creerCreneaux(semaine(n), { sauf: (cle, j) => n === -1 && cle === "sarah" && j === 3 }); // Sarah n'a pas pointé le mercredi de la semaine passée
      // un poste à couvrir
      await essai("poste à couvrir", () => api("POST", `${e}/planning/creneaux`, { ficheId: null, poste: "Salle", debut: bru(ajouterJ(semaine(n), 6), "11:30"), fin: bru(ajouterJ(semaine(n), 6), "15:30"), pauseMinutes: 30, note: "Quelqu'un pour la terrasse" }));
      await essai(`publier la semaine ${semaine(n)}`, () => api("POST", `${e}/planning/semaines/${semaine(n)}/publier`, {}));
    }
    // la semaine prochaine : un brouillon (des créneaux sur le congé accepté de Camille, un poste à couvrir)
    creneaux += await creerCreneaux(semaine(1));
    await essai("poste à couvrir (brouillon)", () => api("POST", `${e}/planning/creneaux`, { ficheId: null, poste: "Bar", debut: bru(ajouterJ(semaine(1), 4), "18:00"), fin: bru(ajouterJ(semaine(1), 4), "23:30"), pauseMinutes: 0 }));
    await essai("modèle de semaine", () => api("POST", `${e}/planning/modeles`, { nom: "Semaine normale", lundi: semaine(-1) }));
    resume.creneaux = creneaux;

    // disponibilités
    await essai("indisponibilité de Noah", () => session.noah.api("POST", `${e}/planning/disponibilites`, { sorte: "indisponible", jour: 2, de: "08:00", a: "18:00", note: "Cours à l'université le mardi" }));
    await essai("indisponibilité de Sarah", () => session.sarah.api("POST", `${e}/planning/disponibilites`, { sorte: "indisponible", date: ajouterJ(aujourdhui, 7), note: "Mariage d'une amie" }));
    await essai("souhait de Léa", () => session.lea.api("POST", `${e}/planning/disponibilites`, { sorte: "souhait", jour: 6, de: "11:30", a: "15:30", note: "Préfère travailler le samedi midi" }));
    await essai("souhait de Hugo", () => session.hugo.api("POST", `${e}/planning/disponibilites`, { sorte: "souhait", jour: 7, note: "Libre pour des services du dimanche" }));

    // échanges (les créneaux du dimanche de la semaine en cours, publiés, à venir)
    const dim = (cle, de) => creneauDe[`${semaine(0)}|${cle}|7|${de}`];
    const echange = async (qui_, c, vers, retour, message) => essai(`échange ${qui_}`, async () => (await session[qui_].api("POST", `${e}/planning/echanges`, { creneauId: c, versFicheId: fiche[vers], creneauRetourId: retour ?? undefined, message })).id);
    const x4 = await echange("noah", dim("noah", "18:00"), "camille", null, "Je dois réviser pour un examen lundi, tu peux me remplacer ?");
    const x1 = await echange("hugo", dim("hugo", "17:30"), "lea", null, "Anniversaire de ma mère dimanche soir, je peux compter sur toi ?");
    const x2 = await echange("camille", dim("camille", "17:30"), "noah", null, "Un remplacement contre un service de mon choix la semaine prochaine ?");
    const x3 = await echange("sarah", dim("sarah", "11:30"), "hugo", dim("hugo", "17:30") ? null : null, "Tu peux prendre mon dimanche midi ?");
    if (x1) await essai("Léa accepte", () => session.lea.api("PUT", `${e}/planning/echanges/${x1}/reponse`, { accepte: true }));
    if (x2) {
      await essai("Noah accepte", () => session.noah.api("PUT", `${e}/planning/echanges/${x2}/reponse`, { accepte: true }));
      await essai("la gérante valide l'échange", () => api("PUT", `${e}/planning/echanges/${x2}/validation`, { accepte: true, reponse: "OK, c'est noté." }));
    }
    if (x3) await essai("Hugo refuse", () => session.hugo.api("PUT", `${e}/planning/echanges/${x3}/reponse`, { accepte: false }));
    void x4;

    // congés
    const conge = async (cle, corps) => essai(`congé ${cle}`, async () => (await session[cle].api("POST", `${e}/equipe/conges`, corps)).id);
    const c1 = await conge("camille", { sorte: "conge", du: ajouterJ(semaine(1), 0), au: ajouterJ(semaine(1), 2), motif: "Escapade à Lisbonne" });
    const c2 = await conge("noah", { sorte: "recuperation", du: ajouterJ(semaine(1), 4), au: ajouterJ(semaine(1), 4), motif: "Examen de l'université" });
    await conge("lea", { sorte: "conge", du: ajouterJ(aujourdhui, 37), au: ajouterJ(aujourdhui, 44), motif: "Vacances de fin d'année" });
    await conge("sarah", { sorte: "absence", du: ajouterJ(aujourdhui, 12), au: ajouterJ(aujourdhui, 12), motif: "Rendez-vous à l'hôpital" });
    const c5 = await conge("hugo", { sorte: "maladie", du: ajouterJ(aujourdhui, -12), au: ajouterJ(aujourdhui, -10), motif: "Grippe, certificat joint" });
    const c6 = await conge("julie", { sorte: "conge", du: ajouterJ(aujourdhui, -30), au: ajouterJ(aujourdhui, -24), motif: "Semaine au soleil" });
    const c7 = await conge("antoine", { sorte: "conge", du: ajouterJ(semaine(1), 1), au: ajouterJ(semaine(1), 3), motif: "Déménagement" });
    if (c1) await essai("accepter le congé de Camille", () => api("PUT", `${e}/equipe/conges/${c1}/decision`, { accepte: true, reponse: "Bon voyage !" }));
    if (c2) await essai("refuser la récupération de Noah", () => api("PUT", `${e}/equipe/conges/${c2}/decision`, { accepte: false, reponse: "Le vendredi soir est trop chargé : propose plutôt le mardi." }));
    if (c5) await essai("accepter la maladie de Hugo", () => api("PUT", `${e}/equipe/conges/${c5}/decision`, { accepte: true }));
    if (c6) await essai("accepter le congé de Julie", () => api("PUT", `${e}/equipe/conges/${c6}/decision`, { accepte: true, reponse: "Profite bien." }));
    if (c7) await essai("refuser le congé d'Antoine", () => api("PUT", `${e}/equipe/conges/${c7}/decision`, { accepte: false, reponse: "Ton contrat se termine bientôt et la semaine est déjà très pleine." }));
    await essai("congé saisi par la gérante (accepté)", () => api("POST", `${e}/equipe/conges`, { ficheId: fiche.mathieu, sorte: "conge", du: ajouterJ(aujourdhui, 25), au: ajouterJ(aujourdhui, 33), motif: "Congés annuels du chef" }));

    // ================================================================= ÉQUIPE : pointage
    await essai("réglages du pointage", () => api("PUT", `${e}/pointage/reglages`, { toleranceRetard: 5, arrondi: 5, telephone: false }));
    const pointageDe = {}; // `${semaine}|${personne}|${jour}` -> id
    let pointages = 0;
    const pointer = async (n, { oublis = [], pasLa = () => false } = {}) => {
      const lundi = semaine(n);
      for (const [cle, , jours, de, a, pause] of MODELE) {
        if (!fiche[cle]) continue;
        for (const j of jours) {
          const date = ajouterJ(lundi, j - 1);
          if (date > aujourdhui || pasLa(cle, j, de)) continue;
          const fin = versMin(a) > versMin(de) ? date : ajouterJ(date, 1);
          let arrivee = versMin(de) + (hasard() < 0.08 ? entre(18, 32) : entre(-8, 6)), depart = versMin(a) + (hasard() < 0.12 ? entre(25, 55) : entre(-4, 14));
          const tard = depart >= 1440; // service de nuit : on reste le même jour de départ
          const dateDepart = tard ? ajouterJ(fin, 1) : fin, minDepart = tard ? depart - 1440 : depart;
          const departISO = bru(dateDepart, hhmm(((minDepart % 1440) + 1440) % 1440)), arriveeISO = bru(date, hhmm(arrivee));
          const aujourdhuiEnCours = date === aujourdhui && new Date(departISO) > new Date();
          if (new Date(arriveeISO) > new Date()) continue; // pas encore commencé
          const oubli = oublis.some(([c, jj]) => c === cle && jj === j);
          const r = await essai(`pointage ${cle} ${date}`, () => api("POST", `${e}/pointage/pointages`, { ficheId: fiche[cle], arrivee: arriveeISO, depart: oubli || aujourdhuiEnCours ? null : departISO, pauseMinutes: pause ? pause + (hasard() < 0.2 ? entre(5, 15) : 0) : 0, motif: "Saisie de démonstration" }));
          if (r) { pointageDe[`${n}|${cle}|${j}`] = r.id; pointages++; }
        }
      }
    };
    await pointer(-2);
    await essai("valider la semaine d'il y a deux semaines", () => api("POST", `${e}/pointage/semaines/${semaine(-2)}/validation`, {}));
    await pointer(-1, { pasLa: (cle, j) => cle === "sarah" && j === 3 });
    // cette semaine : deux départs oubliés hier soir (Hugo, Julie), à corriger ; ils n'ont pas encore pointé aujourd'hui (un pointage ouvert bloque les suivants)
    await pointer(0, { oublis: [["hugo", 5], ["julie", 5]], pasLa: (cle, j) => (cle === "hugo" || cle === "julie") && j === 6 });
    resume.pointages = pointages;
    // demandes de correction (faites par les employés)
    const corr = async (cle, corps) => essai(`correction de ${cle}`, async () => (await session[cle].api("POST", `${e}/pointage/corrections`, corps)).id);
    const jourW = (j) => ajouterJ(semaine(-1), j - 1);
    await corr("hugo", { pointageId: pointageDe[`0|hugo|5`], arrivee: bru(ajouterJ(semaine(0), 4), "17:25"), depart: bru(ajouterJ(semaine(0), 4), "23:10"), pauseMinutes: 30, motif: "J'ai oublié de pointer en partant, j'ai fini à 23 h 10." });
    await corr("sarah", { arrivee: bru(jourW(3), "11:25"), depart: bru(jourW(3), "15:35"), pauseMinutes: 30, motif: "La tablette de pointage était en panne mercredi midi." });
    const cn = await corr("noah", { pointageId: pointageDe[`-1|noah|5`], arrivee: bru(jourW(5), "17:30"), depart: bru(ajouterJ(jourW(5), 1), "00:30"), pauseMinutes: 0, motif: "J'ai aidé à ranger après la fermeture." });
    const cc = await corr("camille", { pointageId: pointageDe[`-1|camille|6`], arrivee: bru(jourW(6), "17:20"), depart: bru(jourW(6), "23:20"), pauseMinutes: 30, motif: "Arrivée plus tôt pour préparer la terrasse." });
    if (cn) await essai("refuser la correction de Noah", () => api("PUT", `${e}/pointage/corrections/${cn}/decision`, { accepte: false, reponse: "Les heures après la fermeture doivent être validées avant." }));
    if (cc) await essai("accepter la correction de Camille", () => api("PUT", `${e}/pointage/corrections/${cc}/decision`, { accepte: true }));
    // trois personnes sont « présentes » en ce moment (elles ont pointé leur arrivée, pas leur départ)

    // ================================================================= ÉQUIPE : tâches et consignes
    const listes = {};
    for (const [cle, modele] of [["ouverture", "ouverture"], ["fermeture", "fermeture"], ["nettoyage", "nettoyage"]]) {
      const r = await essai(`liste ${cle}`, () => api("POST", `${e}/taches/listes`, { modele }));
      if (r) listes[cle] = r.id;
    }
    const terrasse = await essai("liste Terrasse", () => api("POST", `${e}/taches/listes`, { nom: "Terrasse", sorte: "autre", heureLimite: "11:45", taches: ["Sortir les tables et les chaises", "Essuyer les coussins", "Brancher les chauffages", "Poser les menus"] }));
    for (const [titre, extra] of [
      ["Commander le pain pour la semaine", { recurrence: "semaine", jourSemaine: 2, heureLimite: "10:00", poste: "Cuisine" }],
      ["Vérifier la date des produits frais", { recurrence: "jour", heureLimite: "10:30", poste: "Cuisine" }],
      ["Compter la caisse de la veille", { recurrence: "jour", heureLimite: "11:00", ficheId: fiche.karim }],
      ["Envoyer les justificatifs au comptable", { recurrence: "mois", jourMois: 5, ficheId: fiche.ines }],
      ["Appeler le fournisseur de vin", { recurrence: "une-fois", date: ajouterJ(aujourdhui, -2), ficheId: fiche.karim }],
      ["Faire contrôler l'extincteur de la cuisine", { recurrence: "une-fois", date: ajouterJ(aujourdhui, 6), poste: "Cuisine" }],
    ]) await essai(`tâche ${titre}`, () => api("POST", `${e}/taches/taches`, { titre, ...extra }));
    // l'historique : les 14 derniers jours, la plupart des tâches cochées (par l'un ou l'autre). On connaît les tâches par leurs jours à venir.
    const connues = new Map(); // id -> { titre, recurrence, jours: Set des jours de semaine, liste }
    for (let d = 0; d <= 7; d++) {
      const j = ajouterJ(aujourdhui, d), vue = await essai(`tâches du ${j}`, () => api("GET", `${e}/taches?jour=${j}`));
      for (const l of vue?.listes ?? []) for (const t of l.taches) { const x = connues.get(t.id) ?? { titre: t.titre, recurrence: t.recurrence, jours: new Set(), sorte: l.sorte }; x.jours.add(jourSem(j)); connues.set(t.id, x); }
    }
    const faiseurs = ["lea", "hugo", "sarah", "karim", "mathieu", "julie", "antoine"];
    let cochees = 0;
    for (let d = -14; d <= 0; d++) {
      const j = ajouterJ(aujourdhui, d);
      for (const [id, t] of connues) {
        if (t.recurrence === "une-fois" || t.recurrence === "mois") continue;
        if (t.recurrence === "semaine" && !t.jours.has(jourSem(j))) continue;
        if (jourSem(j) === 1 && d !== 0) continue; // fermé le lundi
        const proba = d === 0 ? (t.sorte === "ouverture" ? 0.6 : t.sorte === "fermeture" ? 0.3 : 0.25) : t.sorte === "nettoyage" ? 0.8 : 0.92;
        if (hasard() > proba) continue;
        const cle = faiseurs[(t.titre.length + d + 20) % faiseurs.length];
        const r = await essai(`cocher ${t.titre} ${j}`, () => (session[cle] ?? ctx).api("PUT", `${e}/taches/taches/${id}/faite`, { jour: j, ...(hasard() < 0.08 && { commentaire: choix(["Fait, RAS.", "Manque du produit vaisselle, à commander.", "Frigo 2 à 5,5 °C, à surveiller."]) }) }));
        if (r) cochees++;
      }
    }
    resume.tachesCochees = cochees;
    await essai("cahier de transmission 1", () => qui("sarah").api("POST", `${e}/taches/transmissions`, { texte: "Table 7 allergique aux fruits à coque, prévenir la cuisine à chaque commande.", service: "midi" }));
    await essai("cahier de transmission 2", () => qui("mathieu").api("POST", `${e}/taches/transmissions`, { texte: "Plus de crème crue après le service de midi. Utiliser la crème UHT pour le risotto.", service: "midi" }));
    await essai("cahier de transmission 3", () => qui("karim").api("POST", `${e}/taches/transmissions`, { texte: "La machine à café a été détartrée, il reste un sachet à racheter. Terrasse fermée si pluie.", service: "soir" }));
    await essai("cahier de transmission 4", () => qui("hugo").api("POST", `${e}/taches/transmissions`, { texte: "Groupe de 12 jeudi soir, menu unique à valider avec le chef.", service: "soir" }));

    // ================================================================= ÉQUIPE : annonces
    const ann = async (corps) => essai(`annonce ${corps.titre}`, async () => (await api("POST", `${e}/annonces`, corps)).id);
    await essai("annonces obligatoires", () => api("PUT", `${e}/annonces/reglages`, { obligatoires: true }));
    const a1 = await ann({ titre: "Nouvelle carte d'hiver dès mardi", texte: "Le curry de légumes et la blanquette rejoignent la carte. Goûtez-les lundi à 11 h pour pouvoir les conseiller.", cible: "tous", importante: true });
    const a2 = await ann({ titre: "Réunion d'équipe lundi à 11 h", texte: "Au programme : la carte d'hiver, le planning de décembre, les réservations de groupe.", cible: "tous" });
    const a3 = await ann({ titre: "Plat du jour : risotto aux cèpes", texte: "Risotto aux cèpes, parmesan 24 mois. Dites que c'est sans gluten.", cible: "salle", sorte: "plat-du-jour", debut: new Date().toISOString(), fin: new Date(Date.now() + 18 * 3600_000).toISOString() });
    const a4 = await ann({ titre: "Hygiène : relevés de température", texte: "Les relevés des frigos sont à faire matin et soir. Le contrôle de l'AFSCA approche.", cible: "cuisine", importante: true });
    const a5 = await ann({ titre: "Tenue de service", texte: "Tablier propre à chaque service, cheveux attachés. Les tabliers sont lavés le lundi.", cible: "salle" });
    await ann({ titre: "Réservation de groupe samedi", texte: "Anniversaire de 24 personnes samedi à 20 h, menu à trois plats. Préparez la grande table.", cible: "tous", debut: new Date(Date.now() + 2 * 86400000).toISOString(), fin: new Date(Date.now() + 8 * 86400000).toISOString() });
    await ann({ titre: "Jeu de clés de la cave", texte: "Les clés de la cave sont au bureau. Merci de les rendre après chaque service.", cible: "tous", debut: new Date(Date.now() - 20 * 86400000).toISOString(), fin: new Date(Date.now() - 10 * 86400000).toISOString() });
    for (const [cle, ids] of Object.entries({ lea: [a1, a2, a3, a5], hugo: [a1, a2], camille: [a1], sarah: [a1, a2, a3], karim: [a1, a2, a3, a5], mathieu: [a1, a4], julie: [a1, a4, a2], noah: [] }))
      for (const id of ids) if (id) await essai(`annonce lue par ${cle}`, () => (session[cle] ?? ctx).api("PUT", `${e}/annonces/${id}/lue`));
    if (a1) await essai("annonce lue par la gérante", () => api("PUT", `${e}/annonces/${a1}/lue`));

    await essai("règle des pourboires", () => api("PUT", `${e}/equipe/pourboires/regle`, { regle: "heures", poids: { Salle: 1, Bar: 1, Cuisine: 0.6 } }));

    // ================================================================= MATÉRIEL, TICKET
    for (const a of [
      { nom: "Imprimante de la caisse", sorte: "imprimante", usage: "tickets", adresse: "192.168.1.40" },
      { nom: "Imprimante du bar", sorte: "imprimante", usage: "bons-bar", postes: ["bar"], adresse: "192.168.1.41" },
      { nom: "Écran de la cuisine", sorte: "ecran-cuisine", postes: ["chaud", "froid", "patisserie"] },
      { nom: "Tablette de la salle", sorte: "tablette" },
      { nom: "Terminal de paiement", sorte: "terminal" },
    ]) { const r = await essai(`appareil ${a.nom}`, () => api("POST", `${e}/appareils`, a)); if (r?.id && a.sorte === "imprimante") await essai(`tester ${a.nom}`, () => api("POST", `${e}/appareils/${r.id}/tester`, {})); }
    resume.appareils = (await essai("liste des appareils", () => api("GET", `${e}/appareils`)))?.length;

    // ================================================================= CAISSE : réglages
    await essai("réglages de la caisse (moyens, fond, mise en forme du ticket)", () => api("PUT", `${e}/caisse/reglages`, { moyens: ["carte", "especes", "titres-restaurant"], fondDeCaisse: 15000, heureCloture: "04:00",
      entete: "Le Comptoir des Halles\nRue du Marché aux Herbes 14, 1000 Bruxelles\nTVA BE 0123.456.789", pied: "Merci de votre visite, à bientôt !\nLes plats sont faits maison." }));

    // ================================================================= HISTORIQUE : les commandes de salle réglées, antidatées
    const antidater = [];
    const acteursSalle = ["lea", "hugo", "camille", "noah", "sarah"].filter((c) => session[c]);
    const karim = session.karim ?? ctx;
    // Seulement des tables libres : un autre lot peut déjà occuper la salle. S'il en reste trop peu, on en ajoute en terrasse.
    let ordinaire = Object.values(tables).filter((t) => t.nom !== "12" && t.etat === "libre");
    if (ordinaire.length < 6) {
      const terrasse = plan.zones?.find((z) => z.nom === "Terrasse")?.id ?? null;
      for (let n = 1; n <= 6; n++) await essai(`table T${n}`, () => api("POST", `${e}/plan/tables`, { nom: `T${n}`, places: 4, zoneId: terrasse, forme: "carree", x: 40 + (n - 1) * 150, y: 40 }));
      ordinaire = (await api("GET", `${e}/plan`)).tables.filter((t) => t.nom !== "12" && t.etat === "libre");
    }
    const vente = async ({ acteur, table, couverts, lignes, paiements, remise, offrir, annuler, cible, forte }) => {
      const t = table;
      const { commandeId } = await acteur.api("POST", `${e}/plan/tables/${t.id}/ouvrir`, { couverts });
      const ids = [];
      for (const l of lignes) ids.push((await acteur.api("POST", `${e}/commandes/${commandeId}/lignes`, l)).id);
      await acteur.api("POST", `${e}/commandes/${commandeId}/envoyer`, {});
      await ctx.api("POST", `${e}/cuisine/avancer`, { lignes: ids, etat: "en-preparation" }).catch(() => undefined);
      await ctx.api("POST", `${e}/cuisine/avancer`, { lignes: ids, etat: "prete" }).catch(() => undefined);
      await ctx.api("POST", `${e}/commandes/${commandeId}/servir`, { lignes: ids }).catch(() => undefined);
      if (annuler && ids.length > 2) await karim.api("DELETE", `${e}/commandes/${commandeId}/lignes/${ids[ids.length - 1]}`, { raison: choix(["Le client a changé d'avis", "Erreur de saisie", "Plat plus disponible"]) }).catch(() => undefined);
      if (offrir) await karim.api("PUT", `${e}/commandes/${commandeId}/lignes/${ids[0]}/offert`, { raison: choix(["Geste commercial", "Attente trop longue", "Anniversaire"]) }).catch(() => undefined);
      if (remise) await karim.api("POST", `${e}/commandes/${commandeId}/remises`, { sorte: "pourcent", valeur: forte ? choix([20, 25, 30]) : choix([10, 10, 15, 20]), raison: choix(["Client fidèle", "Plat arrivé froid", "Geste pour un retard", "Repas d'affaires"]) }).catch(() => undefined);
      if (cible === "reste") return commandeId;
      const vue = await acteur.api("GET", `${e}/commandes/${commandeId}`);
      let reste = vue.addition.reste;
      const parts = paiements(reste);
      for (const p of parts) await acteur.api("POST", `${e}/commandes/${commandeId}/paiements`, p);
      await acteur.api("POST", `${e}/commandes/${commandeId}/liberer`, {});
      return commandeId;
    };
    const reglement = (couverts) => (reste) => {
      const moyen = pondere([["carte", 66], ["especes", 28], ["caisse", 6]]);
      const tip = (m) => (m === "carte" && hasard() < 0.55 ? choix([100, 150, 200, 250, 300, 500]) : 0);
      if (couverts >= 3 && reste > 3000 && hasard() < 0.3) { const a = Math.round(reste / 2); return [{ montant: a, moyen: "carte", pourboire: tip("carte") }, { montant: reste - a, moyen: choix(["carte", "especes"]), pourboire: 0 }]; }
      return [{ montant: reste, moyen, pourboire: tip(moyen) }];
    };
    let nHistorique = 0;
    const jours = [];
    for (let d = -58; d <= -1; d++) {
      const j = ajouterJ(aujourdhui, d), s = jourSem(j);
      if (s === 1) continue;
      if (hasard() < 0.07) continue; // une fermeture exceptionnelle de temps en temps
      jours.push([j, d, s]);
    }
    for (const [j, d, s] of jours) {
      const croissance = 0.75 + (d + 58) / 58 * 0.5; // le restaurant tourne un peu mieux semaine après semaine
      const midi = Math.round((s >= 6 ? 3.2 : s === 5 ? 2.2 : 1.6) * croissance * (0.7 + hasard() * 0.7)), soir = Math.round((s === 5 || s === 6 ? 4.4 : s === 7 ? 1.8 : 2.4) * croissance * (0.7 + hasard() * 0.7));
      for (const [service, n] of [["midi", midi], ["soir", soir]]) for (let k = 0; k < n; k++) {
        const couverts = pondere([[1, 3], [2, 9], [3, 3], [4, 3], [6, 1]]), acteur = session[choix(acteursSalle)] ?? ctx;
        const noah = acteur === session.noah;
        const table = choix(ordinaire.filter((t) => t.places >= Math.min(couverts, 4)));
        const l = panier(v, couverts, optionTartare);
        await essai(`vente historique ${j}`, async () => {
          const id = await vente({ acteur, table, couverts, lignes: l, paiements: reglement(couverts), remise: hasard() < (noah ? 0.55 : 0.04), forte: noah, offrir: hasard() < (noah ? 0.4 : 0.02), annuler: hasard() < 0.03 });
          const debut = service === "midi" ? entre(12 * 60, 13 * 60 + 40) : entre(19 * 60, 21 * 60 + 15);
          antidater.push({ id, debut: bru(j, hhmm(debut)), attente: entre(7, 24), duree: entre(55, 100) });
          nHistorique++;
        });
      }
    }
    // l'antidatage : chaque commande garde l'ordre ouverture, envoi, paiement, fermeture
    let nAntidatees = 0;
    for (const x of antidater) {
      const r = await essai(`antidater ${x.id}`, async () => {
        const A = [x.debut, x.duree, x.id, ctx.compteId], B = [x.debut, x.attente, x.id, ctx.compteId];
        await db.query(`UPDATE commandes SET ouverte_le = $1::timestamptz,
            addition_demandee_le = CASE WHEN addition_demandee_le IS NULL THEN NULL ELSE $1::timestamptz + (($2::int - 12) * interval '1 minute') END,
            reglee_le = CASE WHEN reglee_le IS NULL THEN NULL ELSE $1::timestamptz + (($2::int - 8) * interval '1 minute') END,
            fermee_le = CASE WHEN fermee_le IS NULL THEN NULL ELSE $1::timestamptz + ($2::int * interval '1 minute') END
          WHERE id = $3::uuid AND compte_id = $4::uuid`, A);
        await db.query(`UPDATE commande_lignes SET cree_le = $1::timestamptz + interval '2 minutes',
            envoyee_le = CASE WHEN envoyee_le IS NULL THEN NULL ELSE $1::timestamptz + interval '4 minutes' END,
            prete_le = CASE WHEN prete_le IS NULL THEN NULL ELSE $1::timestamptz + (($2::int + 4) * interval '1 minute') END,
            servie_le = CASE WHEN servie_le IS NULL THEN NULL ELSE $1::timestamptz + (($2::int + 7) * interval '1 minute') END
          WHERE commande_id = $3::uuid AND compte_id = $4::uuid`, B);
        await db.query(`UPDATE paiements SET cree_le = $1::timestamptz + (($2::int - 10) * interval '1 minute') WHERE commande_id = $3::uuid AND compte_id = $4::uuid`, A);
        await db.query(`UPDATE commande_remises SET cree_le = $1::timestamptz + (($2::int - 14) * interval '1 minute') WHERE commande_id = $3::uuid AND compte_id = $4::uuid`, A);
        return true;
      });
      if (r) nAntidatees++;
    }
    // numéro du jour : on le refait pour les jours passés (1, 2, 3… dans l'ordre d'ouverture)
    await essai("renuméroter les commandes passées", () => db.query(`UPDATE commandes c SET numero = r.n FROM (
        SELECT id, row_number() OVER (PARTITION BY (ouverte_le AT TIME ZONE '${TZ}')::date ORDER BY ouverte_le) AS n FROM commandes
        WHERE compte_id = $1::uuid AND etablissement_id = $2::uuid AND (ouverte_le AT TIME ZONE '${TZ}')::date < $3::date) r
      WHERE c.id = r.id`, [ctx.compteId, ctx.etablissement.id, aujourdhui]));
    resume.historique = { ventes: nHistorique, antidatees: nAntidatees, jours: jours.length };

    // ================================================================= SALLE du jour : quelques tables en cours (une sans commande depuis longtemps)
    const enCours = async (nomTable, couverts, minutes, { vide = false, actions = [] } = {}) => essai(`table ${nomTable} en cours`, async () => {
      const acteur = session[choix(acteursSalle)] ?? ctx, t = tables[nomTable];
      const { commandeId } = await acteur.api("POST", `${e}/plan/tables/${t.id}/ouvrir`, { couverts });
      if (!vide) {
        const ids = [];
        for (const l of panier(v, couverts, optionTartare).slice(0, 5)) ids.push((await acteur.api("POST", `${e}/commandes/${commandeId}/lignes`, l)).id);
        await acteur.api("POST", `${e}/commandes/${commandeId}/envoyer`, {});
        if (actions.includes("prete")) { await ctx.api("POST", `${e}/cuisine/avancer`, { lignes: ids.slice(0, 2), etat: "en-preparation" }); await ctx.api("POST", `${e}/cuisine/avancer`, { lignes: ids.slice(0, 2), etat: "prete" }); }
      }
      await db.query(`UPDATE commandes SET ouverte_le = now() - ($1::int * interval '1 minute') WHERE id = $2::uuid AND compte_id = $3::uuid`, [minutes, commandeId, ctx.compteId]);
      await db.query(`UPDATE commande_lignes SET cree_le = now() - (($1::int - 2) * interval '1 minute'), envoyee_le = CASE WHEN envoyee_le IS NULL THEN NULL ELSE now() - (($1::int - 4) * interval '1 minute') END,
        prete_le = CASE WHEN prete_le IS NULL THEN NULL ELSE now() - (($1::int - 20) * interval '1 minute') END WHERE commande_id = $2::uuid AND compte_id = $3::uuid`, [minutes, commandeId, ctx.compteId]);
      return commandeId;
    });
    await enCours("5", 4, 52, { actions: ["prete"] });
    await enCours("9", 2, 41, { vide: true });
    await enCours("T1", 2, 18);
    await essai("une table qui demande l'addition", async () => {
      const id = await enCours("3", 2, 74);
      if (id) { await ctx.api("POST", `${e}/commandes/${id}/liberer`, {}).catch(() => undefined); }
    });

    // ================================================================= CAISSE : sessions, ventes, annulation, remboursement, mouvements, clôtures
    const plats = {
      burrata: v.entrees[0], oeuf: v.entrees[1], daurade: v.entrees[2], risotto: v.plats[0], blanquette: v.plats[1], curry: v.plats[2], tarte: v.desserts[0], fondant: v.desserts[1], eau: v.boissons[0], vin: v.boissons[1], tartare: v.tartare,
    };
    const moyenTitre = () => hasard() < 0.18;
    let ventesCaisse = 0, dernierTicket = null;
    const vendre = async (sessionId, { emporter = false } = {}) => essai("vente au comptoir", async () => {
      const n = entre(1, 4), lignes = [];
      for (let i = 0; i < n; i++) lignes.push({ platId: pondere([[plats.risotto.id, 4], [plats.blanquette.id, 3], [plats.curry.id, 2], [plats.tarte.id, 3], [plats.fondant.id, 3], [plats.eau.id, 4], [plats.vin.id, 3], [plats.burrata.id, 2], [plats.oeuf.id, 2], [plats.daurade.id, 1.5]]), quantite: entre(1, 2) });
      const c = await api("POST", `${e}/caisse/comptoir`, { lignes, lieu: emporter ? "emporter" : "sur-place", sessionId });
      const total = c.addition.total;
      let paiements;
      const mode = pondere([["carte", 40], ["especes", 28], ["titres", 12], ["mixte", 20]]);
      if (mode === "carte") paiements = [{ moyen: "carte", montant: total, pourboire: hasard() < 0.5 ? choix([100, 200, 300]) : 0 }];
      else if (mode === "especes") { const remis = Math.ceil(total / 500) * 500; paiements = [{ moyen: "especes", montant: total, remis: hasard() < 0.5 ? remis : total }]; }
      else if (mode === "titres" && total >= 400) paiements = total <= 800 ? [{ moyen: "titres-restaurant", montant: total }] : [{ moyen: "titres-restaurant", montant: 800 }, { moyen: "carte", montant: total - 800 }];
      else { const a = Math.round(total / 2); paiements = [{ moyen: "carte", montant: a, pourboire: hasard() < 0.4 ? 150 : 0 }, { moyen: "especes", montant: total - a, remis: Math.ceil((total - a) / 500) * 500 }]; }
      const r = await api("POST", `${e}/caisse/commandes/${c.commandeId}/encaisser`, { paiements, sessionId });
      ventesCaisse++; dernierTicket = r.ticket; return r;
    });
    const session1 = await essai("ouvrir la session du comptoir (midi)", () => api("POST", `${e}/caisse/sessions`, { poste: "Comptoir midi", fond: 15000 }));
    const session2 = await essai("ouvrir la session de la terrasse", () => api("POST", `${e}/caisse/sessions`, { poste: "Terrasse", fond: 10000 }));
    let tickets1 = [];
    for (let i = 0; i < 9; i++) { const r = await vendre(session1?.id, { emporter: i % 4 === 3 }); if (r?.ticket) tickets1.push(r.ticket); }
    for (let i = 0; i < 6; i++) await vendre(session2?.id);
    // une annulation et un remboursement partiel
    const aAnnuler = tickets1[2], aRembourser = tickets1.find((t, i) => i > 3 && t && t.paiements?.some((p) => p.moyen === "carte" && p.montant >= 800));
    if (aAnnuler) await essai("annuler un ticket", () => api("POST", `${e}/caisse/tickets/${aAnnuler.id}/annuler`, { raison: "Erreur de saisie : le client avait demandé un autre plat." }));
    if (aRembourser) await essai("remboursement partiel", () => api("POST", `${e}/caisse/tickets/${aRembourser.id}/rembourser`, { montant: 500, moyen: "carte", raison: "Un plat est arrivé froid, remboursé en partie." }));
    if (dernierTicket) await essai("duplicata", () => api("POST", `${e}/caisse/tickets/${dernierTicket.id}/duplicata`, {}));
    if (session1) await essai("apport d'espèces", () => api("POST", `${e}/caisse/mouvements`, { sorte: "apport", montant: 5000, raison: "Monnaie apportée du coffre", sessionId: session1.id }));
    if (session1) await essai("retrait d'espèces", () => api("POST", `${e}/caisse/mouvements`, { sorte: "retrait", montant: 20000, raison: "Dépôt en banque du midi", sessionId: session1.id }));
    if (session1) await essai("ouvrir le tiroir", () => api("POST", `${e}/caisse/tiroir/ouvrir`, { raison: "Changer un billet" }));
    // fermer avec des écarts
    for (const [s, ecart, note] of [[session1, -250, "Il manque 2,50 € : une erreur de monnaie probable."], [session2, 100, "1 € de trop : un client a laissé la monnaie."]]) {
      if (!s) continue;
      await essai(`fermer la session ${s.poste}`, async () => {
        const etat = await api("GET", `${e}/caisse/sessions/en-cours?session=${s.id}`);
        return api("POST", `${e}/caisse/sessions/${s.id}/fermer`, { compte: etat.especesAttendues + ecart, note });
      });
    }
    await essai("clôture de la journée (1)", () => api("POST", `${e}/caisse/rapports/z`, {}));
    const session3 = await essai("ouvrir la session du comptoir (soir)", () => api("POST", `${e}/caisse/sessions`, { poste: "Comptoir soir", fond: 15000 }));
    for (let i = 0; i < 8; i++) await vendre(session3?.id, { emporter: i % 3 === 2 });
    if (session3) await essai("fermer la session du soir", async () => { const etat = await api("GET", `${e}/caisse/sessions/en-cours?session=${session3.id}`); return api("POST", `${e}/caisse/sessions/${session3.id}/fermer`, { compte: etat.especesAttendues, note: "Caisse juste." }); });
    await essai("clôture de la journée (2)", () => api("POST", `${e}/caisse/rapports/z`, {}));
    // la session de maintenant, ouverte, avec quelques ventes et un apport
    const session4 = await essai("ouvrir la session du comptoir (en cours)", () => api("POST", `${e}/caisse/sessions`, { poste: "Comptoir", fond: 15000 }));
    for (let i = 0; i < 5; i++) await vendre(session4?.id, { emporter: i === 1 });
    if (session4) await essai("apport en cours de service", () => api("POST", `${e}/caisse/mouvements`, { sorte: "apport", montant: 3000, raison: "Monnaie pour la fin de service", sessionId: session4.id }));
    resume.caisse = { ventes: ventesCaisse, sessions: (await essai("sessions", () => api("GET", `${e}/caisse/sessions`)))?.sessions?.length, clotures: (await essai("clôtures", () => api("GET", `${e}/caisse/rapports/z`)))?.clotures?.length ?? null };

    // ================================================================= AVIS : des commandes en ligne remises, de clients qui ont accepté les e-mails
    await essai("réglages des avis", () => api("PUT", `${e}/avis-reglages`, { delaiJours: 0, heure: 0, seuilAlerte: 2, lienGoogle: "https://g.page/r/le-comptoir-des-halles/review", sujet: "Votre avis sur votre repas, {prenom} ?" }));
    await essai("réglages de la commande en ligne", () => api("PUT", `${e}/commande-en-ligne/reglages`, { retrait: true, delaiPreparation: 20, acceptation: "auto" }));
    // pour que les commandes en ligne partent en cuisine tout de suite, à toute heure : ouvert jour et nuit, délai nul, le temps de les passer (on remet ensuite les vrais horaires)
    const vraiesHoraires = h, toutesHeures = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((j) => [String(j), [["00:00", "23:59"]]]));
    const reglagesActuels = async () => (await api("GET", "/etablissements")).find((x) => x.id === ctx.etablissement.id).reglages;
    await essai("ouvrir toutes les heures (le temps des commandes en ligne)", async () => { await api("PATCH", e, { reglages: { ...(await reglagesActuels()), horaires: toutesHeures } }); await api("PUT", `${e}/commande-en-ligne/reglages`, { delaiPreparation: 0 }); });
    const lienEnLigne = (await essai("lien de commande en ligne", () => api("GET", `${e}/commande-en-ligne`)))?.lien;
    let demandesAvis = 0;
    for (let i = 0; i < 30 && lienEnLigne; i++) await essai(`visite à noter n° ${i + 1}`, async () => {
      const prenom = PRENOMS[i], nom = NOMS[i], email = `${slug(prenom)}.${slug(nom)}.${suffixe}@exemple.test`;
      const f = await api("POST", `${e}/clients`, { nom: `${prenom} ${nom}`, email, telephone: `04${entre(70, 99)} ${entre(10, 99)} ${entre(10, 99)} ${entre(10, 99)}` });
      await api("PUT", `${e}/clients/${f.id}/consentements/email`, { accord: true });
      const l = [{ platId: choix([plats.risotto, plats.blanquette, plats.curry]).id, quantite: 1 }, { platId: choix([plats.tarte, plats.fondant]).id, quantite: entre(1, 2) }, ...(hasard() < 0.5 ? [{ platId: plats.burrata.id, quantite: 1 }] : [])];
      const c = await publique("POST", `/c/${lienEnLigne}/commandes`, { mode: "retrait", lignes: l, client: { nom: `${prenom} ${nom}`, telephone: "0470 12 34 56", email } });
      await publique("POST", `/suivi/${c.suivi}/paiement/simuler`, { resultat: "reussi" });
      await publique("POST", `/suivi/${c.suivi}/paiement/confirmer`);
      const lues = await api("GET", `${e}/commande-en-ligne/commandes`);
      const cmd = lues.find((x) => x.numero === c.numero && x.client.email === email);
      if (!cmd) throw new Error("commande introuvable");
      await api("POST", `${e}/commande-en-ligne/commandes/${cmd.id}/remettre`, {});
      demandesAvis++;
    });
    await essai("remettre les vrais horaires", async () => { await api("PATCH", e, { reglages: { ...(await reglagesActuels()), horaires: vraiesHoraires } }); await api("PUT", `${e}/commande-en-ligne/reglages`, { delaiPreparation: 20 }); });
    resume.avisDemandes = demandesAvis;
    // les e-mails de demande d'avis partent au prochain passage du serveur (toutes les 15 minutes) : on les récolte si on a le temps d'attendre
    const attente = Number(process.env.DEMO_ATTENTE_AVIS ?? 0);
    resume.avis = await recolterAvis(ctx, { db, attente });

    // ================================================================= ABONNEMENT
    await essai("démarrer l'essai", () => api("POST", `${e}/abonnement/essai`, {}));
    await essai("choisir les apps (à la carte)", async () => {
      let apps = (await api("GET", `${e}/abonnement`)).appsActives;
      for (let i = 0; i < 80; i++) {
        try { return await api("PUT", `${e}/abonnement/apps`, { apps }); }
        catch (err) { const cle = JSON.parse(err.corps ?? "{}")?.detail?.app; if (err.statut === 409 && cle && JSON.parse(err.corps).code === "app-comprise") apps = apps.filter((x) => x !== cle); else throw err; }
      }
    });
    resume.abonnement = (await essai("état de l'abonnement", () => api("GET", `${e}/abonnement`))) && "en place";

    // ================================================================= GESTION : le brief, le contrôle
    for (let d = -6; d <= 0; d++) for (const sorte of ["matin", "soir"]) {
      if (d === 0 && sorte === "soir") continue;
      await essai(`brief ${sorte} ${ajouterJ(aujourdhui, d)}`, () => api("POST", `${e}/brief/envoyer`, { sorte, jour: ajouterJ(aujourdhui, d) }));
    }
    await essai("rapport du contrôle", () => api("POST", `${e}/controle/rapport`, {}));

    // ================================================================= COMPTABILITÉ
    await essai("compte de ventes", () => api("PUT", `${e}/comptabilite/comptes`, { cle: "vente", numero: "700100", libelle: "Ventes de repas et boissons" }));
    await essai("compte des pourboires", () => api("PUT", `${e}/comptabilite/comptes`, { cle: "pourboire", numero: "489100", libelle: "Pourboires à reverser à l'équipe" }));
    const moisPrecedent = (n) => { const d = new Date(`${aujourdhui.slice(0, 7)}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 7); };
    for (const n of [2, 1]) await essai(`clôturer le mois ${moisPrecedent(n)}`, () => api("POST", `${e}/comptabilite/clotures`, { mois: moisPrecedent(n) }));
    await essai("journal du mois précédent", () => api("GET", `${e}/comptabilite/journal?mois=${moisPrecedent(1)}`));
    await essai("export du mois précédent", () => fetch(`${API}${e}/comptabilite/export?mois=${moisPrecedent(1)}`, { headers: ctx.entetes() }).then((r) => { if (!r.ok) throw new Error(`export ${r.status}`); return r.text(); }));
    resume.compta = { clotures: (await essai("clôtures", () => api("GET", `${e}/comptabilite/clotures`)))?.length };

    // ================================================================= Les vérifications de fin (lecture seule)
    const du = ajouterJ(aujourdhui, -29), au = aujourdhui;
    const ch = await essai("chiffres sur 30 jours", () => api("GET", `${e}/chiffres?du=${du}&au=${au}`));
    resume.chiffres30j = ch ? { ttc: ch.resume?.total?.ttc ?? ch.total?.ttc ?? null, additions: ch.resume?.additions ?? null } : null;
    resume.controle = (await essai("contrôle", () => api("GET", `${e}/controle?du=${du}&au=${au}`)))?.alertes?.length;
    resume.pourboires = (await essai("pourboires de la semaine passée", () => api("GET", `${e}/equipe/pourboires?du=${semaine(-1)}&au=${ajouterJ(semaine(-1), 6)}`)))?.total;
  } finally {
    await db.end().catch(() => undefined);
  }
  return resume;
}

/**
 * Les demandes d'avis sont écrites par le serveur au quart d'heure ; chaque client reçoit un lien. On lit ces e-mails (la table `messages`, comme une boîte mail),
 * puis chaque client note sa visite par le lien public, comme il le ferait. Peut se rappeler plus tard : node apps/api/scripts/demo/essai.mjs gestion-avis <e-mail>
 */
export async function recolterAvis(ctx, { db: base, attente = 0 } = {}) {
  const { api, essai, e } = ctx;
  const db = base ?? new pg.Client({ connectionString: BASE });
  if (!base) await db.connect();
  const fin = Date.now() + attente * 1000;
  const faits = new Set();
  const notes = [5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 4, 4, 4, 4, 4, 4, 4, 4, 4, 3, 3, 3, 3, 2, 2, 2, 1, 1];
  const commentaires = {
    5: ["Un très beau repas, le risotto aux cèpes était parfait. Service attentionné.", "Rien à dire, on reviendra avec plaisir !", null, "Tartare excellent, frites croustillantes. Merci à toute l'équipe.", null, "Cadre chaleureux et plats généreux.", "Le fondant au chocolat vaut le détour.", null, "Accueil adorable, serveuse très souriante.", "Cuisine fine et prix honnêtes pour le quartier.", null, "Super expérience, nous avons fêté un anniversaire et tout était parfait."],
    4: ["Très bon, un peu d'attente entre l'entrée et le plat.", null, "Belle cuisine, la salle est un peu bruyante le samedi soir.", "Bon rapport qualité-prix, je recommande la blanquette.", null, "Service sympathique, desserts un peu petits.", "Très bien dans l'ensemble.", null, "Plats délicieux, on aurait aimé plus de choix végétarien."],
    3: ["Correct sans plus : le plat est arrivé tiède.", null, "Bonne cuisine mais l'attente était longue pour l'addition.", "Plats bons, mais le service était débordé."],
    2: ["Une heure d'attente pour le plat principal, personne ne nous a prévenus.", "Le curry manquait d'assaisonnement et le service était distant."],
    1: ["Très déçue : plat froid et table oubliée pendant de longues minutes.", "Erreur dans la commande et aucune excuse du personnel."],
  };
  const compteurs = {};
  let recus = 0, reponses = 0;
  try {
    for (;;) {
      const r = await db.query(`SELECT id, corps FROM messages WHERE compte_id = $1::uuid AND modele = 'avis-demande' ORDER BY id`, [ctx.compteId]);
      for (const m of r.rows) {
        if (faits.has(m.id)) continue;
        const jeton = m.corps.match(/\/avis\/([\w-]+)/)?.[1];
        if (!jeton) continue;
        faits.add(m.id);
        const note = notes[recus % notes.length], l = commentaires[note], k = (compteurs[note] = (compteurs[note] ?? -1) + 1), com = l[k % l.length];
        const ok = await essai("avis d'un client", () => publique("POST", `/avis/${jeton}`, { note, commentaire: com ?? undefined }));
        if (ok) recus++;
      }
      if (Date.now() >= fin || faits.size >= 30) break;
      await dormir(5000);
    }
    // l'équipe répond à une partie des avis, et laisse les autres « à traiter »
    const t = await essai("tableau des avis", () => api("GET", `${e}/avis?du=${ajouterJ(jourBru(), -360)}&au=${jourBru()}`));
    for (const [i, a] of (t?.avis ?? []).entries()) {
      if (a.reponse) continue;
      if (a.note >= 4 ? i % 3 !== 0 : a.note === 3 ? i % 2 === 0 : false) continue;
      const modeles = await essai("modèles de réponse", () => api("GET", `${e}/avis/${a.id}/modeles`));
      const texte = modeles?.[0] ?? "Merci pour votre retour, nous en tenons compte.";
      if (await essai("répondre à un avis", async () => { await api("POST", `${e}/avis/${a.id}/reponse`, { texte }); return true; })) reponses++; // la réponse du serveur est vide
    }
  } finally {
    if (!base) await db.end().catch(() => undefined);
  }
  return { recus, reponses, restantALire: Math.max(0, 30 - recus) };
}
