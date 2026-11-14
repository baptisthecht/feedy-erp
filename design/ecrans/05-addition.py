"""Écran 5 : l'addition et son partage (app Paiement à table), sur le téléphone du client."""
from _outil import *
refaire_sprite()

av = lambda lettre, p, nom: f'<span class="fd-avatar" data-pastel="{p}" title="{nom}" aria-label="{nom}" style="width:32px;height:32px;font-size:13px">{lettre}</span>'
VOUS, CAM, HUGO = av("V", 2, "Vous"), av("C", 5, "Camille"), av("H", 7, "Hugo")
TOUS = '<span class="fd-avatar" title="Toute la table" aria-label="Toute la table" style="width:32px;height:32px;background:var(--fd-neutral);color:var(--fd-ink)">' + ic("users") + '</span>'

def haut(mode, montant="88,50 €", sous="Table 12. 3 personnes, 6 articles."):
    modes = "".join(f'<button class="fd-pill fd-pill--tint" type="button" aria-pressed="{"true" if m == mode else "false"}">{m}</button>' for m in ["Tout", "Mes plats", "Parts égales", "Un montant"])
    return f'''<div class="fd-screen-top">
      <div class="line" style="justify-content:space-between;flex-wrap:nowrap"><button class="fd-round" type="button" aria-label="Revenir à la commande" style="margin-left:-6px">{ic("chevron-left")}</button><span class="fd-label">L'addition</span></div>
      <div class="fd-hero" style="margin-top:10px">{montant}</div><div class="fd-label">{sous}</div>
      <div class="fd-pills" style="margin:14px -20px 0;padding:0 20px;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;gap:6px" role="group" aria-label="Que voulez-vous payer ?">{modes}</div></div>'''

def ligne(qui, nom, opt, prix):
    return f'<div class="fd-cart-line">{qui}<div class="fd-cart-main"><div class="fd-cart-name">{nom}</div>{f"<div class=\"fd-cart-opt\">{opt}</div>" if opt else ""}</div><div class="fd-cart-side"><span class="fd-cart-price">{prix}</span></div></div>'
def coche(nom, detail, prix, on):
    return f'<label class="fd-option" style="align-items:flex-start;padding:10px 0"><input class="fd-tick" type="checkbox"{" checked" if on else ""} style="margin:1px 0 0"><span class="fd-option-name"><span class="fd-cart-name" style="display:block">{nom}</span>{f"<span class=\"fd-cart-opt\">{detail}</span>" if detail else ""}</span><span class="fd-cart-price">{prix}</span></label>'
def payer(libelle, prix):
    return f'<button class="fd-btn" type="button" style="box-shadow:var(--fd-shadow-float)">{libelle}<span style="margin-left:auto;font-variant-numeric:tabular-nums">{prix}</span></button>'
compris = '<p class="fd-caption" style="margin:0">Service et TVA compris.</p>'

# 1. Toute l'addition
p1 = haut("Tout") + f'''<div class="fd-sheet">
  <div><h2 class="fd-section-title">Le détail</h2>
    {ligne(VOUS, "Burrata, tomates anciennes", "", "14,00 €")}{ligne(VOUS, "Tartare de bœuf, frites maison", "Frites et salade", "21,50 €")}
    {ligne(CAM, "Blanquette de veau à l'ancienne", "", "17,00 €")}{ligne(HUGO, "Curry de légumes d'hiver", "", "16,00 €")}
    {ligne(TOUS, "Eau pétillante 75 cl", "Pour la table", "7,00 €")}{ligne(TOUS, "2 verres de côtes-du-rhône", "Pour la table", "13,00 €")}</div>
  <div><div class="fd-sum fd-sum--total"><span>Total</span><b>88,50 €</b></div>{compris}</div></div>'''

# 2. Mes plats
p2 = haut("Mes plats") + f'''<div class="fd-sheet">
  <div><div class="fd-section-header"><h2>Ce que vous payez</h2><span class="fd-caption">4 sur 6</span></div>
    {coche("Burrata, tomates anciennes", "", "14,00 €", True)}{coche("Tartare de bœuf, frites maison", "Frites et salade", "21,50 €", True)}
    {coche("Eau pétillante 75 cl", "Partagée à 3 : votre part", "2,33 €", True)}{coche("2 verres de côtes-du-rhône", "Partagés à 3 : votre part", "4,33 €", True)}
    {coche("Blanquette de veau à l'ancienne", "Commandée par Camille", "17,00 €", False)}{coche("Curry de légumes d'hiver", "Commandé par Hugo", "16,00 €", False)}</div>
  <div><div class="fd-sum"><span>Vous payez</span><span>42,16 €</span></div><div class="fd-sum"><span>Il restera pour la table</span><span>46,34 €</span></div></div></div>'''

# 3. Parts égales, quelqu'un a déjà payé
def part(qui, nom, etat):
    return f'<div class="fd-cart-line" style="align-items:center">{qui}<div class="fd-cart-main"><div class="fd-cart-name">{nom}</div></div><div class="fd-cart-side">{etat}</div></div>'
p3 = haut("Parts égales") + f'''<div class="fd-sheet">
  <div class="fd-setting" style="min-height:0"><span><b style="font-weight:600">En combien de parts ?</b><br><span class="fd-caption">88,50 € divisés par 3</span></span>
    <div class="fd-stepper"><button type="button" aria-label="Une part de moins">{ic("minus")}</button><output>3</output><button type="button" aria-label="Une part de plus">{ic("plus")}</button></div></div>
  <div class="fd-card" style="text-align:center"><div class="fd-caption">Chaque part</div><div class="fd-hero" style="font-size:36px">29,50 €</div></div>
  <div><h2 class="fd-section-title">Où en est la table</h2>
    {part(CAM, "Camille", tag("A payé 29,50 €", "positive", "check"))}{part(VOUS, "Vous", '<span class="fd-cart-price">29,50 €</span>')}{part(HUGO, "Hugo", tag("Pas encore payé"))}</div>
  <div><div class="fd-sum"><span>Déjà payé</span><span>29,50 €</span></div><div class="fd-sum"><span>Reste pour la table</span><span>59,00 €</span></div></div></div>'''

# 4. Un montant libre
touches = "".join(f'<button type="button">{t}</button>' for t in "123456789") + '<button type="button" aria-label="Virgule">,</button><button type="button">0</button>' + f'<button type="button" aria-label="Effacer">{ic("delete")}</button>'
p4 = haut("Un montant") + f'''<div class="fd-sheet">
  <div style="text-align:center;padding-top:6px"><div class="fd-caption">Vous payez</div><div class="fd-hero">40,00 €</div><div class="fd-caption" style="margin-top:4px">Il restera 48,50 € pour la table.</div></div>
  <div class="fd-pills" style="justify-content:center"><button class="fd-pill" type="button">20 €</button><button class="fd-pill" type="button" aria-pressed="true">40 €</button><button class="fd-pill" type="button">Le reste : 88,50 €</button></div>
  <div class="fd-keypad" role="group" aria-label="Pavé numérique">{touches}</div></div>'''

ETATS = [("Tout", p1, payer("Payer toute l'addition", "88,50 €"), False), ("Mes plats", p2, payer("Payer mes plats", "42,16 €"), False),
         ("Parts égales", p3, payer("Payer ma part", "29,50 €"), False), ("Un montant", p4, payer("Payer ce montant", "40,00 €"), False)]
LEG = ["L'addition complète, avec qui a commandé quoi. Les quatre pilules du haut choisissent comment payer.",
       "Le client coche ce qu'il paie. Ses plats sont cochés d'avance, et les boissons de la table sont partagées.",
       "L'addition divisée par le nombre de personnes. On voit qui a déjà payé sa part.",
       "Le client tape le montant qu'il veut payer, sur le pavé de Moni. L'écran dit ce qu'il restera."]
corps = '<div class="phones">' + "".join(phone(e[1], e[0], l, pied=e[2]) for e, l in zip(ETATS, LEG)) + '</div>'

notes = '''
<div class="fd-card"><h2 class="fd-section-title">Les choix que j'ai faits</h2><ul>
  <li><b>Quatre façons de payer</b>, en pilules sous le total : tout, mes plats, parts égales, un montant. On change d'avis sans revenir en arrière.</li>
  <li><b>« Mes plats » coche d'avance ce que le client a commandé</b>, et partage en trois ce qui a été pris pour la table.</li>
  <li><b>On voit toujours ce qu'il restera pour la table</b>, pour que le dernier ne découvre pas un reste à payer.</li>
  <li><b>On voit qui a déjà payé</b>, sans montrer le moyen de paiement des autres.</li>
  <li><b>Le pourboire et le moyen de paiement viennent à l'écran suivant.</b> Ici, on décide seulement combien.</li>
</ul></div>
<div class="fd-card"><h2 class="fd-section-title">Ce que je te demande</h2><ul>
  <li>L'écran te convient, ou il y a des choses à changer ?</li>
  <li>Quatre façons de payer : il en manque une, ou il y en a une de trop ?</li>
  <li>Les boissons « pour la table » partagées d'office : bonne idée, ou chacun coche ce qu'il veut ?</li>
</ul><p style="margin:10px 0 0;color:var(--fd-ink-soft)">Montants vérifiés : 14,00 + 21,50 + 17,00 + 16,00 + 7,00 + 13,00 = 88,50 ; un tiers = 29,50 ; mes plats = 14,00 + 21,50 + 2,33 + 4,33 = 42,16.</p></div>'''

n = page("05-addition.html", 5, "L'addition et son partage", "Paiement à table", "le client du restaurant, sur son téléphone",
         "Ce que voit le client quand il demande l'addition. Il la lit, puis choisit ce qu'il paie : tout, ses plats, sa part ou un montant. Les quatre façons de payer.",
         corps, notes)
d, f = artefact("05-addition", "Addition client Feedy", ETATS)
print(n, "octets ;", len(f), "fichiers")
