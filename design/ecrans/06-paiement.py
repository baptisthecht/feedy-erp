"""Écran 6 : le paiement (app Paiement à table), sur le téléphone du client."""
from _outil import *
refaire_sprite()

def haut(montant, sous):
    return f'''<div class="fd-screen-top">
      <div class="line" style="justify-content:space-between;flex-wrap:nowrap"><button class="fd-round" type="button" aria-label="Revenir à l'addition" style="margin-left:-6px">{ic("chevron-left")}</button><span class="fd-label">Paiement</span></div>
      <div class="fd-hero" style="margin-top:10px">{montant}</div><div class="fd-label">{sous}</div></div>'''
def pourb(pct, montant, on=False):
    return f'<button type="button" class="fd-pill" aria-pressed="{"true" if on else "false"}" style="flex:1;flex-direction:column;gap:3px;min-height:56px;border-radius:14px;padding:0 4px"><b style="font-size:15px">{pct}</b><span style="font-size:12px;font-weight:500">{montant}</span></button>'
def pourboire(choix):
    return f'''<div><div class="fd-section-header"><h2>Un pourboire ?</h2><span class="fd-caption">Facultatif</span></div>
      <div class="line" style="gap:6px;flex-wrap:nowrap;margin-top:8px" role="group" aria-label="Pourboire">{pourb("Aucun", "0,00 €", choix == 0)}{pourb("5 %", "2,11 €", choix == 5)}{pourb("10 %", "4,22 €", choix == 10)}{pourb("15 %", "6,32 €", choix == 15)}</div>
      <p class="fd-caption" style="margin:6px 0 0">Il va entièrement à l'équipe.</p></div>'''
def moyen(icone, nom, detail, on=False):
    return f'<label class="fd-option"><span class="fd-badge fd-badge--sm" aria-hidden="true">{ic(icone)}</span><span class="fd-option-name"><span class="fd-cart-name" style="display:block">{nom}</span><span class="fd-cart-opt">{detail}</span></span><input class="fd-radio" type="radio" name="m{id(nom)}"{" checked" if on else ""}></label>'
def moyens(choix="apple"):
    return f'''<fieldset class="fd-options"><legend>Moyen de paiement</legend>
      {moyen("smartphone", "Apple Pay", "Le plus rapide sur cet iPhone", choix == "apple")}{moyen("credit-card", "Carte bancaire", "Visa, Mastercard, Bancontact", choix == "carte")}{moyen("wallet", "Titre-restaurant", "Carte Edenred, Pluxee, Monizze", choix == "titre")}</fieldset>'''
def recap(pb, total):
    return f'<div><div class="fd-sum"><span>Mes plats</span><span>42,16 €</span></div><div class="fd-sum"><span>Pourboire</span><span>{pb}</span></div><div class="fd-sum fd-sum--total"><span>À payer</span><b>{total}</b></div></div>'
def payer(libelle, prix, attr=""):
    return f'<button class="fd-btn" type="button" style="box-shadow:var(--fd-shadow-float)"{attr}>{libelle}<span style="margin-left:auto;font-variant-numeric:tabular-nums">{prix}</span></button>'
secu = f'<p class="fd-caption line" style="margin:0;gap:6px;flex-wrap:nowrap">{ic("lock")}<span>Paiement sécurisé. Le restaurant ne voit jamais votre carte.</span></p>'

p1 = haut("46,38 €", "Mes plats et 10 % de pourboire") + f'<div class="fd-sheet">{pourboire(10)}{moyens("apple")}{recap("4,22 €", "46,38 €")}{secu}</div>'
p2 = haut("46,38 €", "Mes plats et 10 % de pourboire") + f'''<div class="fd-sheet">{moyens("carte")}
  <div class="fd-field"><label for="cn">Numéro de carte</label><input class="fd-input fd-num" id="cn" inputmode="numeric" autocomplete="cc-number" placeholder="1234 5678 9012 3456"></div>
  <div class="line" style="flex-wrap:nowrap;gap:10px;align-items:flex-start"><div class="fd-field" style="flex:1"><label for="ce">Expiration</label><input class="fd-input fd-num" id="ce" inputmode="numeric" autocomplete="cc-exp" placeholder="MM / AA"></div>
    <div class="fd-field" style="flex:1"><label for="cc">Code de sécurité</label><input class="fd-input fd-num" id="cc" inputmode="numeric" autocomplete="cc-csc" placeholder="3 chiffres"></div></div>
  {secu}</div>'''
p3 = haut("46,38 €", "Paiement en cours") + f'''<div class="fd-sheet"><div class="fd-empty" style="padding-top:70px"><span class="fd-spinner" style="width:44px;height:44px;border-width:4px;margin-bottom:10px"></span>
  <b style="font-size:19px">Paiement en cours</b><p>Gardez cette page ouverte. Cela prend quelques secondes.</p></div></div>'''
p4 = haut("46,38 €", "Mes plats et 10 % de pourboire") + f'''<div class="fd-sheet">
  <div class="fd-banner fd-banner--alert">{ic("circle-x")}<div class="fd-banner-main"><b>Le paiement a été refusé.</b><span>Rien n'a été débité. Vous pouvez réessayer ou choisir un autre moyen de paiement.</span></div></div>
  {moyens("carte")}{recap("4,22 €", "46,38 €")}</div>'''

ETATS = [("Pourboire et moyen", p1, payer("Payer avec Apple Pay", "46,38 €"), False), ("Par carte", p2, payer("Payer par carte", "46,38 €"), False),
         ("En cours", p3, "", False), ("Refusé", p4, payer("Réessayer", "46,38 €"), False)]
LEG = ["Le client choisit un pourboire et son moyen de paiement. Le total suit.", "S'il choisit la carte, trois champs, pas plus.",
       "Pendant que la banque répond.", "Le paiement n'est pas passé. L'écran dit que rien n'a été débité et quoi faire."]
corps = '<div class="phones">' + "".join(phone(e[1], e[0], l, pied=e[2]) for e, l in zip(ETATS, LEG)) + '</div>'
notes = '''<div class="fd-card"><h2 class="fd-section-title">Les choix que j'ai faits</h2><ul>
  <li><b>Le pourboire est proposé, jamais imposé.</b> « Aucun » est une réponse comme les autres, à la même taille.</li>
  <li><b>Le pourboire choisi d'avance est un réglage du restaurateur</b> (décision du 14 nov. 2026). Ici, le restaurant a choisi 10 % ; il peut choisir « Aucun ».</li>
  <li><b>Le moyen le plus rapide est choisi d'avance</b> (Apple Pay sur un iPhone).</li>
  <li><b>Le bouton dit ce qu'il fait</b> : « Payer avec Apple Pay », « Payer par carte », avec le montant.</li>
  <li><b>Un refus dit d'abord que rien n'a été débité</b>, puis quoi faire.</li>
</ul></div>
<div class="fd-card"><h2 class="fd-section-title">À savoir</h2><ul>
  <li>Les champs de carte seront ceux du prestataire de paiement (Stripe ou Adyen) : Feedy ne voit jamais le numéro.</li>
  <li>Les moyens affichés dépendent du pays et du restaurant.</li>
  <li>Montants vérifiés : 42,16 + 10 % (4,22) = 46,38.</li>
</ul></div>'''
n = page("06-paiement.html", 6, "Le paiement", "Paiement à table", "le client du restaurant, sur son téléphone",
         "Après avoir choisi ce qu'il paie, le client ajoute ou non un pourboire, choisit son moyen de paiement et paie.", corps, notes)
d, f = artefact("06-paiement", "Paiement client Feedy", ETATS)
print("06", n, len(f))
