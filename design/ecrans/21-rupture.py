"""Écran 21 : un ingrédient en rupture. L'équipe est prévenue, réactive un plat avec un message, et le client le lit sur la carte."""
from _outil import *
note = lambda t: f'<div class="fd-note">{ic("info")}<span>{t}</span></div>'
MSG = "Le parmesan est remplacé par du pecorino aujourd'hui."

# ---------- Côté équipe (teinte de l'équipe)
def haut_service():
    f = "".join(f'<button class="fd-pill fd-pill--tint" type="button" aria-pressed="{"true" if x == "Toutes" else "false"}">{x}</button>' for x in ["Toutes", "À traiter", "Mes tables"])
    return f'''<div class="fd-screen-top"><div class="line" style="justify-content:space-between;flex-wrap:nowrap"><div><div class="fd-label">Bonjour Inès</div><div class="fd-screen-title">Service du midi</div></div>
        <button class="fd-round" type="button" aria-label="Notifications, 1 nouvelle">{ic("bell")}</button></div>
      <div class="fd-hero" style="margin-top:12px">1 842,50 €</div><div class="fd-label">encaissés, 41 couverts servis</div>
      <div class="fd-pills" style="margin-top:14px" role="group" aria-label="Filtrer les tables">{f}</div></div>'''
def table(p, i, nom, detail, prix, extra=""):
    return f'<a class="fd-row" href="#"><span class="fd-badge" data-pastel="{p}" aria-hidden="true">{ic(i)}</span><span class="fd-row-main"><span class="fd-row-title">{nom}{extra}</span><span class="fd-row-sub">{detail}</span></span><span class="fd-row-end">{prix}</span></a>'
e1 = haut_service() + f'''<div class="fd-sheet">
  <div class="fd-banner fd-banner--alert">{ic("triangle-alert")}<div class="fd-banner-main"><b>Parmesan en rupture.</b><span>Désactivés : risotto aux cèpes, salade César. Signalé par Marc, en cuisine, à 12 h 51.</span></div><button class="fd-btn fd-btn--small" type="button">Voir</button></div>
  <div><div class="fd-section-header"><h2>Tables</h2><a href="#">Plan de salle</a></div><div class="fd-day"><span>À traiter</span><span>179,50 €</span></div>
  {table(1, "salad", "Table 3", "4 couverts, à servir", "112,50 €", " " + tag("Prêt", "positive"))}{table(3, "receipt", "Table 15", "2 couverts, addition demandée", "67,00 €", " " + tag("Addition", "warning"))}
  <div class="fd-day"><span>En cours</span><span>270,50 €</span></div>{table(2, "utensils", "Table 12", "3 couverts, à envoyer", "84,50 €")}{table(4, "wine", "Table 5", "6 couverts, en cuisine", "186,00 €")}</div></div>'''
def haut_rupture(sous):
    return f'''<div class="fd-screen-top"><button class="fd-round" type="button" aria-label="Revenir au service" style="margin-left:-6px">{ic("chevron-left")}</button>
      <h1 class="fd-screen-title" style="margin-top:8px">Parmesan en rupture</h1><div class="fd-label">{sous}</div></div>'''
def concerne(nom, detail, etat, bouton):
    return f'<div class="fd-row"><span class="fd-row-main"><span class="fd-row-title">{nom} {etat}</span><span class="fd-row-sub" style="white-space:normal">{detail}</span></span>{bouton}</div>'
reactiver = '<button class="fd-btn fd-btn--small" type="button">Réactiver</button>'
retour = f'<button class="fd-btn fd-btn--secondary" type="button">{ic("check")}Le parmesan est de retour</button>'
e2 = haut_rupture("Signalé par Marc, en cuisine, à 12 h 51") + f'''<div class="fd-sheet"><div><div class="fd-section-header"><h2>Plats désactivés</h2><span class="fd-caption">2 plats</span></div>
  {concerne("Risotto aux cèpes", "Parmesan affiné 24 mois dans la recette", tag("Désactivé"), reactiver)}{concerne("Salade César", "Copeaux de parmesan dans la recette", tag("Désactivé"), reactiver)}</div>
  <div><div class="fd-section-header"><h2>Option retirée</h2><span class="fd-caption">1 option</span></div>{concerne("Tartare de bœuf", "Le supplément « copeaux de parmesan » n'est plus proposé. Le plat reste en vente.", "", "")}</div>
  <p class="fd-caption" style="margin:0">Ces plats ne sont plus proposés aux clients ni à la prise de commande. Ils reviendront tout seuls au retour du parmesan.</p></div>'''
e3 = haut_rupture("Réactiver le risotto aux cèpes") + f'''<div class="fd-sheet fd-sheet--form">
  <div class="fd-field"><label for="rp">Remplacé par</label><select class="fd-input" id="rp"><option>Aucun ingrédient</option><option selected>Pecorino</option><option>Grana padano</option></select><small>Les allergènes du plat sont recalculés : lait, comme avant.</small></div>
  <div class="fd-field"><label for="rm">Message pour vos clients</label><textarea class="fd-input" id="rm" style="min-height:76px">{MSG}</textarea><small>Affiché sur la carte et à la prise de commande, jusqu'au retour du parmesan.</small></div>
  <div><div class="fd-label" style="margin-bottom:6px">Aperçu sur la carte</div><div class="fd-card"><div class="fd-dish" style="padding:0;border:0"><div class="fd-dish-main"><div class="fd-dish-name">Risotto aux cèpes</div><div class="fd-dish-desc">Riz carnaroli, parmesan affiné 24 mois</div>{note(MSG)}<span class="fd-dish-price">18,00 €</span></div>
    <div class="fd-dish-media"><img class="fd-dish-photo" src="photos/risotto.jpg" alt="" width="88" height="88"></div></div></div></div></div>'''
pied3 = '<button class="fd-btn" type="button">Réactiver le plat</button>'
e4 = haut_rupture("1 plat réactivé, 1 plat désactivé") + f'''<div class="fd-sheet"><div><div class="fd-section-header"><h2>Plats concernés</h2><span class="fd-caption">2 plats</span></div>
  {concerne("Risotto aux cèpes", "Avec du pecorino. Message affiché aux clients.", tag("Réactivé", "positive", "check"), '<button class="fd-btn fd-btn--small" type="button">Modifier</button>')}{concerne("Salade César", "Copeaux de parmesan dans la recette", tag("Désactivé"), reactiver)}</div>
  <div class="fd-banner">{ic("megaphone")}<div class="fd-banner-main"><b>Toute l'équipe a été prévenue.</b><span>« Risotto aux cèpes réactivé : le parmesan est remplacé par du pecorino aujourd'hui. »</span></div></div></div>'''
EQUIPE = [("L'alerte", e1, "", False), ("Les plats désactivés", e2, retour, False), ("Le message", e3, pied3, False), ("Réactivé", e4, retour, False)]

# ---------- Côté client (teinte du restaurant)
def plat(nom, desc, prix, photo, msg="", out=False):
    bouton = tag("Indisponible") if out else f'<button class="fd-add" type="button" aria-label="Ajouter {nom}">{ic("plus")}</button>'
    return (f'<div class="fd-dish{" is-out" if out else ""}"><div class="fd-dish-main"><div class="fd-dish-name">{nom}</div><div class="fd-dish-desc">{desc}</div>{note(msg) if msg else ""}'
            f'<span class="fd-dish-price">{prix}</span></div><div class="fd-dish-media"><img class="fd-dish-photo" src="photos/{photo}.jpg" alt="{nom}" width="88" height="88">{bouton}</div></div>')
def haut_carte():
    cats = "".join(f'<button class="fd-pill fd-pill--tint" type="button" aria-pressed="{"true" if c == "Plats" else "false"}">{c}</button>' for c in ["Entrées", "Plats", "Desserts", "Boissons", "Vins"])
    return f'''<div class="fd-screen-top"><div class="line" style="justify-content:space-between;flex-wrap:nowrap">
        <div class="line" style="flex-wrap:nowrap;gap:10px;min-width:0"><span class="fd-avatar" style="width:44px;height:44px;font-size:16px;background:var(--fd-tint-ink);color:var(--fd-tint)">CH</span>
          <div style="min-width:0"><div class="fd-card-title" style="font-size:19px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Le Comptoir des Halles</div><div class="fd-label">Table 12</div></div></div>
        <div class="line" style="flex-wrap:nowrap;gap:2px"><button class="fd-round" type="button" aria-label="Chercher un plat">{ic("search")}</button><button class="fd-round" type="button" aria-label="Changer de langue">{ic("languages")}</button></div></div>
      <div class="fd-pills" style="margin-top:16px;flex-wrap:nowrap;overflow:hidden" role="group" aria-label="Catégories">{cats}</div></div>'''
barre = '<button class="fd-cartbar" type="button"><span class="fd-cartbar-n">2</span>Voir ma commande<span class="fd-cartbar-total">33,50 €</span></button>'
c1 = haut_carte() + f'''<div class="fd-sheet"><div><h2 class="fd-section-title">Plats</h2>
  {plat("Tartare de bœuf, frites maison", "Bœuf charolais coupé au couteau", "19,50 €", "tartare")}{plat("Risotto aux cèpes", "Riz carnaroli, parmesan affiné 24 mois", "18,00 €", "risotto", MSG)}
  {plat("Blanquette de veau à l'ancienne", "Riz pilaf, carottes fanes", "17,00 €", "blanquette")}{plat("Curry de légumes d'hiver", "Lait de coco, riz basmati", "16,00 €", "curry")}</div></div>'''
c2 = f'''<div style="flex:none;position:relative"><img src="photos/risotto.jpg" alt="Risotto aux cèpes" style="display:block;width:100%;height:250px;object-fit:cover">
  <button class="fd-round fd-fiche-back" type="button" aria-label="Revenir à la carte">{ic("chevron-left")}</button></div>
  <div class="fd-sheet" style="margin-top:-34px;position:relative">
  <div><div class="line" style="justify-content:space-between;flex-wrap:nowrap;align-items:flex-start;gap:12px"><h2 class="fd-screen-title" style="font-size:26px">Risotto aux cèpes</h2><span class="fd-amount" style="white-space:nowrap;padding-top:4px">18,00 €</span></div>
    <p style="margin:6px 0 0;color:var(--fd-ink-soft)">Riz carnaroli, cèpes poêlés, parmesan affiné 24 mois, beurre noisette.</p></div>
  <div class="fd-banner">{ic("info")}<div class="fd-banner-main"><b>Aujourd'hui</b><span>{MSG}</span></div></div>
  <div><div class="fd-label" style="margin-bottom:6px">Allergènes</div><div class="line" style="gap:6px">{tag("Lait")}{tag("Sulfites")}</div><p class="fd-caption" style="margin:6px 0 0">Tenus à jour avec le remplacement du jour.</p></div></div>'''
pied_c2 = '<button class="fd-btn" type="button" style="justify-content:space-between;padding-inline:20px"><span>Ajouter à la commande</span><span class="fd-num">18,00 €</span></button>'
c3 = haut_carte() + f'''<div class="fd-sheet"><div><h2 class="fd-section-title">Plats</h2>
  {plat("Tartare de bœuf, frites maison", "Bœuf charolais coupé au couteau", "19,50 €", "tartare")}{plat("Risotto aux cèpes", "Riz carnaroli, parmesan affiné 24 mois", "18,00 €", "risotto", MSG)}
  {plat("Salade César", "Poulet fermier, croûtons, parmesan", "16,50 €", "burrata", out=True)}{plat("Blanquette de veau à l'ancienne", "Riz pilaf, carottes fanes", "17,00 €", "blanquette")}</div></div>'''
CLIENT = [("La carte, plat masqué", c1, barre, False), ("La carte, plat en gris", c3, barre, False), ("La fiche du plat", c2, pied_c2, False)]

LEG_E = ["Dès qu'un ingrédient est déclaré en rupture, toute l'équipe le voit, avec les plats désactivés.", "Le détail : les plats désactivés, et les options retirées des plats qui restent en vente.",
         "Pour réactiver un plat : l'ingrédient de remplacement et un message pour les clients, avec l'aperçu.", "Le plat est de nouveau en vente. L'équipe est prévenue du remplacement."]
LEG_C = ["Le client voit le message sous le plat. Réglage « masqués » : le plat resté désactivé n'apparaît plus.", "Réglage « en gris » : le plat resté désactivé reste visible, grisé, avec le mot « Indisponible ».", "Sur la fiche, le message est en haut, et les allergènes suivent le remplacement."]
corps = ('<div class="phones">' + "".join(phone(e[1], e[0], l, teinte="brique", pied=e[2], pied_ligne=e[3]) for e, l in zip(EQUIPE, LEG_E)) + '</div>'
         '<div class="phones">' + "".join(phone(e[1], e[0], l, pied=e[2], pied_ligne=e[3]) for e, l in zip(CLIENT, LEG_C)) + '</div>')
n = page("21-rupture.html", 21, "Un ingrédient en rupture", "Carte, Service, Carte QR", "l'équipe sur son téléphone, puis le client",
         "Ce qui se passe quand un ingrédient manque : les plats concernés sont désactivés, toute l'équipe est prévenue, et un plat peut être réactivé avec un message que le client lit sur la carte.", corps,
         notes_html(["<b>Le message à l'équipe dit tout en une phrase</b> : l'ingrédient, les plats désactivés, qui l'a signalé.", "<b>Un plat désactivé est masqué ou grisé, au choix du restaurateur</b> (décision de Baptist) : les deux cas sont montrés.",
                     "<b>Réactiver demande l'ingrédient de remplacement</b> : c'est lui qui tient les allergènes à jour.", "<b>Le message est écrit par le restaurant</b>, et Feedy propose une phrase de départ d'après le remplacement choisi.",
                     "<b>Un ingrédient facultatif ne désactive pas le plat</b> : seule l'option concernée est retirée."],
                    ["Avec « Aucun ingrédient » choisi, la carte ajoute un avertissement : les allergènes peuvent avoir changé.", "Le bouton « Le parmesan est de retour » remet tout en vente et retire les messages.",
                     "La même alerte arrive sur l'écran de cuisine et sur PC ; ces versions ne sont pas dessinées."]))
d1, f1 = artefact("21-rupture-equipe", "Rupture équipe Feedy", EQUIPE, teinte="brique")
d2, f2 = artefact("21-rupture-client", "Rupture client Feedy", CLIENT)
print("21", n, len(f1), len(f2))
