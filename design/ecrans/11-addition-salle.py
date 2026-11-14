"""Écran 11 : l'addition côté salle, sur le téléphone du serveur (app Addition)."""
from _outil import *

def haut(montant="59,00 €", sous="reste à payer sur 88,50 €"):
    return f'''<div class="fd-screen-top"><div class="line" style="justify-content:space-between;flex-wrap:nowrap"><button class="fd-round" type="button" aria-label="Revenir à la commande" style="margin-left:-6px">{ic("chevron-left")}</button>
        <div class="line" style="flex-wrap:nowrap;gap:2px"><button class="fd-round" type="button" aria-label="Imprimer l'addition">{ic("printer")}</button><button class="fd-round" type="button" aria-label="Plus d'actions">{ic("ellipsis")}</button></div></div>
      <div class="fd-label" style="margin-top:8px">Addition, table 12</div><div class="fd-hero">{montant}</div><div class="fd-label">{sous}</div></div>'''
def ligne(q, nom, prix, note=""):
    return f'<div class="fd-row" style="min-height:46px"><b class="fd-num" style="width:20px">{q}</b><span class="fd-row-main"><span class="fd-row-title" style="white-space:normal">{nom}</span>{f"<span class=\"fd-row-sub\">{note}</span>" if note else ""}</span><span class="fd-row-end">{prix}</span></div>'
LIGNES = ligne(1, "Burrata, tomates anciennes", "14,00 €") + ligne(1, "Tartare de bœuf, frites maison", "21,50 €", "Frites et salade") + ligne(1, "Blanquette de veau", "17,00 €") + \
         ligne(1, "Curry de légumes d'hiver", "16,00 €") + ligne(1, "Eau pétillante 75 cl", "7,00 €") + ligne(2, "Côtes-du-rhône, le verre", "13,00 €")
def action(icone, p, nom, det):
    return f'<a class="fd-row" href="#"><span class="fd-badge" data-pastel="{p}" aria-hidden="true">{ic(icone)}</span><span class="fd-row-main"><span class="fd-row-title">{nom}</span><span class="fd-row-sub">{det}</span></span>{ic("chevron-right")}</a>'
paye = f'<div class="fd-banner fd-banner--positive">{ic("smartphone")}<div class="fd-banner-main"><b>29,50 € déjà payés par téléphone.</b><span>Une part sur trois, à 14 h 02.</span></div></div>'
def sommes(remise=""):
    r = f'<div class="fd-sum"><span>Remise de 10 %</span><span>{remise}</span></div>' if remise else ""
    tot, reste = ("79,65 €", "50,15 €") if remise else ("88,50 €", "59,00 €")
    return f'<div><div class="fd-sum"><span>Total des plats</span><span>88,50 €</span></div>{r}<div class="fd-sum"><span>Payé par téléphone</span><span>−29,50 €</span></div><div class="fd-sum fd-sum--total"><span>Reste à payer</span><b>{reste}</b></div></div>'
def pied(texte, prix):
    return f'<button class="fd-btn" type="button" style="box-shadow:var(--fd-shadow-float)">{texte}<span style="margin-left:auto" class="fd-num">{prix}</span></button>'
def pill(t, on=False): return f'<button class="fd-pill" type="button" aria-pressed="{"true" if on else "false"}">{t}</button>'

p1 = haut() + f'''<div class="fd-sheet">{paye}<div><h2 class="fd-section-title">Le détail</h2>{LIGNES}</div>{sommes()}
  <div><h2 class="fd-section-title">Actions</h2>{action("split", 5, "Diviser l'addition", "En parts égales, par personne ou par plat")}{action("percent", 3, "Remise ou offert", "Sur un plat ou sur toute l'addition")}{action("printer", 7, "Imprimer", "Sur l'imprimante de la salle")}</div></div>'''
def part(nom, det, etat):
    return f'<div class="fd-row"><span class="fd-row-main"><span class="fd-row-title">{nom}</span><span class="fd-row-sub">{det}</span></span>{etat}</div>'
p2 = haut() + f'''<div class="fd-sheet"><div><div class="fd-label" style="margin-bottom:8px">Comment diviser</div><div class="fd-pills" role="group" aria-label="Comment diviser">{pill("Parts égales", True)}{pill("Par personne")}{pill("Par plat")}</div></div>
  <div class="fd-setting" style="min-height:0"><span><b style="font-weight:600">Nombre de parts</b><br><span class="fd-caption">88,50 € divisés par 3</span></span>
    <div class="fd-stepper"><button type="button" aria-label="Une part de moins">{ic("minus")}</button><output>3</output><button type="button" aria-label="Une part de plus">{ic("plus")}</button></div></div>
  <div><h2 class="fd-section-title">Les parts</h2>{part("Part 1", "Payée par téléphone à 14 h 02", tag("Payée", "positive", "check"))}{part("Part 2", "29,50 €", '<button class="fd-btn fd-btn--small" type="button">Encaisser</button>')}{part("Part 3", "29,50 €", '<button class="fd-btn fd-btn--small" type="button">Encaisser</button>')}</div>
  {sommes()}</div>'''
p3 = haut() + f'<div class="fd-sheet">{paye}<div><h2 class="fd-section-title">Le détail</h2>{LIGNES}</div></div>' + f'''<div class="voile"><div class="fd-dialog-body"><h3 class="fd-dialog-title">Remise ou offert</h3>
  <div><div class="fd-label" style="margin-bottom:8px">Sur quoi</div><div class="fd-pills">{pill("Toute l'addition", True)}{pill("Un plat")}</div></div>
  <div><div class="fd-label" style="margin-bottom:8px">Combien</div><div class="fd-pills">{pill("5 %")}{pill("10 %", True)}{pill("20 %")}{pill("Offert")}{pill("Un montant")}</div></div>
  <div class="fd-field"><label for="rs">Raison</label><select class="fd-input" id="rs"><option>Geste commercial</option><option selected>Attente trop longue</option><option>Plat renvoyé</option><option>Habitué</option></select><small>Elle apparaît dans le suivi des remises du gérant.</small></div>
  <div class="fd-sum fd-sum--total"><span>Nouvelle addition</span><b>79,65 €</b></div>
  <div class="fd-dialog-actions"><button class="fd-btn" type="button">Appliquer la remise<span style="margin-left:auto" class="fd-num">−8,85 €</span></button><button class="fd-btn fd-btn--secondary" type="button">Annuler</button></div></div></div>'''
p4 = haut("0,00 €", "tout est payé") + f'''<div class="fd-sheet"><div class="fd-empty" style="padding:22px 10px 6px"><span class="fd-badge" data-pastel="1" aria-hidden="true">{ic("check")}</span><b style="font-size:19px">Table 12 réglée</b><p>88,50 € d'addition et 4,22 € de pourboire pour l'équipe, en trois paiements.</p></div>
  <div><h2 class="fd-section-title">Les paiements</h2>{part("Camille, par téléphone", "14 h 02, Apple Pay", '<span class="fd-row-end">29,50 €</span>')}{part("Par téléphone", "14 h 05, carte bancaire, pourboire 4,22 €", '<span class="fd-row-end">33,72 €</span>')}{part("À la caisse", "14 h 08, carte bancaire", '<span class="fd-row-end">29,50 €</span>')}</div></div>'''
ETATS = [("L'addition", p1, pied("Marquer payé à la caisse", "59,00 €"), False), ("Diviser", p2, "", False), ("Remise", p3, "", False), ("Réglée", p4, '<button class="fd-btn" type="button" style="box-shadow:var(--fd-shadow-float)">Libérer la table</button>', False)]
LEG = ["L'addition vue par le serveur. Une part a déjà été payée par téléphone.", "Diviser en parts, et suivre qui a payé.",
       "Une remise demande toujours une raison, qui remonte au gérant.", "Tout est payé. Le serveur libère la table."]
corps = '<div class="phones">' + "".join(phone(e[1], e[0], l, teinte="brique", pied=e[2]) for e, l in zip(ETATS, LEG)) + '</div>'
notes = '''<div class="fd-card"><h2 class="fd-section-title">Les choix que j'ai faits</h2><ul>
  <li><b>Le grand chiffre est ce qu'il reste à payer</b>, pas le total : c'est ce que le serveur doit encaisser.</li>
  <li><b>Les paiements faits par téléphone apparaissent tout de suite</b>, pour ne jamais faire payer deux fois.</li>
  <li><b>« Marquer payé à la caisse »</b> : en phase 1, Feedy s'ajoute à la caisse existante. L'encaissement se fait dessus, et le serveur le reporte ici. En phase 2, ce bouton deviendra « Encaisser ».</li>
  <li><b>Une remise demande une raison</b>, pour le suivi du gérant.</li>
</ul></div>
<div class="fd-card"><h2 class="fd-section-title">À savoir</h2><ul>
  <li>Montants vérifiés : 88,50 − 29,50 = 59,00 ; remise de 10 % = 8,85, soit 79,65, puis 50,15 à payer ; 29,50 + 33,72 + 29,50 = 92,72, dont 4,22 de pourboire, soit 88,50.</li>
  <li>La version tablette reste à faire.</li>
</ul></div>'''
n = page("11-addition-salle.html", 11, "L'addition côté salle", "Addition", "le serveur, sur son téléphone",
         "Le serveur prépare l'addition d'une table : il voit ce qui est déjà payé, la divise, applique une remise, puis libère la table.", corps, notes)
d, f = artefact("11-addition-salle", "Addition salle Feedy", ETATS, teinte="brique")
print("11", n, len(f))
