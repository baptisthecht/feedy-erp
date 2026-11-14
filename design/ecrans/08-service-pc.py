"""Écran 8, version PC : le service en cours (app Service)."""
from _outil import *
refaire_sprite()
T = rang(6, "beef", "Table 7", "2 couverts, plats depuis 26 min", "48,00 €", " " + tag("En retard", "alert")) + rang(1, "salad", "Table 3", "4 couverts, à servir", "112,50 €", " " + tag("Prêt", "positive")) + rang(3, "receipt", "Table 15", "2 couverts, addition demandée", "67,00 €", " " + tag("Addition", "warning"))
E = rang(2, "utensils", "Table 12", "3 couverts, à envoyer", "84,50 €", ' <span class="fd-dot"></span>') + rang(4, "wine", "Table 5", "6 couverts, en cuisine", "186,00 €") + rang(5, "soup", "Table 9", "2 couverts, entrées servies", "39,00 €") + \
    rang(8, "cake-slice", "Table 1", "4 couverts, desserts commandés", "143,50 €") + rang(1, "utensils", "Table 13", "2 couverts, plats servis", "58,00 €") + rang(4, "cooking-pot", "Table 16", "5 couverts, en cuisine", "131,00 €")
R = rang(7, "calendar", "Vandenberghe", "13 h 30, 5 couverts", "Table 4") + rang(7, "calendar", "Morel", "13 h 45, 2 couverts", "Table 6") + rang(7, "calendar", "El Amrani", "14 h 00, 4 couverts", "Table 11")
S = petit_arc(".6", "", "beef", "Tartare", "12", "restants") + petit_arc(".8", " fd-arc--fast", "soup", "Risotto", "3", "restants") + petit_arc("1", " fd-arc--over", "fish", "Poisson", "0", "épuisé", " fd-envelope--over")
KP = kpi("À table", "38 couverts") + kpi("Encaissé", "1 842,50 €") + kpi("Attente des plats", "14 min")
def cote(): return f'<div class="col" style="gap:22px"><div class="col"><div class="fd-section-header"><h2>Stocks du jour</h2><a href="#">Tout voir</a></div><div class="scroll">{S}</div></div><div><div class="fd-section-header"><h2>Réservations</h2><a href="#">3 ce midi</a></div>{R}</div></div>'
filtres = lambda f: '<div class="fd-pills" role="group" aria-label="Filtrer">' + "".join(pilule(x, x == f) for x in ["Toutes", "À traiter", "Libres"]) + '</div>'
def corps(avant="", filtre="Toutes", liste=None, sous="Vendredi 13 novembre, 13 h 04"):
    liste = liste or f'<div class="fd-day"><span>À traiter</span><span>227,50 €</span></div>{T}<div class="fd-day"><span>En cours</span><span>642,00 €</span></div>{E}'
    return tete("Service du midi", sous, f'<div class="fd-kpis">{KP}</div>') + avant + f'<div class="cols" style="grid-template-columns:minmax(0,1.6fr) minmax(0,1fr)"><div><div class="fd-section-header"><h2>Tables</h2>{filtres(filtre)}</div>{liste}</div>{cote()}</div>'
p1 = app("Service", corps())
p2 = app("Service", corps(f'<div class="fd-banner fd-banner--warning" style="margin-top:16px">{ic("shopping-bag")}<div class="fd-banner-main"><b>Nouvelle commande en ligne.</b><span>N° 1043, livraison à 13 h 40, 58,50 €.</span></div><button class="fd-btn fd-btn--small" type="button">Voir la commande</button></div>',
                          "À traiter", f'<div class="fd-day"><span>À traiter</span><span>227,50 €</span></div>{T}'))
p3 = app("Service", corps(f'<div class="fd-banner fd-banner--warning" style="margin-top:16px">{ic("wifi-off")}<div class="fd-banner-main"><b>Vous êtes hors connexion.</b><span>Les tables affichées datent de 13 h 02. Les commandes prises sur les téléphones partiront au retour du réseau.</span></div></div>', sous="Vendredi 13 novembre, à jour à 13 h 02"))
ETATS = [("Service", p1), ("À traiter", p2), ("Hors connexion", p3)]
LEG = ["La vue du gérant pendant le service.", "Le filtre « À traiter », avec une commande en ligne qui vient d'arriver.", "Sans réseau, l'écran le dit et montre ce qu'il sait."]
corps_page = '<div class="larges">' + "".join(large(e[1], e[0], l) for e, l in zip(ETATS, LEG)) + '</div>'
n = page("08-service-pc.html", 8, "Le service en cours, sur PC", "Service", "le gérant, sur PC",
         "La version PC de l'écran de service. C'est la structure validée : le menu dans une colonne teintée à gauche, le contenu sur la feuille blanche.", corps_page,
         notes_html(["<b>Une liste principale, un seul bloc à côté</b> : c'est la leçon de la première maquette PC, jugée trop chargée.",
                     "<b>Ce qui presse est en haut</b>, comme sur le téléphone.", "<b>Trois chiffres seulement</b> en tête, pas un tableau de bord."],
                    ["Le menu ne montre que les apps de la phase 1 : Service, Plan de salle, Cuisine, Carte, Réglages.", "Les réservations affichées viendront de l'app Réservations, en phase 2. En phase 1, ce bloc peut être masqué."]))
d, f = artefact_large("08-service-pc", "Service PC Feedy", ETATS)
print("08pc", n, len(f))
