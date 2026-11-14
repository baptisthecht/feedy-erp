"""Écran 4 : commande envoyée et suivi (app Commande à table), sur le téléphone du client."""
from _outil import *

def haut(titre, sous):
    return f'''<div class="fd-screen-top">
      <div class="line" style="justify-content:space-between;flex-wrap:nowrap"><button class="fd-round" type="button" aria-label="Revenir à la carte" style="margin-left:-6px">{ic("chevron-left")}</button><span class="fd-label">Table 12</span></div>
      <h1 class="fd-screen-title" style="margin-top:10px">{titre}</h1><div class="fd-label">{sous}</div></div>'''

def arc(p, n, legende, cls=""):
    return f'''<div class="fd-arc fd-arc--lg{cls}" style="--p:{p};align-self:center"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22.5" pathLength="360"/><circle cx="24" cy="24" r="22.5" pathLength="360"/></svg>
      <span style="text-align:center"><span class="fd-hero" style="display:block;font-size:34px">{n}</span><span class="fd-caption">{legende}</span></span></div>'''

def etape(etat, nom, detail="", heure=""):
    rond = ic("check") if etat == "is-done" else ""
    return f'<li class="fd-step {etat}"><span class="fd-step-dot" aria-hidden="true">{rond}</span><span class="fd-step-main">{nom}{f"<small>{detail}</small>" if detail else ""}</span><span class="fd-step-time">{heure}</span></li>'

def plat(q, nom, etat, sorte, icone):
    return f'<div class="fd-cart-line"><span class="fd-cart-name" style="width:18px">{q}</span><div class="fd-cart-main"><div class="fd-cart-name">{nom}</div></div><div class="fd-cart-side">{tag(etat, sorte, icone)}</div></div>'

def action(icone, p, nom, detail):
    return f'<a class="fd-row" href="#"><span class="fd-badge" data-pastel="{p}" aria-hidden="true">{ic(icone)}</span><span class="fd-row-main"><span class="fd-row-title">{nom}</span><span class="fd-row-sub">{detail}</span></span>{ic("chevron-right")}</a>'
ACTIONS = '<div><h2 class="fd-section-title">Et maintenant</h2>' + action("plus", 1, "Commander autre chose", "Un verre, un dessert, un café") + action("bell", 3, "Appeler le serveur", "Il vient à votre table") + action("receipt", 5, "Demander l'addition", "Payer et partager depuis votre téléphone") + '</div>'

# 1. La commande vient de partir
p1 = haut("C'est parti", "Votre commande est en cuisine.") + f'''<div class="fd-sheet">
  <div class="fd-banner fd-banner--positive">{ic("circle-check")}<div class="fd-banner-main"><b>4 plats envoyés à 13 h 04.</b><span>Temps estimé : environ 15 min.</span></div></div>
  <ol class="fd-steps">{etape("is-done", "Commande reçue", "", "13 h 04")}{etape("is-now", "En préparation", "La cuisine s'en occupe")}{etape("", "Prête")}{etape("", "Servie à votre table")}</ol>
  {ACTIONS}</div>'''

# 2. Le suivi, plat par plat
p2 = haut("Votre commande", "2 plats sur 6 sont à votre table.") + f'''<div class="fd-sheet">
  {arc(".34", "2 sur 6", "servis")}
  <div><h2 class="fd-section-title">Plat par plat</h2>
    {plat(1, "Eau pétillante 75 cl", "Servi", "positive", "check")}{plat(2, "Côtes-du-rhône, le verre", "Servi", "positive", "check")}
    {plat(1, "Burrata, tomates anciennes", "Prêt, il arrive", "positive", "bell")}{plat(1, "Tartare de bœuf, frites maison", "En préparation", "", "clock")}
    {plat(1, "Blanquette de veau à l'ancienne", "En préparation", "", "clock")}{plat(1, "Curry de légumes d'hiver", "En préparation", "", "clock")}</div>
  {ACTIONS}</div>'''

# 3. C'est plus long que prévu
p3 = haut("Votre commande", "C'est un peu plus long que prévu.") + f'''<div class="fd-sheet">
  <div class="fd-banner fd-banner--warning">{ic("clock")}<div class="fd-banner-main"><b>Vos plats prennent du retard.</b><span>Ils étaient prévus pour 13 h 19. La cuisine est prévenue.</span></div></div>
  <ol class="fd-steps">{etape("is-done", "Commande reçue", "", "13 h 04")}{etape("is-now is-late", "En préparation", "Depuis 22 min")}{etape("", "Prête")}{etape("", "Servie à votre table")}</ol>
  {ACTIONS}</div>
  <div class="phone-foot etat-toast" style="display:flex;justify-content:center"><span class="fd-toast" role="status">{ic("circle-check")}Votre serveur est prévenu.</span></div>'''

# 4. Tout est servi
p4 = haut("Bon appétit", "Tout est à votre table.") + f'''<div class="fd-sheet">
  {arc("1", "6 sur 6", "servis")}
  <ol class="fd-steps">{etape("is-done", "Commande reçue", "", "13 h 04")}{etape("is-done", "En préparation", "", "13 h 05")}{etape("is-done", "Prête", "", "13 h 17")}{etape("is-done", "Servie à votre table", "", "13 h 19")}</ol>
  <div><h2 class="fd-section-title">Et maintenant</h2>{action("plus", 1, "Commander autre chose", "Un verre, un dessert, un café")}{action("bell", 3, "Appeler le serveur", "Il vient à votre table")}</div></div>'''
addition = '<button class="fd-btn" type="button" style="box-shadow:var(--fd-shadow-float)">Demander l\'addition<span style="margin-left:auto;font-variant-numeric:tabular-nums">88,50 €</span></button>'

ETATS = [("Envoyée", p1, "", False), ("Suivi", p2, "", False), ("En retard", p3, "", False), ("Tout est servi", p4, addition, False)]
LEG = ["Juste après l'envoi. L'écran confirme, donne un temps estimé et propose la suite.",
       "Quand le client revient voir. Un arc dit combien de plats sont arrivés, puis le détail plat par plat.",
       "La préparation dépasse le temps prévu. L'écran le dit sans attendre. Ici, le client vient d'appeler le serveur.",
       "Tous les plats sont servis. L'addition devient l'action principale."]
corps = '<div class="phones">' + "".join(phone(e[1], e[0], l, pied=e[2]) for e, l in zip(ETATS, LEG)) + '</div>'

notes = '''
<div class="fd-card"><h2 class="fd-section-title">Les choix que j'ai faits</h2><ul>
  <li><b>Quatre étapes, toujours les mêmes</b> : reçue, en préparation, prête, servie. L'étape en cours a un point qui bat doucement.</li>
  <li><b>Le retard est annoncé</b>, avec l'heure prévue. Mieux vaut le dire que laisser le client se demander si la commande est partie.</li>
  <li><b>L'arc de Moni sert ici</b> à dire combien de plats sont arrivés.</li>
  <li><b>Trois actions toujours proposées</b> : commander autre chose, appeler le serveur, demander l'addition. Une fois tout servi, l'addition devient le bouton principal.</li>
  <li><b>Le temps estimé et le suivi plat par plat sont des réglages du restaurant.</b> Chaque restaurant choisit s'il les affiche (décision du 14 nov. 2026). Sans eux, il reste les quatre étapes.</li>
</ul></div>
<div class="fd-card"><h2 class="fd-section-title">Ce que je te demande</h2><ul>
  <li>L'écran te convient, ou il y a des choses à changer ?</li>
</ul></div>'''

n = page("04-suivi.html", 4, "Commande envoyée et suivi", "Commande à table", "le client du restaurant, sur son téléphone",
         "Ce que voit le client après avoir envoyé sa commande, et chaque fois qu'il revient voir où elle en est. Quatre moments du même écran.",
         corps, notes)
d, f = artefact("04-suivi", "Suivi commande Feedy", ETATS)
print(n, "octets ;", len(f), "fichiers")
