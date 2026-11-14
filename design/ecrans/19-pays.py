"""Écran 19 : le pays et ses règles, sur PC (app Packs pays)."""
from _outil import *
def taux(quoi, ou, t): return f'<tr><td class="is-strong">{quoi}</td><td class="is-soft">{ou}</td><td class="is-num is-strong">{t}</td></tr>'
def regle(p, icone, nom, det, etat, sorte, ico): return f'<div class="fd-row"><span class="fd-badge" data-pastel="{p}" aria-hidden="true">{ic(icone)}</span><span class="fd-row-main"><span class="fd-row-title">{nom} {tag(etat, sorte, ico)}</span><span class="fd-row-sub" style="white-space:normal">{det}</span></span></div>'
avert = f'<div class="fd-banner" style="margin-top:16px">{ic("info")}<div class="fd-banner-main"><b>Ces règles viennent du pays de votre établissement.</b><span>Feedy les applique tout seul. Faites-les relire par votre comptable : il reste le seul à pouvoir vous conseiller.</span></div></div>'
def ecran(pays, lignes, regles, note):
    return reglages("Pays", "Pays et règles", avert + f'''<div class="cols" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:36px"><div class="col"><div class="fd-form">{choix("py", "Pays de l'établissement", ["Belgique", "France", "Luxembourg"], pays)}{choix("mo", "Monnaie", ["Euro (€)"], "Euro (€)")}</div>
      <div class="fd-section-header" style="margin-top:8px"><h2>Taux de TVA appliqués</h2></div><table class="fd-table"><thead><tr><th>Ce qui est vendu</th><th>Où</th><th class="is-num">Taux</th></tr></thead><tbody>{lignes}</tbody></table>
      <p class="fd-caption" style="margin:6px 0 0">{note}</p></div>
      <div class="col"><div class="fd-section-header"><h2>Ce que le pays demande</h2></div><div>{regles}</div></div></div>''')
p1 = ecran("Belgique", taux("Plats et repas", "Sur place", "12 %") + taux("Plats et repas", "À emporter, en livraison", "6 %") + taux("Boissons", "Sur place", "21 %") + taux("Boissons sans alcool", "À emporter", "6 %") + taux("Boissons alcoolisées", "À emporter", "21 %"),
           regle(1, "receipt", "Mentions sur les tickets", "Nom, adresse, numéro d'entreprise, détail de la TVA par taux.", "En place", "positive", "check") +
           regle(3, "calculator", "Caisse enregistreuse certifiée", "La « boîte noire » est obligatoire pour encaisser. En phase 1, Feedy s'ajoute à votre caisse, qui s'en charge.", "Par votre caisse", "", "") +
           regle(1, "file-text", "Facture électronique", "Obligatoire entre entreprises depuis janvier 2026, par le réseau Peppol.", "En place", "positive", "check") +
           regle(5, "shield", "Données de vos clients", "Règlement européen sur les données personnelles.", "En place", "positive", "check"),
           "Taux en vigueur en Belgique, donnés ici à titre d'exemple.")
p2 = ecran("France", taux("Plats et repas", "Sur place", "10 %") + taux("Plats à consommer tout de suite", "À emporter, en livraison", "10 %") + taux("Produits emballés à conserver", "À emporter", "5,5 %") + taux("Boissons sans alcool", "Sur place", "10 %") + taux("Boissons alcoolisées", "Partout", "20 %"),
           regle(1, "receipt", "Mentions sur les tickets", "Nom, adresse, numéro SIRET, détail de la TVA par taux.", "En place", "positive", "check") +
           regle(3, "calculator", "Logiciel de caisse certifié", "Obligatoire pour encaisser. En phase 1, Feedy s'ajoute à votre caisse, qui s'en charge.", "Par votre caisse", "", "") +
           regle(3, "file-text", "Facture électronique", "Réception obligatoire depuis septembre 2026. Émission pour les petites entreprises en septembre 2027.", "En préparation", "warning", "clock") +
           regle(5, "shield", "Données de vos clients", "Règlement européen sur les données personnelles.", "En place", "positive", "check"),
           "Taux en vigueur en France, donnés ici à titre d'exemple.")
ETATS = [("Belgique", p1), ("France", p2)]
LEG = ["Un restaurant en Belgique : ses taux de TVA et ce que le pays lui demande.", "Le même écran pour un restaurant en France. Seules les données changent."]
corps_page = '<div class="larges">' + "".join(large(e[1], e[0], l) for e, l in zip(ETATS, LEG)) + '</div>'
n = page("19-pays.html", 19, "Le pays et ses règles", "Packs pays", "le gérant, sur PC", "Ce que le pays impose au restaurant, et ce que Feedy applique tout seul. C'est l'idée reprise d'Odoo : un seul moteur, réglé par des données propres à chaque pays.", corps_page,
         notes_html(["<b>Le gérant ne règle presque rien ici</b> : il choisit son pays, Feedy applique les règles. L'écran sert à comprendre, pas à paramétrer.", "<b>Le même écran pour tous les pays</b> : seules les lignes changent.",
                     "<b>La caisse certifiée est dite franchement</b> : en phase 1, c'est la caisse existante qui s'en charge.", "<b>L'écran renvoie au comptable</b> : Feedy n'est pas un conseiller fiscal."],
                    ["<b>Les taux et les dates affichés sont à faire vérifier par un comptable avant tout usage réel.</b> Je les ai écrits de mémoire, pour illustrer.", "Chaque plat pourra avoir un taux à part quand la règle générale ne s'applique pas."]))
d, f = artefact_large("19-pays", "Pays et règles Feedy", ETATS)
print("19", n, len(f))
