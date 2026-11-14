"""Écran 8 : le service en cours, sur le téléphone de l'équipe de salle (app Service)."""
from _outil import *

def haut(chiffre="1 842,50 €", sous="encaissés, 41 couverts servis", filtre="Toutes"):
    f = "".join(f'<button class="fd-pill fd-pill--tint" type="button" aria-pressed="{"true" if x == filtre else "false"}">{x}</button>' for x in ["Toutes", "À traiter", "Mes tables"])
    return f'''<div class="fd-screen-top"><div class="line" style="justify-content:space-between;flex-wrap:nowrap"><div><div class="fd-label">Bonjour Inès</div><div class="fd-screen-title">Service du midi</div></div>
        <button class="fd-round" type="button" aria-label="Notifications">{ic("bell")}</button></div>
      <div class="fd-hero" style="margin-top:12px">{chiffre}</div><div class="fd-label">{sous}</div>
      <div class="fd-pills" style="margin-top:14px" role="group" aria-label="Filtrer les tables">{f}</div></div>'''
def table(p, i, nom, detail, prix, extra=""):
    return f'<a class="fd-row" href="#"><span class="fd-badge" data-pastel="{p}" aria-hidden="true">{ic(i)}</span><span class="fd-row-main"><span class="fd-row-title">{nom}{extra}</span><span class="fd-row-sub">{detail}</span></span><span class="fd-row-end">{prix}</span></a>'
T7 = table(6, "beef", "Table 7", "2 couverts, plats depuis 26 min", "48,00 €", " " + tag("En retard", "alert"))
T3 = table(1, "salad", "Table 3", "4 couverts, à servir", "112,50 €", " " + tag("Prêt", "positive"))
T15 = table(3, "receipt", "Table 15", "2 couverts, addition demandée", "67,00 €", " " + tag("Addition", "warning"))
T12 = table(2, "utensils", "Table 12", "3 couverts, à envoyer", "84,50 €", ' <span class="fd-dot"></span>')
T5 = table(4, "wine", "Table 5", "6 couverts, en cuisine", "186,00 €")
T9 = table(5, "soup", "Table 9", "2 couverts, entrées servies", "39,00 €")
barre = f'''<div class="fd-tabbar" style="padding:0"><div class="fd-tabbar-items" role="tablist" aria-label="Navigation">
  <button class="fd-tab" role="tab" aria-selected="true" type="button">{ic("house")}Service</button><button class="fd-tab" role="tab" aria-selected="false" type="button">{ic("map")}Salle</button>
  <button class="fd-tab" role="tab" aria-selected="false" type="button">{ic("chef-hat")}Cuisine</button><button class="fd-tab" role="tab" aria-selected="false" type="button">{ic("ellipsis")}Plus</button></div>
  <button class="fd-fab" type="button" aria-label="Nouvelle commande">{ic("plus")}</button></div>'''

p1 = haut() + f'''<div class="fd-sheet"><div><div class="fd-section-header"><h2>Tables</h2><a href="#">Plan de salle</a></div>
  <div class="fd-day"><span>À traiter</span><span>227,50 €</span></div>{T7}{T3}{T15}<div class="fd-day"><span>En cours</span><span>309,50 €</span></div>{T12}{T5}{T9}</div></div>'''
p2 = haut(filtre="À traiter") + f'''<div class="fd-sheet">
  <div class="fd-banner fd-banner--warning">{ic("shopping-bag")}<div class="fd-banner-main"><b>Nouvelle commande en ligne.</b><span>N° 1043, livraison à 13 h 40, 58,50 €.</span></div><button class="fd-btn fd-btn--small" type="button">Voir</button></div>
  <div><div class="fd-section-header"><h2>À traiter</h2><span class="fd-caption">3 tables</span></div>{T7}{T3}{T15}</div></div>'''
p3 = haut("0,00 €", "le service commence à 12 h") + f'''<div class="fd-sheet"><div class="fd-empty" style="padding-top:40px"><span class="fd-badge" data-pastel="7" aria-hidden="true">{ic("utensils")}</span><b style="font-size:19px">Aucune table ouverte</b>
  <p>9 réservations sont prévues ce midi. La première arrive à 12 h 15.</p><button class="fd-btn fd-btn--inline" type="button" style="padding-inline:26px">Ouvrir une table</button></div></div>'''
p4 = haut() + f'''<div class="fd-sheet">
  <div class="fd-banner fd-banner--warning">{ic("wifi-off")}<div class="fd-banner-main"><b>Vous êtes hors connexion.</b><span>Vous pouvez continuer à prendre les commandes. Elles partiront en cuisine au retour du réseau.</span></div></div>
  <div><div class="fd-section-header"><h2>Tables</h2><span class="fd-caption">à jour à 13 h 02</span></div><div class="fd-day"><span>À traiter</span><span>227,50 €</span></div>{T7}{T3}{T15}<div class="fd-day"><span>En cours</span><span>309,50 €</span></div>{T12}{T5}</div></div>'''
ETATS = [("Service", p1, barre, False), ("À traiter", p2, barre, False), ("Avant le service", p3, barre, False), ("Hors connexion", p4, barre, False)]
LEG = ["La vue du serveur pendant le service. Ce qui presse est en haut.", "Le filtre « À traiter », avec une commande en ligne qui vient d'arriver.",
       "Avant l'ouverture : rien à traiter, l'écran dit ce qui est prévu.", "Sans réseau, le serveur continue à travailler."]
corps = '<div class="phones">' + "".join(phone(e[1], e[0], l, teinte="brique", pied=e[2]) for e, l in zip(ETATS, LEG)) + '</div>'
notes = '''<div class="fd-card"><h2 class="fd-section-title">Les choix que j'ai faits</h2><ul>
  <li><b>C'est l'écran de Moni, appliqué au service</b> : la teinte en haut avec le grand chiffre, la feuille blanche, la barre de verre et le « + » pour ouvrir une commande.</li>
  <li><b>Ce qui presse est en haut</b>, avec un mot et une couleur : en retard, prêt à servir, addition demandée.</li>
  <li><b>« Mes tables »</b> ne montre au serveur que les siennes.</li>
  <li><b>Sans réseau, on continue.</b> C'est indispensable en salle : le wifi d'un restaurant tombe souvent.</li>
</ul></div>
<div class="fd-card"><h2 class="fd-section-title">À savoir</h2><ul>
  <li>La teinte est celle que le restaurant a choisie pour son équipe (ici « brique »).</li>
  <li>Le grand chiffre (l'encaissé) pourra être masqué aux serveurs : ce sera un droit de l'app Utilisateurs.</li>
  <li>La version PC de cet écran reste à faire.</li>
</ul></div>'''
n = page("08-service.html", 8, "Le service en cours", "Service", "l'équipe de salle, sur son téléphone",
         "Ce que le serveur regarde entre deux tables : ce qui presse, ce qui est en cours, et ce qui arrive.", corps, notes)
d, f = artefact("08-service", "Service salle Feedy", ETATS, teinte="brique")
print("08", n, len(f))
