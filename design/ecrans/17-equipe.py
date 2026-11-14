"""Écran 17 : l'équipe et ses droits, sur PC (app Utilisateurs et droits)."""
from _outil import *
def pers(l, p, nom, mail, role, code, vu, attente=False):
    e = tag("Invitation envoyée", "warning", "clock") if attente else f'<span class="is-soft">{vu}</span>'
    return (f'<tr><td style="width:34px"><span class="fd-avatar" data-pastel="{p}">{l}</span></td><td><span class="is-strong">{nom}</span><br><span class="is-soft" style="font-size:var(--fd-caption)">{mail}</span></td><td>{tag(role)}</td>'
            f'<td>{tag("Défini", "positive", "check") if code else "<span class=\"is-soft\">Pas encore</span>"}</td><td>{e}</td><td class="is-num"><button class="fd-btn fd-btn--small" type="button" aria-label="Actions sur {nom}" style="box-shadow:none;padding:0 6px">{ic("ellipsis")}</button></td></tr>')
TAB = f'''<table class="fd-table" style="margin-top:6px"><thead><tr><th></th><th>Personne</th><th>Rôle</th><th>Code personnel</th><th>Dernière connexion</th><th></th></tr></thead><tbody>
  {pers("I", 2, "Inès Laurent", "ines@comptoir-des-halles.be", "Gérante", True, "Aujourd'hui, 11 h 42")}{pers("K", 5, "Karim Benali", "karim.b@exemple.be", "Serveur", True, "Aujourd'hui, 11 h 50")}{pers("L", 7, "Louise Peeters", "louise.p@exemple.be", "Serveuse", True, "Aujourd'hui, 11 h 55")}
  {pers("M", 4, "Marc Dubois", "marc.d@exemple.be", "Cuisine", True, "Hier, 22 h 10")}{pers("S", 8, "Sofia Costa", "sofia.c@exemple.be", "Responsable de salle", False, "", True)}{pers("P", 3, "Paul Janssens", "paul@cabinet-janssens.be", "Comptable", False, "Le 2 novembre")}</tbody></table>'''
inviter = f'<button class="fd-btn fd-btn--inline" type="button">{ic("plus")}Inviter quelqu\'un</button>'
p1 = reglages("Équipe et droits", "Équipe et droits", f'<div class="line" style="justify-content:space-between;margin-top:14px"><span class="fd-caption">6 personnes, 5 rôles</span><a href="#" style="color:var(--fd-ink);font-weight:600">Voir les rôles</a></div>{TAB}', inviter)
p2 = reglages("Équipe et droits", "Équipe et droits", f'<div class="line" style="justify-content:space-between;margin-top:14px"><span class="fd-caption">6 personnes, 5 rôles</span></div>{TAB}', inviter) + f'''<div class="voile-c"><div class="fd-dialog-body"><h3 class="fd-dialog-title">Inviter quelqu'un</h3>
  <p>La personne reçoit un e-mail pour créer son mot de passe et son code personnel.</p>{champ("in", "Prénom et nom", "Sofia Costa")}{champ("ie", "Adresse e-mail", "sofia.c@exemple.be", 'type="email"')}{choix("ir", "Rôle", ["Gérant", "Responsable de salle", "Serveur", "Cuisine", "Comptable"], "Responsable de salle")}
  <div class="fd-dialog-actions"><button class="fd-btn fd-btn--secondary" type="button">Annuler</button><button class="fd-btn" type="button">Envoyer l'invitation</button></div></div></div>'''
def droit(nom, det, on): return f'<label class="fd-setting" style="min-height:40px"><span><b style="font-weight:600">{nom}</b><br><span class="fd-caption">{det}</span></span><input class="fd-switch" type="checkbox" role="switch"{" checked" if on else ""}></label>'
roles = "".join(f'<a class="fd-row{" is-selected" if r == "Serveur" else ""}" href="#"><span class="fd-row-main"><span class="fd-row-title">{r}</span><span class="fd-row-sub">{n}</span></span>{ic("chevron-right")}</a>' for r, n in [("Gérant", "1 personne, tous les droits"), ("Responsable de salle", "1 personne"), ("Serveur", "2 personnes"), ("Cuisine", "1 personne"), ("Comptable", "1 personne, lecture seule")])
p3 = reglages("Équipe et droits", "Équipe et droits", f'''<div class="cols" style="grid-template-columns:260px minmax(0,1fr);gap:36px"><div><h2 class="fd-section-title">Les rôles</h2>{roles}</div>
  <div class="col" style="gap:14px"><div><h2 class="fd-section-title">Ce qu'un serveur peut faire</h2><p style="margin:4px 0 0;color:var(--fd-ink-soft)">Ces droits valent pour Karim et Louise.</p></div>
  <div><div class="fd-day" style="padding-top:0"><span>En salle</span></div>{droit("Prendre et envoyer des commandes", "Sur ses tables et celles des autres", True)}{droit("Annuler un plat déjà envoyé", "Sinon, il faut un responsable", False)}{droit("Accorder une remise ou offrir un plat", "Avec une raison, visible par le gérant", False)}
  <div class="fd-day"><span>Ce qu'il voit</span></div>{droit("L'encaissé du jour", "Le grand chiffre en haut de l'écran de service", False)}{droit("Les tables des autres serveurs", "Sinon, seulement les siennes", True)}
  <div class="fd-day"><span>Gestion</span></div>{droit("Marquer un plat épuisé", "Pendant le service", True)}{droit("Modifier la carte et les prix", "", False)}</div></div></div>''', '<button class="fd-btn fd-btn--inline" type="button">Enregistrer</button>')
ETATS = [("L'équipe", p1), ("Inviter", p2), ("Les droits d'un rôle", p3)]
LEG = ["Qui a accès au restaurant, avec quel rôle.", "Inviter une personne : un nom, un e-mail, un rôle.", "Ce que chaque rôle peut faire, en phrases simples."]
corps_page = '<div class="larges">' + "".join(large(e[1], e[0], l) for e, l in zip(ETATS, LEG)) + '</div>'
n = page("17-equipe.html", 17, "L'équipe et ses droits", "Utilisateurs et droits", "le gérant, sur PC", "Le gérant invite son équipe et décide de ce que chacun peut faire.", corps_page,
         notes_html(["<b>Les droits se règlent par rôle, pas personne par personne</b> : c'est plus simple, et on ne s'y perd pas.", "<b>Chaque droit est une phrase</b>, avec ce qui se passe quand il est coupé.",
                     "<b>Les droits relevés en dessinant sont là</b> : voir l'encaissé, accorder une remise.", "<b>Le comptable a un rôle à lui</b>, en lecture seule."],
                    ["Les rôles proposés d'office : gérant, responsable de salle, serveur, cuisine, comptable. Créer un rôle sur mesure n'est pas dessiné.", "Les noms et adresses sont inventés pour la maquette."]))
d, f = artefact_large("17-equipe", "Équipe et droits Feedy", ETATS)
print("17", n, len(f))
