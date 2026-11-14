#!/usr/bin/env python3
"""Deuxième tour (après les 46 commentaires de Baptist, 5 nov. 2026) : direction « Saison » retenue.
Données fictives (scénario de novembre). Génère systeme.html, accueil2.html, composants2.html, ecrans2.html."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gen import page, statusbar, ico, eur, courbe, OUT, NB, NBS  # noqa: E402

# ---------------------------------------------------------------- couleurs des mois (haut d'écran), clair et sombre
MOIS = [  # nom, teinte claire, encre sur la teinte, teinte sombre, encre sombre
    ("Janvier", "#DCE6F0", "#1E3346", "#1B2733", "#C9DAEA"),
    ("Février", "#F3D6DC", "#4A1E2A", "#2F1C21", "#EDC6CF"),
    ("Mars", "#DDE8CF", "#2E4220", "#212A1A", "#CFE0BD"),
    ("Avril", "#E3DCF2", "#352B52", "#24203A", "#D6CCF0"),
    ("Mai", "#F6E6A8", "#4A3B05", "#2E2810", "#EFDC94"),
    ("Juin", "#FBD9C2", "#5A2E12", "#33231A", "#F6C9AA"),
    ("Juillet", "#C9E6EE", "#123F4C", "#16282E", "#B5DCE7"),
    ("Août", "#EEDDBF", "#4B3815", "#2C2519", "#E8D2A8"),
    ("Septembre", "#E2E1C4", "#3D3C16", "#26261A", "#D6D4AE"),
    ("Octobre", "#F5D2A8", "#5A3008", "#33230F", "#F0C08C"),
    ("Novembre", "#F2CDBE", "#3A1D13", "#3A2119", "#F2CDBE"),
    ("Décembre", "#CFE0D6", "#173A2B", "#18281F", "#BFD8C9"),
]

# Base « Saison v2 » : Figtree pour le texte, Gabarito 800 pour titres et montants (centimes entiers)
S = dict(bg="#FFFFFF", bg2="#FAF8F5", surface="#FFFFFF", surface2="#F5F2EE", ink="#1B1714", ink2="#6F6760", sep="#EEE8E2",
         action="#1B1714", onAction="#FFFFFF", pos="#13734A", posBg="#DCEFE2", neg="#B42318", negBg="#FDE3DF", warn="#C2760C",
         body="Figtree", r=20, btn=20)
# Mode sombre : couleurs de la direction Nuit
N = dict(bg="#0E0F12", bg2="#0E0F12", surface="#17191E", surface2="#21242B", ink="#F4F4F6", ink2="#9B9DA6", sep="#262930",
         action="#FFB547", onAction="#141414", pos="#4BD48B", posBg="#163024", neg="#FF7A6B", negBg="#3A1C19", warn="#FFB547",
         body="Figtree", r=20, btn=20)

PASTEL = {"Courses": ("#E4F1DC", "#24361C"), "Essence": ("#FDE7D6", "#3E2412"), "Sorties": ("#FFF1C9", "#3A2E10"),
          "Shopping": ("#F3E1F1", "#3A2038"), "Vacances": ("#DDEBF7", "#1C2C3A"), "Cadeaux": ("#FBE0E0", "#3E1D1D"),
          "Salaire": ("#E3EEE6", "#1D3324"), "Loyer": ("#ECE7F6", "#2A2440")}
CATS = [("🛒", "Courses", 312.60, 400), ("⛽️", "Essence", 98.50, 120), ("🍻", "Sorties", 164.00, 150), ("🛍️", "Shopping", 45.00, 100)]
DAY = 21 / 30  # avancement du mois


def F(t):
    return f"'{t['body']}', -apple-system, sans-serif"


def vars_(t, m=10, dark=False):
    nom, tl, il, td, idk = MOIS[m]
    return (f"background:{t['bg']};color:{t['ink']};font-family:{F(t)};"
            f"--tint:{td if dark else tl};--tink:{idk if dark else il}")


def tint(m, dark=False):
    return MOIS[m][3] if dark else MOIS[m][1]


def tink(m, dark=False):
    return MOIS[m][4] if dark else MOIS[m][2]


def screen(t, inner, m=10, dark=False):
    return f'<div class="screen" style="{vars_(t, m, dark)}">{inner}</div>'


def pastel(cat, dark):
    p = PASTEL.get(cat, ("#EEE", "#333"))
    return p[1] if dark else p[0]


# ---------------------------------------------------------------- briques retenues
def head_bonjour(t, m=10, dark=False):
    ink = tink(m, dark)
    btn = lambda i: (f'<div style="width:40px;height:40px;border-radius:20px;background:rgba(255,255,255,{0.12 if dark else 0.55});'
                     f'display:flex;align-items:center;justify-content:center">{ico(i, 21, ink)}</div>')
    return (f'<div class="row" style="padding:6px 20px 0;gap:10px;color:{ink}">'
            f'<div style="width:44px;height:44px;border-radius:22px;background:linear-gradient(135deg,#C98B6E,#8C5A44);display:flex;align-items:center;justify-content:center;'
            f'font:800 16px Gabarito;color:#fff;border:2px solid rgba(255,255,255,.7)">CA</div>'
            f'<div style="flex:1"><div style="font:800 19px Gabarito">Bonjour Camille</div><div style="font:500 13px {F(t)};opacity:.75">mercredi 25 novembre</div></div>'
            f'{btn("eye")}{btn("bell")}</div>')


def tab_glass2(t, active="house", dark=False):
    glass = "rgba(30,32,38,.78)" if dark else "rgba(255,255,255,.78)"
    brd = "rgba(255,255,255,.10)" if dark else "rgba(0,0,0,.06)"
    items = ""
    for ic, lab in [("house", "Accueil"), ("list", "Transactions"), ("chart", "Budget"), ("target", "Épargnes")]:
        on = ic == active
        col = t["ink"] if on else t["ink2"]
        bg = ("rgba(255,255,255,.10)" if dark else t["surface2"]) if on else "transparent"
        items += (f'<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:2px;padding:6px 0;border-radius:22px;background:{bg}">'
                  f'{ico(ic, 24, col, 2.1 if on else 1.8)}<span style="font:600 10px \'SF Pro\', -apple-system;color:{col}">{lab}</span></div>')
    return (f'<div style="position:absolute;left:16px;right:16px;bottom:24px;display:flex;gap:10px;align-items:center">'
            f'<div style="flex:1;display:flex;padding:4px;border-radius:32px;background:{glass};border:1px solid {brd};box-shadow:0 8px 24px rgba(0,0,0,.10)">{items}</div>'
            f'<div style="width:62px;height:62px;border-radius:31px;background:{t["action"]};display:flex;align-items:center;justify-content:center;box-shadow:0 8px 24px rgba(0,0,0,.18)">'
            f'{ico("plus", 28, t["onAction"], 2.4)}</div></div>')


def fade(t):
    return f'<div style="position:absolute;left:0;right:0;bottom:0;height:130px;background:linear-gradient(to bottom, {t["bg"]}00, {t["bg"]} 72%)"></div>'


def arc(pct, size=64, stroke=7, color="#1B1714", track="#EEE8E2", over=0.0, over_color="#B42318", marker=None, marker_color=None):
    """Un seul arc de 240° (jauge). `over` : part de dépassement dessinée au-delà, en rouge. `marker` : repère du jour."""
    r = (size - stroke) / 2
    cx = cy = size / 2
    span = 240
    start = 150  # degrés, sens horaire depuis l'axe x

    def p(a):
        rad = math.radians(a)
        return cx + r * math.cos(rad), cy + r * math.sin(rad)

    def path(a0, a1):
        x0, y0 = p(a0)
        x1, y1 = p(a1)
        large = 1 if (a1 - a0) > 180 else 0
        return f"M{x0:.1f},{y0:.1f} A{r:.1f},{r:.1f} 0 {large} 1 {x1:.1f},{y1:.1f}"
    s = f'<svg width="{size}" height="{size}" viewBox="0 0 {size} {size}">'
    s += f'<path d="{path(start, start + span)}" fill="none" stroke="{track}" stroke-width="{stroke}" stroke-linecap="round"/>'
    fill = min(1, pct)
    if fill > 0.001:
        s += f'<path d="{path(start, start + span * fill)}" fill="none" stroke="{color}" stroke-width="{stroke}" stroke-linecap="round"/>'
    if over > 0:
        s += f'<path d="{path(start + span * 0.985, start + span * 0.985 + min(100, span * over))}" fill="none" stroke="{over_color}" stroke-width="{stroke}" stroke-linecap="round" opacity=".9"/>'
    if marker is not None:
        mx, my = p(start + span * marker)
        ix, iy = cx + (r - stroke) * math.cos(math.radians(start + span * marker)), cy + (r - stroke) * math.sin(math.radians(start + span * marker))
        ox, oy = cx + (r + stroke) * math.cos(math.radians(start + span * marker)), cy + (r + stroke) * math.sin(math.radians(start + span * marker))
        s += f'<line x1="{ix:.1f}" y1="{iy:.1f}" x2="{ox:.1f}" y2="{oy:.1f}" stroke="{marker_color or color}" stroke-width="2.2" stroke-linecap="round"/>'
    return s + "</svg>"


def envelope(t, e, n, s_, p, dark=False, style="arc", w=124, bg=None):
    left = p - s_
    over = left < 0
    pct = s_ / p if p else 0
    num_col = t["neg"] if over else t["ink"]
    card_bg = bg or (t["negBg"] if over else t["surface"])
    if style == "arc":
        g = arc(pct, 46, 5.5, t["ink"] if not over else t["neg"], t["sep"] if not dark else t["surface2"], over=max(0, pct - 1),
                over_color=t["neg"], marker=DAY, marker_color=t["ink2"])
        top = (f'<div style="position:relative;width:46px;height:46px">{g}<div class="emoji" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:19px">{e}</div></div>')
    else:
        top = f'<div class="emoji" style="font-size:24px">{e}</div>'
    bar = ""
    if style == "bar":
        bar = (f'<div style="position:relative;height:6px;border-radius:3px;background:{t["sep"] if not dark else t["surface2"]};margin-top:8px">'
               f'<div style="height:6px;border-radius:3px;width:{min(1, pct)*100:.0f}%;background:{t["neg"] if over else t["ink"]}"></div>'
               f'<div style="position:absolute;left:{DAY*100:.0f}%;top:-3px;width:2px;height:12px;background:{t["ink2"]};border-radius:1px"></div></div>')
    return (f'<div style="min-width:{w}px;width:{w}px;padding:13px;border-radius:{t["r"]}px;background:{card_bg};color:{t["ink"]}">{top}'
            f'<div style="font:600 14px {F(t)};margin-top:8px">{n}</div>'
            f'<div class="num" style="font:800 19px Gabarito;color:{num_col}">{eur(left)}</div>'
            f'<div style="font:500 12px {F(t)};color:{t["neg"] if over else t["ink2"]}">{"dépassé" if over else "restant"}</div>{bar}</div>')


def tx(t, e, lab, cat, amt, cleared, dark=False, sep=True):
    col = t["pos"] if amt > 0 else t["ink"]
    tick = ("" if cleared else f'<div style="width:8px;height:8px;border-radius:4px;background:{t["warn"]}"></div>')
    return (f'<div class="row" style="padding:10px 4px;color:{t["ink"]};{"border-bottom:1px solid " + t["sep"] if sep else ""}">'
            f'<div class="emoji" style="width:42px;height:42px;border-radius:14px;background:{pastel(cat, dark)};display:flex;align-items:center;justify-content:center;font-size:21px">{e}</div>'
            f'<div style="flex:1;min-width:0"><div style="font:600 16px {F(t)};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{lab}</div>'
            f'<div style="font:500 13px {F(t)};color:{t["ink2"]}">{cat}{"" if cleared else " · à pointer"}</div></div>'
            f'<div class="num" style="font:700 16px {F(t)};color:{col}">{eur(amt, sign=amt > 0)}</div>{tick}</div>')


def dayhead(t, d, tot):
    return f'<div class="row" style="padding:16px 4px 4px;font:700 13px {F(t)};color:{t["ink2"]}"><span>{d}</span><span class="sp"></span><span class="num">{tot}</span></div>'


def catbar(t, e, n, s_, p, dark=False, sep=True):
    left = p - s_
    over = left < 0
    pct = s_ / p
    fast = (not over) and pct > DAY
    col = t["neg"] if over else (t["warn"] if fast else t["ink"])
    track = t["surface2"] if dark else t["sep"]
    overw = ""
    if over:
        overw = (f'<div style="position:absolute;right:0;top:0;height:10px;width:{min(40, (pct-1)*100):.0f}%;border-radius:0 5px 5px 0;'
                 f'background:repeating-linear-gradient(135deg,{t["neg"]} 0 4px,{t["negBg"]} 4px 7px)"></div>')
    sub = "dépassé de " + eur(-left, cents=False) if over else ("un peu vite" if fast else "dans le rythme")
    return (f'<div style="padding:12px 4px;{"border-bottom:1px solid " + t["sep"] if sep else ""}">'
            f'<div class="row"><div class="emoji" style="width:34px;height:34px;border-radius:11px;background:{pastel(n, dark)};display:flex;align-items:center;justify-content:center;font-size:17px">{e}</div>'
            f'<span style="font:600 16px {F(t)}">{n}</span><span class="sp"></span>'
            f'<span class="num" style="font:800 18px Gabarito;color:{t["neg"] if over else t["ink"]}">{eur(left)}</span></div>'
            f'<div style="position:relative;height:10px;margin-top:9px;border-radius:5px;background:{track}">'
            f'<div style="height:10px;border-radius:5px;width:{min(1, pct)*100 if not over else 100*(1/pct):.0f}%;background:{col}"></div>{overw}'
            f'<div style="position:absolute;left:{DAY*100*(1/pct if over else 1):.0f}%;top:-3px;width:2px;height:16px;background:{t["ink"]};border-radius:1px"></div></div>'
            f'<div class="row" style="margin-top:5px;font:500 12px {F(t)};color:{t["neg"] if over else (t["warn"] if fast else t["ink2"])}"><span>{sub}</span><span class="sp"></span>'
            f'<span class="num" style="color:{t["ink2"]}">{eur(s_, cents=False)} / {eur(p, cents=False)}</span></div></div>')


def section_title(t, title, link=None, color=None):
    lk = f'<span style="font:600 15px {F(t)};color:{t["ink2"]}">{link}</span>' if link else ""
    return (f'<div class="row" style="padding:22px 20px 6px"><span style="font:800 21px Gabarito;color:{color or t["ink"]}">{title}</span>'
            f'<span class="sp"></span>{lk}</div>')


# ================================================================ ACCUEIL v2
def top_block(t, m, dark, height=360, content=""):
    return (f'<div style="position:absolute;left:0;right:0;top:0;height:{height}px;background:{tint(m, dark)}"></div>'
            f'<div style="position:absolute;left:0;right:0;top:{height}px;height:80px;background:linear-gradient({tint(m, dark)}, {t["bg"]})"></div>'
            f'<div style="position:relative;color:{tink(m, dark)}">{statusbar()}{head_bonjour(t, m, dark)}{content}</div>')


def month_numbers(t, m, dark, big=False):
    ink = tink(m, dark)
    return (f'<div style="padding:20px 20px 0"><div class="row"><span style="font:900 {54 if big else 44}px Gabarito;letter-spacing:-1.5px;line-height:1">{MOIS[m][0]}</span>'
            f'<span class="sp"></span><span style="font:600 14px {F(t)};opacity:.75;text-align:right">jour 21 sur 30<br>encore 10 jours</span></div>'
            f'<div class="row" style="margin-top:18px;gap:24px;align-items:flex-end">'
            f'<div><div style="font:500 14px {F(t)};opacity:.75">Solde réel</div><div class="num" style="font:800 30px Gabarito">1{NB}284,50{NBS}€</div></div>'
            f'<div><div style="font:500 14px {F(t)};opacity:.75">Résultat</div><div class="num" style="font:800 30px Gabarito;color:{t["pos"] if not dark else "#7CE3A8"}">+662,51{NBS}€</div></div></div>'
            f'<div style="font:600 14px {F(t)};margin-top:10px;opacity:.85">14,99 € par jour jusqu’au 4 déc. · à venir 1 134,10 €</div></div>')


def home_v2_a(t=S, m=10, dark=False):
    """Haut teinté qui se fond, enveloppes à arc, liste À pointer sans carte."""
    h = top_block(t, m, dark, 330, month_numbers(t, m, dark))
    env = "".join(envelope(t, *c, dark=dark) for c in [CATS[2], CATS[1], CATS[0], CATS[3]])
    h += (f'<div style="position:absolute;left:0;right:0;top:300px">'
          f'<div class="row" style="padding:0 20px 8px"><span style="font:800 21px Gabarito;color:{tink(m, dark)}">Enveloppes</span><span class="sp"></span>'
          f'<span style="font:600 15px {F(t)};color:{tink(m, dark)};opacity:.75">Tout voir</span></div>'
          f'<div class="row" style="gap:10px;padding:0 16px;overflow:hidden">{env}</div>'
          f'{section_title(t, "À pointer", "2 · 150,40 €")}'
          f'<div style="padding:0 16px">{tx(t, "🛒", "Carrefour", "Courses", -86.40, False, dark)}{tx(t, "🍻", "Le Vieux Port", "Sorties", -64.00, False, dark, sep=False)}</div></div>')
    return h + fade(t) + tab_glass2(t, dark=dark)


def home_v2_b(t=S, m=10, dark=False):
    """Variante : feuille blanche qui remonte, enveloppes en barres + repère du jour, résultat en grand."""
    ink = tink(m, dark)
    content = (f'<div style="padding:22px 20px 0"><div style="font:600 14px {F(t)};opacity:.75">{MOIS[m][0]} · jour 21 sur 30</div>'
               f'<div style="font:500 15px {F(t)};margin-top:12px;opacity:.8">Il vous reste</div>'
               f'<div class="num" style="font:900 60px Gabarito;letter-spacing:-2px;line-height:1">14,99{NBS}€</div>'
               f'<div style="font:600 15px {F(t)};opacity:.85">par jour pendant 10 jours</div>'
               f'<div style="display:flex;gap:3px;margin-top:16px">' + "".join(
                   f'<div style="flex:1;height:7px;border-radius:4px;background:{ink};opacity:{1 if i < 21 else .18}"></div>' for i in range(30)) + '</div></div>')
    h = top_block(t, m, dark, 300, content)
    h += (f'<div style="position:absolute;left:0;right:0;top:282px;bottom:0;background:{t["bg"]};border-radius:30px 30px 0 0">'
          f'<div class="row" style="padding:18px 20px 0;gap:24px">'
          f'<div><div style="font:500 13px {F(t)};color:{t["ink2"]}">Solde réel</div><div class="num" style="font:800 22px Gabarito">1{NB}284,50{NBS}€</div></div>'
          f'<div><div style="font:500 13px {F(t)};color:{t["ink2"]}">Résultat</div><div class="num" style="font:800 22px Gabarito;color:{t["pos"]}">+662,51{NBS}€</div></div></div>'
          f'{section_title(t, "Enveloppes", "Tout voir")}'
          f'<div class="row" style="gap:10px;padding:0 16px;overflow:hidden">' + "".join(envelope(t, *c, dark=dark, style="bar", bg=t["bg2"] if not (c[2] > c[3]) else None) for c in [CATS[2], CATS[1], CATS[0]]) + '</div>'
          f'{section_title(t, "À pointer", "2")}<div style="padding:0 16px">{tx(t, "🛒", "Carrefour", "Courses", -86.40, False, dark, sep=False)}</div></div>')
    return h + fade(t) + tab_glass2(t, dark=dark)


def home_v2_c(t=S, m=10, dark=False):
    """Variante : grand nom du mois, un seul arc global (budget du mois), enveloppes en liste."""
    ink = tink(m, dark)
    g = arc(0.80, 150, 12, ink, "rgba(255,255,255,.45)" if not dark else "rgba(255,255,255,.12)", marker=DAY, marker_color=ink)
    content = (f'<div class="row" style="padding:18px 20px 0;gap:14px">'
               f'<div style="position:relative;width:150px;height:150px">{g}<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center">'
               f'<div style="font:500 12px {F(t)};opacity:.75">reste</div><div class="num" style="font:800 26px Gabarito;line-height:1.1">150{NBS}€</div><div style="font:500 12px {F(t)};opacity:.75">sur 770 €</div></div></div>'
               f'<div style="flex:1"><div style="font:900 40px Gabarito;letter-spacing:-1px;line-height:1">{MOIS[m][0]}</div>'
               f'<div style="font:600 13px {F(t)};opacity:.75;margin-top:4px">jour 21 sur 30</div>'
               f'<div style="font:500 13px {F(t)};opacity:.75;margin-top:12px">Solde réel</div><div class="num" style="font:800 22px Gabarito">1{NB}284,50{NBS}€</div>'
               f'<div class="num" style="font:700 15px {F(t)};color:{t["pos"] if not dark else "#7CE3A8"}">+662,51 € ce mois</div></div></div>')
    h = top_block(t, m, dark, 300, content)
    h += (f'<div style="position:absolute;left:0;right:0;top:330px">{section_title(t, "Enveloppes", "Tout voir")}'
          f'<div style="padding:0 16px">{catbar(t, *CATS[2], dark=dark)}{catbar(t, *CATS[1], dark=dark)}{catbar(t, *CATS[0], dark=dark, sep=False)}</div></div>')
    return h + fade(t) + tab_glass2(t, dark=dark)


# ================================================================ ÉCRANS v2
def transactions_v2(t=S, m=10, dark=False):
    h = (f'<div style="position:absolute;left:0;right:0;top:0;height:190px;background:linear-gradient({tint(m, dark)} 60%, {t["bg"]})"></div>'
         f'<div style="position:relative;color:{tink(m, dark)}">{statusbar()}'
         f'<div class="row" style="padding:8px 20px 0"><span style="font:800 32px Gabarito">Transactions</span><span class="sp"></span>{ico("search", 24, tink(m, dark))}</div>'
         f'<div class="row" style="gap:8px;padding:12px 16px 0">' + "".join(
             f'<span style="padding:8px 14px;border-radius:18px;font:600 14px {F(t)};white-space:nowrap;{"background:" + tink(m, dark) + ";color:" + tint(m, dark) if i == 0 else "background:rgba(255,255,255," + ("0.12" if dark else "0.6") + ")"}">{x}</span>'
             for i, x in enumerate(["Novembre", "À pointer · 2", "Dépenses", "Revenus"])) + '</div></div>')
    h += (f'<div style="position:relative;padding:6px 16px 0">'
          + dayhead(t, "Aujourd’hui", "−86,40 €") + tx(t, "🛒", "Carrefour", "Courses", -86.40, False, dark, sep=False)
          + dayhead(t, "Mardi 24 nov.", "−48,50 €") + tx(t, "⛽️", "TotalEnergies", "Essence", -48.50, True, dark, sep=False)
          + dayhead(t, "Lundi 23 nov.", "+32,00 €") + tx(t, "🛍️", "Retour Zara", "Shopping", 32.00, True, dark, sep=False)
          + dayhead(t, "Dimanche 22 nov.", "−64,00 €") + tx(t, "🍻", "Le Vieux Port", "Sorties", -64.00, False, dark, sep=False)
          + dayhead(t, "Vendredi 20 nov.", "−250,00 €") + tx(t, "🏖️", "Épargne vacances", "Vacances", -100.00, True, dark)
          + tx(t, "🛟", "Fonds d’urgence", "Vacances", -150.00, True, dark, sep=False) + '</div>')
    # ligne glissée (pointage) en démonstration
    return h + fade(t) + tab_glass2(t, "list", dark)


def budget_v2(t=S, m=10, dark=False):
    h = (f'<div style="position:absolute;left:0;right:0;top:0;height:330px;background:linear-gradient({tint(m, dark)} 75%, {t["bg"]})"></div>'
         f'<div style="position:relative;color:{tink(m, dark)}">{statusbar()}'
         f'<div class="row" style="padding:8px 20px 0"><span style="font:800 32px Gabarito">Budget</span><span class="sp"></span>'
         f'<span style="font:600 15px {F(t)};opacity:.8">‹ {MOIS[m][0].lower()} ›</span></div>')
    # total
    h += (f'<div class="row" style="padding:16px 20px 0;align-items:flex-end;gap:18px">'
          f'<div><div style="font:500 14px {F(t)};opacity:.75">Dépensé sur le variable</div>'
          f'<div class="num" style="font:800 36px Gabarito;letter-spacing:-1px">620,10{NBS}€<span style="font:600 16px {F(t)};opacity:.7"> / 770 €</span></div></div></div>')
    # petit graphique (repris de Nuit, compact)
    bars = ""
    for e, n, s_, p in CATS:
        over = s_ > p
        bars += (f'<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px">'
                 f'<div style="height:74px;width:100%;display:flex;align-items:flex-end;justify-content:center;gap:3px">'
                 f'<div style="width:12px;height:{p/400*74:.0f}px;border-radius:4px;background:rgba(255,255,255,{0.12 if dark else 0.55})"></div>'
                 f'<div style="width:12px;height:{s_/400*74:.0f}px;border-radius:4px;background:{t["neg"] if over else tink(m, dark)}"></div></div>'
                 f'<span class="emoji" style="font-size:15px">{e}</span></div>')
    h += f'<div class="row" style="padding:12px 24px 0;gap:6px">{bars}</div></div>'
    h += (f'<div style="position:relative;padding:4px 16px 0">'
          f'<div class="row" style="padding:16px 4px 2px"><span style="font:800 20px Gabarito">Dépenses variables</span><span class="sp"></span>'
          f'<span class="num" style="font:700 15px {F(t)}">reste 150,03 €</span></div>'
          + "".join(catbar(t, *c, dark=dark, sep=i < 3) for i, c in enumerate(CATS))
          + f'<div class="row" style="padding:18px 4px 2px"><span style="font:800 20px Gabarito">Factures</span><span class="sp"></span>'
          f'<span class="num" style="font:700 15px {F(t)}">4 sur 5 · 1 167,40 €</span></div></div>')
    return h + fade(t) + tab_glass2(t, "chart", dark)


def keypad2(t, dark=False, ok="Enregistrer"):
    keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "⌫"]
    kb = t["surface"] if not dark else t["surface2"]
    cells = "".join(f'<div style="height:52px;border-radius:16px;background:{kb};display:flex;align-items:center;justify-content:center;font:600 26px {F(t)}">'
                    f'{k if k != "⌫" else ico("delete", 26, t["ink"], 1.8)}</div>' for k in keys)
    ops = "".join(f'<div style="flex:1;height:38px;border-radius:12px;display:flex;align-items:center;justify-content:center;font:700 20px {F(t)};color:{t["ink2"]}">{o}</div>' for o in ["+", "−", "×", "÷"])
    return (f'<div style="position:absolute;left:0;right:0;bottom:0;padding:8px 10px 30px;background:{t["bg2"] if not dark else t["surface"]};border-radius:28px 28px 0 0">'
            f'<div class="row" style="gap:6px;margin-bottom:6px">{ops}</div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">{cells}</div>'
            f'<div style="margin-top:8px;height:54px;border-radius:{t["btn"]}px;background:{t["action"]};color:{t["onAction"]};display:flex;align-items:center;justify-content:center;font:700 17px {F(t)}">{ok}</div></div>')


def sheet_bar(t, title, left="Annuler", dark=False, m=10):
    c = tink(m, dark)
    return (f'<div style="width:38px;height:5px;border-radius:3px;background:{c};opacity:.25;margin:10px auto 0"></div>'
            f'<div class="row" style="padding:10px 16px 0;color:{c}"><div style="padding:9px 15px;border-radius:20px;background:rgba(255,255,255,{0.12 if dark else 0.6});font:600 16px {F(t)}">{left}</div>'
            f'<span class="sp"></span></div><div style="position:absolute;left:0;right:0;top:27px;text-align:center;font:700 17px {F(t)};white-space:nowrap;color:{c};pointer-events:none">{title}</div>')


def saisie_v2(t=S, m=10, dark=False):
    c = tink(m, dark)
    h = (f'<div style="position:absolute;left:0;right:0;top:0;height:330px;background:{tint(m, dark)}"></div>'
         f'<div style="position:relative;color:{c}">{sheet_bar(t, "Nouvelle dépense", dark=dark, m=m)}'
         f'<div style="text-align:center;padding:18px 0 0"><div class="num" style="font:800 64px Gabarito;letter-spacing:-2px">86,40<span style="opacity:.5">{NBS}€</span></div>'
         f'<div class="row" style="justify-content:center;gap:8px;margin-top:8px">' + "".join(
             f'<span style="padding:7px 12px;border-radius:14px;background:rgba(255,255,255,{0.12 if dark else 0.6});font:600 14px {F(t)}">{x}</span>' for x in ["Aujourd’hui ▾", "Compte courant ▾", "🎙"]) + '</div>'
         f'<div style="margin:16px 16px 0;display:flex;padding:3px;border-radius:14px;background:rgba(255,255,255,{0.10 if dark else 0.45})">' + "".join(
             f'<div style="flex:1;padding:8px 0;text-align:center;border-radius:11px;font:700 14px {F(t)};{"background:" + t["surface"] + ";color:" + t["ink"] if i == 1 else ""}">{x}</div>' for i, x in enumerate(["Revenu", "Dépense", "Épargne", "Plus…"])) + '</div></div></div>')
    cats = "".join(f'<div class="emoji" style="min-width:66px;height:70px;border-radius:18px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;font-size:24px;'
                   f'background:{t["action"] if i == 0 else pastel(n, dark)};">{e}<span style="font:700 11px {F(t)};color:{t["onAction"] if i == 0 else t["ink"]}">{n}</span></div>'
                   for i, (e, n) in enumerate([("🛒", "Courses"), ("⛽️", "Essence"), ("🍻", "Sorties"), ("🛍️", "Shopping"), ("🎁", "Cadeaux")]))
    h += f'<div class="row" style="position:relative;gap:8px;padding:14px 16px 0;overflow:hidden">{cats}</div>'
    h += f'<div style="position:relative;margin:10px 16px 0;padding:12px 14px;border-radius:14px;background:{t["surface2"]};color:{t["ink2"]};font:500 16px {F(t)}">Carrefour</div>'
    return h + keypad2(t, dark)


def saisie2_step1(t=S, m=10, dark=False):
    c = tink(m, dark)
    h = (f'<div style="position:absolute;inset:0;background:{tint(m, dark)}"></div>'
         f'<div style="position:relative;color:{c}">{sheet_bar(t, "Étape 1 sur 2", dark=dark, m=m)}'
         f'<div style="padding:60px 0 0;text-align:center"><div style="font:600 16px {F(t)};opacity:.75">Combien ?</div>'
         f'<div class="num" style="font:900 84px Gabarito;letter-spacing:-3px;line-height:1.1">86,40<span style="opacity:.45">{NBS}€</span></div>'
         f'<div style="font:600 14px {F(t)};opacity:.7">sortie du compte courant · aujourd’hui</div></div></div>')
    return h + keypad2(t, dark, "Suivant")


def saisie2_step2(t=S, m=10, dark=False):
    c = tink(m, dark)
    h = (f'<div style="position:absolute;left:0;right:0;top:0;height:200px;background:linear-gradient({tint(m, dark)} 60%, {t["bg"]})"></div>'
         f'<div style="position:relative;color:{c}">{sheet_bar(t, "Étape 2 sur 2", "Retour", dark, m)}'
         f'<div style="padding:18px 20px 0"><div class="num" style="font:800 36px Gabarito">86,40{NBS}€</div><div style="font:800 24px Gabarito;margin-top:6px">C’était pour quoi ?</div></div></div>')
    data = [("🛒", "Courses", "reste 87 €"), ("⛽️", "Essence", "reste 21 €"), ("🍻", "Sorties", "dépassé"), ("🛍️", "Shopping", "reste 55 €"),
            ("🎁", "Cadeaux", "aucun budget"), ("🏠", "Loyer", "payé"), ("⚡️", "Électricité", "payé"), ("🚗", "Crédit auto", "payé"), ("➕", "Nouvelle", "")]
    grid = "".join(f'<div class="emoji" style="height:98px;border-radius:{t["r"]}px;background:{t["action"] if i == 0 else pastel(n, dark) if n in PASTEL else t["surface2"]};'
                   f'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-size:32px">{e}'
                   f'<span style="font:700 14px {F(t)};color:{t["onAction"] if i == 0 else t["ink"]}">{n}</span>'
                   f'<span style="font:600 11px {F(t)};color:{t["onAction"] if i == 0 else (t["neg"] if r == "dépassé" else t["ink2"])}">{r}</span></div>' for i, (e, n, r) in enumerate(data))
    h += f'<div style="position:relative;display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:18px 16px 0">{grid}</div>'
    h += (f'<div style="position:absolute;left:16px;right:16px;bottom:34px;height:56px;border-radius:{t["btn"]}px;background:{t["action"]};color:{t["onAction"]};'
          f'display:flex;align-items:center;justify-content:center;font:700 17px {F(t)}">Enregistrer dans Courses</div>')
    return h


def plus_v2(t=S, m=10, dark=False):
    c = tink(m, dark)
    h = (f'<div style="position:absolute;left:0;right:0;top:0;height:250px;background:linear-gradient({tint(m, dark)} 65%, {t["bg"]})"></div>'
         f'<div style="position:relative;color:{c}">{sheet_bar(t, "", "Fermer", dark, m)}'
         f'<div class="row" style="padding:12px 20px 0;gap:12px"><div style="width:58px;height:58px;border-radius:29px;background:linear-gradient(135deg,#C98B6E,#8C5A44);'
         f'display:flex;align-items:center;justify-content:center;font:800 20px Gabarito;color:#fff;border:2px solid rgba(255,255,255,.7)">CA</div>'
         f'<div style="flex:1"><div style="font:800 22px Gabarito">Camille</div><div style="font:500 13px {F(t)};opacity:.75">Espace Foyer · partagé avec Lola</div></div>{ico("chev", 18, c, 2.4)}</div></div>')
    tiles = [("wallet", "Comptes"), ("chart", "Prévisionnel"), ("cal", "Calendrier"), ("doc", "Mémo"), ("credit", "Crédits & dettes"), ("repeat", "Récurrences"),
             ("spark", "Statistiques"), ("target", "Santé financière"), ("flag", "Défis"), ("bolt", "Et si…"), ("repeat", "Abonnements")]
    cells = "".join(f'<div style="height:96px;padding:14px;border-radius:{t["r"]}px;background:{t["surface2"] if not dark else t["surface"]};display:flex;flex-direction:column;justify-content:space-between">'
                    f'{ico(i, 24, t["ink"], 1.9)}<span style="font:700 14px {F(t)};line-height:1.15">{n}</span></div>' for i, n in tiles)
    h += f'<div style="position:relative;display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:22px 16px 0">{cells}</div>'
    h += (f'<div style="position:relative;padding:20px 20px 6px;font:800 19px Gabarito">Réglages</div>'
          f'<div style="position:relative;margin:0 16px;padding:0 4px">' + "".join(
              f'<div class="row" style="padding:13px 0;border-bottom:1px solid {t["sep"]};font:500 16px {F(t)}"><span>{a}</span><span class="sp"></span><span style="color:{t["ink2"]}">{b}</span>{ico("chev", 14, t["ink2"], 2.4)}</div>'
              for a, b in [("Cycle budgétaire", "du 5 au 4"), ("Catégories", "14")]) + '</div>')
    return h


def bilan_v2(t=S, m=10, dark=False, page=1):
    c = tink(m, dark)
    bars = "".join(f'<div style="flex:1;height:3px;border-radius:2px;background:{c};opacity:{1 if i < page else .2}"></div>' for i in range(5))
    h = f'<div style="position:absolute;inset:0;background:{tint(m, dark)}"></div><div style="position:relative;color:{c}">{statusbar()}<div class="row" style="gap:4px;padding:4px 16px 0">{bars}</div>'
    if page == 2:
        h += (f'<div style="padding:40px 28px 0"><div style="font:600 16px {F(t)};opacity:.75">Novembre 2026</div>'
              f'<div style="font:900 44px/1.02 Gabarito;letter-spacing:-1px;margin-top:8px">Vous avez mis de côté 250{NBS}€.</div>'
              f'<div style="font:500 18px/1.4 {F(t)};margin-top:12px;opacity:.8">10 % de vos revenus. Le mois dernier : 8 %.</div></div>')
        goals = [("🛟", "Fonds d’urgence", 3200, 5000, "+150 €"), ("🏖️", "Vacances", 1850, 2500, "+100 €"), ("🎄", "Noël", 600, 800, "+0 €")]
        rows = ""
        for e, n, v, g, d in goals:
            pct = v / g
            rows += (f'<div style="padding:12px 0"><div class="row"><span class="emoji" style="font-size:22px">{e}</span><span style="font:700 17px {F(t)}">{n}</span><span class="sp"></span>'
                     f'<span class="num" style="font:800 17px Gabarito">{d}</span></div>'
                     f'<div style="display:flex;gap:3px;margin-top:9px">' + "".join(
                         f'<div style="flex:1;height:10px;border-radius:3px;background:{c};opacity:{1 if i < round(pct * 20) else .18}"></div>' for i in range(20)) + '</div>'
                     f'<div class="row" style="margin-top:5px;font:600 13px {F(t)};opacity:.75"><span>{int(pct * 100)} %</span><span class="sp"></span><span class="num">{eur(v, cents=False)} / {eur(g, cents=False)}</span></div></div>')
        h += f'<div style="padding:26px 28px 0">{rows}</div>'
    else:
        h += (f'<div style="padding:40px 28px 0"><div style="font:600 16px {F(t)};opacity:.75">Novembre 2026</div>'
              f'<div style="font:900 44px/1.02 Gabarito;letter-spacing:-1px;margin-top:8px">Un mois dans le vert.</div>'
              f'<div style="font:500 18px/1.4 {F(t)};margin-top:12px;opacity:.8">Vous terminez avec 152 € de mieux que prévu.</div>'
              f'<div class="num" style="font:900 92px Gabarito;letter-spacing:-4px;line-height:1;margin-top:40px">+662<span style="font-size:44px">,51{NBS}€</span></div>'
              f'<div style="font:600 15px {F(t)};opacity:.75;margin-top:6px">résultat réel du mois</div></div>'
              f'<div class="row" style="padding:40px 28px 0;gap:10px">' + "".join(
                  f'<div style="flex:1;padding:14px;border-radius:18px;background:rgba(255,255,255,{0.10 if dark else 0.5})"><div class="emoji" style="font-size:22px">{e}</div>'
                  f'<div style="font:800 20px Gabarito;margin-top:6px">{v}</div><div style="font:600 12px {F(t)};opacity:.75">{lab}</div></div>'
                  for e, v, lab in [("📅", "9", "jours sans dépense"), ("🍻", "−14 €", "seul dépassement"), ("🧾", "17", "transactions")]) + '</div>')
    h += (f'<div class="row" style="position:absolute;left:20px;right:20px;top:760px;gap:10px">'
          f'<div style="flex:1;padding:15px;border-radius:{t["btn"]}px;border:1.5px solid {c};opacity:.8;text-align:center;font:700 16px {F(t)}">Masquer les montants</div>'
          f'<div style="padding:15px 22px;border-radius:{t["btn"]}px;background:{c};color:{tint(m, dark)};font:700 16px {F(t)}">Partager</div></div></div>')
    return h


def stats_v2(t=N, m=10, dark=True):
    """Le schéma de la direction Nuit réutilisé dans Statistiques (sombre)."""
    h = statusbar() + (f'<div class="row" style="padding:8px 20px 0"><span style="font:800 30px Gabarito">Statistiques</span></div>'
                       f'<div style="padding:16px 20px 0"><div style="font:500 15px {F(t)};color:{t["ink2"]}">Solde réel · compte courant</div>'
                       f'<div class="num" style="font:800 46px Gabarito;letter-spacing:-1.5px">1{NB}284,50{NBS}€</div>'
                       f'<span style="padding:4px 10px;border-radius:12px;background:{t["posBg"]};color:{t["pos"]};font:700 13px {F(t)}">+662,51 € ce mois</span></div>')
    h += f'<div style="padding:18px 10px 0">{courbe(370, 150, t["action"], "#4A4D57", t["action"], fill="rgba(255,181,71,.10)")}</div>'
    h += (f'<div class="row" style="justify-content:center;gap:4px;padding:6px 0 0">' + "".join(
        f'<div style="padding:7px 14px;border-radius:16px;font:600 14px {F(t)};{"background:" + t["surface2"] if i == 1 else "color:" + t["ink2"]}">{x}</div>' for i, x in enumerate(["7 j", "Mois", "3 mois", "1 an"])) + '</div>')
    h += (f'<div class="row" style="padding:22px 16px 0;gap:10px">' + "".join(
        f'<div style="flex:1;padding:14px;border-radius:{t["r"]}px;background:{t["surface"]}"><div style="font:500 13px {F(t)};color:{t["ink2"]}">{a}</div>'
        f'<div class="num" style="font:800 22px Gabarito;color:{c}">{b}</div></div>'
        for a, b, c in [("Revenus", "2 482 €", t["ink"]), ("Dépenses", "1 819 €", t["ink"]), ("Épargne", "10 %", t["action"])]) + '</div>')
    return h + fade(t) + tab_glass2(t, "chart", True)


# ================================================================ PLANCHES
def card(title, why, inner_screen):
    return (f'<div class="capture" style="display:flex;flex-direction:column;gap:12px;width:390px">'
            f'<div style="font:800 22px Gabarito;color:#111">{title}</div>'
            f'<div style="font:400 14px/1.4 Inter;color:#555;height:60px">{why}</div>{inner_screen}</div>')


def board(title, note, items, width=1560):
    cells = "".join(f'<div style="width:{w}px;display:flex;flex-direction:column;gap:10px"><div style="font:700 15px Inter;color:#111">{lab}</div>'
                    f'<div style="font:400 13px/1.4 Inter;color:#777;min-height:36px">{why}</div><div>{html}</div></div>' for lab, why, html, w in items)
    return (f'<div class="capture" style="width:{width}px;padding:40px;border-radius:32px;background:#fff">'
            f'<div style="font:900 36px Gabarito;color:#111">{title}</div><div style="font:400 15px Inter;color:#666;margin:6px 0 28px">{note}</div>'
            f'<div style="display:flex;flex-wrap:wrap;gap:36px 40px">{cells}</div></div>')


def build_system():
    # récap des choix
    rows = [("Direction", "Saison : le haut de chaque écran prend la couleur du mois et se fond dans le blanc ; peu de cartes."),
            ("Police du texte", "Figtree (retenue). Gabarito 800 pour les titres et les montants, centimes entiers (« ça oui »)."),
            ("Barre d'onglets", "Verre iOS 27 + bouton « + » séparé (retenue)."),
            ("Ligne de transaction", "Emoji sur pastel de catégorie + regroupement par jour + glisser pour pointer (retenus)."),
            ("Catégorie de budget", "Barre + repère du jour, dépassement visible (retenu) ; anneaux remplacés par un seul arc."),
            ("Enveloppes", "Les petites cartes de la direction Beurre (aimées), avec un arc."),
            ("Mode sombre", "Couleurs de la direction Nuit (aimées) ; son graphique réutilisé dans Statistiques."),
            ("Boutons", "Rayon 20 : entre la pilule (28) et le rectangle (14)."),
            ("Écartés", "Natif iOS, Encre, Pêche, grand chiffre seul, courbe sur l'accueil, jauges verticales.")]
    recap = "".join(f'<div class="row" style="padding:14px 0;border-top:1px solid #eee;align-items:flex-start;gap:24px"><div style="width:220px;font:800 18px Gabarito">{a}</div>'
                    f'<div style="flex:1;font:400 16px/1.5 Figtree;color:#333">{b}</div></div>' for a, b in rows)
    recap = (f'<div class="capture" style="width:1100px;padding:48px;border-radius:32px;background:#fff">'
             f'<div style="font:900 48px Gabarito;letter-spacing:-1px">Deuxième tour : ce que je retiens de tes 46 commentaires</div>'
             f'<div style="font:400 17px Figtree;color:#666;margin:10px 0 20px">Les sections 0 à 5 sont inchangées. Tout ce qui suit part de tes choix.</div>{recap}</div>')
    # palette des 12 mois
    sw = ""
    for nom, tl, il, td, idk in MOIS:
        sw += (f'<div style="width:150px;display:flex;flex-direction:column;gap:6px">'
               f'<div style="height:96px;border-radius:18px;background:{tl};color:{il};padding:12px;font:900 20px Gabarito">{nom}<div style="font:600 12px Figtree;opacity:.75;margin-top:2px">1 284,50 €</div></div>'
               f'<div style="height:64px;border-radius:18px;background:{td};color:{idk};padding:12px;font:900 16px Gabarito">{nom}<div style="font:600 11px Figtree;opacity:.75">sombre</div></div>'
               f'<div style="font:500 11px Inter;color:#777">{tl} · {td}</div></div>')
    pal = (f'<div class="capture" style="width:2100px;padding:48px;border-radius:32px;background:#fff">'
           f'<div style="font:900 40px Gabarito">Une couleur par mois</div>'
           f'<div style="font:400 16px Figtree;color:#666;margin:8px 0 28px">Teintes douces (aucune ne se confond avec le vert ou le rouge des statuts), une version claire et une sombre. '
           f'Le mois suit le cycle budgétaire : « Novembre » = du 5 nov. au 4 déc.</div><div style="display:flex;gap:18px">{sw}</div></div>')
    # boutons rayon 20 + variantes 18/22
    btns = ""
    for r in (16, 18, 20, 22, 24):
        btns += (f'<div style="width:240px;display:flex;flex-direction:column;gap:10px"><div style="font:700 14px Inter">Rayon {r}{" (proposé)" if r == 20 else ""}</div>'
                 f'<div style="height:56px;border-radius:{r}px;background:#1B1714;color:#fff;display:flex;align-items:center;justify-content:center;font:700 17px Figtree">Enregistrer</div>'
                 f'<div style="height:48px;border-radius:{r - 4}px;border:1.5px solid #1B1714;display:flex;align-items:center;justify-content:center;font:700 16px Figtree">Annuler</div>'
                 f'<div style="padding:22px;border-radius:{r + 4}px;background:#FAF8F5;text-align:center"><div class="emoji" style="font-size:36px">🧾</div>'
                 f'<div style="font:800 17px Gabarito;margin-top:6px">Aucune transaction</div><div style="font:500 13px Figtree;color:#6F6760">Ajoutez la première.</div>'
                 f'<div style="margin-top:10px;display:inline-block;padding:11px 18px;border-radius:{r - 4}px;background:#1B1714;color:#fff;font:700 14px Figtree">Ajouter</div></div></div>')
    btn = (f'<div class="capture" style="width:1400px;padding:48px;border-radius:32px;background:#fff"><div style="font:900 40px Gabarito">Boutons : le juste milieu</div>'
           f'<div style="font:400 16px Figtree;color:#666;margin:8px 0 28px">Tu n’aimais ni la pilule (28) ni le rectangle (14). Cinq crans entre les deux, appliqués au bouton principal, au secondaire et à l’état vide.</div>'
           f'<div style="display:flex;gap:30px">{btns}</div></div>')
    open(os.path.join(OUT, "systeme.html"), "w").write(page(recap + pal + btn))


def build_home2():
    items = [
        card("Accueil Saison v2 — A", "Bonjour Camille en tête, chiffres du mois sur la teinte, enveloppes à arc (dépassement en rouge, trait = jour 21), À pointer sans carte.", screen(S, home_v2_a())),
        card("Accueil Saison v2 — B", "« Combien par jour » en grand avec les 30 points du mois (tu les aimais), feuille blanche qui remonte, enveloppes avec barre + repère.", screen(S, home_v2_b())),
        card("Accueil Saison v2 — C", "Un seul arc pour tout le budget variable du mois, puis les enveloppes en lignes avec repère du jour et dépassement visible.", screen(S, home_v2_c())),
        card("A en mode sombre", "Couleurs Nuit, novembre en brique sombre.", screen(N, home_v2_a(N, 10, True), dark=True)),
        card("A en décembre", "Même écran, le mois change : la teinte suit (sapin).", screen(S, home_v2_a(S, 11), 11)),
        card("A en mai", "Pour juger la palette sur un mois clair.", screen(S, home_v2_a(S, 4), 4)),
        card("C en mode sombre", "", screen(N, home_v2_c(N, 10, True), dark=True)),
    ]
    open(os.path.join(OUT, "accueil2.html"), "w").write(page("".join(items)))


def build_components2():
    t = S
    w = lambda x, bg="#fff": f'<div style="width:360px;padding:12px;border-radius:24px;background:{bg};font-family:Figtree;color:{t["ink"]}">{x}</div>'
    # un seul arc : variantes
    a1 = w('<div class="row" style="gap:10px;overflow:hidden">' + "".join(envelope(t, *c) for c in CATS[:3]) + '</div>', "#FAF8F5")
    big = arc(0.80, 200, 14, t["ink"], t["sep"], marker=DAY, marker_color=t["ink2"])
    a2 = w(f'<div style="position:relative;width:200px;height:200px;margin:0 auto">{big}<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center">'
           f'<div style="font:500 13px Figtree;color:#6F6760">reste</div><div style="font:800 34px Gabarito">150{NBS}€</div><div style="font:500 13px Figtree;color:#6F6760">sur 770 € · jour 21</div></div></div>')
    # arc segmenté par catégorie
    segs = ""
    r, cx, cy, sw_ = 84, 100, 100, 16
    start, span = 150, 240
    tot = sum(p for _, _, _, p in CATS)
    a0 = start
    colors = ["#5C8A4E", "#D08A4E", "#B42318", "#A86BA0"]
    for (e, n, s_, p), col in zip(CATS, colors):
        seg = span * p / tot
        fill = min(1, s_ / p)
        def pa(x0, x1):
            p0 = (cx + r * math.cos(math.radians(x0)), cy + r * math.sin(math.radians(x0)))
            p1 = (cx + r * math.cos(math.radians(x1)), cy + r * math.sin(math.radians(x1)))
            return f"M{p0[0]:.1f},{p0[1]:.1f} A{r},{r} 0 {1 if x1 - x0 > 180 else 0} 1 {p1[0]:.1f},{p1[1]:.1f}"
        segs += f'<path d="{pa(a0 + 1.5, a0 + seg - 1.5)}" stroke="{col}" stroke-opacity=".22" stroke-width="{sw_}" fill="none"/>'
        segs += f'<path d="{pa(a0 + 1.5, a0 + 1.5 + (seg - 3) * fill)}" stroke="{col}" stroke-width="{sw_}" fill="none"/>'
        a0 += seg
    a3 = w(f'<div style="position:relative;width:200px;height:200px;margin:0 auto"><svg width="200" height="200">{segs}</svg>'
           f'<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center"><div style="font:800 30px Gabarito">620{NBS}€</div>'
           f'<div style="font:500 13px Figtree;color:#6F6760">dépensés sur 770 €</div></div></div>'
           '<div class="row" style="justify-content:center;gap:12px;font:600 12px Figtree;color:#6F6760">🛒 Courses ⛽️ Essence 🍻 Sorties 🛍️ Shopping</div>')
    # demi-arc horizontal par catégorie
    def half(e, n, s_, p):
        pct = s_ / p
        over = pct > 1
        rr = 40
        def pa(f):
            ang = math.radians(180 + 180 * min(1, f))
            return 50 + rr * math.cos(ang), 50 + rr * math.sin(ang)
        x1, y1 = pa(pct)
        mx, my = pa(DAY)
        return (f'<div style="flex:1;text-align:center"><svg width="100" height="58" viewBox="0 0 100 58"><path d="M10,50 A40,40 0 0 1 90,50" stroke="{t["sep"]}" stroke-width="8" fill="none" stroke-linecap="round"/>'
                f'<path d="M10,50 A40,40 0 0 1 {x1:.1f},{y1:.1f}" stroke="{t["neg"] if over else t["ink"]}" stroke-width="8" fill="none" stroke-linecap="round"/>'
                f'<circle cx="{mx:.1f}" cy="{my:.1f}" r="3" fill="#fff" stroke="{t["ink2"]}" stroke-width="2"/></svg>'
                f'<div class="emoji" style="margin-top:-26px;font-size:18px">{e}</div><div style="font:800 15px Gabarito;margin-top:4px;color:{t["neg"] if over else t["ink"]}">{eur(p - s_, cents=False)}</div>'
                f'<div style="font:500 11px Figtree;color:#6F6760">{n}</div></div>')
    a4 = w('<div class="row" style="gap:4px">' + "".join(half(*c) for c in CATS) + '</div>')
    arcs = board("Un seul arc (au lieu de 4 anneaux)", "Quatre façons de lire « un seul arc ». Dans toutes : le trait / point = où on devrait être au jour 21 ; le rouge montre le dépassement.",
                 [("Arc dans chaque enveloppe", "Les petites cartes Beurre, l'arc autour de l'emoji. Sorties déborde en rouge.", a1, 360),
                  ("Un arc pour tout le mois", "Une seule jauge : ce qui reste sur tout le variable.", a2, 360),
                  ("Un arc découpé par catégorie", "Un seul arc, chaque catégorie a sa part ; la partie pleine = dépensé.", a3, 360),
                  ("Demi-arcs alignés", "Un demi-arc par catégorie, plus lisible que l'anneau complet.", a4, 360)])
    # enveloppes : variantes
    e1 = w('<div class="row" style="gap:10px;overflow:hidden">' + "".join(envelope(t, *c, style="plain") for c in CATS[:3]) + '</div>', "#FAF8F5")
    e2 = w('<div class="row" style="gap:10px;overflow:hidden">' + "".join(envelope(t, *c, style="bar") for c in CATS[:3]) + '</div>', "#FAF8F5")
    e3 = w('<div class="row" style="gap:10px;overflow:hidden">' + "".join(envelope(t, *c, style="arc", bg=pastel(c[1], False) if c[2] <= c[3] else None) for c in CATS[:3]) + '</div>')
    e4 = w('<div class="row" style="gap:10px;overflow:hidden">' + "".join(envelope(N, *c, style="arc", dark=True) for c in CATS[:3]) + '</div>', N["bg"])
    envs = board("Enveloppes (petites cartes de Beurre)", "Le format que tu aimais, décliné.",
                 [("Sobre", "Emoji, nom, reste.", e1, 360), ("Avec barre + repère", "Lecture du rythme.", e2, 360),
                  ("Sur le pastel de la catégorie", "Même couleur que dans les listes de transactions.", e3, 360), ("Sombre", "Couleurs Nuit.", e4, 360)])
    # lignes retenues
    rows_ = (dayhead(t, "Aujourd’hui", "−86,40 €") + tx(t, "🛒", "Carrefour", "Courses", -86.40, False, sep=False)
             + dayhead(t, "Mardi 24 nov.", "−48,50 €") + tx(t, "⛽️", "TotalEnergies", "Essence", -48.50, True, sep=False))
    swipe = (f'<div style="position:relative;height:64px;overflow:hidden;border-radius:16px"><div style="position:absolute;right:0;top:0;bottom:0;width:120px;display:flex">'
             f'<div style="flex:1;background:#13734A;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;font:700 12px Figtree">{ico("check", 20, "#fff", 2.4)}Pointer</div>'
             f'<div style="flex:1;background:#B42318;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;font:700 12px Figtree">{ico("close", 20, "#fff", 2.4)}Supprimer</div></div>'
             f'<div style="position:absolute;left:-120px;width:336px;background:#fff">{tx(t, "🛒", "Carrefour", "Courses", -86.40, False, sep=False)}</div></div>')
    rd = (dayhead(N, "Aujourd’hui", "−86,40 €") + tx(N, "🛒", "Carrefour", "Courses", -86.40, False, True, sep=False) + tx(N, "🛍️", "Retour Zara", "Shopping", 32, True, True, sep=False))
    lines = board("Ligne de transaction retenue", "Pastel de catégorie + groupes par jour + glisser pour pointer ; le point orange remplace le rond « à pointer ».",
                  [("Clair", "", w(rows_), 360), ("Glissée", "Pointer / Supprimer au balayage.", w(swipe), 360), ("Sombre", "", w(rd, N["bg"]), 360)])
    open(os.path.join(OUT, "composants2.html"), "w").write(page(arcs + envs + lines))


def build_screens2():
    items = [
        card("Transactions v2", "Haut teinté, filtres, groupes par jour, emoji sur pastel, point orange = à pointer.", screen(S, transactions_v2())),
        card("Budget v2", "Total en tête (il manquait), petit graphique prévu/dépensé (repris de Nuit, plus petit), jauges avec repère du jour et dépassement hachuré.", screen(S, budget_v2())),
        card("Budget v2 sombre", "", screen(N, budget_v2(N, 10, True), dark=True)),
        card("Saisie v2 — un écran", "Calculette sur la teinte du mois, catégories sur leur pastel, bouton rayon 20.", screen(S, saisie_v2())),
        card("Saisie v2 — deux écrans (1/2)", "Le montant seul, en très grand.", screen(S, saisie2_step1())),
        card("Saisie v2 — deux écrans (2/2)", "Puis la catégorie, avec le reste de chacune.", screen(S, saisie2_step2())),
        card("Plus v2", "La grille de petites cartes que tu connais (même ordre), icônes et pas emojis, sur le fond du mois.", screen(S, plus_v2())),
        card("Bilan v2 — page 1", "Même mise en page que Bilan Saison (adorée) : une phrase, un chiffre, trois faits.", screen(S, bilan_v2(page=1))),
        card("Bilan v2 — page 2", "L'épargne moins banale : chaque objectif en 20 crans, ce qui a été ajouté ce mois.", screen(S, bilan_v2(page=2))),
        card("Statistiques (sombre)", "Le schéma de Nuit (« très très beau ») à sa vraie place : la page Statistiques.", screen(N, stats_v2(), dark=True)),
    ]
    open(os.path.join(OUT, "ecrans2.html"), "w").write(page("".join(items)))


if __name__ == "__main__":
    build_system(); build_home2(); build_components2(); build_screens2()
    print("ok")
