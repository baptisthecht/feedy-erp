"""Outils communs aux pages de maquettes d'écrans. Chaque écran a son script NN-nom.py qui écrit NN-nom.html."""
import os, re, glob
ICI = os.path.dirname(os.path.abspath(__file__))
def sprite():
    s = open(os.path.join(ICI, "..", "icons", "lucide-sprite.svg")).read()
    return s.split("\n", 1)[1]
def refaire_sprite():
    syms = []
    for f in sorted(glob.glob(os.path.join(ICI, "..", "icons", "lucide", "*.svg"))):
        n = os.path.basename(f)[:-4]
        inner = re.sub(r"\s+", " ", re.search(r"<svg[^>]*>(.*)</svg>", open(f).read(), re.S).group(1).strip())
        syms.append(f'  <symbol id="i-{n}" viewBox="0 0 24 24">{inner}</symbol>')
    out = '<svg width="0" height="0" style="position:absolute" aria-hidden="true">\n' + "\n".join(syms) + "\n</svg>"
    open(os.path.join(ICI, "..", "icons", "lucide-sprite.svg"), "w").write("<!-- Icônes Lucide v0.460.0, licence ISC (voir lucide/LICENSE) -->\n" + out + "\n")
ic = lambda n: f'<svg class="fd-icon" aria-hidden="true"><use href="#i-{n}"/></svg>'
def tag(texte, sorte="", icone=""):
    return f'<span class="fd-tag{" fd-tag--" + sorte if sorte else ""}">{ic(icone) if icone else ""}{texte}</span>'
def phone(contenu, titre, legende, teinte="sapin", pied="", pied_ligne=False):
    return (f'<figure class="shot"><div class="phone-w"><div class="phone" data-tint="{teinte}" data-density="comfort">{contenu}'
            f'{f"<div class=\"phone-foot{' is-row' if pied_ligne else ''}\">{pied}</div>" if pied else ""}</div></div><figcaption><b>{titre}</b>{legende}</figcaption></figure>')
def page(fichier, numero, titre, app, pour, intro, corps, notes):
    html = f"""<!doctype html>
<html lang="fr" data-theme="light" data-tint="brique" data-density="dense">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Feedy, écran {numero} : {titre}</title>
<link rel="icon" href="../logo/feedy-favicon.svg">
<link rel="stylesheet" href="../system/tokens.css">
<link rel="stylesheet" href="../system/composants.css">
<link rel="stylesheet" href="ecrans.css">
</head>
<body>
{sprite()}
<div class="fd-screen">
  <header class="fd-screen-top"><div class="in">
    <div class="head"><img src="../logo/feedy-logo-encre.svg" alt="feedy" id="hl">
      <div class="fd-pills" role="group" aria-label="Thème"><button class="fd-pill fd-pill--tint" type="button" data-theme-set="light" aria-pressed="true">Clair</button><button class="fd-pill fd-pill--tint" type="button" data-theme-set="dark" aria-pressed="false">Sombre</button></div></div>
    <div class="crumbs">Écran {numero} sur 20, phase 1. App : {app}. Pour : {pour}.</div>
    <h1 class="fd-screen-title" style="margin-top:4px">{titre}</h1>
    <p style="max-width:76ch;margin:8px 0 0">{intro}</p>
  </div></header>
  <main class="fd-sheet"><div class="in">
    {corps}
    <div class="notes">{notes}</div>
  </div></main>
</div>
<script>
document.querySelectorAll('.fd-fiche-scroll').forEach(s => {{
  const f = s.parentElement, maj = () => f.style.setProperty('--p', Math.min(1, s.scrollTop / 190).toFixed(3));
  s.addEventListener('scroll', maj, {{ passive: true }});
  if (f.dataset.scroll) {{ s.scrollTop = +f.dataset.scroll; maj(); }}
}});
const root = document.documentElement;
document.querySelectorAll('[data-theme-set]').forEach(b => b.addEventListener('click', () => {{
  root.dataset.theme = b.dataset.themeSet;
  document.querySelectorAll('[data-theme-set]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  document.getElementById('hl').src = '../logo/feedy-logo-' + (b.dataset.themeSet === 'dark' ? 'blanc' : 'encre') + '.svg';
  document.querySelectorAll('.fd-powered img').forEach(i => i.src = '../logo/feedy-logo-' + (b.dataset.themeSet === 'dark' ? 'blanc' : 'encre') + '.svg');
}}));
</script>
</body>
</html>
"""
    open(os.path.join(ICI, fichier), "w").write(html)
    return len(html)


# ---------------------------------------------------------------------------------------------------------------------
# Artefact : la même maquette, à ouvrir sur un vrai téléphone. Un état à la fois, en plein écran, avec un sélecteur.
# Écrit artefacts/<nom>/index.html et les fichiers qui vont avec ; renvoie la table « chemin publié -> fichier source ».
import shutil, json

def _theme_systeme(css):
    """Ajoute, pour chaque règle [data-theme="dark"], sa copie pour un téléphone en sombre sans choix explicite."""
    regles = re.findall(r'([^{}]*\[data-theme="dark"\][^{}]*)\{([^{}]*)\}', css)
    copie = "".join(f'{sel.strip().replace(chr(91) + "data-theme=" + chr(34) + "dark" + chr(34) + chr(93), ":root:not([data-theme=" + chr(34) + "light" + chr(34) + "])")}{{{corps}}}\n' for sel, corps in regles)
    return css + "\n/* Thème sombre du système, quand la personne n'a rien choisi */\n@media (prefers-color-scheme: dark){\n" + copie + "}\n"

def artefact(nom, titre, etats, teinte="sapin"):
    dos = os.path.join(ICI, "artefacts", nom)
    shutil.rmtree(dos, ignore_errors=True)
    for d in ("system", "fonts", "photos"): os.makedirs(os.path.join(dos, d))
    for f in ("tokens.css", "composants.css"):
        open(os.path.join(dos, "system", f), "w").write(_theme_systeme(open(os.path.join(ICI, "..", "system", f)).read()))
    for f in ("Gabarito-Variable.ttf", "Figtree-Variable.ttf"):
        shutil.copy(os.path.join(ICI, "..", "fonts", f), os.path.join(dos, "fonts", f))
    tout = "".join(e[1] + e[2] for e in etats)
    for ph in sorted(set(re.findall(r'photos/([\w-]+\.jpg)', tout))):
        shutil.copy(os.path.join(ICI, "photos", ph), os.path.join(dos, "photos", ph))
    if "logo-feedy-complet.svg" in tout:
        shutil.copy(os.path.join(ICI, "..", "logo", "feedy-logo-encre.svg"), os.path.join(dos, "logo-feedy-complet.svg"))
    if "logo-feedy.svg" in tout:
        shutil.copy(os.path.join(ICI, "..", "logo", "feedy-nom-encre.svg"), os.path.join(dos, "logo-feedy.svg"))
    pills = "".join(f'<button class="fd-pill" type="button" data-etat="e{i}" aria-pressed="{"true" if i == 0 else "false"}">{e[0]}</button>' for i, e in enumerate(etats))
    vues = "".join(f'<section class="etat" id="e{i}"{"" if i == 0 else " hidden"} aria-label="{e[0]}">{e[1]}'
                   f'{f"<div class=\"pied{chr(32) + chr(105) + chr(115) + chr(45) + chr(114) + chr(111) + chr(119) if e[3] else chr(0)[:0]}\">{e[2]}</div>" if e[2] else ""}</section>' for i, e in enumerate(etats))
    html = f"""<title>{titre}</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="system/tokens.css">
<link rel="stylesheet" href="system/composants.css">
<style>
/* Maquette à ouvrir sur un téléphone : un bandeau pour choisir l'état, puis l'écran en vraie grandeur. */
html, body{{ height: 100%; }}
body{{ background: var(--fd-bg); }}
.maquette{{ height: 100%; display: flex; flex-direction: column; }}
.etats{{ flex: none; display: flex; align-items: center; gap: 6px; overflow-x: auto; scrollbar-width: none; padding-block: 8px; background: var(--fd-card);
  padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); }}
.etats::-webkit-scrollbar{{ display: none; }}
.etats b{{ flex: none; font: 700 12px var(--fd-font); color: var(--fd-ink-soft); margin-right: 4px; }}
.etats .fd-pill{{ flex: none; background: var(--fd-bg); min-height: 32px; font-size: 13px; }}
.etats .fd-pill[aria-pressed="true"]{{ background: var(--fd-action); }}
.scene{{ flex: 1; min-height: 0; position: relative; background: var(--fd-tint); }}
.etat{{ position: absolute; inset: 0; display: flex; flex-direction: column; background: var(--fd-tint); overflow: hidden; }}
.etat .fd-screen-top, .etat .fd-sheet{{ padding-left: max(20px, env(safe-area-inset-left, 0px)); padding-right: max(20px, env(safe-area-inset-right, 0px)); }}
.etat .fd-sheet{{ flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; padding-bottom: 104px; }}
.etat .fd-sheet > *{{ flex: none; }}
.etat .hero-photo{{ flex: none; height: 280px; position: relative; background: var(--fd-neutral); }}
.etat .hero-photo img{{ display: block; width: 100%; height: 100%; object-fit: cover; }}
.etat .hero-photo .fd-round{{ position: absolute; top: 12px; left: max(12px, env(safe-area-inset-left, 0px)); color: #1B1714; }}
.etat .hero-photo .fd-round::before{{ background: rgba(255,255,255,.88); }}
.etat .hero-photo + .fd-sheet{{ margin-top: -34px; position: relative; }}
.etat .fd-fiche .fd-sheet{{ flex: none; overflow: visible; padding-bottom: 110px; }}
.line{{ display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }}
.pied{{ position: absolute; bottom: 14px; left: max(16px, env(safe-area-inset-left, 0px)); right: max(16px, env(safe-area-inset-right, 0px)); }}
.phone-foot{{ position: absolute; bottom: 14px; left: max(16px, env(safe-area-inset-left, 0px)); right: max(16px, env(safe-area-inset-right, 0px)); z-index: 4; }}
.pied.is-row{{ display: flex; align-items: center; gap: 10px; }}
.pied.is-row .fd-btn{{ flex: 1; box-shadow: var(--fd-shadow-float); }}
.pied.is-row .fd-stepper{{ box-shadow: var(--fd-shadow-float); background: var(--fd-bg); padding: 4px; }}
.pied.is-row .fd-stepper button{{ background: var(--fd-card); width: 46px; height: 46px; }}
.pied.is-row .fd-stepper output{{ min-width: 30px; font-size: 17px; }}
.voile{{ position: absolute; inset: 0; z-index: 5; display: flex; align-items: flex-end; background: var(--fd-backdrop); }}
.voile .fd-dialog-body{{ width: 100%; background: var(--fd-bg); border-radius: var(--fd-r-sheet) var(--fd-r-sheet) 0 0; padding-bottom: 24px;
  padding-left: max(24px, env(safe-area-inset-left, 0px)); padding-right: max(24px, env(safe-area-inset-right, 0px)); }}
.voile .fd-dialog-actions{{ flex-direction: column; }}
/* Sur un grand écran, l'écran garde la taille d'un téléphone, au centre */
@media (min-width: 620px){{
  .scene{{ background: var(--fd-card); display: grid; place-items: center; }}
  .etat{{ position: relative; inset: auto; width: 390px; height: min(844px, calc(100% - 40px)); border-radius: 44px; box-shadow: 0 0 0 9px var(--fd-ink); }}
  .etat[hidden]{{ display: none; }}
}}
</style>
{sprite()}
<div class="maquette" data-density="comfort" data-tint="{teinte}">
  <div class="etats" role="group" aria-label="État de l'écran"><b>Maquette</b>{pills}</div>
  <div class="scene">{vues}</div>
</div>
<script>
document.querySelectorAll('.fd-fiche-scroll').forEach(s => {{
  const f = s.parentElement, maj = () => f.style.setProperty('--p', Math.min(1, s.scrollTop / 190).toFixed(3));
  s.addEventListener('scroll', maj, {{ passive: true }});
  
}});
document.querySelectorAll('[data-etat]').forEach(b => b.addEventListener('click', () => {{
  document.querySelectorAll('[data-etat]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  document.querySelectorAll('.etat').forEach(e => {{ e.hidden = e.id !== b.dataset.etat; }});
}}));
</script>
"""
    open(os.path.join(dos, "index.html"), "w").write(html)
    # Aperçu local : la même page dans le squelette que la publication ajoute (sert seulement à vérifier avant de publier)
    open(os.path.join(dos, "_apercu.html"), "w").write('<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><style>:root{color-scheme:light}body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style></head><body>' + html + '</body></html>')
    fichiers = {}
    for racine, _, noms in os.walk(dos):
        for n in noms:
            if n == "index.html" or n.startswith("_"): continue
            chemin = os.path.join(racine, n)
            fichiers[os.path.relpath(chemin, dos)] = chemin
    json.dump(fichiers, open(os.path.join(dos, "_fichiers.json"), "w"), indent=1, ensure_ascii=False)
    return dos, fichiers


# ---------------------------------------------------------------------------------------------------------------------
# Grands écrans : PC (menu à gauche, densité « dense »), tablette (1024, densité « confort »), écran de cuisine.
NAV_PC = [("house", "Service"), ("map", "Plan de salle"), ("chef-hat", "Cuisine"), ("list", "Carte"), ("settings", "Réglages")]
LOGO = '<img class="fd-side-logo fd-logo-ink" src="logo-feedy-complet.svg" alt="feedy">'

def app(actif, corps, qui="Inès, gérante", compteurs=None):
    """La structure PC : colonne teintée à gauche, contenu sur la feuille blanche."""
    compteurs = compteurs or {}
    liens = "".join(f'<a class="fd-nav-item" href="#"{" aria-current=\"page\"" if n == actif else ""}>{ic(i)}<span>{n}</span>'
                    f'{f"<span class=\"fd-count\">{compteurs[n]}</span>" if n in compteurs else ""}</a>' for i, n in NAV_PC)
    return (f'<div class="fd-app"><nav class="fd-side" aria-label="Navigation">{LOGO}{liens}<div class="fd-side-foot"><b>Le Comptoir des Halles</b>{qui}</div></nav>'
            f'<div class="fd-app-sheet">{corps}</div></div>')

def tete(titre, sous="", droite=""):
    return f'<div class="fd-app-head"><div>{f"<div class=\"fd-caption\">{sous}</div>" if sous else ""}<div class="fd-screen-title">{titre}</div></div><div class="line">{droite}</div></div>'

def large(contenu, titre, legende, forme="pc", teinte="brique", theme=""):
    """Un cadre de grand écran dans la page de maquettes. forme : pc, tab (tablette), kds (écran de cuisine)."""
    dens = "dense" if forme == "pc" else "comfort"
    cls = {"pc": "", "tab": " is-tab", "kds": " is-kds"}[forme]
    return (f'<figure class="shot-l"><figcaption><b>{titre}</b>{legende}</figcaption>'
            f'<div class="large{cls}" data-density="{dens}" data-tint="{teinte}"{f" data-theme=\"{theme}\"" if theme else ""}>{contenu}</div></figure>')

def artefact_large(nom, titre, etats, forme="pc", teinte="brique", theme=""):
    """Artefact d'un grand écran : dessiné à sa largeur réelle (1280 ou 1024), réduit pour tenir dans la fenêtre."""
    dos = os.path.join(ICI, "artefacts", nom)
    shutil.rmtree(dos, ignore_errors=True)
    for d in ("system", "fonts", "photos"): os.makedirs(os.path.join(dos, d))
    for f in ("tokens.css", "composants.css"):
        open(os.path.join(dos, "system", f), "w").write(_theme_systeme(open(os.path.join(ICI, "..", "system", f)).read()))
    for f in ("Gabarito-Variable.ttf", "Figtree-Variable.ttf"):
        shutil.copy(os.path.join(ICI, "..", "fonts", f), os.path.join(dos, "fonts", f))
    tout = "".join(e[1] for e in etats)
    for ph in sorted(set(re.findall(r'photos/([\w-]+\.jpg)', tout))):
        shutil.copy(os.path.join(ICI, "photos", ph), os.path.join(dos, "photos", ph))
    if "logo-feedy-complet.svg" in tout:
        shutil.copy(os.path.join(ICI, "..", "logo", "feedy-logo-encre.svg"), os.path.join(dos, "logo-feedy-complet.svg"))
    W = 1024 if forme == "tab" else 1280
    H = 640 if forme == "pc" else 720
    dens = "dense" if forme == "pc" else "comfort"
    pills = "".join(f'<button class="fd-pill" type="button" data-etat="e{i}" aria-pressed="{"true" if i == 0 else "false"}">{e[0]}</button>' for i, e in enumerate(etats))
    vues = "".join(f'<section class="etat" id="e{i}"{"" if i == 0 else " hidden"} aria-label="{e[0]}"{f" data-theme=\"{theme}\"" if theme else ""}>{e[1]}</section>' for i, e in enumerate(etats))
    html = f"""<title>{titre}</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="system/tokens.css">
<link rel="stylesheet" href="system/composants.css">
<style>
/* Maquette d'un grand écran : un bandeau pour choisir l'état, puis l'écran à sa largeur réelle, réduit pour tenir. */
html, body{{ height: 100%; }}
body{{ background: var(--fd-card); }}
.maquette{{ min-height: 100%; display: flex; flex-direction: column; }}
.etats{{ flex: none; display: flex; align-items: center; gap: 6px; overflow-x: auto; scrollbar-width: none; padding-block: 8px; background: var(--fd-card);
  padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); }}
.etats::-webkit-scrollbar{{ display: none; }}
.etats b{{ flex: none; font: 700 12px var(--fd-font); color: var(--fd-ink-soft); margin-right: 4px; }}
.etats .fd-pill{{ flex: none; background: var(--fd-bg); min-height: 32px; font-size: 13px; }}
.etats .fd-pill[aria-pressed="true"]{{ background: var(--fd-action); }}
.scene{{ flex: 1; padding-block: 8px 20px; padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); overflow: hidden; }}
.boite{{ width: 100%; max-width: {W}px; margin-inline: auto; overflow: hidden; border-radius: 12px; box-shadow: 0 0 0 1px var(--fd-separator); background: var(--fd-bg); }}
.etat{{ position: relative; width: {W}px; min-height: {H}px; transform-origin: 0 0; background: var(--fd-bg); color: var(--fd-ink); font-size: var(--fd-body); }}
.etat .fd-app{{ min-height: {H}px; }}
.line{{ display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }}
.cols{{ display: grid; gap: 28px; margin-top: 18px; align-items: start; }}
.col{{ display: flex; flex-direction: column; gap: 10px; min-width: 0; }}
.scroll{{ display: flex; gap: 8px; overflow-x: auto; }}
.voile-c{{ position: absolute; inset: 0; z-index: 5; display: grid; place-items: center; background: var(--fd-backdrop); }}
.voile-c .fd-dialog-body{{ width: min(440px, calc(100% - 40px)); background: var(--fd-bg); border-radius: var(--fd-r-sheet); box-shadow: var(--fd-shadow-float); }}
.toast-c{{ position: absolute; left: 0; right: 0; bottom: 20px; z-index: 6; display: flex; justify-content: center; }}
.note{{ margin: 10px 0 0; font: 500 12px var(--fd-font); color: var(--fd-ink-soft); }}
</style>
{sprite()}
<div class="maquette" data-density="{dens}" data-tint="{teinte}">
  <div class="etats" role="group" aria-label="État de l'écran"><b>Maquette</b>{pills}</div>
  <div class="scene"><div class="boite" id="boite">{vues}</div><p class="note" style="max-width:{W}px;margin-inline:auto">Écran dessiné pour {W} px de large. Sur un téléphone, il est réduit : tournez-le à l'horizontale pour mieux voir.</p></div>
</div>
<script>
const boite = document.getElementById('boite');
function ajuster(){{
  const e = boite.querySelector('.etat:not([hidden])'); if (!e) return;
  const z = Math.min(1, boite.clientWidth / {W});
  e.style.transform = 'scale(' + z + ')';
  boite.style.height = (e.offsetHeight * z) + 'px';
}}
document.querySelectorAll('[data-etat]').forEach(b => b.addEventListener('click', () => {{
  document.querySelectorAll('[data-etat]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  document.querySelectorAll('.etat').forEach(e => {{ e.hidden = e.id !== b.dataset.etat; }});
  ajuster();
}}));
addEventListener('resize', ajuster); ajuster(); document.fonts && document.fonts.ready.then(ajuster);
</script>
"""
    open(os.path.join(dos, "index.html"), "w").write(html)
    open(os.path.join(dos, "_apercu.html"), "w").write('<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><style>:root{color-scheme:light}body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style></head><body>' + html + '</body></html>')
    fichiers = [os.path.relpath(os.path.join(r, n), dos) for r, _, ns in os.walk(dos) for n in ns if n != "index.html" and not n.startswith("_")]
    json.dump(sorted(fichiers), open(os.path.join(dos, "_fichiers.json"), "w"), indent=1, ensure_ascii=False)
    return dos, fichiers

def rang(p, i, titre, detail, fin, extra=""):
    """Une ligne de liste : icône sur pastel, titre et détail, valeur à droite."""
    return (f'<a class="fd-row" href="#"><span class="fd-badge" data-pastel="{p}" aria-hidden="true">{ic(i)}</span><span class="fd-row-main"><span class="fd-row-title">{titre}{extra}</span>'
            f'<span class="fd-row-sub">{detail}</span></span><span class="fd-row-end">{fin}</span></a>')
def petit_arc(p, cls, i, nom, val, note, over=""):
    return (f'<div class="fd-envelope{over}"><div class="fd-arc{cls}" style="--p:{p}"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21.250" pathLength="360"/><circle cx="24" cy="24" r="21.250" pathLength="360"/></svg>'
            f'<span aria-hidden="true">{ic(i)}</span></div><div class="fd-envelope-name">{nom}</div><div class="fd-envelope-value">{val}</div><div class="fd-envelope-note">{note}</div></div>')
def kpi(lab, val): return f'<div class="fd-kpi"><span>{lab}</span><b>{val}</b></div>'
def pilule(t, on=False, teinte=False): return f'<button class="fd-pill{" fd-pill--tint" if teinte else ""}" type="button" aria-pressed="{"true" if on else "false"}">{t}</button>'
def notes_html(choix, savoir):
    return ('<div class="fd-card"><h2 class="fd-section-title">Les choix que j\'ai faits</h2><ul>' + "".join(f"<li>{c}</li>" for c in choix) + '</ul></div>'
            '<div class="fd-card"><h2 class="fd-section-title">À savoir</h2><ul>' + "".join(f"<li>{c}</li>" for c in savoir) + '</ul></div>')

def reglages(actif, titre, corps, droite=""):
    """Un écran de réglages : le titre, des onglets pour passer d'un réglage à l'autre, puis le contenu."""
    onglets = "".join(f'<button class="fd-tabs-item" role="tab" aria-selected="{"true" if x == actif else "false"}" type="button">{x}</button>' for x in ["Établissement", "Équipe et droits", "Matériel", "Pays"])
    return app("Réglages", tete(titre, "Réglages", droite) + f'<div class="fd-tabs" role="tablist" aria-label="Réglages" style="margin-top:14px">{onglets}</div>' + corps)
def champ(i, lab, val="", extra="", cls="", aide=""):
    return f'<div class="fd-field{cls}"><label for="{i}">{lab}</label><input class="fd-input" id="{i}" value="{val}" {extra}>{f"<small>{aide}</small>" if aide else ""}</div>'
def choix(i, lab, options, sel, cls=""):
    return f'<div class="fd-field{cls}"><label for="{i}">{lab}</label><select class="fd-input" id="{i}">' + "".join(f'<option{" selected" if o == sel else ""}>{o}</option>' for o in options) + '</select></div>'
