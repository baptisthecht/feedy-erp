"""Écran 20, version PC : la connexion (socle)."""
from _outil import *
def cadre(interieur):
    return f'''<div style="min-height:640px;background:var(--fd-tint);display:grid;place-items:center;padding:28px"><div style="width:400px;max-width:100%;display:flex;flex-direction:column;gap:18px">
      <img class="fd-logo-ink" src="logo-feedy-complet.svg" alt="feedy" style="height:30px;align-self:flex-start">
      <div style="background:var(--fd-bg);border-radius:var(--fd-r-sheet);padding:26px 28px;display:flex;flex-direction:column;gap:14px">{interieur}</div>
      <p style="margin:0;font-size:var(--fd-caption);color:var(--fd-tint-ink)">Pas encore de compte ? Un restaurant s'inscrit depuis le site de Feedy.</p></div></div>'''
def champ(i, lab, typ, val="", extra=""):
    return f'<div class="fd-field"><label for="{i}">{lab}</label><input class="fd-input" id="{i}" type="{typ}" value="{val}" {extra}></div>'
oubli = '<a href="#" style="color:var(--fd-ink);font-weight:600;align-self:flex-start">Mot de passe oublié ?</a>'
titre = lambda t, s: f'<div><h1 class="fd-screen-title">{t}</h1><p style="margin:4px 0 0;color:var(--fd-ink-soft)">{s}</p></div>'
p1 = cadre(titre("Bonjour", "Connectez-vous pour ouvrir votre restaurant.") + champ("a1", "Adresse e-mail", "email", "", 'autocomplete="username" placeholder="Ex. nom@restaurant.fr"') + champ("a2", "Mot de passe", "password", "", 'autocomplete="current-password"') + oubli +
           '<button class="fd-btn" type="button">Se connecter</button>')
p2 = cadre(titre("Bonjour", "Connectez-vous pour ouvrir votre restaurant.") + f'<div class="fd-banner fd-banner--alert">{ic("circle-x")}<div class="fd-banner-main"><b>L\'adresse ou le mot de passe ne correspond pas.</b><span>Vérifiez les deux, ou demandez un nouveau mot de passe.</span></div></div>' +
           champ("b1", "Adresse e-mail", "email", "ines@comptoir-des-halles.fr", 'autocomplete="username"') + champ("b2", "Mot de passe", "password", "motdepasse", 'autocomplete="current-password"') + oubli + '<button class="fd-btn" type="button">Se connecter</button>')
p3 = cadre(titre("C'est envoyé", "Regardez votre boîte de réception.") + f'<div class="fd-banner fd-banner--positive">{ic("mail-check")}<div class="fd-banner-main"><b>Un lien vous attend.</b><span>Nous l\'avons envoyé à ines@comptoir-des-halles.fr. Il reste valable 30 minutes.</span></div></div>' +
           '<button class="fd-btn fd-btn--secondary" type="button">Renvoyer le lien</button><a href="#" style="color:var(--fd-ink);font-weight:600;align-self:center">Revenir à la connexion</a>')
ETATS = [("Connexion", p1), ("Erreur", p2), ("Lien envoyé", p3)]
LEG = ["L'entrée sur PC.", "Les identifiants ne correspondent pas. La saisie est gardée.", "Après « Mot de passe oublié »."]
corps_page = '<div class="larges">' + "".join(large(e[1], e[0], l) for e, l in zip(ETATS, LEG)) + '</div>'
n = page("20-connexion-pc.html", 20, "La connexion, sur PC", "le socle", "le gérant, sur PC", "La version PC de la connexion : le même formulaire, posé au centre sur la teinte.", corps_page,
         notes_html(["<b>Pas de code personnel sur PC</b> : il sert aux appareils partagés en salle. Le PC du bureau reste connecté.", "<b>Aucune image décorative</b> : la teinte et le logo suffisent."],
                    ["La version téléphone est déjà validée.", "L'inscription d'un restaurant se fera depuis le site de Feedy, pas ici."]))
d, f = artefact_large("20-connexion-pc", "Connexion PC Feedy", ETATS)
print("20pc", n, len(f))
