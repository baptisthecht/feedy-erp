"""Écran 7 : le reçu (app Paiement à table), sur le téléphone du client."""
from _outil import *

def haut(titre, sous):
    return f'''<div class="fd-screen-top"><div class="line" style="justify-content:space-between;flex-wrap:nowrap"><span class="fd-avatar" style="width:44px;height:44px;font-size:16px;background:var(--fd-tint-ink);color:var(--fd-tint)">CH</span><span class="fd-label">Table 12</span></div>
      <h1 class="fd-screen-title" style="margin-top:10px">{titre}</h1><div class="fd-label">{sous}</div></div>'''
detail = '<div><div class="fd-sum"><span>Mes plats</span><span>42,16 €</span></div><div class="fd-sum"><span>Pourboire</span><span>4,22 €</span></div><div class="fd-sum fd-sum--total"><span>Payé par Apple Pay</span><b>46,38 €</b></div><p class="fd-caption" style="margin:4px 0 0">Vendredi 13 novembre 2026 à 14 h 02. Reçu n° 2026-004812.</p></div>'
def action(icone, p, nom, det):
    return f'<a class="fd-row" href="#"><span class="fd-badge" data-pastel="{p}" aria-hidden="true">{ic(icone)}</span><span class="fd-row-main"><span class="fd-row-title">{nom}</span><span class="fd-row-sub">{det}</span></span>{ic("chevron-right")}</a>'
suite = '<div><h2 class="fd-section-title">Garder une trace</h2>' + action("mail", 5, "Recevoir le reçu par e-mail", "Vous le retrouverez dans votre boîte") + action("file-text", 3, "Demander une note de frais", "Une facture avec la TVA, pour votre entreprise") + '</div>'
powered = '<a class="fd-powered" href="#">Propulsé par <img src="logo-feedy.svg" alt="feedy"></a>'

p1 = haut("Merci", "Votre paiement est passé.") + f'''<div class="fd-sheet">
  <div class="fd-banner fd-banner--positive">{ic("circle-check")}<div class="fd-banner-main"><b>46,38 € payés.</b><span>Il reste 46,34 € à régler pour la table.</span></div></div>{detail}{suite}</div>'''
p2 = haut("Merci", "Votre paiement est passé.") + f'''<div class="fd-sheet">{detail}
  <div class="fd-field"><label for="em">Votre adresse e-mail</label><input class="fd-input" id="em" type="email" autocomplete="email" value="camille.durand@exemple.fr"><small>Elle sert seulement à vous envoyer ce reçu.</small></div>
  <button class="fd-btn" type="button">Envoyer le reçu</button></div>
  <div class="phone-foot" style="display:flex;justify-content:center"><span class="fd-toast" role="status">{ic("mail-check")}Le reçu est parti.</span></div>'''
p3 = haut("Note de frais", "Une facture au nom de votre entreprise.") + f'''<div class="fd-sheet">
  <div class="fd-field"><label for="so">Nom de l'entreprise</label><input class="fd-input" id="so" autocomplete="organization" value="Atelier Durand SRL"></div>
  <div class="fd-field"><label for="tv">Numéro de TVA</label><input class="fd-input fd-num" id="tv" value="BE 0412 345 67" aria-invalid="true" aria-describedby="tve"><span class="fd-error" id="tve">{ic("triangle-alert")}Il manque un chiffre : un numéro belge en compte 10.</span></div>
  <div class="fd-field"><label for="ad">Adresse</label><input class="fd-input" id="ad" autocomplete="street-address" value="Rue du Marché 14, 1000 Bruxelles"></div>
  <div class="fd-field"><label for="ml">E-mail où l'envoyer</label><input class="fd-input" id="ml" type="email" value="compta@atelier-durand.be"></div></div>'''
p4 = haut("À bientôt", "Toute la table a payé.") + f'''<div class="fd-sheet">
  <div class="fd-empty" style="padding:26px 10px 10px"><span class="fd-badge" data-pastel="1" aria-hidden="true">{ic("check")}</span><b style="font-size:19px">L'addition est réglée</b><p>88,50 € payés en trois fois. Vous pouvez partir quand vous voulez.</p></div>
  {suite}{powered}</div>'''
ETATS = [("Payé", p1, "", False), ("Reçu envoyé", p2, "", False), ("Note de frais", p3, '<button class="fd-btn" type="button" style="box-shadow:var(--fd-shadow-float)">Recevoir la facture</button>', False), ("Table réglée", p4, "", False)]
LEG = ["Juste après le paiement. L'écran confirme et dit ce qu'il reste pour la table.", "Le client a demandé son reçu par e-mail.",
       "Pour un client professionnel. Une erreur de saisie est montrée sous le champ.", "Quand tout le monde a payé. La mention Feedy n'apparaît qu'ici, en bas."]
corps = '<div class="phones">' + "".join(phone(e[1], e[0], l, pied=e[2]) for e, l in zip(ETATS, LEG)) + '</div>'
notes = '''<div class="fd-card"><h2 class="fd-section-title">Les choix que j'ai faits</h2><ul>
  <li><b>Le reçu n'oblige à rien.</b> Pas de compte à créer, pas d'e-mail demandé avant de payer.</li>
  <li><b>L'e-mail ne sert qu'au reçu</b>, et l'écran le dit. S'en servir pour autre chose demandera un accord à part.</li>
  <li><b>La note de frais est à un geste</b>, pour le client professionnel.</li>
  <li><b>« Propulsé par feedy » n'apparaît qu'à la fin</b>, quand la table est réglée.</li>
</ul></div>
<div class="fd-card"><h2 class="fd-section-title">À savoir</h2><ul>
  <li>La demande d'avis (une note après le repas) viendra avec l'app Avis, en phase 2.</li>
  <li>Le format du numéro de TVA dépendra du pays.</li>
</ul></div>'''
n = page("07-recu.html", 7, "Le reçu", "Paiement à table", "le client du restaurant, sur son téléphone",
         "Ce que voit le client une fois qu'il a payé : la confirmation, son reçu, et de quoi garder une trace.", corps, notes)
d, f = artefact("07-recu", "Reçu client Feedy", ETATS)
print("07", n, len(f))
