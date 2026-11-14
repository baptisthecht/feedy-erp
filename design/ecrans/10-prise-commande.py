"""Écran 10 : la prise de commande, sur le téléphone du serveur (app Prise de commande)."""
from _outil import *

def haut(cat="Plats", sous="3 couverts, ouverte à 12 h 58"):
    c = "".join(f'<button class="fd-pill fd-pill--tint" type="button" aria-pressed="{"true" if x == cat else "false"}">{x}</button>' for x in ["Entrées", "Plats", "Desserts", "Boissons", "Vins"])
    return f'''<div class="fd-screen-top"><div class="line" style="justify-content:space-between;flex-wrap:nowrap"><button class="fd-round" type="button" aria-label="Revenir au service" style="margin-left:-6px">{ic("chevron-left")}</button>
        <div class="line" style="flex-wrap:nowrap;gap:2px"><button class="fd-round" type="button" aria-label="Chercher un plat">{ic("search")}</button><button class="fd-round" type="button" aria-label="Plus d'actions">{ic("ellipsis")}</button></div></div>
      <h1 class="fd-screen-title" style="margin-top:8px">Table 12</h1><div class="fd-label">{sous}</div>
      <div class="fd-pills" style="margin:14px -20px 0;padding:0 20px;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;gap:6px" role="group" aria-label="Catégories">{c}</div></div>'''
def plat(nom, prix, q=0, note="", out=False, alerte=""):
    if out: cote = tag("Épuisé")
    elif q: cote = f'<div class="fd-stepper"><button type="button" aria-label="Retirer un">{ic("minus")}</button><output>{q}</output><button type="button" aria-label="Ajouter un">{ic("plus")}</button></div>'
    else: cote = f'<button class="fd-add" type="button" aria-label="Ajouter {nom}">{ic("plus")}</button>'
    al = f'<span class="fd-cart-alert" style="margin-top:2px">{ic("triangle-alert")}{alerte}</span>' if alerte else ""
    return f'<div class="fd-row" style="{"opacity:.55;" if out else ""}"><span class="fd-row-main"><span class="fd-row-title">{nom}</span><span class="fd-row-sub fd-num">{prix}{(", " + note) if note else ""}</span>{al}</span>{cote}</div>'
def barre(n, prix): return f'<button class="fd-cartbar" type="button"><span class="fd-cartbar-n">{n}</span>Voir la commande<span class="fd-cartbar-total">{prix}</span></button>'
LISTE = plat("Tartare de bœuf, frites maison", "19,50 €", 2, "3 restants") + plat("Suprême de volaille, vin jaune", "24,50 €", 1) + plat("Risotto aux cèpes", "18,00 €", out=True) + \
        plat("Poisson du jour", "23,00 €") + plat("Burger maison", "18,00 €") + plat("Entrecôte 300 g", "29,00 €") + plat("Pâtes du jour", "17,00 €") + plat("Salade César", "16,50 €")

p1 = haut() + f'<div class="fd-sheet"><div>{LISTE}</div></div>'
def pill(t, on=False): return f'<button class="fd-pill" type="button" aria-pressed="{"true" if on else "false"}">{t}</button>'
p2 = haut() + f'<div class="fd-sheet"><div>{LISTE}</div></div>' + f'''<div class="voile"><div class="fd-dialog-body"><h3 class="fd-dialog-title">Entrecôte 300 g</h3>
  <div><div class="fd-label" style="margin-bottom:8px">Cuisson</div><div class="fd-pills">{pill("Bleue")}{pill("Saignante", True)}{pill("À point")}{pill("Bien cuite")}</div></div>
  <div><div class="fd-label" style="margin-bottom:8px">Accompagnement</div><div class="fd-pills">{pill("Frites", True)}{pill("Salade")}{pill("Légumes")}{pill("Purée")}</div></div>
  <div><div class="fd-label" style="margin-bottom:8px">Pour qui</div><div class="fd-pills">{pill("Couvert 1")}{pill("Couvert 2", True)}{pill("Couvert 3")}</div></div>
  <div class="fd-field"><label for="nt">Note pour la cuisine <small>(facultatif)</small></label><input class="fd-input" id="nt" value="Sauce à part"></div>
  <div class="fd-dialog-actions"><button class="fd-btn" type="button">Ajouter à la commande<span style="margin-left:auto" class="fd-num">29,00 €</span></button></div></div></div>'''
def ligne(q, nom, note, prix, envoye=False, allergie=False):
    n = f'<span class="fd-row-sub" style="white-space:normal">{note}</span>' if note else ""
    a = f'<span class="fd-cart-alert" style="margin-top:2px">{ic("triangle-alert")}Allergie : fruits à coque</span>' if allergie else ""
    e = " " + tag("Envoyé", "positive", "check") if envoye else ""
    return f'<div class="fd-row"><b class="fd-num" style="width:20px">{q}</b><span class="fd-row-main"><span class="fd-row-title" style="white-space:normal">{nom}{e}</span>{n}{a}</span><span class="fd-row-end">{prix}</span></div>'
p3 = f'''<div class="fd-screen-top"><div class="line" style="justify-content:space-between;flex-wrap:nowrap"><button class="fd-round" type="button" aria-label="Revenir à la carte" style="margin-left:-6px">{ic("chevron-left")}</button><span class="fd-label">5 articles</span></div>
  <h1 class="fd-screen-title" style="margin-top:8px">Commande, table 12</h1><div class="fd-hero" style="margin-top:6px">84,50 €</div></div>
  <div class="fd-sheet"><div><div class="fd-day" style="padding-top:0"><span>Entrées</span><span>envoyées à 12 h 59</span></div>{ligne(1, "Burrata, tomates anciennes", "", "14,00 €", True)}
  <div class="fd-day"><span>Plats</span><span>à envoyer</span></div>{ligne(2, "Tartare de bœuf, frites maison", "1 sans câpres", "39,00 €")}{ligne(1, "Suprême de volaille, vin jaune", "Couvert 3", "24,50 €", allergie=True)}
  <div class="fd-day"><span>Boissons</span><span>envoyées à 12 h 59</span></div>{ligne(1, "Eau pétillante 75 cl", "", "7,00 €", True)}</div>
  <button class="fd-btn fd-btn--small" type="button" style="align-self:flex-start">{ic("plus")}Ajouter des plats</button></div>'''
envoi = f'<div style="display:flex;gap:8px"><button class="fd-btn fd-btn--secondary" type="button" style="flex:none;width:auto;background:var(--fd-bg);box-shadow:inset 0 0 0 1.500px var(--fd-ink), var(--fd-shadow-float)">Addition</button><button class="fd-btn" type="button" style="box-shadow:var(--fd-shadow-float)">Envoyer les plats</button></div>'
p4 = haut("Desserts") + f'''<div class="fd-sheet">
  <div class="fd-banner fd-banner--alert">{ic("triangle-alert")}<div class="fd-banner-main"><b>Allergie à cette table : fruits à coque.</b><span>Couvert 3. Les plats concernés sont signalés.</span></div></div>
  <div>{plat("Tarte au citron meringuée", "8,00 €")}{plat("Fondant au chocolat, praliné", "9,00 €", alerte="Contient des noisettes")}{plat("Paris-brest", "9,50 €", alerte="Contient des noisettes")}{plat("Crème brûlée à la vanille", "7,50 €")}{plat("Sorbets, trois boules", "7,00 €")}{plat("Café gourmand", "9,00 €", alerte="Peut contenir des fruits à coque")}</div></div>'''
ETATS = [("La carte", p1, barre(5, "84,50 €"), False), ("Options", p2, "", False), ("La commande", p3, envoi, False), ("Allergie", p4, barre(5, "84,50 €"), False)]
LEG = ["Le serveur choisit les plats. Pas de photos : il connaît sa carte, il lui faut de la vitesse.", "Un plat avec des choix : cuisson, accompagnement, pour quel couvert.",
       "La commande de la table, par service. Ce qui est déjà parti est marqué.", "Une allergie signalée à la table reste affichée, et marque les plats concernés."]
corps = '<div class="phones">' + "".join(phone(e[1], e[0], l, teinte="brique", pied=e[2]) for e, l in zip(ETATS, LEG)) + '</div>'
notes = '''<div class="fd-card"><h2 class="fd-section-title">Les choix que j'ai faits</h2><ul>
  <li><b>Une liste sans photos</b>, contrairement à la carte du client : le serveur veut ajouter en un geste, pas regarder.</li>
  <li><b>Le « + » ajoute tout de suite</b> un plat sans option. Un plat avec des choix ouvre un panneau où tout se règle en pilules, sans clavier.</li>
  <li><b>Les stocks sont visibles</b> (« 3 restants », « Épuisé ») au moment de vendre.</li>
  <li><b>On envoie par service</b> : les entrées d'abord, les plats quand le serveur le décide.</li>
  <li><b>L'allergie suit la table</b> : une fois signalée, elle reste en haut et marque chaque plat concerné, dans toutes les catégories.</li>
</ul></div>
<div class="fd-card"><h2 class="fd-section-title">À savoir</h2><ul>
  <li>Montants vérifiés : 14,00 + 39,00 + 24,50 + 7,00 = 84,50 pour 5 articles. La barre du bas montre toute la commande de la table.</li>
  <li>Cet écran doit marcher sans réseau : c'est prévu dans la structure.</li>
  <li>La version tablette, avec la commande toujours visible à droite, reste à faire.</li>
</ul></div>'''
n = page("10-prise-commande.html", 10, "La prise de commande", "Prise de commande", "le serveur, sur son téléphone",
         "Le serveur est à la table, téléphone en main. Il choisit les plats, règle les options, puis envoie en cuisine, service par service.", corps, notes)
d, f = artefact("10-prise-commande", "Prise de commande Feedy", ETATS, teinte="brique")
print("10", n, len(f))
