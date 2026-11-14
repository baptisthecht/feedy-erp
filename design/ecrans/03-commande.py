"""Écran 3 : ma commande, le panier commun à la table (app Commande à table), sur le téléphone du client."""
from _outil import *

av = lambda lettre, p, nom: f'<span class="fd-avatar" data-pastel="{p}" title="{nom}" aria-label="Ajouté par {nom}" style="width:32px;height:32px;font-size:13px">{lettre}</span>'
VOUS, CAM, HUGO = av("V", 2, "vous"), av("C", 5, "Camille"), av("H", 7, "Hugo")
def step(q):
    return f'<div class="fd-stepper"><button type="button" aria-label="Retirer un">{ic("minus")}</button><output>{q}</output><button type="button" aria-label="Ajouter un">{ic("plus")}</button></div>'
def ligne(qui, nom, opt, prix, q=1, modifiable=True, out=False):
    cote = f'<span class="fd-cart-price">{prix}</span>' + (step(q) if modifiable and not out else "")
    alerte = f'<div class="fd-cart-alert">{ic("triangle-alert")}Épuisé depuis votre ajout</div><div class="line" style="margin-top:8px"><button class="fd-btn fd-btn--small" type="button">Choisir autre chose</button><button class="fd-btn fd-btn--small" type="button">Retirer</button></div>' if out else ""
    return (f'<div class="fd-cart-line{" is-out" if out else ""}">{qui}<div class="fd-cart-main"><div class="fd-cart-name">{nom}</div>'
            f'{f"<div class=\"fd-cart-opt\">{opt}</div>" if opt else ""}{alerte}</div><div class="fd-cart-side">{cote}</div></div>')
def envoye(q, nom, etat, prix, sorte):
    return f'<div class="fd-cart-line"><span class="fd-cart-name" style="width:22px">{q}</span><div class="fd-cart-main"><div class="fd-cart-name">{nom}</div><div style="margin-top:4px">{tag(etat, sorte, "clock" if sorte == "warning" else "check")}</div></div><div class="fd-cart-side"><span class="fd-cart-price">{prix}</span></div></div>'

def haut(sous="3 personnes commandent ensemble"):
    return f'''<div class="fd-screen-top">
      <div class="line" style="justify-content:space-between;flex-wrap:nowrap"><button class="fd-round" type="button" aria-label="Revenir à la carte" style="margin-left:-6px">{ic("chevron-left")}</button>
        <span class="fd-avatars" aria-label="Vous, Camille et Hugo"><span class="fd-avatar" data-pastel="2" style="width:32px;height:32px;font-size:13px;box-shadow:0 0 0 2px var(--fd-tint)">V</span><span class="fd-avatar" data-pastel="5" style="width:32px;height:32px;font-size:13px;box-shadow:0 0 0 2px var(--fd-tint)">C</span><span class="fd-avatar" data-pastel="7" style="width:32px;height:32px;font-size:13px;box-shadow:0 0 0 2px var(--fd-tint)">H</span></span></div>
      <h1 class="fd-screen-title" style="margin-top:10px">Ma commande</h1><div class="fd-label">Table 12. {sous}</div></div>'''

A_ENVOYER = ligne(VOUS, "Burrata, tomates anciennes", "", "14,00 €") + \
            ligne(VOUS, "Tartare de bœuf, frites maison", "Frites et salade, préparé par le chef. Sans câpres.", "21,50 €") + \
            ligne(CAM, "Blanquette de veau à l'ancienne", "Ajouté par Camille", "17,00 €", modifiable=False)
CURRY = ligne(HUGO, "Curry de légumes d'hiver", "Ajouté par Hugo", "16,00 €", modifiable=False)
DEJA = f'''<div><div class="fd-section-header"><h2>Déjà en cuisine</h2><span class="fd-caption">envoyé à 12 h 58</span></div>
  {envoye(1, "Eau pétillante 75 cl", "Servi", "7,00 €", "positive")}{envoye(2, "Côtes-du-rhône, le verre", "En préparation", "13,00 €", "warning")}</div>'''
def totaux(a_envoyer, total):
    return f'<div><div class="fd-sum"><span>À envoyer</span><span>{a_envoyer}</span></div><div class="fd-sum"><span>Déjà en cuisine</span><span>20,00 €</span></div><div class="fd-sum fd-sum--total"><span>Total de la table</span><b>{total}</b></div></div>'
ajout = f'<button class="fd-btn fd-btn--small" type="button" style="align-self:flex-start">{ic("plus")}Ajouter des plats</button>'
def bouton(n, prix):
    return f'<button class="fd-btn" type="button" style="box-shadow:var(--fd-shadow-float)">Envoyer {n} plats en cuisine<span style="margin-left:auto;font-variant-numeric:tabular-nums">{prix}</span></button>'

# 1. La commande
corps1 = f'''<div class="fd-sheet"><div><div class="fd-section-header"><h2>À envoyer</h2><span class="fd-caption">4 plats</span></div>{A_ENVOYER}{CURRY}</div>{ajout}{DEJA}{totaux("68,50 €", "88,50 €")}</div>'''
p1 = haut() + corps1
# 2. Confirmation avant l'envoi
p2 = haut() + corps1 + f'''<div class="voile"><div class="fd-dialog-body"><h3 class="fd-dialog-title">Envoyer 4 plats en cuisine ?</h3>
  <p>Une fois envoyés, vous ne pourrez plus les modifier d'ici. Pour un changement, votre serveur s'en occupe.</p>
  <div class="fd-dialog-actions"><button class="fd-btn" type="button">Envoyer en cuisine</button><button class="fd-btn fd-btn--secondary" type="button">Revoir la commande</button></div></div></div>'''
# 3. Un plat n'est plus disponible
p3 = haut() + f'''<div class="fd-sheet">
  <div class="fd-banner fd-banner--alert">{ic("triangle-alert")}<div class="fd-banner-main"><b>Un plat n'est plus disponible.</b><span>Il ne partira pas en cuisine. Le reste de la commande n'est pas touché.</span></div></div>
  <div><div class="fd-section-header"><h2>À envoyer</h2><span class="fd-caption">3 plats</span></div>{A_ENVOYER}{ligne(HUGO, "Risotto aux cèpes", "Ajouté par Hugo", "18,00 €", out=True)}</div>
  {totaux("52,50 €", "72,50 €")}</div>'''
# 4. Rien dans la commande
p4 = haut("Rien n'est encore commandé") + f'''<div class="fd-sheet"><div class="fd-empty" style="padding-top:56px"><span class="fd-badge" data-pastel="7" aria-hidden="true">{ic("utensils")}</span>
  <b style="font-size:18px">Votre commande est vide</b><p>Ajoutez des plats depuis la carte. Tout le monde à la table peut en ajouter.</p>
  <button class="fd-btn fd-btn--inline" type="button" style="padding-inline:28px">Voir la carte</button></div></div>'''

ETATS = [("Ma commande", p1, bouton(4, "68,50 €"), False), ("Confirmation", p2, "", False), ("Plat indisponible", p3, bouton(3, "52,50 €"), False), ("Vide", p4, "", False)]
LEG = ["La commande de toute la table. Chacun modifie ses plats, et voit ceux des autres.",
       "Au toucher du bouton, une confirmation monte du bas. Elle dit ce qui ne sera plus possible ensuite.",
       "Un plat s'est épuisé depuis l'ajout. Il est barré, ne compte plus, et la fiche propose quoi faire.",
       "Avant le premier ajout. L'écran dit quoi faire et rappelle que la commande est commune."]
corps = '<div class="phones">' + "".join(phone(e[1], e[0], l, pied=e[2]) for e, l in zip(ETATS, LEG)) + '</div>'

notes = '''
<div class="fd-card"><h2 class="fd-section-title">Les choix que j'ai faits</h2><ul>
  <li><b>Une seule commande pour toute la table.</b> Une pastille avec une initiale dit qui a ajouté quoi. Chacun ne modifie que ses plats.</li>
  <li><b>Deux blocs séparés</b> : ce qui reste à envoyer, et ce qui est déjà en cuisine, avec son état (servi, en préparation).</li>
  <li><b>Une confirmation avant l'envoi</b>, parce qu'on ne peut pas revenir en arrière depuis le téléphone.</li>
  <li><b>Un plat épuisé ne bloque pas le reste.</b> Il est barré et sorti du total ; les autres plats partent quand même.</li>
  <li><b>Le bouton dit ce qu'il fait</b>, avec le nombre de plats et le montant.</li>
</ul></div>
<div class="fd-card"><h2 class="fd-section-title">Ce que je te demande</h2><ul>
  <li>L'écran te convient, ou il y a des choses à changer ?</li>
  <li>Les prénoms : le client donne son prénom en arrivant, ou on reste sur « Convive 1, 2, 3 » ?</li>
  <li>La confirmation avant l'envoi : utile, ou une étape de trop ?</li>
</ul><p style="margin:10px 0 0;color:var(--fd-ink-soft)">Les montants sont vérifiés : 14,00 + 21,50 + 17,00 + 16,00 = 68,50 ; avec les 20,00 déjà en cuisine, 88,50.</p></div>'''

n = page("03-commande.html", 3, "Ma commande", "Commande à table", "le client du restaurant, sur son téléphone",
         "Le panier commun de la table. Chaque personne y voit ses plats et ceux des autres, ajuste les siens, puis la table envoie le tout en cuisine. Quatre états du même écran.",
         corps, notes)
d, f = artefact("03-commande", "Commande client Feedy", ETATS)
print(n, "octets ;", len(f), "fichiers")
