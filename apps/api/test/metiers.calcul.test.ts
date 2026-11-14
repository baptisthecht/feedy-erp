import { describe, expect, it } from "vitest";
import { lireReglagesBorne, suggerer, ticketBorne, verifierReglagesBorne } from "../src/apps/metiers/borne.calcul.js";
import { decider, nomCorrespond, noteDeChambre, normaliser, repasCompris, sejourEnCours } from "../src/apps/metiers/hotels.calcul.js";
import { aEncaisser, arriveeEstimee, etapeApres, lireReglagesLivraison, livreurPresent, messageDepart, verifierPreuve, verifierReglagesLivraison } from "../src/apps/metiers/livraison.calcul.js";
import { annoncesActives, donneesRestaurant, fermeturesAVenir, horairesLisibles, referencement, sectionsDeCarte, verifierDomaine, verifierReglagesSite, verifierSlug, verifierUrlFichier, versSlug } from "../src/apps/metiers/site.calcul.js";

const t = (h: string) => new Date(`2026-11-14T${h}:00Z`);

describe("livraison : les règles", () => {
  const creneaux = [{ ficheId: "a", debut: t("17:00"), fin: t("23:00"), publie: true }, { ficheId: "b", debut: t("17:00"), fin: t("23:00"), publie: false }];
  it("n'attribue qu'à un livreur présent au planning, créneau publié (A07-R1)", () => {
    expect(livreurPresent(creneaux, "a", t("19:00"))).toBe(true);
    expect(livreurPresent(creneaux, "a", t("17:00"))).toBe(true);
    expect(livreurPresent(creneaux, "a", t("23:00"))).toBe(false); // la fin est exclue
    expect(livreurPresent(creneaux, "a", t("16:59"))).toBe(false);
    expect(livreurPresent(creneaux, "b", t("19:00"))).toBe(false); // un brouillon ne compte pas
    expect(livreurPresent(creneaux, "c", t("19:00"))).toBe(false);
  });
  it("suit les étapes d'une course : attribuée, partie, livrée, ou échec", () => {
    expect(etapeApres("attribuee", "partir")).toBe("partie");
    expect(etapeApres("partie", "livrer")).toBe("livree");
    expect(etapeApres("partie", "echouer")).toBe("echec");
    expect(etapeApres("attribuee", "livrer")).toBeNull();
    expect(etapeApres("livree", "partir")).toBeNull();
    expect(etapeApres("echec", "livrer")).toBeNull();
  });
  it("demande une preuve de remise : le code du client, ou une note (A07-R2)", () => {
    expect(verifierPreuve({ code: "0427", saisi: " 04 27 " })).toEqual({ ok: true, sorte: "code", note: null });
    expect(verifierPreuve({ code: "0427", saisi: "1111" })).toMatchObject({ ok: false, code: "code-faux" });
    // un mauvais code n'est pas rattrapé par une note
    expect(verifierPreuve({ code: "0427", saisi: "1111", note: "laissé à la voisine" })).toMatchObject({ ok: false, code: "code-faux" });
    expect(verifierPreuve({ code: "0427", note: "  Remis à la voisine du 3  " })).toEqual({ ok: true, sorte: "note", note: "Remis à la voisine du 3" });
    expect(verifierPreuve({ code: "0427" })).toMatchObject({ ok: false, code: "preuve-manquante" });
    expect(verifierPreuve({ code: "0427", note: "ok" })).toMatchObject({ ok: false, code: "preuve-manquante" });
  });
  it("estime l'arrivée par un délai par course, et encaisse le reste plus les frais quand la commande n'est pas payée en ligne", () => {
    expect(arriveeEstimee({ depart: t("19:00"), rang: 0, delaiMinutes: 15 })).toEqual(t("19:15"));
    expect(arriveeEstimee({ depart: t("19:00"), rang: 2, delaiMinutes: 15 })).toEqual(t("19:45"));
    expect(aEncaisser({ reste: 3000, fraisLivraison: 300, payeeEnLigne: false })).toEqual({ reste: 3000, frais: 300, total: 3300 });
    expect(aEncaisser({ reste: 0, fraisLivraison: 300, payeeEnLigne: true })).toEqual({ reste: 0, frais: 0, total: 0 });
  });
  it("lit et vérifie les réglages", () => {
    expect(lireReglagesLivraison({})).toEqual({ parTournee: 4, delaiParCourse: 15 });
    expect(lireReglagesLivraison({ parTournee: 2, delaiParCourse: 10 })).toEqual({ parTournee: 2, delaiParCourse: 10 });
    expect(lireReglagesLivraison({ parTournee: 0 }).parTournee).toBe(4);
    expect(verifierReglagesLivraison({ parTournee: 0 })).toContain("entre 1 et 20");
    expect(verifierReglagesLivraison({ delaiParCourse: 500 })).toContain("entre 1 et 120");
    expect(verifierReglagesLivraison({ parTournee: 3 })).toBeNull();
  });
  it("écrit le message du départ avec le lien de suivi et le code", () => {
    const m = messageDepart({ restaurant: "Le Comptoir", prenom: "Camille", numero: 7, lien: "https://x.be/livraison/abc", code: "0427", arrivee: "19:15", livreur: "Karim" });
    expect(m.sujet).toContain("n° 7");
    expect(m.corps).toContain("https://x.be/livraison/abc");
    expect(m.corps).toContain("0427");
    expect(m.corps).toContain("19:15");
  });
});

describe("borne : les règles", () => {
  it("suggère les plats les plus commandés avec ceux du panier, parmi ce qui est disponible", () => {
    const historique = [["burger", "frites", "eau"], ["burger", "frites"], ["burger", "eau"], ["salade", "eau"], ["burger", "tarte"]];
    expect(suggerer(historique, ["burger"], ["burger", "frites", "eau", "tarte", "salade"])).toEqual(["frites", "eau", "tarte"]);
    // pas ce qui est déjà dans le panier
    expect(suggerer(historique, ["burger", "frites"], ["burger", "frites", "eau", "tarte"])).toEqual(["eau", "tarte"]);
    // pas ce qui n'est pas disponible
    expect(suggerer(historique, ["burger"], ["burger", "eau"])).toEqual(["eau"]);
    expect(suggerer(historique, ["burger"], ["burger", "frites", "eau"], 1)).toEqual(["frites"]);
  });
  it("ne suggère rien sans panier ni historique, et départage les égalités par l'ordre des plats", () => {
    expect(suggerer([["a", "b"]], [], ["a", "b"])).toEqual([]);
    expect(suggerer([], ["a"], ["a", "b"])).toEqual([]);
    expect(suggerer([["a", "c"], ["a", "b"]], ["a"], ["a", "b", "c"])).toEqual(["b", "c"]);
  });
  it("lit les réglages et refuse ceux qui n'ont pas de sens", () => {
    expect(lireReglagesBorne({})).toEqual({ suggestions: true, langues: [], inactiviteSecondes: 60, surPlace: true, aEmporter: true });
    expect(lireReglagesBorne({ langues: ["en", "xx1", 3], inactiviteSecondes: 5 })).toMatchObject({ langues: ["en"], inactiviteSecondes: 60 });
    expect(verifierReglagesBorne({ inactiviteSecondes: 5 })).toContain("entre 15 et 600");
    expect(verifierReglagesBorne({ langues: ["english"] })).toContain("deux lettres");
    expect(verifierReglagesBorne({ surPlace: false, aEmporter: false })).toContain("au moins");
    expect(verifierReglagesBorne({ suggestions: false })).toBeNull();
  });
  it("écrit le ticket avec le numéro en grand", () => {
    const x = ticketBorne({ restaurant: "Le Comptoir", numero: 42, lieu: "emporter", lignes: [{ nom: "Burger", quantite: 2, prix: 1400, options: ["Sans oignon"] }], total: 2800, le: t("12:00"), fuseau: "Europe/Brussels", monnaie: "EUR" });
    expect(x).toContain("*** 42 ***");
    expect(x).toContain("À emporter");
    expect(x).toContain("2 × Burger");
    expect(x).toContain("Sans oignon");
    expect(x.replace(/[\u00a0\u202f]/g, " ")).toContain("Total : 28,00 €");
  });
});

describe("hôtels : les règles", () => {
  it("dit quels repas chaque formule comprend", () => {
    expect(repasCompris("chambre-seule")).toEqual([]);
    expect(repasCompris("petit-dejeuner")).toEqual(["petit-dejeuner"]);
    expect(repasCompris("demi-pension")).toEqual(["petit-dejeuner", "diner"]);
    expect(repasCompris("pension-complete")).toEqual(["petit-dejeuner", "dejeuner", "diner"]);
  });
  it("décide si un repas est compris, une fois par jour (A48-R2)", () => {
    const base = { formule: "demi-pension" as const, jour: "2026-11-14", dejaPris: [] };
    expect(decider({ ...base, repas: "diner" }).compris).toBe(true);
    expect(decider({ ...base, repas: "dejeuner" }).compris).toBe(false); // pas dans la demi-pension
    expect(decider({ ...base, repas: null }).compris).toBe(false);
    expect(decider({ ...base, repas: "diner", dejaPris: [{ jour: "2026-11-14", repas: "diner" }] }).compris).toBe(false);
    expect(decider({ ...base, repas: "diner", dejaPris: [{ jour: "2026-11-13", repas: "diner" }] }).compris).toBe(true); // hier ne compte pas
    expect(decider({ ...base, formule: "chambre-seule", repas: "petit-dejeuner" }).compris).toBe(false);
  });
  it("vérifie le nom du séjour sans se laisser tromper par la casse, les accents ni l'ordre (A48-R1)", () => {
    expect(normaliser("  Éloïse   DE-Vries ")).toBe("eloise de vries");
    expect(nomCorrespond("marc janssens", "Marc Janssens")).toBe(true);
    expect(nomCorrespond("JANSSENS Marc", "Marc Janssens")).toBe(true);
    expect(nomCorrespond("Janssens", "Marc Janssens")).toBe(true);
    expect(nomCorrespond("Éloïse de Vries", "Eloise De Vries")).toBe(true);
    expect(nomCorrespond("Marc", "Marc Janssens")).toBe(false); // un prénom ne dit pas qui paie
    expect(nomCorrespond("Peeters", "Marc Janssens")).toBe(false);
    expect(nomCorrespond("Marc Peeters", "Marc Janssens")).toBe(false);
    expect(nomCorrespond("", "Marc Janssens")).toBe(false);
    expect(nomCorrespond("ja", "Marc Janssens")).toBe(false);
  });
  it("trouve le séjour en cours : arrivé, pas parti, pas terminé, le jour du départ compris", () => {
    const s = [{ id: "1", chambreId: "c", arrivee: "2026-11-10", depart: "2026-11-14", termine: false }, { id: "2", chambreId: "c", arrivee: "2026-11-14", depart: "2026-11-16", termine: false }, { id: "3", chambreId: "d", arrivee: "2026-11-01", depart: "2026-11-30", termine: true }];
    expect(sejourEnCours(s, "c", "2026-11-12")?.id).toBe("1");
    expect(sejourEnCours(s, "c", "2026-11-14")?.id).toBe("2"); // le jour d'un changement de client, c'est le nouveau
    expect(sejourEnCours(s, "c", "2026-11-17")).toBeUndefined();
    expect(sejourEnCours(s, "c", "2026-11-09")).toBeUndefined();
    expect(sejourEnCours(s, "d", "2026-11-12")).toBeUndefined();
  });
  it("tient la note de la chambre : les ventes portées, et à part les repas compris", () => {
    const n = noteDeChambre([
      { id: "1", sorte: "porte", montant: 2500, repas: null, jour: "2026-11-14", libelle: "Restaurant", le: t("20:00"), envoye: true },
      { id: "2", sorte: "compris", montant: 1800, repas: "diner", jour: "2026-11-14", libelle: "Dîner compris", le: t("20:00"), envoye: false },
      { id: "3", sorte: "porte", montant: 700, repas: null, jour: "2026-11-15", libelle: "Bar", le: t("21:00"), envoye: false },
    ]);
    expect(n.total).toBe(3200);
    expect(n.lignes).toHaveLength(2);
    expect(n.compris).toMatchObject({ nombre: 1, valeur: 1800, parRepas: { diner: 1, dejeuner: 0, "petit-dejeuner": 0 } });
    expect(n.nonEnvoyees).toBe(1);
  });
});

describe("site : les règles", () => {
  it("fait un identifiant lisible d'un nom et refuse ceux qui ne vont pas", () => {
    expect(versSlug("Le Comptoir des Halles")).toBe("le-comptoir-des-halles");
    expect(versSlug("  Café Zoé & Cie !! ")).toBe("cafe-zoe-cie");
    expect(verifierSlug("le-comptoir")).toBeNull();
    expect(verifierSlug("ab")).toContain("3 et 40");
    expect(verifierSlug("Le-Comptoir")).toContain("minuscules");
    expect(verifierSlug("-comptoir")).toContain("minuscules");
    expect(verifierSlug("le--comptoir")).toContain("minuscules");
    expect(verifierSlug("le comptoir")).toContain("minuscules");
    expect(verifierSlug("admin")).toContain("réservée");
    expect(verifierSlug("a".repeat(41))).toContain("3 et 40");
  });
  it("vérifie le nom de domaine et les adresses de photos", () => {
    expect(verifierDomaine("lecomptoir.be")).toBeNull();
    expect(verifierDomaine("www.le-comptoir.co.uk")).toBeNull();
    expect(verifierDomaine("https://lecomptoir.be")).toContain("n'est pas valide");
    expect(verifierDomaine("lecomptoir")).toContain("n'est pas valide");
    expect(verifierUrlFichier("/fichiers/abc")).toBeNull();
    expect(verifierUrlFichier("https://x.be/p.jpg")).toBeNull();
    expect(verifierUrlFichier("//x.be/p.jpg")).toContain("adresse");
    expect(verifierUrlFichier("http://x.be/p.jpg")).toContain("adresse");
    expect(verifierUrlFichier("javascript:alert(1)")).toContain("adresse");
  });
  it("vérifie les réglages du site", () => {
    expect(verifierReglagesSite({ slug: "le-comptoir", domaine: "lecomptoir.be", pages: ["accueil", "carte"], langues: ["en"], photos: [{ url: "/fichiers/a" }] })).toBeNull();
    expect(verifierReglagesSite({ pages: ["accueil", "blog"] })).toContain("pages possibles");
    expect(verifierReglagesSite({ langues: ["english"] })).toContain("deux lettres");
    expect(verifierReglagesSite({ photos: [{ url: "x" }] })).toContain("adresse");
    expect(verifierReglagesSite({ presentation: "x".repeat(3001) })).toContain("3 000");
    expect(verifierReglagesSite({ equipe: [{ nom: " " }] })).toContain("nom");
  });
  const horaires = { "1": [["12:00", "14:30"], ["19:00", "22:30"]], "2": [["12:00", "14:30"], ["19:00", "22:30"]], "6": [["19:00", "23:00"]] } as Record<string, [string, string][]>;
  it("met les horaires de Feedy en forme, lundi d'abord, un jour sans service est fermé", () => {
    const h = horairesLisibles(horaires);
    expect(h).toHaveLength(7);
    expect(h[0]).toEqual({ jour: 1, nom: "lundi", ferme: false, services: [{ de: "12:00", a: "14:30" }, { de: "19:00", a: "22:30" }] });
    expect(h[2]).toMatchObject({ nom: "mercredi", ferme: true, services: [] });
    expect(horairesLisibles(undefined).every((j) => j.ferme)).toBe(true);
  });
  it("ne garde que les fermetures pas finies, et les annonces en cours", () => {
    expect(fermeturesAVenir([{ du: "2026-12-24", au: "2026-12-26" }, { du: "2026-10-01", au: "2026-10-05" }, { du: "2026-11-10", au: "2026-11-14" }], "2026-11-14").map((f) => f.du)).toEqual(["2026-11-10", "2026-12-24"]);
    const a = (id: string, debut: string | null, fin: string | null) => ({ id, sorte: "info" as const, titre: id, texte: "", debut, fin });
    expect(annoncesActives([a("sans", null, null), a("future", "2026-11-20", null), a("finie", null, "2026-11-13"), a("en-cours", "2026-11-01", "2026-11-14")], "2026-11-14").map((x) => x.id)).toEqual(["sans", "en-cours"]);
  });
  it("écrit la carte en sections, les plats sans catégorie à la fin", () => {
    const p = (nom: string, categorieId: string | null) => ({ categorieId, nom, description: "", prix: { surPlace: 1000 } });
    const s = sectionsDeCarte([{ id: "c1", nom: "Plats" }, { id: "c2", nom: "Desserts" }], [p("Burger", "c1"), p("Eau", null), p("Tarte", "c2")]);
    expect(s.map((x) => [x.nom, x.plats.map((y) => y.nom)])).toEqual([["Plats", ["Burger"]], ["Desserts", ["Tarte"]], ["La carte", ["Eau"]]]);
    expect(sectionsDeCarte([{ id: "c1", nom: "Vide" }], [])).toEqual([]);
  });
  it("écrit le titre et la description, bornés à 160 signes", () => {
    expect(referencement({ nom: "Le Comptoir", ville: "Bruxelles", presentation: "", cuisine: "bistronomie" })).toEqual({ titre: "Le Comptoir, Bruxelles", description: "Le Comptoir, bistronomie à Bruxelles : la carte, les horaires, pour réserver ou commander." });
    const long = referencement({ nom: "X", ville: null, presentation: "mot ".repeat(100), cuisine: null });
    expect(long.description.length).toBeLessThanOrEqual(160);
    expect(long.description.endsWith("…")).toBe(true);
    expect(long.titre).toBe("X");
  });
  it("construit l'objet JSON-LD de type restaurant, sans rien inventer", () => {
    const ld = donneesRestaurant({ nom: "Le Comptoir", description: "Bistrot", url: "https://x.be/site/le-comptoir", adresse: "3 rue des Halles", codePostal: "1000", ville: "Bruxelles", pays: "BE", telephone: "+32 2 123 45 67", email: null, image: null, cuisine: null,
      horaires, fermetures: [{ du: "2026-12-24", au: "2026-12-26" }], monnaie: "EUR", reserver: "https://x.be/r/abc",
      carte: [{ nom: "Plats", plats: [{ nom: "Burger", description: "Maison", prix: 1500 }, { nom: "Eau", description: "", prix: 305 }] }] }) as Record<string, any>;
    expect(ld["@context"]).toBe("https://schema.org");
    expect(ld["@type"]).toBe("Restaurant");
    expect(ld.name).toBe("Le Comptoir");
    expect(ld.address).toEqual({ "@type": "PostalAddress", streetAddress: "3 rue des Halles", postalCode: "1000", addressLocality: "Bruxelles", addressCountry: "BE" });
    expect(ld.telephone).toBe("+32 2 123 45 67");
    expect("email" in ld).toBe(false);
    expect("image" in ld).toBe(false);
    expect("servesCuisine" in ld).toBe(false);
    // lundi et mardi ont les mêmes services : une seule entrée par service
    const midi = ld.openingHoursSpecification.find((x: any) => x.opens === "12:00");
    expect(midi).toEqual({ "@type": "OpeningHoursSpecification", dayOfWeek: ["Monday", "Tuesday"], opens: "12:00", closes: "14:30" });
    expect(ld.openingHoursSpecification.find((x: any) => x.opens === "19:00" && x.closes === "23:00").dayOfWeek).toEqual(["Saturday"]);
    expect(ld.openingHoursSpecification.find((x: any) => x.validFrom === "2026-12-24")).toMatchObject({ opens: "00:00", closes: "00:00", validThrough: "2026-12-26" });
    expect(ld.hasMenu.hasMenuSection[0].hasMenuItem[1]).toEqual({ "@type": "MenuItem", name: "Eau", offers: { "@type": "Offer", price: "3.05", priceCurrency: "EUR" } });
    expect(ld.hasMenu.hasMenuSection[0].hasMenuItem[0].description).toBe("Maison");
    expect(ld.acceptsReservations).toBe("https://x.be/r/abc");
  });
  it("omet l'adresse, les horaires et la carte quand Feedy ne les a pas", () => {
    const ld = donneesRestaurant({ nom: "X", description: "d", url: null, adresse: null, codePostal: null, ville: null, pays: "BE", telephone: null, email: null, image: null, cuisine: null, horaires: undefined, fermetures: [], carte: [], monnaie: "EUR", reserver: null }) as Record<string, unknown>;
    for (const k of ["address", "openingHoursSpecification", "hasMenu", "url", "telephone"]) expect(k in ld).toBe(false);
    expect(ld.acceptsReservations).toBe(false);
  });
});
