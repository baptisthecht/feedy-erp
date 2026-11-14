"""Écran 10, version tablette : la prise de commande (app Prise de commande)."""
from _outil import *
def plat(nom, prix, q=0, note="", out=False, alerte=""):
    if out: cote = tag("Épuisé")
    elif q: cote = f'<div class="fd-stepper"><button type="button" aria-label="Retirer un">{ic("minus")}</button><output>{q}</output><button type="button" aria-label="Ajouter un">{ic("plus")}</button></div>'
    else: cote = f'<button class="fd-add" type="button" aria-label="Ajouter {nom}">{ic("plus")}</button>'
    al = f'<span class="fd-cart-alert" style="margin-top:2px">{ic("triangle-alert")}{alerte}</span>' if alerte else ""
    return f'<div class="fd-card" style="display:flex;align-items:center;gap:10px;padding:10px 12px 10px 14px;{"opacity:.55;" if out else ""}"><span class="fd-row-main"><span class="fd-row-title">{nom}</span><span class="fd-row-sub fd-num">{prix}{(", " + note) if note else ""}</span>{al}</span>{cote}</div>'
PLATS = [plat("Tartare de bœuf, frites", "19,50 €", 2, "3 restants"), plat("Suprême de volaille", "24,50 €", 1), plat("Risotto aux cèpes", "18,00 €", out=True), plat("Poisson du jour", "23,00 €"),
         plat("Burger maison", "18,00 €"), plat("Entrecôte 300 g", "29,00 €"), plat("Pâtes du jour", "17,00 €"), plat("Salade César", "16,50 €"), plat("Blanquette de veau", "17,00 €"), plat("Curry de légumes", "16,00 €")]
DESSERTS = [plat("Tarte au citron meringuée", "8,00 €"), plat("Fondant au chocolat, praliné", "9,00 €", alerte="Contient des noisettes"), plat("Paris-brest", "9,50 €", alerte="Contient des noisettes"), plat("Crème brûlée à la vanille", "7,50 €"),
            plat("Sorbets, trois boules", "7,00 €"), plat("Café gourmand", "9,00 €", alerte="Peut contenir des fruits à coque")]
def ligne(q, nom, note, prix, envoye=False, allergie=False):
    n = f'<span class="fd-row-sub" style="white-space:normal">{note}</span>' if note else ""
    a = f'<span class="fd-cart-alert" style="margin-top:2px">{ic("triangle-alert")}Allergie : fruits à coque</span>' if allergie else ""
    e = " " + tag("Envoyé", "positive", "check") if envoye else ""
    return f'<div class="fd-row" style="min-height:44px"><b class="fd-num" style="width:18px">{q}</b><span class="fd-row-main"><span class="fd-row-title" style="white-space:normal">{nom}{e}</span>{n}{a}</span><span class="fd-row-end">{prix}</span></div>'
COMMANDE = f'''<div class="fd-card col" style="gap:8px;padding:16px 18px;align-self:stretch"><div class="fd-section-header"><h2>Commande</h2><span class="fd-caption">5 articles</span></div>
  <div style="flex:1"><div class="fd-day" style="padding-top:0"><span>Entrées</span><span>envoyées à 12 h 59</span></div>{ligne(1, "Burrata, tomates anciennes", "", "14,00 €", True)}
  <div class="fd-day"><span>Plats</span><span>à envoyer</span></div>{ligne(2, "Tartare de bœuf, frites", "1 sans câpres", "39,00 €")}{ligne(1, "Suprême de volaille", "Couvert 3", "24,50 €", allergie=True)}
  <div class="fd-day"><span>Boissons</span><span>envoyées à 12 h 59</span></div>{ligne(1, "Eau pétillante 75 cl", "", "7,00 €", True)}</div>
  <div class="fd-sum fd-sum--total"><span>Total</span><b>84,50 €</b></div><button class="fd-btn" type="button">Envoyer les plats</button><button class="fd-btn fd-btn--secondary" type="button">Voir l'addition</button></div>'''
def ecran(cat, liste, avant=""):
    cats = "".join(pilule(x, x == cat, True) for x in ["Entrées", "Plats", "Desserts", "Boissons", "Vins"])
    return f'''<div class="fd-app" style="flex-direction:column"><div class="fd-screen-top" style="padding:18px 24px 22px"><div class="line" style="justify-content:space-between;flex-wrap:nowrap">
        <div class="line" style="flex-wrap:nowrap;gap:12px"><button class="fd-round" type="button" aria-label="Revenir au service">{ic("chevron-left")}</button><div><div class="fd-screen-title">Table 12</div><div class="fd-label">3 couverts, ouverte à 12 h 58</div></div></div>
        <div class="line" style="flex-wrap:nowrap"><div class="fd-pills" role="group" aria-label="Catégories">{cats}</div><button class="fd-round" type="button" aria-label="Chercher un plat">{ic("search")}</button></div></div></div>
      <div class="fd-sheet" style="flex:1;display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:20px;padding:22px 24px;align-items:start">
        <div class="col">{avant}<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">{"".join(liste)}</div></div>{COMMANDE}</div></div>'''
p1 = ecran("Plats", PLATS)
opt = f'''<div class="voile-c"><div class="fd-dialog-body" style="width:480px"><h3 class="fd-dialog-title">Entrecôte 300 g</h3>
  <div><div class="fd-label" style="margin-bottom:8px">Cuisson</div><div class="fd-pills">{pilule("Bleue")}{pilule("Saignante", True)}{pilule("À point")}{pilule("Bien cuite")}</div></div>
  <div><div class="fd-label" style="margin-bottom:8px">Accompagnement</div><div class="fd-pills">{pilule("Frites", True)}{pilule("Salade")}{pilule("Légumes")}{pilule("Purée")}</div></div>
  <div><div class="fd-label" style="margin-bottom:8px">Pour qui</div><div class="fd-pills">{pilule("Couvert 1")}{pilule("Couvert 2", True)}{pilule("Couvert 3")}</div></div>
  <div class="fd-field"><label for="nt">Note pour la cuisine <small>(facultatif)</small></label><input class="fd-input" id="nt" value="Sauce à part"></div>
  <div class="fd-dialog-actions"><button class="fd-btn fd-btn--secondary" type="button">Annuler</button><button class="fd-btn" type="button">Ajouter<span style="margin-left:auto" class="fd-num">29,00 €</span></button></div></div></div>'''
p2 = ecran("Plats", PLATS) + opt
p3 = ecran("Desserts", DESSERTS, f'<div class="fd-banner fd-banner--alert">{ic("triangle-alert")}<div class="fd-banner-main"><b>Allergie à cette table : fruits à coque.</b><span>Couvert 3. Les plats concernés sont signalés.</span></div></div>')
ETATS = [("Carte et commande", p1), ("Options d'un plat", p2), ("Allergie", p3)]
LEG = ["Les plats à gauche, la commande toujours visible à droite.", "Un plat avec des choix : tout se règle en pilules, au centre de l'écran.", "L'allergie de la table reste affichée et marque les plats concernés."]
corps_page = '<div class="larges">' + "".join(large(e[1], e[0], l, forme="tab") for e, l in zip(ETATS, LEG)) + '</div>'
n = page("10-prise-commande-tablette.html", 10, "La prise de commande, sur tablette", "Prise de commande", "le serveur, sur tablette",
         "La version tablette de la prise de commande. La place en plus sert à garder la commande sous les yeux pendant qu'on choisit les plats.", corps_page,
         notes_html(["<b>La commande reste visible à droite</b> : c'est ce que la tablette apporte par rapport au téléphone.", "<b>Les plats sont sur deux colonnes</b>, en gros blocs faciles à toucher.",
                     "<b>Densité « confort »</b> : la tablette se touche au doigt, en plein service.", "<b>Pas de menu à gauche</b> : pendant une prise de commande, on ne navigue pas. Le bouton de retour ramène au service."],
                    ["La version téléphone est déjà validée.", "Montants : 14,00 + 39,00 + 24,50 + 7,00 = 84,50."]))
d, f = artefact_large("10-prise-commande-tablette", "Commande tablette Feedy", ETATS, forme="tab")
print("10tab", n, len(f))
