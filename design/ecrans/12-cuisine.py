"""Écran 12 : les bons en cuisine, sur l'écran de cuisine (app Écran cuisine)."""
from _outil import *

def bon(titre, temps, meta, lignes, etat="", bouton="Tout est prêt"):
    li = ""
    for q, nom, note, sorte in lignes:
        n = f'<small class="is-allergy">{ic("triangle-alert")}{note}</small>' if sorte == "allergie" else (f"<small>{note}</small>" if note else "")
        li += f'<li{" class=\"is-done\"" if sorte == "fait" else ""}><b>{q}</b><span>{nom}{n}</span></li>'
    ico = ic("triangle-alert") if etat == "is-late" else ic("clock")
    return (f'<article class="fd-bon {etat}"><div class="fd-bon-head"><b>{titre}</b><span class="fd-bon-time">{ico}{temps}</span></div><div class="fd-bon-meta">{meta}</div>'
            f'<ul class="fd-bon-lines">{li}</ul><div class="fd-bon-foot"><button class="fd-btn" type="button">{bouton}</button></div></article>')
def barre(poste="Tous", bons="5 bons", attente="11 min"):
    postes = "".join(pilule(p, p == poste, True) for p in ["Tous", "Chaud", "Froid", "Bar", "Pâtisserie"])
    return f'''<div style="background:var(--fd-tint);color:var(--fd-tint-ink);padding:14px 22px;display:flex;align-items:center;gap:20px;flex-wrap:wrap">
      <div class="fd-screen-title" style="font-size:24px">Cuisine</div><div class="fd-pills" role="group" aria-label="Poste">{postes}</div>
      <div class="line" style="margin-left:auto;gap:26px">{kpi("En cours", bons)}{kpi("Attente moyenne", attente)}<span class="fd-hero" style="font-size:30px">13:04</span></div></div>'''
B = [bon("Table 7", "26 min", "2 couverts, Inès. Objectif : 20 min.", [("2", "Tartare de bœuf, frites", "1 sans câpres", "")], "is-late"),
     bon("Table 5", "17 min", "6 couverts, Karim", [("2", "Entrecôte 300 g", "1 saignante, 1 à point", ""), ("1", "Poisson du jour", "", "fait"), ("2", "Burger maison", "", ""), ("1", "Salade César", "Sans anchois", "")], "is-slow"),
     bon("Table 12", "2 min", "3 couverts, Inès", [("2", "Tartare de bœuf, frites", "1 sans câpres", ""), ("1", "Suprême de volaille", "Allergie : fruits à coque", "allergie")]),
     bon("N° 1042, à emporter", "7 min", "Retrait à 13 h 20", [("1", "Burger maison", "", ""), ("1", "Salade César", "", "fait"), ("1", "Pâtes du jour", "", "")]),
     bon("Table 16", "4 min", "5 couverts, Louise", [("3", "Pâtes du jour", "", ""), ("2", "Poisson du jour", "", "")])]
grille = lambda bons: f'<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;padding:16px 22px;align-items:start">{"".join(bons)}</div>'
p1 = barre() + grille(B)
detail = f'''<div class="voile-c"><div class="fd-dialog-body" style="width:520px"><div class="line" style="justify-content:space-between"><h3 class="fd-dialog-title">Table 5</h3>{tag("17 min, objectif 20", "warning", "clock")}</div>
  <p>6 couverts, Karim. Touchez un plat pour le faire avancer.</p>
  <div>{"".join(f'<div class="fd-setting"><span><b style="font-weight:600">{q} {nom}</b>{f"<br><span class=\"fd-caption\">{note}</span>" if note else ""}</span><div class="fd-pills">{pilule("À faire", e == 0)}{pilule("En cours", e == 1)}{pilule("Prêt", e == 2)}</div></div>' for q, nom, note, e in [("2", "Entrecôte 300 g", "1 saignante, 1 à point", 1), ("1", "Poisson du jour", "", 2), ("2", "Burger maison", "", 1), ("1", "Salade César", "Sans anchois", 0)])}</div>
  <div class="fd-dialog-actions"><button class="fd-btn fd-btn--secondary" type="button">Fermer</button><button class="fd-btn" type="button">Tout est prêt, prévenir la salle</button></div></div></div>'''
p2 = barre() + grille(B) + detail
p3 = barre("Tous", "0 bon", "9 min") + f'''<div class="fd-empty" style="padding-top:120px"><span class="fd-badge" data-pastel="1" aria-hidden="true" style="width:72px;height:72px">{ic("check")}</span><b style="font-size:24px">Rien à préparer</b>
  <p style="font-size:17px">41 couverts sont sortis ce midi. Les prochains bons s'afficheront ici, avec un signal sonore.</p></div>'''
ETATS = [("Les bons", p1), ("Un bon ouvert", p2), ("Rien à préparer", p3)]
LEG = ["Les bons, du plus ancien au plus récent. Le temps passe à l'orange puis au rouge, toujours avec le chiffre.", "En touchant un bon, on fait avancer chaque plat.", "Entre deux coups de feu."]
corps_page = '<div class="larges">' + "".join(large(e[1], e[0], l, forme="kds", theme="dark") for e, l in zip(ETATS, LEG)) + '</div>'
n = page("12-cuisine.html", 12, "Les bons en cuisine", "Écran cuisine", "la cuisine, sur un grand écran tactile",
         "Les bons de commande à l'écran, à la place du papier. L'écran se lit à deux ou trois mètres et se touche avec des mains occupées.", corps_page,
         notes_html(["<b>L'écran est en sombre</b> : il reste allumé tout le service, près des feux. C'est le thème « Nuit » de Moni, avec l'ambre pour l'action.",
                     "<b>Gros texte, gros boutons</b> : densité « confort », pour être lu de loin et touché sans viser.", "<b>Une allergie est écrite en toutes lettres, en rouge, avec une icône</b>, sur la ligne du plat.",
                     "<b>Un plat prêt est barré</b>, pas retiré : on voit ce qu'il reste à sortir.", "<b>Sur place, à emporter et livraison au même endroit</b>, dans l'ordre d'arrivée."],
                    ["L'objectif de temps (20 min ici) sera un réglage du restaurant.", "Les postes (chaud, froid, bar, pâtisserie) se règlent dans la carte : chaque plat a le sien.", "Les bons sont des blocs, à dessein : chacun est un objet à part, comme un ticket."]))
d, f = artefact_large("12-cuisine", "Écran cuisine Feedy", ETATS, forme="kds", theme="dark")
print("12", n, len(f))
