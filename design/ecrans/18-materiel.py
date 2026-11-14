"""Écran 18 : le matériel, sur PC (app Matériel)."""
from _outil import *
def app_(p, icone, nom, det, etat, sorte, ico, bouton="Tester"):
    return (f'<div class="fd-row"><span class="fd-badge" data-pastel="{p}" aria-hidden="true">{ic(icone)}</span><span class="fd-row-main"><span class="fd-row-title">{nom} {tag(etat, sorte, ico)}</span><span class="fd-row-sub">{det}</span></span>'
            f'<button class="fd-btn fd-btn--small" type="button">{bouton}</button></div>')
ajouter = f'<button class="fd-btn fd-btn--inline" type="button">{ic("plus")}Ajouter un appareil</button>'
liste = f'''<div class="cols" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:36px"><div class="col" style="gap:18px">
  <div><div class="fd-section-header"><h2>Imprimantes</h2><span class="fd-caption">2 appareils</span></div>{app_(5, "printer", "Imprimante de la salle", "Tickets et additions. Epson TM-m30, par le réseau.", "En ligne", "positive", "check")}{app_(6, "printer", "Imprimante de la cuisine", "Bons de cuisine. Ne répond plus depuis 12 h 51.", "Hors ligne", "alert", "triangle-alert", "Réessayer")}</div>
  <div><div class="fd-section-header"><h2>Écrans de cuisine</h2><span class="fd-caption">1 appareil</span></div>{app_(4, "monitor", "Écran du passe", "Tous les postes. Connecté depuis 11 h 30.", "En ligne", "positive", "check", "Régler")}</div></div>
  <div class="col" style="gap:18px"><div><div class="fd-section-header"><h2>Tablettes et téléphones</h2><span class="fd-caption">4 appareils</span></div>{app_(2, "tablet", "Tablette de la salle", "Partagée. Dernière commande à 13 h 02.", "En ligne", "positive", "check", "Régler")}{app_(2, "smartphone", "Téléphone d'Inès", "Dernière commande à 13 h 04.", "En ligne", "positive", "check", "Régler")}{app_(2, "smartphone", "Téléphone de Karim", "Dernière commande à 12 h 58.", "En ligne", "positive", "check", "Régler")}{app_(3, "smartphone", "Téléphone de Louise", "Hors connexion depuis 4 min. 2 commandes en attente d'envoi.", "Hors connexion", "warning", "wifi-off", "Régler")}</div>
  <div><div class="fd-section-header"><h2>Codes des tables</h2><a href="#">Imprimer les codes</a></div>{rang(7, "qr-code", "15 codes, un par table", "À poser sur les tables pour la carte et la commande", ic("chevron-right"))}</div></div></div>'''
alerte = f'<div class="fd-banner fd-banner--alert" style="margin-top:16px">{ic("triangle-alert")}<div class="fd-banner-main"><b>L\'imprimante de la cuisine ne répond plus.</b><span>Les bons s\'affichent sur l\'écran du passe en attendant. Vérifiez qu\'elle est allumée et branchée au réseau.</span></div><button class="fd-btn fd-btn--small" type="button">Réessayer</button></div>'
p1 = reglages("Matériel", "Matériel", alerte + liste, ajouter)
p2 = reglages("Matériel", "Matériel", alerte + liste, ajouter) + f'''<div class="voile-c"><div class="fd-dialog-body"><h3 class="fd-dialog-title">Ajouter un appareil</h3>
  <div><div class="fd-label" style="margin-bottom:8px">Quel appareil ?</div><div class="fd-pills">{pilule("Imprimante", True)}{pilule("Écran de cuisine")}{pilule("Tablette")}{pilule("Terminal de paiement")}</div></div>
  <div class="fd-banner fd-banner--positive">{ic("check")}<div class="fd-banner-main"><b>Une imprimante a été trouvée sur votre réseau.</b><span>Epson TM-m30, à l'adresse 192.168.1.42.</span></div></div>
  {champ("an", "Comment l'appeler ?", "Imprimante du bar")}{choix("au", "À quoi sert-elle ?", ["Tickets et additions", "Bons de cuisine", "Bons du bar"], "Bons du bar")}
  <div class="fd-dialog-actions"><button class="fd-btn fd-btn--secondary" type="button">Annuler</button><button class="fd-btn" type="button">Ajouter et imprimer un essai</button></div></div></div>'''
ETATS = [("Les appareils", p1), ("Ajouter", p2)]
LEG = ["Tous les appareils du restaurant, avec leur état. Une panne est signalée en haut, avec ce qu'il faut vérifier.", "Ajouter un appareil : Feedy cherche sur le réseau, le gérant lui donne un nom et un rôle."]
corps_page = '<div class="larges">' + "".join(large(e[1], e[0], l) for e, l in zip(ETATS, LEG)) + '</div>'
n = page("18-materiel.html", 18, "Le matériel", "Matériel", "le gérant, sur PC", "Les appareils branchés à Feedy : imprimantes, écrans de cuisine, tablettes et téléphones de l'équipe, codes des tables.", corps_page,
         notes_html(["<b>Une panne dit ce qui se passe en attendant</b> (« les bons s'affichent sur l'écran du passe ») et quoi vérifier.", "<b>Chaque appareil a un nom donné par le gérant</b>, pas un numéro de série.",
                     "<b>Un téléphone hors connexion dit combien de commandes attendent</b> : c'est l'information qui compte.", "<b>Les codes des tables sont rangés ici</b>, avec le reste de ce qu'on pose dans le restaurant."],
                    ["Les terminaux de paiement et les tiroirs-caisse viendront avec la caisse, en phase 2.", "Le modèle d'imprimante est donné à titre d'exemple : la liste des appareils compatibles reste à établir."]))
d, f = artefact_large("18-materiel", "Matériel Feedy", ETATS)
print("18", n, len(f))
