"""Écran 1 : la carte, sur le téléphone du client (app Carte QR, avec la commande à table activée)."""
from _outil import *
refaire_sprite()

def plat(nom, desc, prix, tags="", qte=0, epuise=False, photo=""):
    if epuise:
        bouton = tag("Épuisé")
    elif qte:
        bouton = f'<button class="fd-add is-on" type="button" aria-label="{qte} dans la commande, modifier">{qte}</button>'
    else:
        bouton = f'<button class="fd-add" type="button" aria-label="Ajouter {nom}">{ic("plus")}</button>'
    img = f'<img class="fd-dish-photo" src="photos/{photo}.jpg" alt="{nom}" loading="lazy" width="88" height="88">' if photo else ""
    cote = f'<div class="fd-dish-media">{img}{bouton}</div>' if photo else f'<div class="fd-dish-side">{bouton}</div>'
    return (f'<div class="fd-dish{" is-out" if epuise else ""}"><div class="fd-dish-main"><div class="fd-dish-name">{nom}</div><div class="fd-dish-desc">{desc}</div>'
            f'{f"<div class=\"fd-dish-tags\">{tags}</div>" if tags else ""}<span class="fd-dish-price">{prix}</span></div>{cote}</div>')

VEGE = tag("Végétarien", "positive", "leaf")
SG = tag("Sans gluten", "", "wheat-off")
EPICE = tag("Épicé", "", "flame")

def haut(actif="Entrées"):
    cats = "".join(f'<button class="fd-pill fd-pill--tint" type="button" aria-pressed="{"true" if c == actif else "false"}">{c}</button>' for c in ["Entrées", "Plats", "Desserts", "Boissons", "Vins"])
    return f'''<div class="fd-screen-top">
      <div class="line" style="justify-content:space-between;flex-wrap:nowrap">
        <div class="line" style="flex-wrap:nowrap;gap:10px;min-width:0"><span class="fd-avatar" style="width:44px;height:44px;font-size:16px;background:var(--fd-tint-ink);color:var(--fd-tint)">CH</span>
          <div style="min-width:0"><div class="fd-card-title" style="font-size:19px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Le Comptoir des Halles</div><div class="fd-label">Table 12</div></div></div>
        <div class="line" style="flex-wrap:nowrap;gap:2px"><button class="fd-round" type="button" aria-label="Chercher un plat">{ic("search")}</button><button class="fd-round" type="button" aria-label="Changer de langue">{ic("languages")}</button></div>
      </div>
      <div class="fd-pills" style="margin-top:16px;flex-wrap:nowrap;overflow:hidden" role="group" aria-label="Catégories">{cats}</div>
    </div>'''

barre = '<button class="fd-cartbar" type="button"><span class="fd-cartbar-n">2</span>Voir ma commande<span class="fd-cartbar-total">33,50 €</span></button>'
filtre_btn = f'<button class="fd-btn fd-btn--small" type="button">{ic("sliders-horizontal")}Régimes et allergies</button>'

# 1. La carte
p1 = haut() + f'''<div class="fd-sheet">
  <div class="line" style="justify-content:space-between">{filtre_btn}<span class="fd-caption">28 plats</span></div>
  <div class="fd-card" style="background:var(--fd-tint);color:var(--fd-tint-ink);padding:0;overflow:hidden">
    <img src="photos/blanquette-large.jpg" alt="Blanquette de veau à l'ancienne" style="display:block;width:100%;height:124px;object-fit:cover">
    <div class="line" style="justify-content:space-between;flex-wrap:nowrap;align-items:flex-end;padding:12px 14px 14px"><div><div class="fd-label">Plat du jour</div><div class="fd-card-title">Blanquette de veau à l'ancienne</div><div style="font-size:var(--fd-caption)">Riz pilaf, carottes fanes</div></div>
    <div class="line" style="flex-wrap:nowrap"><b style="font-variant-numeric:tabular-nums;white-space:nowrap">17,00 €</b><button class="fd-add" type="button" aria-label="Ajouter la blanquette de veau" style="background:var(--fd-on-tint);color:var(--fd-tint-ink)">{ic("plus")}</button></div></div></div>
  <div><h2 class="fd-section-title">Entrées</h2>
    {plat("Burrata, tomates anciennes", "Pesto de roquette, huile d'olive de Nyons, fleur de sel", "14,00 €", VEGE + SG, qte=1, photo="burrata")}
    {plat("Œuf parfait, crème de cèpes", "Œuf cuit à basse température, noisettes torréfiées, croûtons", "12,50 €", VEGE, photo="oeuf")}
    {plat("Tartare de daurade au citron vert", "Avocat, coriandre, piment doux", "15,00 €", SG + EPICE, photo="daurade")}
  </div>
  <div><h2 class="fd-section-title">Plats</h2>
    {plat("Tartare de bœuf, frites maison", "Bœuf charolais coupé au couteau, câpres, cornichons", "19,50 €", "", qte=1, photo="tartare")}
  </div>
</div>'''

# 2. Filtre actif, plat épuisé
puce = lambda t: f'<span class="fd-pill" style="background:var(--fd-action);color:var(--fd-on-action);font-weight:700;cursor:default">{t}<button type="button" aria-label="Retirer le filtre {t}" style="display:grid;place-items:center;border:0;background:none;color:inherit;padding:0;margin-right:-4px;cursor:pointer">{ic("x")}</button></span>'
p2 = haut("Plats") + f'''<div class="fd-sheet">
  <div class="fd-pills">{puce("Végétarien")}{puce("Sans arachides")}<button class="fd-pill" type="button">{ic("plus")}Ajouter</button></div>
  <div class="fd-banner">{ic("info")}<div class="fd-banner-main"><b>9 plats vous conviennent.</b><span>19 plats sont masqués. Pour une allergie sévère, prévenez aussi votre serveur.</span></div></div>
  <div><h2 class="fd-section-title">Plats</h2>
    {plat("Risotto aux cèpes", "Riz carnaroli, parmesan affiné 24 mois, persil plat", "18,00 €", VEGE + SG, epuise=True, photo="risotto")}
    {plat("Gnocchis à la sauge", "Beurre noisette, courge rôtie, pecorino", "16,50 €", VEGE)}
    {plat("Curry de légumes d'hiver", "Lait de coco, riz basmati, coriandre fraîche", "16,00 €", VEGE + SG + EPICE, photo="curry")}
    {plat("Tarte fine aux champignons", "Pâte feuilletée, salade de jeunes pousses", "15,50 €", VEGE, photo="tarte")}
  </div>
</div>'''

# 3. Chargement
sk = lambda w1, w2: f'<div class="fd-dish"><div class="fd-dish-main"><span class="fd-skeleton fd-skeleton--text" style="width:{w1}%;height:14px"></span><span class="fd-skeleton fd-skeleton--text" style="width:{w2}%;margin-top:9px;opacity:.7"></span><span class="fd-skeleton fd-skeleton--text" style="width:{w2-25}%;margin-top:7px;opacity:.5"></span></div><span class="fd-skeleton" style="width:88px;height:88px;border-radius:var(--fd-r-row);flex:none"></span></div>'
p3 = haut() + f'''<div class="fd-sheet" aria-busy="true" aria-label="Chargement de la carte">
  <span class="fd-skeleton" style="width:190px;height:40px;border-radius:12px"></span>
  <span class="fd-skeleton" style="height:200px;border-radius:var(--fd-r-card)"></span>
  <div><span class="fd-skeleton fd-skeleton--text" style="width:110px;height:18px;margin-bottom:6px"></span>{sk(62, 88)}{sk(54, 80)}{sk(70, 84)}{sk(48, 76)}</div>
</div>'''

# 4. Connexion coupée
p4 = haut() + f'''<div class="fd-sheet">
  <div class="fd-banner fd-banner--warning">{ic("wifi-off")}<div class="fd-banner-main"><b>La connexion est coupée.</b><span>Vous voyez la carte de 13 h 02. Votre commande partira dès que le réseau reviendra.</span></div></div>
  <div class="line">{filtre_btn}<button class="fd-btn fd-btn--small" type="button">{ic("refresh-cw")}Réessayer</button></div>
  <div><h2 class="fd-section-title">Entrées</h2>
    {plat("Burrata, tomates anciennes", "Pesto de roquette, huile d'olive de Nyons, fleur de sel", "14,00 €", VEGE + SG, qte=1, photo="burrata")}
    {plat("Œuf parfait, crème de cèpes", "Œuf cuit à basse température, noisettes torréfiées, croûtons", "12,50 €", VEGE, photo="oeuf")}
    {plat("Tartare de daurade au citron vert", "Avocat, coriandre, piment doux", "15,00 €", SG + EPICE, photo="daurade")}
  </div>
</div>'''

corps = '<div class="phones">' + \
    phone(p1, "La carte", "L'écran d'arrivée après le scan du code de la table. Deux plats sont déjà dans la commande.", pied=barre) + \
    phone(p2, "Avec des filtres", "Le client a choisi un régime et une allergie. Un plat épuisé reste visible, grisé.", pied=barre) + \
    phone(p3, "Chargement", "Pendant que la carte arrive, un squelette à la forme des plats.") + \
    phone(p4, "Connexion coupée", "La carte reste lisible et la commande est gardée.", pied=barre) + '</div>'

notes = f'''
<div class="fd-card"><h2 class="fd-section-title">Les choix que j'ai faits</h2><ul>
  <li><b>C'est la marque du restaurant, pas celle de Feedy.</b> La teinte verte, le nom et les initiales en haut sont ceux du restaurant. « Propulsé par feedy » n'apparaît qu'en bas de la carte, après le dernier plat.</li>
  <li><b>Les photos sont à droite, carrées.</b> Le bouton d'ajout est posé sur leur coin. Un plat sans photo (les gnocchis, dans le deuxième téléphone) garde la même ligne, sans trou.</li>
  <li><b>Le plat du jour a une grande photo</b>, pour ouvrir la carte.</li>
  <li><b>Photos d'illustration.</b> Elles viennent d'Unsplash et ne servent qu'à la maquette : chaque restaurant mettra les siennes.</li>
  <li><b>Un plat épuisé reste affiché</b>, grisé, avec le mot. S'il disparaissait, le client croirait s'être trompé.</li>
  <li><b>Les filtres disent ce qu'ils cachent</b> (« 19 plats sont masqués ») et rappellent de prévenir le serveur en cas d'allergie sévère.</li>
  <li><b>Le bouton rond passe au noir avec la quantité</b> quand le plat est dans la commande.</li>
</ul></div>
<div class="fd-card"><h2 class="fd-section-title">Ce que je te demande</h2><ul>
  <li>L'écran te convient, ou il y a des choses à changer ?</li>
  <li>Les photos : à droite et carrées comme ici, ou plus grandes, en pleine largeur ?</li>
  <li>Le haut de l'écran : le nom du restaurant et la table suffisent, ou il faut une image de couverture ?</li>
</ul><p style="margin:10px 0 0;color:var(--fd-ink-soft)">Pas encore dessiné : la recherche, le choix de la langue, la fiche d'un plat (écran 2) et la commande (écran 3).</p></div>'''

n = page("01-carte.html", 1, "La carte", "Carte QR", "le client du restaurant, sur son téléphone",
         "Ce que voit le client quand il scanne le code posé sur sa table. Il lit la carte, filtre selon son régime, et ajoute des plats à la commande de la table. Quatre états du même écran.",
         corps, notes)
print(n, "octets")

d, f = artefact("01-carte", "Carte client Feedy", [("La carte", p1, barre, False), ("Filtres", p2, barre, False), ("Chargement", p3, "", False), ("Connexion coupée", p4, barre, False)])
print(d, len(f), "fichiers")
