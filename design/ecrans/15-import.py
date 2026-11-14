"""Écran 15 : l'import de la carte, sur PC (app Import)."""
from _outil import *
def etapes(n):
    e = lambda i, nom: f'<li class="fd-step {"is-done" if i < n else "is-now" if i == n else ""}"><span class="fd-step-dot" aria-hidden="true">{ic("check") if i < n else ""}</span><span class="fd-step-main">{nom}</span></li>'
    return f'<ol class="fd-steps fd-steps--row" style="margin-top:16px">{e(1, "Déposer votre carte")}{e(2, "Vérifier les plats")}{e(3, "Terminé")}</ol>'
def source(icone, p, nom, det): return rang(p, icone, nom, det, ic("chevron-right"))
p1 = app("Carte", tete("Importer votre carte", '<a href="#" style="color:inherit">Carte</a>, import') + etapes(1) + f'''<div class="cols" style="grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:32px">
  <div class="fd-drop"><span class="fd-badge" data-pastel="5" aria-hidden="true" style="width:56px;height:56px">{ic("upload")}</span><b style="font-size:17px">Déposez votre carte ici</b><p>Un PDF, une photo ou une capture d'écran. Plusieurs fichiers si la carte a plusieurs pages.</p>
    <button class="fd-btn fd-btn--inline" type="button" style="margin-top:6px">Choisir un fichier</button><p style="font-size:var(--fd-caption)">20 Mo au plus par fichier.</p></div>
  <div><h2 class="fd-section-title">Ou partez d'ailleurs</h2>{source("calculator", 3, "Depuis votre caisse", "Un fichier exporté de votre logiciel de caisse")}{source("file-text", 7, "Depuis un tableur", "Un fichier Excel ou CSV")}{source("globe", 4, "Depuis votre site", "L'adresse de la page de votre carte")}</div></div>''')
def ligne(nom, cat, prix, etat="", prixerr=False):
    e = tag("À vérifier", "warning", "triangle-alert") if etat else tag("Lu", "positive", "check")
    px = f'<input class="fd-input fd-num" value="{prix}" aria-label="Prix de {nom}" style="width:86px;text-align:right;min-height:26px"{" aria-invalid=\"true\"" if prixerr else ""}>'
    return f'<tr><td><input class="fd-tick" type="checkbox" checked aria-label="Importer {nom}" style="margin:0;width:18px;height:18px"></td><td class="is-strong">{nom}</td><td class="is-soft">{cat}</td><td class="is-num">{px}</td><td>{e}{f" <span class=\"is-soft\" style=\"font-size:var(--fd-caption)\">{etat}</span>" if etat else ""}</td></tr>'
p2 = app("Carte", tete("Importer votre carte", '<a href="#" style="color:inherit">Carte</a>, import', '<button class="fd-btn fd-btn--small" type="button">Recommencer</button><button class="fd-btn fd-btn--inline" type="button">Importer 28 plats</button>') + etapes(2) +
  f'''<div class="fd-banner fd-banner--warning" style="margin-top:16px">{ic("triangle-alert")}<div class="fd-banner-main"><b>28 plats lus dans carte-automne-2026.pdf, dont 3 à vérifier.</b><span>Rien n'est encore ajouté à votre carte. Corrigez ce qui doit l'être, puis importez.</span></div></div>
  <table class="fd-table" style="margin-top:8px"><thead><tr><th></th><th>Plat</th><th>Catégorie</th><th class="is-num">Prix sur place</th><th>Lecture</th></tr></thead><tbody>
  {ligne("Burrata, tomates anciennes", "Entrées", "14,00")}{ligne("Œuf parfait, crème de cèpes", "Entrées", "12,50")}{ligne("Tartare de daurade au citron vert", "Entrées", "15,00")}
  {ligne("Tartare de bœuf, frites maison", "Plats", "19,50")}{ligne("Risotto aux cépes", "Plats", "18,00", "Orthographe : « cèpes » ?")}{ligne("Blanquette de veau à l'ancienne", "Plats", "", "Prix illisible", True)}
  {ligne("Curry de légumes d'hiver", "Plats", "16,00")}{ligne("Menu du midi", "À classer", "22,00", "Est-ce un plat ou un menu ?")}</tbody></table>
  <p class="fd-caption" style="margin:10px 0 0">8 plats affichés sur 28.</p>''')
p3 = app("Carte", tete("Importer votre carte", '<a href="#" style="color:inherit">Carte</a>, import') + etapes(4) + f'''<div class="fd-empty" style="padding-top:50px;max-width:560px;margin:0 auto"><span class="fd-badge" data-pastel="1" aria-hidden="true" style="width:64px;height:64px">{ic("check")}</span>
  <b style="font-size:20px">28 plats sont dans votre carte</b><p>Ils ne sont pas encore en vente : vous pouvez les relire avant de les montrer à vos clients.</p>
  <div class="col" style="width:100%;text-align:left;margin-top:14px">{rang(3, "triangle-alert", "12 plats sans allergènes", "À remplir avant la mise en vente", ic("chevron-right"))}{rang(5, "utensils", "28 plats sans photo", "Facultatif, mais la carte est plus belle avec", ic("chevron-right"))}{rang(7, "languages", "Aucune traduction", "Facultatif", ic("chevron-right"))}</div>
  <div class="line" style="margin-top:14px;justify-content:center"><button class="fd-btn fd-btn--inline" type="button">Voir ma carte</button></div></div>''')
ETATS = [("Déposer", p1), ("Vérifier", p2), ("Terminé", p3)]
LEG = ["Le gérant dépose un PDF ou une photo de sa carte.", "Feedy montre ce qu'il a lu. Rien n'est ajouté avant la validation.", "L'import est fait. L'écran dit ce qu'il reste à compléter."]
corps_page = '<div class="larges">' + "".join(large(e[1], e[0], l) for e, l in zip(ETATS, LEG)) + '</div>'
n = page("15-import.html", 15, "L'import de la carte", "Import", "le gérant, sur PC", "Arriver dans Feedy sans tout ressaisir : le gérant dépose sa carte, vérifie ce qui a été lu, et l'importe.", corps_page,
         notes_html(["<b>Trois temps, toujours visibles en haut</b> : déposer, vérifier, terminé.", "<b>Rien n'est ajouté avant la validation.</b> Le gérant voit d'abord ce qui a été lu, et corrige.",
                     "<b>Ce qui est douteux est signalé avec sa raison</b> : un prix illisible, une orthographe, un menu pris pour un plat.", "<b>Les plats importés ne sont pas en vente tout de suite</b> : le gérant les relit, et les allergènes doivent être remplis."],
                    ["La lecture d'un PDF ou d'une photo reposera sur un modèle d'IA. Sa précision réelle reste à mesurer : la maquette suppose qu'il se trompe parfois.", "L'import des clients et de l'historique d'une ancienne caisse n'est pas dessiné ici."]))
d, f = artefact_large("15-import", "Import carte Feedy", ETATS)
print("15", n, len(f))
