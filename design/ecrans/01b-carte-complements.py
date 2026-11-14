"""Écran 1 bis : les compléments de la carte (filtres, recherche, langue), sur le téléphone du client."""
from _outil import *

def haut():
    return f'''<div class="fd-screen-top"><div class="line" style="justify-content:space-between;flex-wrap:nowrap">
        <div class="line" style="flex-wrap:nowrap;gap:10px;min-width:0"><span class="fd-avatar" style="width:44px;height:44px;font-size:16px;background:var(--fd-tint-ink);color:var(--fd-tint)">CH</span>
          <div style="min-width:0"><div class="fd-card-title" style="font-size:19px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Le Comptoir des Halles</div><div class="fd-label">Table 12</div></div></div>
        <div class="line" style="flex-wrap:nowrap;gap:2px"><button class="fd-round" type="button" aria-label="Chercher un plat">{ic("search")}</button><button class="fd-round" type="button" aria-label="Changer de langue">{ic("languages")}</button></div></div></div>'''
def haut_recherche(texte):
    return f'''<div class="fd-screen-top"><div class="line" style="flex-wrap:nowrap;gap:8px"><button class="fd-round" type="button" aria-label="Fermer la recherche" style="margin-left:-6px">{ic("chevron-left")}</button>
      <label class="fd-sr" for="q">Chercher un plat</label><div style="flex:1;display:flex;align-items:center;gap:8px;min-height:44px;padding:0 14px;border-radius:999px;background:var(--fd-on-tint);color:var(--fd-tint-ink)">{ic("search")}<input id="q" type="search" value="{texte}" style="flex:1;min-width:0;border:0;background:none;outline:none;font:600 16px var(--fd-font);color:inherit"></div></div></div>'''
def plat(nom, desc, prix, photo="", tags=""):
    cote = f'<div class="fd-dish-media"><img class="fd-dish-photo" src="photos/{photo}.jpg" alt="{nom}" width="88" height="88"><button class="fd-add" type="button" aria-label="Ajouter {nom}">{ic("plus")}</button></div>' if photo else f'<div class="fd-dish-side"><button class="fd-add" type="button" aria-label="Ajouter {nom}">{ic("plus")}</button></div>'
    return f'<div class="fd-dish"><div class="fd-dish-main"><div class="fd-dish-name">{nom}</div><div class="fd-dish-desc">{desc}</div>{f"<div class=\"fd-dish-tags\">{tags}</div>" if tags else ""}<span class="fd-dish-price">{prix}</span></div>{cote}</div>'
def pill(t, on=False): return f'<button class="fd-pill" type="button" aria-pressed="{"true" if on else "false"}">{t}</button>'
def case(nom, on=False): return f'<label class="fd-option"><span class="fd-option-name">{nom}</span><input class="fd-tick" type="checkbox"{" checked" if on else ""}></label>'
def langue(nom, pays, on=False): return f'<label class="fd-option"><span class="fd-option-name"><span class="fd-cart-name" style="display:block">{nom}</span><span class="fd-cart-opt">{pays}</span></span><input class="fd-radio" type="radio" name="lg"{" checked" if on else ""}></label>'
fond = f'<div class="fd-sheet"><div><h2 class="fd-section-title">Entrées</h2>{plat("Burrata, tomates anciennes", "Pesto de roquette, huile d\'olive de Nyons", "14,00 €", "burrata")}{plat("Œuf parfait, crème de cèpes", "Noisettes torréfiées, croûtons", "12,50 €", "oeuf")}</div></div>'

p1 = haut() + fond + f'''<div class="voile"><div class="fd-dialog-body"><h3 class="fd-dialog-title">Régimes et allergies</h3>
  <div><div class="fd-label" style="margin-bottom:8px">Votre régime</div><div class="fd-pills">{pill("Végétarien", True)}{pill("Végan")}{pill("Sans gluten")}{pill("Sans porc")}{pill("Halal")}</div></div>
  <fieldset class="fd-options" style="margin-top:6px"><legend>Vous êtes allergique à<small>Plats masqués</small></legend>{case("Arachides", True)}{case("Fruits à coque")}{case("Lait")}{case("Œufs")}{case("Poisson")}</fieldset>
  <div class="fd-dialog-actions"><button class="fd-btn" type="button">Voir les 9 plats</button><button class="fd-btn fd-btn--secondary" type="button">Tout effacer</button></div></div></div>'''
p2 = haut_recherche("tart") + f'''<div class="fd-sheet"><span class="fd-caption">3 plats pour « tart »</span>
  <div>{plat("Tartare de bœuf, frites maison", "Bœuf charolais coupé au couteau, câpres, cornichons", "19,50 €", "tartare")}{plat("Tartare de daurade au citron vert", "Avocat, coriandre, piment doux", "15,00 €", "daurade")}{plat("Tarte fine aux champignons", "Pâte feuilletée, salade de jeunes pousses", "15,50 €", "tarte")}</div></div>'''
p3 = haut_recherche("sushi") + f'''<div class="fd-sheet"><div class="fd-empty" style="padding-top:50px"><span class="fd-badge" data-pastel="5" aria-hidden="true">{ic("search")}</span><b style="font-size:19px">Aucun plat pour « sushi »</b><p>Vérifiez l'orthographe, ou parcourez la carte par catégorie.</p>
  <button class="fd-btn fd-btn--inline fd-btn--secondary" type="button" style="padding-inline:26px">Voir toute la carte</button></div></div>'''
p4 = haut() + fond + f'''<div class="voile"><div class="fd-dialog-body"><h3 class="fd-dialog-title">Langue de la carte</h3>
  <fieldset class="fd-options" aria-label="Langue">{langue("Français", "France, Belgique", True)}{langue("English", "United Kingdom")}{langue("Nederlands", "België, Nederland")}{langue("Deutsch", "Deutschland")}{langue("Español", "España")}</fieldset>
  <p style="font-size:var(--fd-caption)">Les noms des plats restent dans la langue du restaurant quand ils n'ont pas été traduits.</p>
  <div class="fd-dialog-actions"><button class="fd-btn" type="button">Choisir</button></div></div></div>'''
ETATS = [("Filtres", p1, "", False), ("Recherche", p2, "", False), ("Aucun résultat", p3, "", False), ("Langue", p4, "", False)]
LEG = ["Le panneau « Régimes et allergies ». Le bouton dit combien de plats resteront.", "La recherche filtre pendant la frappe, sans se soucier des accents.",
       "Rien ne correspond. L'écran propose quoi faire.", "Le choix de la langue. Chaque langue est écrite dans sa propre langue."]
corps = '<div class="phones">' + "".join(phone(e[1], e[0], l, pied=e[2]) for e, l in zip(ETATS, LEG)) + '</div>'
notes = '''<div class="fd-card"><h2 class="fd-section-title">Les choix que j'ai faits</h2><ul>
  <li><b>Un régime se choisit en pilule, une allergie se coche.</b> Ce n'est pas la même chose : un régime est un goût, une allergie masque des plats par sécurité.</li>
  <li><b>Le bouton annonce le résultat</b> (« Voir les 9 plats ») avant qu'on ferme le panneau.</li>
  <li><b>Chaque langue est écrite dans sa langue</b>, pour que quelqu'un qui ne lit pas le français la reconnaisse.</li>
</ul></div>
<div class="fd-card"><h2 class="fd-section-title">À savoir</h2><ul>
  <li>Ces trois compléments manquaient à l'écran 1, que tu as déjà validé.</li>
  <li>La liste des régimes et des langues dépendra de ce que le restaurant a rempli.</li>
</ul></div>'''
n = page("01b-carte-complements.html", "1 bis", "Les compléments de la carte", "Carte QR", "le client du restaurant, sur son téléphone",
         "Les trois gestes que la carte propose en plus : filtrer selon son régime et ses allergies, chercher un plat, changer de langue.", corps, notes)
d, f = artefact("01b-carte-complements", "Filtres carte Feedy", ETATS)
print("01b", n, len(f))
