"""Écran 2 : la fiche d'un plat, sur le téléphone du client (app Carte QR, avec la commande à table activée)."""
from _outil import *

def fiche(feuille, epuise=False, replie=False):
    """La fiche à photo repliable : la photo se réduit en petit carré à côté du titre quand on fait défiler."""
    return (f'<div class="fd-fiche{" is-out" if epuise else ""}"{" data-scroll=\"330\"" if replie else ""}><div class="fd-fiche-scroll"><div class="fd-fiche-space"></div>{feuille}</div>'
            f'<div class="fd-fiche-bar"><div class="fd-fiche-bar-t"><b>Tartare de bœuf, frites maison</b><span>19,50 €</span></div></div>'
            f'<img class="fd-fiche-img" src="photos/tartare-large.jpg" alt="Tartare de bœuf, frites maison"><div class="fd-fiche-cap"></div>'
            f'<button class="fd-round fd-fiche-back" type="button" aria-label="Revenir à la carte">{ic("chevron-left")}</button></div>')

def titre(prix="19,50 €"):
    return f'''<div><div class="line" style="justify-content:space-between;flex-wrap:nowrap;align-items:flex-start;gap:12px">
        <h2 class="fd-screen-title" style="font-size:26px">Tartare de bœuf, frites maison</h2><span class="fd-amount" style="white-space:nowrap;padding-top:4px">{prix}</span></div>
      <p style="margin:6px 0 0;color:var(--fd-ink-soft)">Bœuf charolais coupé au couteau, câpres, cornichons, échalote, jaune d'œuf. Servi avec nos frites maison.</p></div>'''

def radio(nom, groupe, prix="", coche=False):
    return f'<label class="fd-option"><span class="fd-option-name">{nom}</span>{f"<span class=\"fd-option-price\">{prix}</span>" if prix else ""}<input class="fd-radio" type="radio" name="{groupe}"{" checked" if coche else ""}></label>'
def case(nom, prix="", coche=False):
    return f'<label class="fd-option"><span class="fd-option-name">{nom}</span>{f"<span class=\"fd-option-price\">{prix}</span>" if prix else ""}<input class="fd-tick" type="checkbox"{" checked" if coche else ""}></label>'

def accompagnement(g, choix=None, manque=False):
    mention = f'<small>{ic("triangle-alert")}Choisissez-en un</small>' if manque else '<small>Un choix</small>'
    return f'''<fieldset class="fd-options{" is-missing" if manque else ""}"><legend>Accompagnement{mention}</legend>
      {radio("Frites maison", g, coche=choix == 0)}{radio("Salade verte", g, coche=choix == 1)}{radio("Frites et salade", g, "+ 2,00 €", coche=choix == 2)}</fieldset>'''
def preparation(g, choix=0):
    return f'''<fieldset class="fd-options"><legend>Préparation<small>Un choix</small></legend>
      {radio("Préparé par le chef", g, coche=choix == 0)}{radio("À préparer vous-même", g, coche=choix == 1)}</fieldset>'''
def supplements(oeuf=False):
    return f'''<fieldset class="fd-options"><legend>Suppléments<small>Facultatif</small></legend>
      {case("Œuf de caille", "+ 1,50 €", oeuf)}{case("Copeaux de parmesan", "+ 1,00 €")}</fieldset>'''
allerg = f'<div class="fd-banner">{ic("info")}<div class="fd-banner-main"><b>Contient : œufs, moutarde, sulfites.</b><span>Pour une allergie sévère, prévenez votre serveur.</span></div></div>'
tags = f'<div class="line">{tag("Sans gluten", "", "wheat-off")}{tag("Fait maison")}</div>'
def pied(q, prix, moins=True):
    return (f'<div class="fd-stepper"><button type="button" aria-label="Retirer un"{"" if moins else " disabled"}>{ic("minus")}</button><output>{q}</output><button type="button" aria-label="Ajouter un">{ic("plus")}</button></div>'
            f'<button class="fd-btn" type="button">Ajouter<span style="margin-left:auto;font-variant-numeric:tabular-nums">{prix}</span></button>')

rem = lambda n, texte="": f'<div class="fd-field"><label for="r{n}">Une remarque pour la cuisine <small>(facultatif)</small></label><textarea class="fd-input" id="r{n}" placeholder="Ex. sans câpres">{texte}</textarea></div>'
# 1. La fiche à l'ouverture
p1 = fiche(f'<div class="fd-sheet">{titre()}{tags}{allerg}{accompagnement("a1", 0)}{preparation("b1")}{supplements()}{rem(1)}</div>')
# 2. La même fiche, après défilement : la photo est repliée en petit carré à côté du titre
p2 = fiche(f'<div class="fd-sheet">{titre()}{tags}{allerg}{accompagnement("a2", 2)}{preparation("b2", 1)}{supplements(True)}{rem(2, "Sans câpres, s\'il vous plaît.")}</div>', replie=True)
# 3. Choix obligatoire oublié
p3 = fiche(f'<div class="fd-sheet">{titre()}{tags}{accompagnement("a3", None, manque=True)}{preparation("b3")}{supplements()}{rem(3)}</div>')
# 4. Plat épuisé
p4 = fiche(f'''<div class="fd-sheet">{titre()}
  <div class="fd-banner fd-banner--warning">{ic("triangle-alert")}<div class="fd-banner-main"><b>Ce plat est épuisé pour ce service.</b><span>Il reste d'autres plats du même genre sur la carte.</span></div></div>
  <div><h2 class="fd-section-title">À la place</h2>
  <div class="fd-dish"><div class="fd-dish-main"><div class="fd-dish-name">Tartare de daurade au citron vert</div><div class="fd-dish-desc">Avocat, coriandre, piment doux</div><span class="fd-dish-price">15,00 €</span></div><div class="fd-dish-media"><img class="fd-dish-photo" src="photos/daurade.jpg" alt="Tartare de daurade au citron vert" width="88" height="88"><button class="fd-add" type="button" aria-label="Ajouter le tartare de daurade">{ic("plus")}</button></div></div>
  <div class="fd-dish"><div class="fd-dish-main"><div class="fd-dish-name">Blanquette de veau à l'ancienne</div><div class="fd-dish-desc">Riz pilaf, carottes fanes</div><span class="fd-dish-price">17,00 €</span></div><div class="fd-dish-media"><img class="fd-dish-photo" src="photos/blanquette.jpg" alt="Blanquette de veau à l'ancienne" width="88" height="88"><button class="fd-add" type="button" aria-label="Ajouter la blanquette">{ic("plus")}</button></div></div></div></div>''', epuise=True)

corps = '<div class="phones">' + \
    phone(p1, "La fiche", "Elle s'ouvre quand le client touche un plat. La photo en grand, la description, les allergènes, puis les choix.", pied=pied(1, "19,50 €", False), pied_ligne=True) + \
    phone(p2, "Après défilement", "En faisant défiler, la photo se réduit en petit carré à côté du titre. Toute la hauteur sert aux choix.", pied=pied(2, "46,00 €"), pied_ligne=True) + \
    phone(p3, "Un choix oublié", "Le client a touché « Ajouter » sans choisir d'accompagnement. La fiche lui montre ce qui manque.", pied=pied(1, "19,50 €", False), pied_ligne=True) + \
    phone(p4, "Plat épuisé", "Si le plat s'épuise pendant que le client le regarde. La fiche propose autre chose.", pied='<button class="fd-btn fd-btn--secondary" type="button" style="background:var(--fd-bg)">Revenir à la carte</button>') + '</div>'

notes = '''
<div class="fd-card"><h2 class="fd-section-title">Les choix que j'ai faits</h2><ul>
  <li><b>Une fiche plein écran</b>, avec la photo en grand et la feuille blanche qui monte dessus, comme dans Moni. Un bouton rond en haut à gauche ramène à la carte.</li>
  <li><b>La photo se replie au défilement</b> (demande du 14 nov.) : elle se réduit en petit carré à côté du titre, dans une barre qui reste en haut. Les trois cadres se font défiler à la souris pour le voir.</li>
  <li><b>Les choix obligatoires sont cochés d'avance quand c'est possible</b> (frites maison, préparé par le chef). Le client qui ne veut rien changer ajoute en un geste.</li>
  <li><b>Le bouton reste actif même s'il manque un choix.</b> Au toucher, la fiche descend jusqu'au groupe oublié et le signale. Un bouton grisé ne dit pas ce qui manque.</li>
  <li><b>Le prix du bouton se met à jour</b> avec les options et la quantité : 19,50 + 2,00 + 1,50, fois deux.</li>
  <li><b>Les allergènes sont toujours affichés</b>, pas cachés derrière un lien.</li>
</ul></div>
<div class="fd-card"><h2 class="fd-section-title">Ce que je te demande</h2><ul>
  <li>La fiche te convient, ou il y a des choses à changer ?</li>
  <li>Plein écran comme ici, ou un panneau qui monte du bas en laissant voir la carte derrière ?</li>
  <li>« À la place » sur un plat épuisé : bonne idée, ou superflu ?</li>
</ul><p style="margin:10px 0 0;color:var(--fd-ink-soft)">Pas dessiné ici : un plat sans photo (la fiche commence alors directement par le nom) et un menu à plusieurs plats (entrée, plat, dessert à choisir).</p></div>'''

n = page("02-plat.html", 2, "La fiche d'un plat", "Carte QR", "le client du restaurant, sur son téléphone",
         "Ce que voit le client quand il touche un plat de la carte. Il lit le détail, choisit ses options, écrit une remarque et ajoute le plat à la commande de la table. Quatre états du même écran.",
         corps, notes)
print(n, "octets")

d, f = artefact("02-plat", "Fiche plat Feedy", [("La fiche", p1, pied(1, "19,50 €", False), True), ("Choix faits", p2.replace(' data-scroll="330"', ''), pied(2, "46,00 €"), True),
    ("Choix oublié", p3, pied(1, "19,50 €", False), True), ("Plat épuisé", p4, '<button class="fd-btn fd-btn--secondary" type="button" style="background:var(--fd-bg)">Revenir à la carte</button>', False)])
print(d, len(f), "fichiers")
