"""Écran 11, version tablette : l'addition côté salle (app Addition)."""
from _outil import *
def ligne(q, nom, prix, note=""):
    return f'<div class="fd-row" style="min-height:46px"><b class="fd-num" style="width:20px">{q}</b><span class="fd-row-main"><span class="fd-row-title">{nom}</span>{f"<span class=\"fd-row-sub\">{note}</span>" if note else ""}</span><span class="fd-row-end">{prix}</span></div>'
LIGNES = ligne(1, "Burrata, tomates anciennes", "14,00 €") + ligne(1, "Tartare de bœuf, frites maison", "21,50 €", "Frites et salade") + ligne(1, "Blanquette de veau à l'ancienne", "17,00 €") + \
         ligne(1, "Curry de légumes d'hiver", "16,00 €") + ligne(1, "Eau pétillante 75 cl", "7,00 €") + ligne(2, "Côtes-du-rhône, le verre", "13,00 €")
def haut(montant, sous):
    return f'''<div class="fd-screen-top" style="padding:18px 24px 22px"><div class="line" style="justify-content:space-between;flex-wrap:nowrap">
      <div class="line" style="flex-wrap:nowrap;gap:12px"><button class="fd-round" type="button" aria-label="Revenir à la commande">{ic("chevron-left")}</button><div><div class="fd-label">Addition, table 12</div><div class="fd-hero" style="font-size:36px">{montant}</div><div class="fd-label">{sous}</div></div></div>
      <div class="line" style="flex-wrap:nowrap"><button class="fd-round" type="button" aria-label="Imprimer l'addition">{ic("printer")}</button><button class="fd-round" type="button" aria-label="Plus d'actions">{ic("ellipsis")}</button></div></div></div>'''
def ecran(tete_, gauche, droite): return f'<div class="fd-app" style="flex-direction:column">{tete_}<div class="fd-sheet" style="flex:1;display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:24px;padding:22px 24px;align-items:start"><div class="col">{gauche}</div><div class="col" style="gap:14px">{droite}</div></div></div>'
paye = f'<div class="fd-banner fd-banner--positive">{ic("smartphone")}<div class="fd-banner-main"><b>29,50 € déjà payés par téléphone.</b><span>Une part sur trois, à 14 h 02.</span></div></div>'
sommes = '<div><div class="fd-sum"><span>Total des plats</span><span>88,50 €</span></div><div class="fd-sum"><span>Payé par téléphone</span><span>−29,50 €</span></div><div class="fd-sum fd-sum--total"><span>Reste à payer</span><b>59,00 €</b></div></div>'
def action(icone, p, nom, det): return rang(p, icone, nom, det, ic("chevron-right"))
p1 = ecran(haut("59,00 €", "reste à payer sur 88,50 €"), f'<h2 class="fd-section-title">Le détail</h2><div>{LIGNES}</div>',
           paye + sommes + '<button class="fd-btn" type="button">Marquer payé à la caisse<span style="margin-left:auto" class="fd-num">59,00 €</span></button>' +
           f'<div>{action("split", 5, "Diviser l\'addition", "Parts égales, par personne, par plat")}{action("percent", 3, "Remise ou offert", "Sur un plat ou sur tout")}</div>')
def part(nom, det, etat): return f'<div class="fd-row"><span class="fd-row-main"><span class="fd-row-title">{nom}</span><span class="fd-row-sub">{det}</span></span>{etat}</div>'
p2 = ecran(haut("59,00 €", "reste à payer sur 88,50 €"), f'<div class="line" style="justify-content:space-between"><h2 class="fd-section-title">Diviser l\'addition</h2><div class="fd-pills" role="group" aria-label="Comment diviser">{pilule("Parts égales", True)}{pilule("Par personne")}{pilule("Par plat")}</div></div>'
           f'<div class="fd-setting"><span><b style="font-weight:600">Nombre de parts</b><br><span class="fd-caption">88,50 € divisés par 3, soit 29,50 € la part</span></span><div class="fd-stepper"><button type="button" aria-label="Une part de moins">{ic("minus")}</button><output>3</output><button type="button" aria-label="Une part de plus">{ic("plus")}</button></div></div>'
           f'<div>{part("Part 1", "Payée par téléphone à 14 h 02", tag("Payée", "positive", "check"))}{part("Part 2", "29,50 €", "<button class=\"fd-btn fd-btn--small\" type=\"button\">Marquer payée</button>")}{part("Part 3", "29,50 €", "<button class=\"fd-btn fd-btn--small\" type=\"button\">Marquer payée</button>")}</div>',
           sommes + '<button class="fd-btn fd-btn--secondary" type="button">Revenir à l\'addition</button>')
p3 = ecran(haut("0,00 €", "tout est payé"), f'<div class="fd-empty" style="padding:30px 10px 10px"><span class="fd-badge" data-pastel="1" aria-hidden="true">{ic("check")}</span><b style="font-size:20px">Table 12 réglée</b><p>88,50 € d\'addition et 4,22 € de pourboire pour l\'équipe, en trois paiements.</p></div>',
           f'<h2 class="fd-section-title">Les paiements</h2><div>{part("Camille, par téléphone", "14 h 02, Apple Pay", "<span class=\"fd-row-end\">29,50 €</span>")}{part("Par téléphone", "14 h 05, carte, pourboire 4,22 €", "<span class=\"fd-row-end\">33,72 €</span>")}{part("À la caisse", "14 h 08, carte bancaire", "<span class=\"fd-row-end\">29,50 €</span>")}</div><button class="fd-btn" type="button">Libérer la table</button>')
ETATS = [("L'addition", p1), ("Diviser", p2), ("Réglée", p3)]
LEG = ["Le détail à gauche, ce qu'il reste à payer et les actions à droite.", "La division en parts, avec ce qui est déjà payé.", "Tout est payé : le serveur libère la table."]
corps_page = '<div class="larges">' + "".join(large(e[1], e[0], l, forme="tab") for e, l in zip(ETATS, LEG)) + '</div>'
n = page("11-addition-tablette.html", 11, "L'addition côté salle, sur tablette", "Addition", "le serveur, sur tablette", "La version tablette de l'addition : le détail d'un côté, la somme et les actions de l'autre.", corps_page,
         notes_html(["<b>Deux colonnes</b> : ce qu'on lit à gauche, ce qu'on fait à droite.", "<b>Le grand chiffre est ce qu'il reste à payer</b>, comme sur le téléphone.", "<b>« Marquer payé à la caisse »</b>, puisqu'en phase 1 Feedy s'ajoute à la caisse existante."],
                    ["La version téléphone est déjà validée.", "La remise s'ouvre dans une fenêtre, comme sur le téléphone. Elle n'est pas redessinée ici."]))
d, f = artefact_large("11-addition-tablette", "Addition tablette Feedy", ETATS, forme="tab")
print("11tab", n, len(f))
