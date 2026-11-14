"""Écran 20 : la connexion, sur téléphone (socle)."""
from _outil import *

def haut(titre, sous):
    return f'''<div class="fd-screen-top" style="padding-bottom:34px"><img class="fd-logo-ink" src="logo-feedy-complet.svg" alt="feedy" style="height:30px;display:block">
      <h1 class="fd-screen-title" style="margin-top:26px">{titre}</h1><div class="fd-label">{sous}</div></div>'''
def champ(i, lab, typ, val="", extra="", err=""):
    e = f'<span class="fd-error" id="{i}e">{ic("triangle-alert")}{err}</span>' if err else ""
    return f'<div class="fd-field"><label for="{i}">{lab}</label><input class="fd-input" id="{i}" type="{typ}" value="{val}" {extra}{" aria-invalid=\"true\" aria-describedby=\"" + i + "e\"" if err else ""}>{e}</div>'
oubli = '<a href="#" style="color:var(--fd-ink);font-weight:600;font-size:14px;align-self:flex-start">Mot de passe oublié ?</a>'

p1 = haut("Bonjour", "Connectez-vous pour ouvrir votre restaurant.") + f'''<div class="fd-sheet">{champ("a1", "Adresse e-mail", "email", "", 'autocomplete="username" placeholder="Ex. nom@restaurant.fr"')}{champ("a2", "Mot de passe", "password", "", 'autocomplete="current-password"')}{oubli}
  <button class="fd-btn" type="button">Se connecter</button><button class="fd-btn fd-btn--secondary" type="button">Utiliser mon code personnel</button></div>'''
p2 = haut("Bonjour", "Connectez-vous pour ouvrir votre restaurant.") + f'''<div class="fd-sheet">
  <div class="fd-banner fd-banner--alert">{ic("circle-x")}<div class="fd-banner-main"><b>L'adresse ou le mot de passe ne correspond pas.</b><span>Vérifiez les deux, ou demandez un nouveau mot de passe.</span></div></div>
  {champ("b1", "Adresse e-mail", "email", "ines@comptoir-des-halles.fr", 'autocomplete="username"')}{champ("b2", "Mot de passe", "password", "motdepasse", 'autocomplete="current-password"')}{oubli}
  <button class="fd-btn" type="button">Se connecter</button></div>'''
touches = "".join(f'<button type="button">{t}</button>' for t in "123456789") + '<span></span><button type="button">0</button>' + f'<button type="button" aria-label="Effacer">{ic("delete")}</button>'
pt = lambda on: f'<span style="width:16px;height:16px;border-radius:50%;border:2px solid var(--fd-ink);background:{"var(--fd-ink)" if on else "transparent"}"></span>'
p3 = f'''<div class="fd-screen-top" style="padding-bottom:34px"><div class="line" style="justify-content:space-between;flex-wrap:nowrap"><img class="fd-logo-ink" src="logo-feedy-complet.svg" alt="feedy" style="height:26px"><span class="fd-label">Le Comptoir des Halles</span></div>
  <h1 class="fd-screen-title" style="margin-top:22px">Qui prend le service ?</h1>
  <div class="fd-pills" style="margin-top:14px"><button class="fd-pill fd-pill--tint" type="button" aria-pressed="true">Inès</button><button class="fd-pill fd-pill--tint" type="button" aria-pressed="false">Karim</button><button class="fd-pill fd-pill--tint" type="button" aria-pressed="false">Louise</button><button class="fd-pill fd-pill--tint" type="button" aria-pressed="false">Marc</button></div></div>
  <div class="fd-sheet"><div style="text-align:center"><div class="fd-label">Code personnel d'Inès</div><div class="line" style="justify-content:center;gap:14px;margin-top:14px" role="img" aria-label="2 chiffres saisis sur 4">{pt(True)}{pt(True)}{pt(False)}{pt(False)}</div></div>
  <div class="fd-keypad" role="group" aria-label="Pavé numérique">{touches}</div>
  <a href="#" style="color:var(--fd-ink);font-weight:600;font-size:14px;align-self:center">Se connecter avec un e-mail</a></div>'''
p4 = haut("C'est envoyé", "Regardez votre boîte de réception.") + f'''<div class="fd-sheet"><div class="fd-empty" style="padding:30px 6px 10px"><span class="fd-badge" data-pastel="5" aria-hidden="true">{ic("mail-check")}</span><b style="font-size:19px">Un lien vous attend</b>
  <p>Nous l'avons envoyé à ines@comptoir-des-halles.fr. Il reste valable 30 minutes.</p></div>
  <button class="fd-btn fd-btn--secondary" type="button">Renvoyer le lien</button><a href="#" style="color:var(--fd-ink);font-weight:600;font-size:14px;align-self:center">Revenir à la connexion</a></div>'''
ETATS = [("Connexion", p1, "", False), ("Erreur", p2, "", False), ("Code personnel", p3, "", False), ("Lien envoyé", p4, "", False)]
LEG = ["La première connexion, avec une adresse et un mot de passe.", "Les identifiants ne correspondent pas. La saisie est gardée.",
       "Sur un appareil partagé, chacun entre son code à quatre chiffres.", "Après « Mot de passe oublié »."]
corps = '<div class="phones">' + "".join(phone(e[1], e[0], l, teinte="brique", pied=e[2]) for e, l in zip(ETATS, LEG)) + '</div>'
notes = '''<div class="fd-card"><h2 class="fd-section-title">Les choix que j'ai faits</h2><ul>
  <li><b>Deux façons d'entrer</b> : l'e-mail et le mot de passe pour la première fois, puis un code personnel à quatre chiffres sur un appareil partagé. En plein service, personne ne tape un mot de passe.</li>
  <li><b>L'erreur ne dit pas lequel des deux est faux</b>, par sécurité, mais elle dit quoi faire.</li>
  <li><b>La saisie est gardée après une erreur.</b></li>
  <li><b>C'est le seul écran aux couleurs de Feedy seul</b> : ici, on ne sait pas encore de quel restaurant il s'agit.</li>
</ul></div>
<div class="fd-card"><h2 class="fd-section-title">À savoir</h2><ul>
  <li>Pas de création de compte ici : un restaurant s'inscrit depuis le site de Feedy, et le gérant invite son équipe.</li>
  <li>La version PC reste à faire.</li>
</ul></div>'''
n = page("20-connexion.html", 20, "La connexion", "le socle", "toute l'équipe, sur téléphone",
         "L'entrée dans Feedy pour l'équipe du restaurant : la première connexion, puis le code personnel pour aller vite en service.", corps, notes)
d, f = artefact("20-connexion", "Connexion Feedy", ETATS, teinte="brique")
print("20", n, len(f))
