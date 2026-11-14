import base64, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gen import page, OUT
R = sys.argv[1]

AVANT = [
    ("Accueil-Perso-1", "Accueil", ["Fond crème #F4F2EC : la valeur exacte du « look IA » n° 1", "Carte lavande + 3 tuiles + 2 cartes : tout pèse pareil",
                                     "Barre maison : le contenu passe dessous, le « + » déborde", "Pastille « D » répétée sur chaque ligne"]),
    ("Saisie", "Saisie", ["« Enregistrer » flotte sur les catégories", "La barre de calcul recouvre « Enregistrer »", "Le clavier système cache la moitié du formulaire"]),
    ("Plus", "Plus", ["Grille de 11 tuiles identiques (marqueur IA fort)", "Pas de regroupement : argent, outils et réglages mélangés", "Bouton « Fermer » maison"]),
    ("Bilan-1", "Bilan", ["Dégradé violet plein écran", "« VOTRE BILAN » en capitales espacées au-dessus du titre", "Flèche « → » dans la date"]),
    ("Abonnements", "Abonnements", ["3,5 éléments par écran : une carte et deux boutons par ligne", "Bouton secondaire sur deux lignes", "Retour « rond + chevron » maison"]),
    ("Apparence-NoirPur", "Accueil, sombre", ["La barre d'onglets devient blanche : l'élément le plus lumineux", "« Personnaliser l'accueil » coincé sous la barre"]),
]


def avant():
    cells = ""
    for f, title, notes in AVANT:
        b64 = base64.b64encode(open(os.path.join(R, f"av_{f}.jpg"), "rb").read()).decode()
        li = "".join(f'<li style="margin:6px 0">{n}</li>' for n in notes)
        cells += (f'<div style="width:390px;display:flex;flex-direction:column;gap:12px"><div style="font:800 22px Gabarito">{title}, aujourd’hui</div>'
                  f'<img src="data:image/jpeg;base64,{b64}" style="width:390px;border-radius:40px;border:1px solid #ddd"/>'
                  f'<ul style="font:400 14px/1.4 Inter;color:#444;padding-left:18px">{li}</ul></div>')
    return (f'<div class="capture" style="width:2700px;padding:48px;border-radius:32px;background:#fff">'
            f'<div style="font:900 40px Gabarito">Avant : l’app aujourd’hui (build 10)</div>'
            f'<div style="font:400 16px Inter;color:#666;margin:8px 0 32px">Captures du simulateur, scénario fictif. Ce qu’on corrige, quelle que soit la direction choisie.</div>'
            f'<div style="display:flex;gap:40px">{cells}</div></div>')


def lire():
    reco = [
        ("Ce que tu m’as dit", "Garder Gabarito, garder les emojis, un crème moins prononcé, la lavande et la barre noire au choix."),
        ("Comment lire ce fichier", "1 · Directions : 7 univers (palette, typo, mini composants) et les accords de police avec Gabarito.  "
                                    "2 · Composants : 6 variantes par brique (barre d’onglets, en-tête, ligne, catégorie, contrôles).  "
                                    "3 · Accueil × directions : le même écran dans les 7 univers.  "
                                    "4 · Écrans clés : Saisie, Budget, Transactions, Plus, Bilan.  5 · Avant : l’app actuelle et ses défauts."),
        ("Ma recommandation", "Base « Lin » (le Moni que tu connais, nettoyé et natif) + l’en-tête « courbe du mois » ou « dépensé vs écoulé » + barre en verre iOS 27 + lignes en liste avec emoji + barres avec repère du jour + saisie « calculette ». "
                              "Et, en option forte, l’idée « Saison » (une couleur par mois) comme signature : c’est la seule qui n’appartient qu’à Moni."),
        ("Comment me répondre", "Commente directement dans Figma (clic droit › Commenter) ou dis-moi par numéro : « direction Lin, en-tête 3, ligne 4, catégorie 3, barre 2, saisie calculette ». "
                                "Tu peux mélanger : une direction n’est qu’une palette, les composants s’échangent."),
        ("Ce n’est pas encore", "Des maquettes : rien n’est codé. Les écrans iPad, mode sombre de chaque direction et grandes tailles viendront pour la direction choisie."),
    ]
    blocks = "".join(f'<div style="padding:22px 0;border-top:1px solid #eee"><div style="font:800 20px Gabarito">{a}</div><div style="font:400 16px/1.55 Inter;color:#333;margin-top:6px">{b}</div></div>' for a, b in reco)
    return (f'<div class="capture" style="width:1100px;padding:56px;border-radius:32px;background:#fff">'
            f'<div style="font:900 56px Gabarito;letter-spacing:-1px">Moni, refonte de l’interface</div>'
            f'<div style="font:400 18px Inter;color:#666;margin:10px 0 26px">5 novembre 2026 · propositions, données fictives (scénario de novembre)</div>{blocks}</div>')


open(os.path.join(OUT, "avant.html"), "w").write(page(avant()))
open(os.path.join(OUT, "lire.html"), "w").write(page(lire()))
print("ok")
