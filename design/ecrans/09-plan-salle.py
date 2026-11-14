"""Écran 9 : le plan de salle, sur PC et tablette (app Plan de salle)."""
from _outil import *

# (numéro, couverts, état, mot, x %, y %, largeur %, hauteur %, forme)
TABLES = [("1", 4, "busy", "Desserts", 4, 8, 13, 22, ""), ("2", 4, "", "Libre", 21, 8, 13, 22, ""), ("3", 4, "ready", "Prêt", 38, 8, 13, 22, ""), ("4", 6, "", "Réservée 13 h 30", 55, 8, 22, 22, ""),
          ("5", 6, "busy", "En cuisine", 81, 8, 15, 36, ""), ("6", 2, "", "Libre", 4, 40, 10, 20, " fd-spot--round"), ("7", 2, "late", "En retard", 18, 40, 10, 20, " fd-spot--round"),
          ("8", 2, "", "Libre", 32, 40, 10, 20, " fd-spot--round"), ("9", 2, "busy", "Entrées", 46, 40, 10, 20, " fd-spot--round"), ("10", 2, "busy", "Apéritif", 60, 40, 10, 20, " fd-spot--round"),
          ("12", 3, "busy", "À envoyer", 4, 70, 15, 22, ""), ("13", 2, "busy", "Plats servis", 23, 70, 13, 22, ""), ("14", 4, "", "Libre", 40, 70, 13, 22, ""), ("15", 2, "bill", "Addition", 57, 70, 13, 22, ""), ("16", 5, "busy", "En cuisine", 74, 70, 22, 22, "")]
ICO = {"late": "triangle-alert", "ready": "check", "bill": "receipt"}
def plan(choisie="", edition=False, h=430):
    spots = ""
    for n, c, e, mot, x, y, w, hh, forme in TABLES:
        etat = "" if edition else (f" is-{e}" if e else "")
        ico = ic(ICO[e]) if (e in ICO and not edition) else ""
        txt = f"{c} places" if edition else mot
        spots += (f'<button class="fd-spot{forme}{etat}{" is-edit" if edition else ""}" type="button" aria-pressed="{"true" if n == choisie else "false"}" '
                  f'style="left:{x}%;top:{y}%;width:{w}%;height:{hh}%" aria-label="Table {n}, {c} places, {mot}"><b>{n}</b><span class="line" style="gap:3px;justify-content:center;flex-wrap:nowrap">{ico}{txt}</span></button>')
    return f'<div class="fd-plan" style="height:{h}px">{spots}</div>'
zones = lambda z: '<div class="fd-pills" role="group" aria-label="Zone">' + pilule("Salle", z == "Salle") + pilule("Terrasse", z == "Terrasse") + pilule("Étage", z == "Étage") + '</div>'
legende = f'<div class="line" style="gap:14px;margin-top:10px;font-size:var(--fd-caption);color:var(--fd-ink-soft)"><span>15 tables, 52 places</span>{tag("Occupée", "tint")}{tag("En retard", "alert", "triangle-alert")}{tag("Prêt à servir", "positive", "check")}{tag("Addition demandée", "warning", "receipt")}{tag("Libre")}</div>'
def action(icone, p, nom, det): return rang(p, icone, nom, det, ic("chevron-right"))
def panneau(titre, sous, interieur): return f'<div class="fd-card col" style="gap:12px;padding:16px 18px"><div><h2 class="fd-section-title">{titre}</h2><div class="fd-caption">{sous}</div></div>{interieur}</div>'
occ = panneau("Table 12", "3 couverts, Inès, depuis 46 min", f'<div><div class="fd-sum"><span>5 articles</span><span>84,50 €</span></div><div class="fd-sum"><span>État</span><span>Plats à envoyer</span></div></div>'
              f'<button class="fd-btn" type="button">Ouvrir la commande</button><button class="fd-btn fd-btn--secondary" type="button">Voir l\'addition</button><div>{action("users", 5, "Changer de table", "Déplacer ou regrouper")}{action("user", 7, "Changer de serveur", "Aujourd\'hui : Inès")}</div>')
libre = panneau("Table 4", "6 places, libre", f'<div class="fd-banner fd-banner--warning">{ic("calendar")}<div class="fd-banner-main"><b>Réservée à 13 h 30.</b><span>Vandenberghe, 5 couverts. Elle doit être libre dans 26 min.</span></div></div>'
                f'<div class="fd-setting" style="min-height:0"><span><b style="font-weight:600">Combien de couverts ?</b></span><div class="fd-stepper"><button type="button" aria-label="Un couvert de moins">{ic("minus")}</button><output>5</output><button type="button" aria-label="Un couvert de plus">{ic("plus")}</button></div></div>'
                '<button class="fd-btn" type="button">Installer la réservation</button><button class="fd-btn fd-btn--secondary" type="button">Installer d\'autres clients</button>')
edit = panneau("Modifier le plan", "Faites glisser les tables pour les placer.", '<div class="fd-field"><label for="tn">Numéro de la table</label><input class="fd-input" id="tn" value="14"></div>'
               f'<div class="fd-field"><label for="tp">Nombre de places</label><input class="fd-input fd-num" id="tp" inputmode="numeric" value="4"></div><div><div class="fd-label" style="margin-bottom:6px">Forme</div><div class="fd-pills">{pilule("Carrée", True)}{pilule("Ronde")}{pilule("Longue")}</div></div>'
               f'<button class="fd-btn fd-btn--small" type="button" style="align-self:flex-start">{ic("plus")}Ajouter une table</button><button class="fd-btn" type="button">Enregistrer le plan</button><button class="fd-btn fd-btn--secondary" type="button">Annuler</button>')
def ecran(choisie, cote, droite, edition=False, h=430):
    return tete("Plan de salle", "Service du midi, 13 h 04", droite) + f'<div class="cols" style="grid-template-columns:minmax(0,1fr) 290px;gap:24px"><div><div class="line" style="justify-content:space-between;margin-bottom:10px">{zones("Salle")}<span class="fd-caption">9 tables occupées sur 15</span></div>{plan(choisie, edition, h)}{legende if not edition else ""}</div>{cote}</div>'
btn_modif = f'<button class="fd-btn fd-btn--small" type="button">{ic("pencil")}Modifier le plan</button>'
p1 = app("Plan de salle", ecran("12", occ, btn_modif))
p2 = app("Plan de salle", ecran("4", libre, btn_modif))
p3 = app("Plan de salle", ecran("14", edit, "", edition=True))
ETATS = [("Table occupée", p1), ("Table libre", p2), ("Modifier le plan", p3)]
LEG = ["Le plan pendant le service. La table 12 est choisie, son résumé est à droite.", "Une table libre mais bientôt réservée : l'écran prévient avant d'y installer quelqu'un.", "Le gérant redessine sa salle : les états disparaissent, les tables se déplacent."]
corps_page = '<div class="larges">' + "".join(large(e[1], e[0], l) for e, l in zip(ETATS, LEG)) + '</div>'
n = page("09-plan-salle.html", 9, "Le plan de salle", "Plan de salle", "le gérant et l'équipe de salle, sur PC et tablette",
         "La salle vue de dessus. Chaque table dit son état en un mot, et on agit sur une table en la touchant.", corps_page,
         notes_html(["<b>Chaque table dit son état en un mot</b>, avec une icône quand elle demande quelque chose. La couleur ne fait qu'aider.", "<b>Trois formes seulement</b> : carrée, ronde, longue. Assez pour reconnaître sa salle, sans devenir un logiciel de dessin.",
                     "<b>Une table réservée prévient</b> avant qu'on y installe d'autres clients.", "<b>Modifier le plan est un mode à part</b>, pour qu'un geste en plein service ne déplace pas une table."],
                    ["Sur tablette, le même écran : le panneau de droite passe sous le plan.", "Regrouper deux tables se fera depuis « Changer de table ». Ce n'est pas dessiné ici.", "Les réservations viennent de l'app Réservations, en phase 2."]))
d, f = artefact_large("09-plan-salle", "Plan de salle Feedy", ETATS)
print("09", n, len(f))
