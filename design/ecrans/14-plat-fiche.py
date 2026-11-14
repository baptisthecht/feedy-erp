"""Écran 14 : la fiche d'un plat à modifier, sur PC (app Carte)."""
from _outil import *
def champ(i, lab, val="", extra="", cls="", err="", aide=""):
    e = f'<span class="fd-error" id="{i}e">{ic("triangle-alert")}{err}</span>' if err else ""
    a = f'<small>{aide}</small>' if aide else ""
    return f'<div class="fd-field{cls}"><label for="{i}">{lab}</label><input class="fd-input" id="{i}" value="{val}" {extra}{" aria-invalid=\"true\" aria-describedby=\"" + i + "e\"" if err else ""}>{e}{a}</div>'
def case(nom, on=False): return f'<label class="fd-choice" style="display:inline-flex;align-items:center;gap:6px;min-height:28px;margin-right:14px"><input class="fd-tick" type="checkbox"{" checked" if on else ""} style="margin:0;width:18px;height:18px"><span>{nom}</span></label>'
def groupe(nom, detail, choix): return f'<div class="fd-row" style="min-height:44px"><span class="fd-row-main"><span class="fd-row-title">{nom} {tag(detail)}</span><span class="fd-row-sub">{choix}</span></span><button class="fd-btn fd-btn--small" type="button">Modifier</button></div>'
def ingredients(rupture=""):
    noms = ["Bœuf charolais", "Câpres", "Cornichons", "Échalote", "Œuf", "Moutarde", "Pommes de terre"]
    puces = "".join(tag(x + " : en rupture", "alert", "triangle-alert") if x == rupture else tag(x) for x in noms)
    return f'''<div><div class="fd-section-header"><h2>Ingrédients</h2><button class="fd-btn fd-btn--small" type="button">{ic("plus")}Ajouter un ingrédient</button></div>
        <div class="line" style="gap:6px">{puces}</div><p class="fd-caption" style="margin:6px 0 0">Quand un ingrédient est en rupture, tous les plats qui en contiennent deviennent indisponibles, puis reviennent tout seuls.</p></div>'''
def formulaire(prix="19,50", err="", rupture="", allerg=None):
    allerg = allerg or tag("Œufs") + tag("Moutarde") + tag("Sulfites")
    return f'''<div class="col" style="gap:18px">
      <div class="fd-form">{champ("n", "Nom du plat", "Tartare de bœuf, frites maison", cls=" is-wide")}
        <div class="fd-field is-wide"><label for="d">Description</label><textarea class="fd-input" id="d" style="min-height:58px">Bœuf charolais coupé au couteau, câpres, cornichons, échalote, jaune d'œuf. Servi avec nos frites maison.</textarea></div>
        <div class="fd-field"><label for="c">Catégorie</label><select class="fd-input" id="c"><option>Entrées</option><option selected>Plats</option><option>Desserts</option></select></div>
        <div class="fd-field"><label for="po">Poste en cuisine</label><select class="fd-input" id="po"><option>Chaud</option><option selected>Froid</option><option>Bar</option><option>Pâtisserie</option></select></div></div>
      <div><h2 class="fd-section-title" style="margin-bottom:8px">Prix</h2><div class="fd-form" style="grid-template-columns:repeat(3,minmax(0,1fr))">{champ("p1", "Sur place", prix, 'inputmode="decimal"', err=err)}{champ("p2", "À emporter", "18,50", 'inputmode="decimal"')}{champ("p3", "En livraison", "21,00", 'inputmode="decimal"')}</div>
        <p class="fd-caption" style="margin:6px 0 0">Prix toutes taxes comprises. La TVA est calculée d'après le pays : 12 % sur place, 6 % à emporter.</p></div>
      <div><div class="fd-section-header"><h2>Choix proposés au client</h2><button class="fd-btn fd-btn--small" type="button">{ic("plus")}Ajouter un groupe</button></div>
        {groupe("Accompagnement", "Un choix, obligatoire", "Frites maison, salade verte, frites et salade (+ 2,00 €)")}{groupe("Préparation", "Un choix, obligatoire", "Préparé par le chef, à préparer vous-même")}{groupe("Suppléments", "Facultatif", "Œuf de caille (+ 1,50 €), copeaux de parmesan (+ 1,00 €)")}</div>
      {ingredients(rupture)}
      <div><h2 class="fd-section-title" style="margin-bottom:6px">Allergènes</h2><div class="line" style="gap:6px">{allerg}</div><p class="fd-caption" style="margin:6px 0 0">Calculés d'après les ingrédients : œuf, moutarde, cornichons. Pour les changer, modifiez l'ingrédient.</p></div>
    </div>'''
cote = f'''<div class="col" style="gap:16px"><div><div class="fd-label" style="margin-bottom:6px">Photo</div><img src="photos/tartare-large.jpg" alt="Tartare de bœuf, frites maison" style="display:block;width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:var(--fd-r-card)">
    <div class="line" style="margin-top:8px"><button class="fd-btn fd-btn--small" type="button">Changer la photo</button><button class="fd-btn fd-btn--small" type="button">Retirer</button></div></div>
  <div class="fd-card col" style="gap:4px"><label class="fd-setting" style="min-height:36px"><span><b style="font-weight:600">En vente</b></span><input class="fd-switch" type="checkbox" role="switch" checked></label>
    <label class="fd-setting" style="min-height:36px"><span><b style="font-weight:600">Épuisé aujourd'hui</b><br><span class="fd-caption">3 restants d'après la cuisine</span></span><input class="fd-switch" type="checkbox" role="switch"></label></div>
  <div><div class="fd-label" style="margin-bottom:6px">Traductions</div><div class="line">{tag("Français", "positive", "check")}{tag("English", "positive", "check")}{tag("Nederlands : à faire", "warning", "triangle-alert")}</div></div></div>'''
def ecran(form, droite="", avant=""):
    actions = '<button class="fd-btn fd-btn--small" type="button">Annuler</button><button class="fd-btn fd-btn--inline" type="button">Enregistrer</button>'
    return tete("Tartare de bœuf, frites maison", '<a href="#" style="color:inherit">Carte</a>, plats', actions) + avant + f'<div class="cols" style="grid-template-columns:minmax(0,1fr) 300px;gap:32px">{form}{cote}</div>'
p1 = app("Carte", ecran(formulaire()))
p2 = app("Carte", ecran(formulaire("", "Indiquez le prix sur place, par exemple 19,50."), avant=f'<div class="fd-banner fd-banner--alert" style="margin-top:16px">{ic("circle-x")}<div class="fd-banner-main"><b>Le plat n\'est pas enregistré.</b><span>Il manque le prix sur place. Le reste de votre saisie est gardé.</span></div></div>'))
p3 = app("Carte", ecran(formulaire())) + f'<div class="toast-c"><span class="fd-toast" role="status">{ic("circle-check")}Le plat est enregistré. Il est à jour sur la carte de vos clients.</span></div>'
p4 = app("Carte", ecran(formulaire(rupture="Bœuf charolais"), avant=f'<div class="fd-banner fd-banner--alert" style="margin-top:16px">{ic("triangle-alert")}<div class="fd-banner-main"><b>Ce plat est indisponible : le bœuf charolais est en rupture.</b><span>Deux plats sont concernés : ce tartare et l\'entrecôte 300 g. Toute l\'équipe a été prévenue. Ils reviendront dès que l\'ingrédient sera de retour.</span></div><button class="fd-btn fd-btn--small" type="button">Réactiver avec un message</button></div>'))
p5 = p4 + f'''<div class="voile-c"><div class="fd-dialog-body"><h3 class="fd-dialog-title">Réactiver le tartare</h3><p>Le bœuf charolais est en rupture. Dites à vos clients ce qui change : le message s'affiche sur la carte jusqu'au retour de l'ingrédient.</p>
  <div class="fd-field"><label for="rm">Remplacé par</label><select class="fd-input" id="rm"><option>Aucun ingrédient</option><option selected>Bœuf limousin</option><option>Veau</option></select><small>Les allergènes du plat sont recalculés avec cet ingrédient.</small></div>
  <div class="fd-field"><label for="rt">Message pour vos clients</label><textarea class="fd-input" id="rt" style="min-height:58px">Le bœuf charolais est remplacé par du bœuf limousin aujourd'hui.</textarea></div>
  <div class="fd-dialog-actions"><button class="fd-btn fd-btn--secondary" type="button">Annuler</button><button class="fd-btn" type="button">Réactiver le plat</button></div></div></div>'''
ETATS = [("La fiche", p1), ("Il manque le prix", p2), ("Enregistré", p3), ("Ingrédient en rupture", p4), ("Réactiver avec un message", p5)]
LEG = ["Tout ce qui décrit un plat, sur une seule page.", "Un champ obligatoire est vide : le message dit lequel et garde le reste.", "Après l'enregistrement, un message confirme et dit où le changement se voit.", "Un ingrédient manque : le plat est désactivé, et l'écran dit pourquoi et quels autres plats sont touchés.", "Le gérant réactive le plat en écrivant un message pour ses clients, et en choisissant l'ingrédient de remplacement."]
corps_page = '<div class="larges">' + "".join(large(e[1], e[0], l) for e, l in zip(ETATS, LEG)) + '</div>'
n = page("14-plat-fiche.html", 14, "La fiche d'un plat à modifier", "Carte", "le gérant, sur PC", "Le gérant crée ou modifie un plat : son nom, ses prix, les choix proposés au client, ses allergènes, sa photo.", corps_page,
         notes_html(["<b>Les allergènes viennent des ingrédients</b> (demande de Baptist) : on ne les coche plus plat par plat.", "<b>Un plat désactivé par une rupture se réactive avec un message</b> affiché sur la carte ; choisir l'ingrédient de remplacement recalcule les allergènes.", "<b>Chaque plat est lié à ses ingrédients</b> (demande de Baptist) : une rupture de pain à burger rend tous les burgers indisponibles d'un coup.", "<b>Une seule page, pas d'onglets</b> : on voit tout le plat d'un coup, et on enregistre une fois.", "<b>Trois prix</b>, un par façon de vendre : sur place, à emporter, en livraison.",
                     "<b>La TVA n'est pas à saisir</b> : elle vient du pays de l'établissement.", "<b>Les choix du client se lisent en une ligne</b> chacun, et se modifient dans une fenêtre.", "<b>« Épuisé aujourd'hui » est un interrupteur</b>, à part de « En vente » : l'un est pour le service, l'autre pour la carte."],
                    ["Les taux de TVA affichés sont ceux de la Belgique, à titre d'exemple. Ils seront à faire valider par un comptable.", "La fenêtre de modification d'un groupe de choix n'est pas dessinée.", "En phase 1, la rupture d'un ingrédient se déclare à la main. Avec les stocks (phase 2), elle se déclenche toute seule quand le stock tombe à zéro, et les quantités par plat s'ajoutent."]))
d, f = artefact_large("14-plat-fiche", "Fiche plat gérant Feedy", ETATS)
print("14", n, len(f))
