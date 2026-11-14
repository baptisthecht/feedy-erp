"""Écran 13 : la liste des plats, sur PC (app Carte)."""
from _outil import *
def ligne(photo, nom, desc, cat, prix, vente=True, epuise=False, alerte=""):
    img = f'<img class="fd-thumb" src="photos/{photo}.jpg" alt="">' if photo else f'<span class="fd-thumb" style="display:grid;place-items:center;color:var(--fd-ink-soft)">{ic("utensils")}</span>'
    etat = tag("Épuisé aujourd'hui", "warning", "triangle-alert") if epuise else (tag("En vente", "positive", "check") if vente else tag("Masqué"))
    al = f' {tag(alerte, "alert", "triangle-alert")}' if alerte else ""
    return (f'<tr><td style="width:40px">{img}</td><td><span class="is-strong">{nom}</span>{al}<br><span class="is-soft" style="font-size:var(--fd-caption)">{desc}</span></td><td class="is-soft">{cat}</td>'
            f'<td class="is-num is-strong">{prix}</td><td>{etat}</td><td class="is-num"><button class="fd-btn fd-btn--small" type="button" aria-label="Actions sur {nom}" style="box-shadow:none;padding:0 6px">{ic("ellipsis")}</button></td></tr>')
L = [ligne("burrata", "Burrata, tomates anciennes", "Pesto de roquette, huile d'olive de Nyons", "Entrées", "14,00 €"), ligne("oeuf", "Œuf parfait, crème de cèpes", "Noisettes torréfiées, croûtons", "Entrées", "12,50 €"),
     ligne("daurade", "Tartare de daurade au citron vert", "Avocat, coriandre, piment doux", "Entrées", "15,00 €"), ligne("tartare", "Tartare de bœuf, frites maison", "Bœuf charolais coupé au couteau", "Plats", "19,50 €"),
     ligne("risotto", "Risotto aux cèpes", "Riz carnaroli, parmesan affiné 24 mois", "Plats", "18,00 €", epuise=True), ligne("blanquette", "Blanquette de veau à l'ancienne", "Riz pilaf, carottes fanes", "Plats", "17,00 €"),
     ligne("curry", "Curry de légumes d'hiver", "Lait de coco, riz basmati", "Plats", "16,00 €"), ligne("", "Gnocchis à la sauge", "Beurre noisette, courge rôtie", "Plats", "16,50 €", alerte="Allergènes à remplir"),
     ligne("tarte", "Tarte fine aux champignons", "Pâte feuilletée, jeunes pousses", "Plats", "15,50 €", vente=False)]
entetes = '<thead><tr><th></th><th>Plat</th><th>Catégorie</th><th class="is-num">Prix sur place</th><th>État</th><th></th></tr></thead>'
onglets = lambda a: '<div class="fd-tabs" role="tablist" aria-label="Catégories">' + "".join(f'<button class="fd-tabs-item" role="tab" aria-selected="{"true" if x == a else "false"}" type="button">{x}</button>' for x in ["Tous les plats", "Entrées", "Plats", "Desserts", "Boissons", "Vins"]) + '</div>'
recherche = lambda v="": f'<label class="fd-sr" for="q">Chercher un plat</label><div class="line" style="gap:6px;min-height:32px;padding:0 10px;border-radius:var(--fd-r-row);background:var(--fd-card);color:var(--fd-ink-soft);width:240px">{ic("search")}<input id="q" type="search" value="{v}" placeholder="Chercher un plat" style="flex:1;min-width:0;border:0;background:none;outline:none;font:500 13px var(--fd-font);color:var(--fd-ink)"></div>'
boutons = f'<button class="fd-btn fd-btn--small" type="button">{ic("upload")}Importer</button><button class="fd-btn fd-btn--inline" type="button">{ic("plus")}Ajouter un plat</button>'
def ecran(sous, milieu, rech=""): return tete("Carte", sous, recherche(rech) + boutons) + f'<div style="margin-top:16px">{onglets("Tous les plats")}</div>' + milieu
pager = '<div class="fd-pager" style="margin-top:12px"><span class="fd-pager-info">1 à 9 sur 28 plats</span><button class="fd-pager-btn" type="button" aria-label="Page précédente" disabled>' + ic("chevron-left") + '</button><button class="fd-pager-btn" type="button" aria-current="page">1</button><button class="fd-pager-btn" type="button">2</button><button class="fd-pager-btn" type="button">3</button><button class="fd-pager-btn" type="button" aria-label="Page suivante">' + ic("chevron-right") + '</button></div>'
p1 = app("Carte", ecran("28 plats, 26 en vente", f'<table class="fd-table" style="margin-top:6px">{entetes}<tbody>{"".join(L)}</tbody></table>{pager}'))
p2 = app("Carte", ecran("28 plats, 26 en vente", f'<div class="fd-empty" style="padding-top:70px"><span class="fd-badge" data-pastel="5" aria-hidden="true">{ic("search")}</span><b style="font-size:17px">Aucun plat pour « sushi »</b><p>Vérifiez l\'orthographe, ou ajoutez ce plat à votre carte.</p><div class="line" style="margin-top:10px"><button class="fd-btn fd-btn--small" type="button">Effacer la recherche</button><button class="fd-btn fd-btn--inline" type="button">{ic("plus")}Ajouter « sushi »</button></div></div>', "sushi"))
p3 = app("Carte", tete("Carte", "Votre carte est vide") + f'''<div class="fd-empty" style="padding-top:60px;max-width:560px;margin:0 auto"><span class="fd-badge" data-pastel="2" aria-hidden="true" style="width:64px;height:64px">{ic("list")}</span><b style="font-size:20px">Commencez par votre carte</b>
  <p>Tout le reste en dépend : la carte de vos clients, la prise de commande, la cuisine. Le plus rapide est de l'importer.</p>
  <div class="line" style="margin-top:14px;justify-content:center"><button class="fd-btn fd-btn--inline" type="button">{ic("upload")}Importer ma carte</button><button class="fd-btn fd-btn--inline fd-btn--secondary" type="button">{ic("plus")}Ajouter un plat à la main</button></div>
  <p style="font-size:var(--fd-caption);margin-top:10px">Un PDF ou une photo de votre carte suffit.</p></div>''')
ETATS = [("La liste", p1), ("Aucun résultat", p2), ("Carte vide", p3)]
LEG = ["Tous les plats du restaurant. Un mot dit l'état de chacun.", "Une recherche sans résultat propose d'ajouter le plat.", "Au tout début : l'écran explique par où commencer."]
corps_page = '<div class="larges">' + "".join(large(e[1], e[0], l) for e, l in zip(ETATS, LEG)) + '</div>'
n = page("13-carte-liste.html", 13, "La liste des plats", "Carte", "le gérant, sur PC", "Tout ce que le restaurant vend, au même endroit. C'est d'ici que partent la carte des clients, la prise de commande et les bons de cuisine.", corps_page,
         notes_html(["<b>Un tableau, parce qu'on compare</b> : des prix, des catégories, des états. C'est le seul écran de la phase 1 qui en a un.", "<b>Cinq colonnes seulement.</b> Le reste est dans la fiche du plat.",
                     "<b>Ce qui manque est signalé sur la ligne</b> (« Allergènes à remplir »), pas dans un rapport à part.", "<b>Une carte vide dit quoi faire</b> : importer, plutôt que tout saisir."],
                    ["« Épuisé aujourd'hui » se remet à zéro au service suivant.", "Le tableau était resté une proposition dans le système : c'est ici qu'il sert. À valider avec cet écran."]))
d, f = artefact_large("13-carte-liste", "Carte gérant Feedy", ETATS)
print("13", n, len(f))
