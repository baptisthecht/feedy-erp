#!/usr/bin/env python3
"""Génère les maquettes HTML de la refonte (envoyées ensuite dans Figma par html_to_figma).
Données : scénario fictif de novembre 2026 (SampleData), jamais de vraies données."""
import os

OUT = os.path.dirname(os.path.abspath(__file__))
NB = " "   # espace fine insécable (milliers)
NBS = " "  # espace insécable avant €
MINUS = "−"


def eur(v, sign=False, cents=True):
    neg = v < 0
    v = abs(v)
    ent = int(v)
    c = round((v - ent) * 100)
    s = f"{ent:,}".replace(",", NB)
    if cents:
        s += f",{c:02d}"
    s += NBS + "€"
    if neg:
        s = MINUS + s
    elif sign:
        s = "+" + s
    return s


# ---------------------------------------------------------------- icônes (traits façon SF Symbols)
def ico(name, size=24, color="currentColor", w=1.9):
    p = {
        "house": '<path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z"/>',
        "list": '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2"/><circle cx="4.5" cy="12" r="1.2"/><circle cx="4.5" cy="18" r="1.2"/>',
        "chart": '<path d="M5 20V12M10 20V6M15 20v-9M20 20V9"/>',
        "target": '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.2"/>',
        "plus": '<path d="M12 5v14M5 12h14"/>',
        "chev": '<path d="m9 6 6 6-6 6"/>',
        "chevd": '<path d="m6 9 6 6 6-6"/>',
        "chevl": '<path d="m15 6-6 6 6 6"/>',
        "cal": '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>',
        "eye": '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
        "bell": '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4"/>',
        "search": '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
        "gear": '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>',
        "check": '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
        "close": '<path d="M6 6l12 12M18 6 6 18"/>',
        "person": '<circle cx="12" cy="8.5" r="4"/><path d="M4.5 20c1.2-4 4-5.5 7.5-5.5s6.3 1.5 7.5 5.5"/>',
        "wallet": '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16 14.5h2"/>',
        "repeat": '<path d="M4 11V9a3 3 0 0 1 3-3h12l-3-3M20 13v2a3 3 0 0 1-3 3H5l3 3"/>',
        "spark": '<path d="M4 17l5-5 4 3 7-8"/>',
        "flag": '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
        "doc": '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M9 8h6M9 12h6M9 16h4"/>',
        "credit": '<path d="M4 7h16M4 7v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7M4 7l2-3h12l2 3M9 13h6"/>',
        "mic": '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
        "back": '<path d="M20 12H5M11 6l-6 6 6 6"/>',
        "share": '<path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
        "delete": '<path d="M9 7 4 12l5 5h10a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1zM12 10l4 4M16 10l-4 4"/>',
        "lock": '<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
        "bolt": '<path d="M13 3 5 13h6l-1 8 8-10h-6z"/>',
    }[name]
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="{color}" '
            f'stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round">{p}</svg>')


# ---------------------------------------------------------------- directions
T = {
    "lin": dict(
        name="Lin", tag="Moni assaini, natif iOS",
        pitch="Le Moni actuel, nettoyé : crème très léger, encre noire, un bleu de Prusse pour l'action secondaire et les graphiques. Navigation et listes natives, verre iOS 27 pour les barres.",
        bg="#F8F7F3", surface="#FFFFFF", surface2="#F1EFEA", ink="#17171A", ink2="#6E6D72", sep="#E9E6E0",
        accent="#2B4C9B", accentSoft="#E3E9F7", onAccent="#FFFFFF", action="#17171A", onAction="#FFFFFF",
        pos="#13734A", posBg="#DCEFE2", neg="#B42318", negBg="#FDE3DF",
        body="SF Pro", disp="Gabarito", dispW=800, radius=16),
    "beurre": dict(
        name="Beurre", tag="Chaleureux et joueur",
        pitch="Fond blanc cassé, un jaune beurre franc qui porte l'information du jour (« combien je peux dépenser aujourd'hui »). Le noir reste l'action. Gabarito très présent.",
        bg="#FBFAF6", surface="#FFFFFF", surface2="#F3F1EA", ink="#141414", ink2="#6B6A66", sep="#ECE9E1",
        accent="#FFD54A", accentSoft="#FFF3C4", onAccent="#141414", action="#141414", onAction="#FFFFFF",
        pos="#13734A", posBg="#DCEFE2", neg="#B42318", negBg="#FDE3DF",
        body="Figtree", disp="Gabarito", dispW=800, radius=20, link="#6B6A66"),
    "nuit": dict(
        name="Nuit", tag="Sombre par défaut, données lumineuses",
        pitch="Pensé pour le soir (moment où l'on fait ses comptes). Surfaces différenciées par la teinte, aucune bordure ; l'ambre sert l'action, le vert et le rouge restent des statuts.",
        bg="#0E0F12", surface="#17191E", surface2="#21242B", ink="#F4F4F6", ink2="#9B9DA6", sep="#262930",
        accent="#FFB547", accentSoft="#3A2E17", onAccent="#141414", action="#FFB547", onAction="#141414",
        pos="#4BD48B", posBg="#163024", neg="#FF7A6B", negBg="#3A1C19",
        body="SF Pro", disp="Gabarito", dispW=700, radius=18),
    "encre": dict(
        name="Encre", tag="Éditorial, sans cartes",
        pitch="Blanc pur, aucune carte : la hiérarchie vient de la taille des chiffres et de filets fins. Un seul bleu cobalt pour la sélection et les courbes. Le plus sobre, le plus « relevé de banque premium ».",
        bg="#FFFFFF", surface="#FFFFFF", surface2="#F5F5F4", ink="#111111", ink2="#737373", sep="#EAEAEA",
        accent="#2F5BFF", accentSoft="#E8EDFF", onAccent="#FFFFFF", action="#111111", onAction="#FFFFFF",
        pos="#11734B", posBg="#E2F2E8", neg="#C0271B", negBg="#FCE7E4",
        body="Inter", disp="Gabarito", dispW=800, radius=12),
    "saison": dict(
        name="Saison", tag="Chaque mois a sa couleur",
        pitch="L'idée propre à Moni : le mois budgétaire est l'unité, donc chaque mois a sa teinte (novembre = brique douce, décembre = sapin, janvier = givre…). Le haut de l'écran se teinte, le reste est blanc.",
        bg="#FFFFFF", surface="#FFFFFF", surface2="#F5F2EE", ink="#1B1714", ink2="#6F6760", sep="#EEE8E2",
        accent="#C8664A", accentSoft="#F6DDD3", onAccent="#FFFFFF", action="#1B1714", onAction="#FFFFFF",
        pos="#13734A", posBg="#DCEFE2", neg="#B42318", negBg="#FDE3DF",
        body="Instrument Sans", disp="Gabarito", dispW=800, radius=18),
    "natif": dict(
        name="Natif", tag="Au plus près d'Apple (Wallet, Santé)",
        pitch="Gris groupé système, cellules blanches, SF Pro partout, Gabarito réservé aux grands chiffres. Personnalité minimale mais confiance maximale ; gratuit à maintenir (Duo, iPad, Mac, grandes tailles).",
        bg="#F2F2F7", surface="#FFFFFF", surface2="#E5E5EA", ink="#000000", ink2="#6C6C70", sep="#E1E1E6",
        accent="#111111", accentSoft="#E5E5EA", onAccent="#FFFFFF", action="#111111", onAction="#FFFFFF",
        pos="#248A3D", posBg="#DDF3E2", neg="#D70015", negBg="#FDE2E4",
        body="SF Pro", disp="Gabarito", dispW=700, radius=12, link="#007AFF"),
    "peche": dict(
        name="Pêche", tag="Doux, bleu nuit et corail",
        pitch="Fond pêche très pâle (la douceur du crème sans le cliché), texte bleu nuit au lieu du noir, corail pour l'action. Plus « marque grand public » que les autres.",
        bg="#FFF7F2", surface="#FFFFFF", surface2="#FBEDE4", ink="#1B2240", ink2="#6A6E85", sep="#F1E4DB",
        accent="#FF7A59", accentSoft="#FFE4DB", onAccent="#FFFFFF", action="#1B2240", onAction="#FFFFFF",
        pos="#13734A", posBg="#DCEFE2", neg="#B42318", negBg="#FDE3DF",
        body="Figtree", disp="Gabarito", dispW=800, radius=20),
}

BASE_CSS = """
*{box-sizing:border-box;margin:0;padding:0}
body{background:#E9E7E2;padding:40px;font-family:'SF Pro',Inter,sans-serif;display:flex;flex-wrap:wrap;gap:60px;align-items:flex-start}
.num{font-variant-numeric:tabular-nums}
.screen{width:390px;height:844px;position:relative;overflow:hidden;border-radius:48px;background:var(--bg);color:var(--ink);font-family:var(--body)}
.sb{height:54px;display:flex;justify-content:space-between;align-items:center;padding:14px 32px 0 40px;font:600 17px 'SF Pro', -apple-system;color:var(--ink)}
.sbr{display:flex;gap:6px;align-items:center}
.bat{width:26px;height:12px;border:1.5px solid currentColor;border-radius:4px;opacity:.9;position:relative}
.bat::after{content:'';position:absolute;inset:1.5px;right:5px;background:currentColor;border-radius:1.5px}
.disp{font-family:Gabarito}
.cap{font-size:13px;color:var(--ink2)}
.label{font-size:15px;color:var(--ink2)}
.row{display:flex;align-items:center;gap:12px}
.sp{flex:1}
.emoji{font-family:'Apple Color Emoji';}
"""


def tvars(t):
    return ";".join(f"--{k}:{v}" for k, v in dict(
        bg=t["bg"], surface=t["surface"], surface2=t["surface2"], ink=t["ink"], ink2=t["ink2"], sep=t["sep"],
        accent=t["accent"], accentSoft=t["accentSoft"], onAccent=t["onAccent"], action=t["action"],
        onAction=t["onAction"], pos=t["pos"], posBg=t["posBg"], neg=t["neg"], negBg=t["negBg"],
        body=f"'{t['body']}', -apple-system, sans-serif", r=f"{t['radius']}px").items())


def statusbar():
    return ('<div class="sb"><span>9:41</span><span class="sbr">'
            '<svg width="18" height="12" viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1" fill="currentColor"/>'
            '<rect x="5" y="5.5" width="3" height="6.5" rx="1" fill="currentColor"/><rect x="10" y="3" width="3" height="9" rx="1" fill="currentColor"/>'
            '<rect x="15" y="0" width="3" height="12" rx="1" fill="currentColor"/></svg><span class="bat"></span></span></div>')


# ---------------------------------------------------------------- courbe du solde (novembre, jour par jour)
SOLDE = [3172, 2422, 2312, 2229, 2179, 1934, 1934, 1844, 1767, 1667, 1551, 1551, 1551, 1551, 1551, 1301, 1301, 1237, 1269, 1221, 1134]
PREVU = [1134, 1134, 1134, 1054, 1054, 1054, 1054, 1054, 1054, 1054]


def courbe(w, h, color, faint, today_color, fill=None, pad=6):
    allv = SOLDE + PREVU
    mx, mn = max(allv), min(allv) - 200
    n = len(allv) - 1

    def pt(i, v):
        return pad + (w - 2 * pad) * i / n, pad + (h - 2 * pad) * (1 - (v - mn) / (mx - mn))
    real = " ".join(f"{x:.1f},{y:.1f}" for x, y in (pt(i, v) for i, v in enumerate(SOLDE)))
    fut = " ".join(f"{x:.1f},{y:.1f}" for x, y in (pt(i + len(SOLDE) - 1, v) for i, v in enumerate(PREVU)))
    tx, ty = pt(len(SOLDE) - 1, SOLDE[-1])
    area = ""
    if fill:
        area = f'<polygon points="{pad},{h} {real} {tx:.1f},{h}" fill="{fill}"/>'
    return (f'<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}">{area}'
            f'<polyline points="{real}" fill="none" stroke="{color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>'
            f'<polyline points="{fut}" fill="none" stroke="{faint}" stroke-width="2.5" stroke-dasharray="1 5" stroke-linecap="round"/>'
            f'<line x1="{tx:.1f}" y1="0" x2="{tx:.1f}" y2="{h}" stroke="{faint}" stroke-width="1"/>'
            f'<circle cx="{tx:.1f}" cy="{ty:.1f}" r="5" fill="{today_color}" stroke="#fff" stroke-width="2"/></svg>')


CATS = [  # emoji, nom, dépensé, prévu
    ("🛒", "Courses", 312.60, 400), ("⛽️", "Essence", 98.50, 120), ("🍻", "Sorties", 164.00, 150),
    ("🛍️", "Shopping", 45.00, 100), ("🎁", "Cadeaux", 0, 0)]
TXS = [  # emoji, libellé, catégorie, date, montant, pointée
    ("🛒", "Carrefour", "Courses", "25 nov.", -86.40, False),
    ("⛽️", "Station TotalEnergies", "Essence", "24 nov.", -48.50, True),
    ("🛍️", "Retour Zara", "Shopping", "23 nov.", 32.00, True),
    ("🍻", "Le Vieux Port", "Sorties", "22 nov.", -64.00, False),
    ("🏦", "Épargne vacances", "Vacances", "20 nov.", -100.00, True),
]


# ---------------------------------------------------------------- barres d'onglets
def tab_glass(t, active="house", dark=False):
    """Barre iOS 26/27 : capsule de verre, onglet « + » prominent séparé."""
    glass = "rgba(30,32,38,.72)" if dark else "rgba(255,255,255,.72)"
    brd = "rgba(255,255,255,.10)" if dark else "rgba(0,0,0,.06)"
    items = ""
    for ic, lab in [("house", "Accueil"), ("list", "Transactions"), ("chart", "Budget"), ("target", "Épargnes")]:
        on = ic == active
        col = t["ink"] if on else t["ink2"]
        bg = (t["surface2"] if not dark else "rgba(255,255,255,.10)") if on else "transparent"
        items += (f'<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:2px;padding:6px 0;border-radius:22px;background:{bg}">'
                  f'{ico(ic, 24, col, 2.1 if on else 1.8)}<span style="font:600 10px \'SF Pro\', -apple-system;color:{col}">{lab}</span></div>')
    return (f'<div style="position:absolute;left:16px;right:16px;bottom:24px;display:flex;gap:10px;align-items:center">'
            f'<div style="flex:1;display:flex;padding:4px;border-radius:32px;background:{glass};border:1px solid {brd};'
            f'box-shadow:0 8px 24px rgba(0,0,0,.10);backdrop-filter:blur(20px)">{items}</div>'
            f'<div style="width:62px;height:62px;border-radius:31px;background:{t["action"]};display:flex;align-items:center;justify-content:center;'
            f'box-shadow:0 8px 24px rgba(0,0,0,.18)">{ico("plus", 28, t["onAction"], 2.4)}</div></div>')


def tab_black(t, active="house"):
    """Barre noire actuelle, resserrée (plus de + qui déborde)."""
    items = ""
    for ic in ["house", "list", "plus", "chart", "target"]:
        if ic == "plus":
            items += f'<div style="width:52px;height:52px;border-radius:26px;background:{t["accent"]};display:flex;align-items:center;justify-content:center">{ico("plus", 26, t["onAccent"], 2.4)}</div>'
            continue
        on = ic == active
        items += f'<div style="width:52px;height:52px;display:flex;align-items:center;justify-content:center;border-radius:26px;background:{"rgba(255,255,255,.14)" if on else "transparent"}">{ico(ic, 24, "#fff" if on else "rgba(255,255,255,.55)", 2)}</div>'
    return (f'<div style="position:absolute;left:24px;right:24px;bottom:26px;height:64px;border-radius:32px;background:#141414;'
            f'display:flex;justify-content:space-around;align-items:center;padding:0 6px">{items}</div>')


def scrollfade(t):
    return (f'<div style="position:absolute;left:0;right:0;bottom:0;height:130px;'
            f'background:linear-gradient(to bottom, {t["bg"]}00, {t["bg"]} 70%)"></div>')


# ---------------------------------------------------------------- briques
def tx_row(t, e, lab, cat, date, amt, cleared, sep=True, emoji_bg=None):
    col = t["pos"] if amt > 0 else t["ink"]
    tick = (f'<div style="width:26px;height:26px;border-radius:13px;background:{t["ink"]};display:flex;align-items:center;justify-content:center">{ico("check", 15, t["surface"], 2.6)}</div>'
            if cleared else f'<div style="width:26px;height:26px;border-radius:13px;border:2px solid {t["ink2"]}"></div>')
    return (f'<div class="row" style="padding:11px 16px;{"border-bottom:1px solid " + t["sep"] if sep else ""}">'
            f'<div class="emoji" style="width:40px;height:40px;border-radius:12px;background:{emoji_bg or t["surface2"]};display:flex;align-items:center;justify-content:center;font-size:21px">{e}</div>'
            f'<div style="flex:1;min-width:0"><div style="font-size:16px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{lab}</div>'
            f'<div class="cap">{cat} · {date}</div></div>'
            f'<div class="num" style="font-size:16px;font-weight:600;color:{col}">{eur(amt, sign=amt > 0)}</div>{tick}</div>')


def cat_row(t, e, n, spent, plan, sep=True, bar_color=None):
    left = plan - spent
    over = left < 0
    pct = min(1, spent / plan) if plan else 0
    bc = t["neg"] if over else (bar_color or t["ink"])
    right = (f'<span style="color:{t["neg"]};font-weight:700">{eur(left)}</span>' if over
             else f'<span style="font-weight:700">{eur(left)}</span>')
    return (f'<div style="padding:12px 16px;{"border-bottom:1px solid " + t["sep"] if sep else ""}">'
            f'<div class="row"><span class="emoji" style="font-size:18px">{e}</span><span style="font-size:16px;font-weight:600">{n}</span><span class="sp"></span>'
            f'<span class="num" style="font-size:16px">{right}</span></div>'
            f'<div class="row" style="margin-top:8px;gap:10px"><div style="flex:1;height:4px;border-radius:2px;background:{t["sep"]}">'
            f'<div style="width:{pct*100:.0f}%;height:4px;border-radius:2px;background:{bc}"></div></div>'
            f'<span class="cap num" style="font-size:12px">{eur(spent, cents=False)} / {eur(plan, cents=False)}</span></div></div>')


def group(t, inner, title=None, link=None, mt=24):
    head = ""
    if title:
        lk = f'<span style="font-size:15px;font-weight:500;color:{t.get("link", t["accent"])}">{link}</span>' if link else ""
        head = (f'<div class="row" style="padding:0 20px 8px;margin-top:{mt}px">'
                f'<span style="font:700 20px Gabarito;color:{t["ink"]}">{title}</span><span class="sp"></span>{lk}</div>')
    return head + f'<div style="margin:0 16px;background:{t["surface"]};border-radius:{t["radius"]}px;overflow:hidden">{inner}</div>'


# ================================================================ ACCUEILS (une mise en page par direction)
def header_simple(t, title="Novembre", sub="jour 21 sur 30 · du 5 nov. au 4 déc."):
    return (f'<div style="padding:8px 20px 0" class="row"><div style="flex:1"><div style="font:{t["dispW"]} 34px Gabarito;letter-spacing:-0.5px">{title}</div>'
            f'<div class="cap" style="font-size:14px">{sub}</div></div>'
            f'<div style="width:40px;height:40px;border-radius:20px;background:{t["surface2"]};display:flex;align-items:center;justify-content:center">{ico("eye", 21, t["ink"])}</div>'
            f'<div style="width:40px;height:40px;border-radius:20px;background:{t["accentSoft"]};display:flex;align-items:center;justify-content:center;font:700 15px Gabarito;color:{t["ink"]}">CA</div></div>')


def home_lin(t):
    h = statusbar() + header_simple(t)
    h += (f'<div style="padding:22px 20px 0"><div class="label">Solde réel · Compte courant</div>'
          f'<div class="num" style="font:800 52px Gabarito;letter-spacing:-1.5px;margin-top:2px">1{NB}284,50{NBS}€</div>'
          f'<div class="row" style="gap:8px;margin-top:6px;font-size:15px"><span style="color:{t["ink2"]}">À venir</span><span class="num" style="font-weight:600">1{NB}134,10{NBS}€</span>'
          f'<span style="color:{t["ink2"]}">· 2 à pointer</span></div></div>')
    h += f'<div style="padding:14px 14px 0">{courbe(362, 96, t["accent"], t["ink2"], t["accent"], fill=t["accentSoft"])}</div>'
    h += (f'<div class="row" style="padding:2px 20px 0;font-size:12px;color:{t["ink2"]}"><span>5 nov.</span><span class="sp"></span><span>aujourd’hui</span><span class="sp"></span><span>4 déc.</span></div>')
    inner = (f'<div class="row" style="padding:14px 16px;border-bottom:1px solid {t["sep"]}"><div style="flex:1"><div style="font-size:16px;font-weight:600">Reste à vivre</div>'
             f'<div class="cap">pendant 10 jours</div></div><div class="num" style="font:800 22px Gabarito">14,99{NBS}€<span style="font:500 14px {t["body"]};color:{t["ink2"]}"> / jour</span></div></div>'
             f'<div class="row" style="padding:14px 16px"><div style="flex:1"><div style="font-size:16px;font-weight:600">Résultat du mois</div><div class="cap">prévu +510,01 €</div></div>'
             f'<div class="num" style="font:800 22px Gabarito;color:{t["pos"]}">+662,51{NBS}€</div></div>')
    h += group(t, inner, mt=18)
    h += group(t, cat_row(t, *CATS[2]) + cat_row(t, *CATS[1]) + cat_row(t, *CATS[0], sep=False), "Reste à dépenser", "Tout voir")
    h += group(t, tx_row(t, *TXS[0]) + tx_row(t, *TXS[3], sep=False), "À pointer", "2 · 150,40 €")
    return h + scrollfade(t) + tab_glass(t)


def home_beurre(t):
    h = statusbar()
    h += (f'<div class="row" style="padding:6px 20px 0"><div style="font:800 17px Gabarito">Bonjour Camille</div><span class="sp"></span>'
          f'{ico("bell", 22, t["ink"])}<div style="width:36px;height:36px;border-radius:18px;background:{t["ink"]};color:#fff;display:flex;align-items:center;justify-content:center;font:700 14px Gabarito;margin-left:8px">CA</div></div>')
    dots = "".join(f'<div style="flex:1;height:8px;border-radius:4px;background:{t["ink"] if i < 21 else "rgba(20,20,20,.15)"}"></div>' for i in range(30))
    h += (f'<div style="margin:16px 16px 0;padding:22px 20px 20px;border-radius:28px;background:{t["accent"]}">'
          f'<div style="font-size:15px;font-weight:600">Aujourd’hui, vous pouvez dépenser</div>'
          f'<div class="num" style="font:900 64px Gabarito;letter-spacing:-2px;line-height:1.05;margin-top:6px">14,99{NBS}€</div>'
          f'<div style="font-size:15px;margin-top:2px">par jour jusqu’au 4 déc. · encore 10 jours</div>'
          f'<div style="display:flex;gap:3px;margin-top:18px">{dots}</div>'
          f'<div class="row" style="margin-top:8px;font-size:13px;font-weight:600"><span>Novembre · jour 21</span><span class="sp"></span><span>Résultat +662,51 €</span></div></div>')
    tiles = ""
    for lab, val, sub in [("Solde réel", f"1{NB}284,50", "Compte courant"), ("À venir", f"1{NB}134,10", "après 2 à pointer")]:
        tiles += (f'<div style="flex:1;padding:16px;border-radius:22px;background:{t["surface"]}"><div class="cap" style="font-size:14px">{lab}</div>'
                  f'<div class="num" style="font:800 26px Gabarito;margin-top:4px">{val}{NBS}€</div><div class="cap">{sub}</div></div>')
    h += f'<div class="row" style="padding:12px 16px 0;gap:12px">{tiles}</div>'
    chips = ""
    for e, n, s, p in CATS[:4]:
        left = p - s
        over = left < 0
        chips += (f'<div style="min-width:138px;padding:14px;border-radius:22px;background:{t["negBg"] if over else t["surface"]}">'
                  f'<div class="emoji" style="font-size:24px">{e}</div><div style="font-size:15px;font-weight:600;margin-top:8px">{n}</div>'
                  f'<div class="num" style="font:800 20px Gabarito;color:{t["neg"] if over else t["ink"]}">{eur(left)}</div>'
                  f'<div class="cap">{"dépassé" if over else "restant"}</div></div>')
    h += (f'<div class="row" style="padding:22px 20px 10px"><span style="font:800 20px Gabarito">Enveloppes</span><span class="sp"></span><span class="cap" style="font-size:15px">Tout voir</span></div>'
          f'<div class="row" style="padding:0 16px;gap:10px;overflow:hidden">{chips}</div>')
    return h + scrollfade(t) + tab_black(t)


def home_nuit(t):
    h = statusbar()
    h += (f'<div class="row" style="padding:6px 20px 0"><div style="font:700 15px {t["body"]};color:{t["ink2"]}">Novembre · jour 21/30</div><span class="sp"></span>'
          f'{ico("eye", 22, t["ink2"])}<div style="width:34px;height:34px;border-radius:17px;background:{t["surface2"]};display:flex;align-items:center;justify-content:center;font:700 13px Gabarito;margin-left:10px">CA</div></div>')
    h += (f'<div style="padding:18px 20px 0"><div class="label">Solde réel</div>'
          f'<div class="num" style="font:700 56px Gabarito;letter-spacing:-1.5px">1{NB}284<span style="color:{t["ink2"]}">,50{NBS}€</span></div>'
          f'<div class="row" style="gap:6px;margin-top:4px"><span style="padding:4px 10px;border-radius:12px;background:{t["posBg"]};color:{t["pos"]};font-size:13px;font-weight:700">+662,51 € ce mois</span>'
          f'<span class="cap" style="font-size:14px">à venir 1 134,10 €</span></div></div>')
    h += f'<div style="padding:18px 10px 0">{courbe(370, 130, t["accent"], "#4A4D57", t["accent"], fill="rgba(255,181,71,.10)")}</div>'
    seg = "".join(f'<div style="padding:7px 14px;border-radius:16px;font-size:14px;font-weight:600;{"background:" + t["surface2"] + ";color:" + t["ink"] if i == 1 else "color:" + t["ink2"]}">{x}</div>' for i, x in enumerate(["7 j", "Mois", "3 mois", "1 an"]))
    h += f'<div class="row" style="justify-content:center;gap:4px;padding:6px 0 0">{seg}</div>'
    cards = ""
    for e, n, s, p in [CATS[2], CATS[0]]:
        left = p - s
        over = left < 0
        cards += (f'<div style="flex:1;padding:16px;border-radius:{t["radius"]}px;background:{t["surface"]}">'
                  f'<div class="row" style="gap:8px"><span class="emoji" style="font-size:18px">{e}</span><span style="font-size:15px;font-weight:600">{n}</span></div>'
                  f'<div class="num" style="font:700 26px Gabarito;margin-top:10px;color:{t["neg"] if over else t["ink"]}">{eur(left)}</div>'
                  f'<div style="height:4px;border-radius:2px;background:{t["surface2"]};margin-top:10px"><div style="height:4px;border-radius:2px;width:{min(1, s / p) * 100:.0f}%;background:{t["neg"] if over else t["ink"]}"></div></div>'
                  f'<div class="cap" style="margin-top:6px">{"dépassé de 14 €" if over else "reste sur 400 €"}</div></div>')
    h += f'<div class="row" style="padding:18px 16px 0;gap:10px">{cards}</div>'
    h += group(t, tx_row(t, *TXS[0], sep=False), "À pointer", "2", mt=22)
    return h + scrollfade(t) + tab_glass(t, dark=True)


def home_encre(t):
    h = statusbar()
    h += (f'<div class="row" style="padding:10px 24px 0"><span style="font-size:15px;font-weight:600">Novembre</span><span class="cap" style="font-size:15px;margin-left:6px">jour 21/30</span><span class="sp"></span>'
          f'{ico("search", 22, t["ink"])}<span style="width:14px"></span>{ico("person", 22, t["ink"])}</div>')
    h += (f'<div style="padding:34px 24px 0"><div class="label">Résultat du mois</div>'
          f'<div class="num" style="font:800 72px Gabarito;letter-spacing:-2.5px;line-height:1">+662,51</div>'
          f'<div class="cap" style="font-size:15px;margin-top:8px">euros de plus que dépensé · prévu +510,01 €</div></div>')
    rows = ""
    for lab, val, c in [("Solde réel", f"1{NB}284,50{NBS}€", t["ink"]), ("À venir", f"1{NB}134,10{NBS}€", t["ink"]),
                        ("En attente de pointage", f"150,40{NBS}€", t["ink2"]), ("Reste à vivre", f"14,99{NBS}€ / jour", t["accent"])]:
        rows += (f'<div class="row" style="padding:15px 0;border-bottom:1px solid {t["sep"]}"><span style="font-size:16px">{lab}</span><span class="sp"></span>'
                 f'<span class="num" style="font-size:17px;font-weight:600;color:{c}">{val}</span></div>')
    h += f'<div style="padding:26px 24px 0"><div style="border-top:1.5px solid {t["ink"]}">{rows}</div></div>'
    h += f'<div style="padding:30px 24px 10px;font:800 15px Gabarito">Catégories</div>'
    bars = ""
    for e, n, s, p in CATS[:4]:
        pct = min(1, s / p)
        over = s > p
        bars += (f'<div class="row" style="padding:8px 24px;gap:10px"><span class="emoji" style="font-size:16px;width:22px">{e}</span><span style="width:84px;font-size:15px">{n}</span>'
                 f'<div style="flex:1;height:22px;position:relative"><div style="position:absolute;left:0;top:9px;width:{pct*100:.0f}%;height:4px;background:{t["neg"] if over else t["ink"]}"></div>'
                 f'<div style="position:absolute;left:0;right:0;top:11px;height:1px;background:{t["sep"]}"></div></div>'
                 f'<span class="num" style="width:78px;text-align:right;font-size:15px;color:{t["neg"] if over else t["ink"]}">{eur(p - s)}</span></div>')
    h += bars
    return h + scrollfade(t) + tab_glass(t)


def home_saison(t):
    top = "#E9B9A6"
    h = (f'<div style="position:absolute;left:0;right:0;top:0;height:420px;background:linear-gradient(180deg,#F2CDBE 0%,{t["accentSoft"]} 100%)"></div>'
         f'<div style="position:relative">{statusbar()}')
    h += (f'<div class="row" style="padding:4px 20px 0"><span style="font-size:15px;font-weight:600;color:#6E3B2A">‹ Oct.</span><span class="sp"></span>'
          f'<span style="font-size:15px;font-weight:600;color:#6E3B2A">Déc. ›</span></div>'
          f'<div style="padding:18px 20px 0;color:#3A1D13"><div style="font:900 64px Gabarito;letter-spacing:-2px;line-height:1">Novembre</div>'
          f'<div style="font-size:15px;margin-top:6px;color:#6E3B2A">du 5 nov. au 4 déc. · encore 10 jours</div>'
          f'<div class="row" style="margin-top:22px;gap:26px;align-items:flex-end">'
          f'<div><div style="font-size:14px;color:#6E3B2A">Solde réel</div><div class="num" style="font:800 30px Gabarito">1{NB}284,50{NBS}€</div></div>'
          f'<div><div style="font-size:14px;color:#6E3B2A">Résultat</div><div class="num" style="font:800 30px Gabarito;color:#0F5E3C">+662,51{NBS}€</div></div></div></div>')
    sheet = (f'<div style="position:absolute;left:0;right:0;top:300px;bottom:0;background:{t["bg"]};border-radius:32px 32px 0 0;padding-top:8px">'
             f'<div style="width:40px;height:5px;border-radius:3px;background:{t["sep"]};margin:6px auto 4px"></div>')
    inner = cat_row(t, *CATS[2], bar_color=t["accent"]) + cat_row(t, *CATS[1], bar_color=t["accent"]) + cat_row(t, *CATS[0], sep=False, bar_color=t["accent"])
    sheet += f'<div class="row" style="padding:10px 20px 4px"><span style="font:800 20px Gabarito">Reste à dépenser</span><span class="sp"></span><span style="font-size:15px;color:{t["accent"]};font-weight:600">14,99 € / jour</span></div>'
    sheet += f'<div style="margin:0 4px">{inner}</div>'
    sheet += f'<div class="row" style="padding:16px 20px 4px"><span style="font:800 20px Gabarito">À pointer</span></div>'
    sheet += f'<div style="margin:0 4px">{tx_row(t, *TXS[0], emoji_bg=t["accentSoft"])}</div></div>'
    h += "</div>" + sheet
    swatches = "".join(f'<div style="width:14px;height:14px;border-radius:7px;background:{c}"></div>' for c in ["#C9D6DF", "#E9B9A6", "#2F5D50", "#DDE8F0", "#F1D9A7"])
    return h + scrollfade(t) + tab_glass(t)


def home_natif(t):
    h = statusbar()
    h += (f'<div class="row" style="padding:2px 16px 0;justify-content:flex-end;gap:10px">'
          f'<div style="width:44px;height:44px;border-radius:22px;background:rgba(255,255,255,.8);box-shadow:0 2px 10px rgba(0,0,0,.06);display:flex;align-items:center;justify-content:center">{ico("cal", 21, "#000")}</div>'
          f'<div style="width:44px;height:44px;border-radius:22px;background:rgba(255,255,255,.8);box-shadow:0 2px 10px rgba(0,0,0,.06);display:flex;align-items:center;justify-content:center">{ico("person", 21, "#000")}</div></div>'
          f'<div style="padding:4px 20px 0;font:700 34px \'SF Pro\', -apple-system;letter-spacing:.3px">Novembre</div>')
    h += (f'<div style="margin:14px 16px 0;padding:16px;border-radius:{t["radius"]}px;background:#fff">'
          f'<div class="row"><span style="font:600 15px \'SF Pro\', -apple-system;color:{t["ink2"]}">Solde réel</span><span class="sp"></span>{ico("chev", 16, "#C4C4C7", 2.4)}</div>'
          f'<div class="num" style="font:700 40px Gabarito;margin-top:2px">1{NB}284,50{NBS}€</div>'
          f'<div style="margin-top:8px">{courbe(326, 64, "#111", "#C7C7CC", "#111")}</div>'
          f'<div class="row" style="margin-top:6px;font-size:13px;color:{t["ink2"]}"><span>À venir 1 134,10 €</span><span class="sp"></span><span style="color:{t["pos"]};font-weight:600">+662,51 € ce mois</span></div></div>')
    def cell(e, lab, val, sub=None, sep=True, vc=None):
        return (f'<div class="row" style="padding:11px 16px;{"border-bottom:.5px solid " + t["sep"] if sep else ""};margin-left:0">'
                f'<div class="emoji" style="width:30px;height:30px;border-radius:7px;background:{t["surface2"]};display:flex;align-items:center;justify-content:center;font-size:17px">{e}</div>'
                f'<div style="flex:1"><div style="font-size:17px">{lab}</div>{f"<div class=cap>{sub}</div>" if sub else ""}</div>'
                f'<span class="num" style="font-size:17px;color:{vc or t["ink2"]}">{val}</span>{ico("chev", 14, "#C4C4C7", 2.6)}</div>')
    h += f'<div style="padding:22px 32px 6px;font:400 13px \'SF Pro\', -apple-system;color:{t["ink2"]};text-transform:uppercase;letter-spacing:.2px">Ce mois</div>'
    h += (f'<div style="margin:0 16px;background:#fff;border-radius:{t["radius"]}px;overflow:hidden">'
          + cell("📅", "Reste à vivre", "14,99 € / j", vc=t["ink"])
          + cell("🍻", "Sorties", eur(-14), "dépassé", vc=t["neg"])
          + cell("⛽️", "Essence", eur(21.50))
          + cell("🛒", "Courses", eur(87.40), sep=False) + '</div>')
    h += f'<div style="padding:22px 32px 6px;font:400 13px \'SF Pro\', -apple-system;color:{t["ink2"]};text-transform:uppercase">À pointer · 2</div>'
    h += f'<div style="margin:0 16px;background:#fff;border-radius:{t["radius"]}px;overflow:hidden">{tx_row(t, *TXS[0], sep=False)}</div>'
    return h + scrollfade(t) + tab_glass(t)


def home_peche(t):
    h = statusbar()
    h += (f'<div class="row" style="padding:6px 20px 0"><div style="width:42px;height:42px;border-radius:21px;background:{t["accentSoft"]};display:flex;align-items:center;justify-content:center;font:800 15px Gabarito;color:{t["accent"]}">CA</div>'
          f'<div style="margin-left:4px"><div style="font:800 18px Gabarito">Bonjour Camille</div><div class="cap">mercredi 25 novembre</div></div><span class="sp"></span>{ico("bell", 22, t["ink"])}</div>')
    # anneau de jours
    import math
    r, c = 74, 2 * math.pi * 74
    ring = (f'<svg width="176" height="176" viewBox="0 0 176 176"><circle cx="88" cy="88" r="{r}" fill="none" stroke="{t["accentSoft"]}" stroke-width="14"/>'
            f'<circle cx="88" cy="88" r="{r}" fill="none" stroke="{t["accent"]}" stroke-width="14" stroke-linecap="round" stroke-dasharray="{c*21/30:.1f} {c:.1f}" transform="rotate(-90 88 88)"/></svg>')
    h += (f'<div style="margin:18px 16px 0;padding:20px;border-radius:28px;background:{t["surface"]};display:flex;align-items:center;gap:16px">'
          f'<div style="position:relative;width:176px;height:176px">{ring}<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center">'
          f'<div class="cap">jour</div><div style="font:900 44px Gabarito;line-height:1">21</div><div class="cap">sur 30</div></div></div>'
          f'<div style="flex:1"><div class="cap" style="font-size:14px">Reste à vivre</div><div class="num" style="font:800 28px Gabarito;color:{t["accent"]}">14,99{NBS}€</div><div class="cap">par jour</div>'
          f'<div class="cap" style="font-size:14px;margin-top:12px">Résultat</div><div class="num" style="font:800 22px Gabarito;color:{t["pos"]}">+662,51{NBS}€</div></div></div>')
    acc = (f'<div class="row" style="padding:12px 16px"><div class="emoji" style="width:40px;height:40px;border-radius:12px;background:{t["surface2"]};display:flex;align-items:center;justify-content:center;font-size:21px">🏦</div>'
           f'<div style="flex:1"><div style="font-size:16px;font-weight:600">Compte courant</div><div class="cap">à venir 1 134,10 €</div></div>'
           f'<div class="num" style="font:800 20px Gabarito">1{NB}284,50{NBS}€</div></div>')
    h += group(t, acc, "Comptes", "Tous", mt=20)
    h += group(t, cat_row(t, *CATS[2], bar_color=t["accent"]) + cat_row(t, *CATS[1], sep=False, bar_color=t["accent"]), "Reste à dépenser", "Tout voir")
    return h + scrollfade(t) + tab_glass(t)


HOMES = dict(lin=home_lin, beurre=home_beurre, nuit=home_nuit, encre=home_encre, saison=home_saison, natif=home_natif, peche=home_peche)


def page(body, extra_css=""):
    fonts = ("<link href='https://fonts.googleapis.com/css2?family=Gabarito:wght@400..900&family=Inter:wght@400..800"
             "&family=Figtree:wght@400..900&family=Instrument+Sans:wght@400..700&display=swap' rel='stylesheet'>")
    return f"<!doctype html><html lang='fr'><head><meta charset='utf-8'>{fonts}<style>{BASE_CSS}{extra_css}</style></head><body>{body}</body></html>"


def build_homes():
    body = ""
    for k, f in HOMES.items():
        t = T[k]
        body += (f'<div class="capture" style="display:flex;flex-direction:column;gap:14px;width:390px">'
                 f'<div style="font:800 28px Gabarito;color:#111">{t["name"]}</div>'
                 f'<div style="font:500 14px Inter;color:#555;height:40px">{t["tag"]}</div>'
                 f'<div class="screen" style="{tvars(t)}">{f(t)}</div></div>')
    open(os.path.join(OUT, "accueils.html"), "w").write(page(body))





# ================================================================ DIRECTIONS (palettes + typo + mini composants)
def direction_card(k):
    t = T[k]
    roles = [("Fond", t["bg"]), ("Surface", t["surface"]), ("Surface 2", t["surface2"]), ("Encre", t["ink"]), ("Encre 2", t["ink2"]),
             ("Action", t["action"]), ("Accent", t["accent"]), ("Accent doux", t["accentSoft"]), ("Positif", t["pos"]), ("Alerte", t["neg"])]
    sw = "".join(f'<div style="width:96px"><div style="height:56px;border-radius:12px;background:{c};border:1px solid rgba(0,0,0,.08)"></div>'
                 f'<div style="font:600 12px Inter;margin-top:6px;color:#222">{n}</div><div style="font:500 11px Inter;color:#777">{c}</div></div>' for n, c in roles)
    pill_on = f'<span style="padding:8px 16px;border-radius:18px;background:{t["action"]};color:{t["onAction"]};font-weight:700;font-size:14px">Dépense</span>'
    pill_off = f'<span style="padding:8px 16px;border-radius:18px;background:{t["surface2"]};color:{t["ink2"]};font-weight:600;font-size:14px">Revenu</span>'
    tag = lambda txt, fg, bg: f'<span style="padding:4px 10px;border-radius:10px;background:{bg};color:{fg};font-weight:700;font-size:12px">{txt}</span>'
    comp = (f'<div style="display:flex;flex-direction:column;gap:14px;padding:20px;border-radius:24px;background:{t["bg"]};color:{t["ink"]};font-family:{tvars(t).split("--body:")[1].split(";")[0]}">'
            f'<div class="row" style="gap:8px">{pill_on}{pill_off}{tag("Dépassé", t["neg"], t["negBg"])}{tag("Dans le budget", t["pos"], t["posBg"])}</div>'
            f'<div style="padding:16px;border-radius:28px;background:{t["action"]};color:{t["onAction"]};text-align:center;font-weight:700;font-size:16px">Enregistrer</div>'
            f'<div style="background:{t["surface"]};border-radius:{t["radius"]}px;overflow:hidden">{tx_row(t, *TXS[0])}{tx_row(t, *TXS[2], sep=False)}</div></div>')
    return (f'<div class="capture" style="width:1100px;padding:40px;border-radius:32px;background:#fff;display:flex;gap:40px;{tvars(t)}">'
            f'<div style="width:470px;display:flex;flex-direction:column;gap:16px">'
            f'<div style="font:900 44px Gabarito;color:#111">{t["name"]}</div>'
            f'<div style="font:600 16px Inter;color:#111">{t["tag"]}</div>'
            f'<div style="font:400 15px/1.5 Inter;color:#444">{t["pitch"]}</div>'
            f'<div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:8px">{sw}</div>'
            f'<div style="font:500 13px Inter;color:#777">Titres et chiffres : Gabarito {t["dispW"]} · Texte : {t["body"]} · Rayon des blocs : {t["radius"]} pt</div></div>'
            f'<div style="flex:1;display:flex;flex-direction:column;gap:18px">'
            f'<div style="padding:24px;border-radius:24px;background:{t["bg"]};color:{t["ink"]}">'
            f'<div style="font:{t["dispW"]} 40px Gabarito;letter-spacing:-0.5px">Novembre</div>'
            f'<div class="num" style="font:{t["dispW"]} 56px Gabarito;letter-spacing:-1.5px;line-height:1.1">1{NB}284,50{NBS}€</div>'
            f'<div style="font:400 17px {t["body"]}, -apple-system;color:{t["ink2"]};margin-top:6px">Courses · 25 nov. · à pointer</div></div>'
            f'{comp}</div></div>')


PAIRS = [("SF Pro", "système Apple : lisibilité maximale, Dynamic Type natif, rien à embarquer"),
         ("Inter", "l'actuel : neutre, un peu « web »"),
         ("Figtree", "géométrique et chaleureux, très proche de l'esprit de Gabarito"),
         ("Instrument Sans", "étroit et élégant, plus éditorial"),
         ("Hanken Grotesk", "grotesque douce, bon compromis"),
         ("DM Sans", "rond et amical, un peu attendu"),
         ("Onest", "moderne, chiffres très lisibles"),
         ("Geist", "technique, plus froid")]


def pairing_card(f, note):
    return (f'<div class="capture" style="width:520px;padding:28px;border-radius:28px;background:#fff;color:#141414">'
            f'<div style="font:600 13px Inter;color:#888">Gabarito + {f}</div>'
            f'<div style="font:800 34px Gabarito;margin-top:10px">Reste à dépenser</div>'
            f'<div class="num" style="font:800 46px Gabarito;letter-spacing:-1px">87,40{NBS}€</div>'
            f'<div style="font:400 17px/1.45 \'{f}\', -apple-system;margin-top:8px">Il reste 87,40 € sur 400 € pour les courses jusqu’au 4 décembre. Carrefour · 25 nov. · −86,40 €</div>'
            f'<div style="font:600 15px \'{f}\', -apple-system;margin-top:12px;display:flex;gap:10px">'
            f'<span style="padding:8px 14px;border-radius:16px;background:#141414;color:#fff">Enregistrer</span>'
            f'<span style="padding:8px 14px;border-radius:16px;background:#F1EFEA">Pointer</span>'
            f'<span style="padding:8px 14px;border-radius:16px;background:#F1EFEA">0123456789</span></div>'
            f'<div style="font:500 13px Inter;color:#888;margin-top:14px">{note}</div></div>')


def amount_card():
    rows = ""
    for lab, html in [
        ("Gabarito 800, centimes entiers", f'<span style="font:800 56px Gabarito">1{NB}284,50{NBS}€</span>'),
        ("Gabarito 900, centimes en exposant", f'<span style="font:900 56px Gabarito">1{NB}284</span><span style="font:800 26px Gabarito;vertical-align:24px">,50{NBS}€</span>'),
        ("Gabarito 700, centimes estompés", f'<span style="font:700 56px Gabarito">1{NB}284</span><span style="font:700 56px Gabarito;color:#A3A3A3">,50{NBS}€</span>'),
        ("Gabarito 600 + interlettrage serré", f'<span style="font:600 56px Gabarito;letter-spacing:-2.5px">1{NB}284,50{NBS}€</span>'),
        ("SF Pro Rounded 700 (alternative système)", f'<span style="font:700 52px \'SF Pro Rounded\', -apple-system">1{NB}284,50{NBS}€</span>'),
        ("Gabarito 800, signe et couleur de statut", f'<span style="font:800 56px Gabarito;color:#13734A">+662,51{NBS}€</span>'),
    ]:
        rows += f'<div style="padding:18px 0;border-bottom:1px solid #eee"><div style="font:600 13px Inter;color:#888">{lab}</div><div class="num" style="color:#141414">{html}</div></div>'
    return f'<div class="capture" style="width:640px;padding:32px;border-radius:28px;background:#fff"><div style="font:900 30px Gabarito">Les montants</div>{rows}</div>'


def build_directions():
    body = "".join(direction_card(k) for k in T)
    open(os.path.join(OUT, "directions.html"), "w").write(page(body))
    body = "".join(pairing_card(f, n) for f, n in PAIRS) + amount_card()
    open(os.path.join(OUT, "typo.html"), "w").write(page(body))





# ================================================================ COMPOSANTS (variantes)
L = T["lin"]


def board(title, note, items, cols_w=360):
    cells = "".join(f'<div style="width:{w or cols_w}px;display:flex;flex-direction:column;gap:10px">'
                    f'<div style="font:700 15px Inter;color:#111">{lab}</div><div style="font:400 13px/1.4 Inter;color:#777;min-height:36px">{why}</div>'
                    f'<div>{html}</div></div>' for lab, why, html, w in items)
    return (f'<div class="capture" style="width:1560px;padding:40px;border-radius:32px;background:#fff">'
            f'<div style="font:900 36px Gabarito;color:#111">{title}</div><div style="font:400 15px Inter;color:#666;margin:6px 0 28px">{note}</div>'
            f'<div style="display:flex;flex-wrap:wrap;gap:36px 40px">{cells}</div></div>')


def phone_strip(t, inner, h=120):
    return f'<div style="position:relative;width:360px;height:{h}px;border-radius:24px;overflow:hidden;background:{t["bg"]};{tvars(t)};font-family:{t["body"]}, -apple-system">{inner}</div>'


def b_tabbars():
    cur = (f'<div style="position:absolute;left:12px;right:12px;bottom:18px;height:64px;border-radius:32px;background:#111;display:flex;justify-content:space-around;align-items:center">'
           f'<div style="width:48px;height:48px;border-radius:24px;background:#fff;display:flex;align-items:center;justify-content:center">{ico("house", 22, "#111")}</div>'
           f'{ico("list", 22, "#fff")}<div style="width:56px;height:56px;border-radius:28px;background:#fff;border:4px solid #F4F2EC;margin-top:-34px;display:flex;align-items:center;justify-content:center">{ico("plus", 24, "#111", 2.6)}</div>'
           f'{ico("chart", 22, "#fff")}{ico("target", 22, "#fff")}</div>')
    native = (f'<div style="position:absolute;left:12px;right:12px;bottom:18px;height:62px;border-radius:31px;background:rgba(255,255,255,.75);border:1px solid rgba(0,0,0,.06);box-shadow:0 6px 20px rgba(0,0,0,.08);display:flex;align-items:center;padding:4px">'
              + "".join(f'<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:1px;padding:5px 0;border-radius:24px;{"background:#EDEBE6" if i==0 else ""}">{ico(ic, 22, "#111" if i==0 else "#777")}<span style="font:600 10px \'SF Pro\', -apple-system;color:{"#111" if i==0 else "#777"}">{lab}</span></div>'
                        for i, (ic, lab) in enumerate([("house", "Accueil"), ("list", "Transactions"), ("plus", "Ajouter"), ("chart", "Budget"), ("target", "Épargnes")])) + '</div>')
    minimal = (f'<div style="position:absolute;left:0;right:0;bottom:0;height:84px;background:#fff;border-top:1px solid #eee;display:flex;justify-content:space-around;padding-top:10px">'
               + "".join(f'<div style="display:flex;flex-direction:column;align-items:center;gap:3px">{ico(ic, 24, "#111" if i==0 else "#999")}<span style="font:600 10px \'SF Pro\', -apple-system;color:{"#111" if i==0 else "#999"}">{lab}</span></div>'
                         for i, (ic, lab) in enumerate([("house", "Accueil"), ("list", "Transactions"), ("chart", "Budget"), ("target", "Épargnes")])) + '</div>'
               f'<div style="position:absolute;right:20px;bottom:100px;width:56px;height:56px;border-radius:28px;background:#111;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 18px rgba(0,0,0,.2)">{ico("plus", 26, "#fff", 2.4)}</div>')
    items = [
        ("Actuelle", "Capsule noire, disque blanc, « + » qui déborde. Fait maison : ni verre iOS, ni repli au défilement, ni iPhone Duo.", phone_strip(T["lin"], cur, 110).replace(T["lin"]["bg"], "#F4F2EC"), None),
        ("Noire resserrée", "On garde le noir que tu aimes, mais le « + » rentre dans la barre (accent) : plus rien ne déborde.", phone_strip(L, tab_black(L).replace("bottom:26px", "bottom:18px").replace("left:24px;right:24px", "left:12px;right:12px"), 110), None),
        ("Verre iOS 27 + bouton séparé", "Barre système native (verre), le « + » en bouton rond à part, comme la recherche d'iOS 26. Se replie au défilement.", phone_strip(L, tab_glass(L).replace("bottom:24px", "bottom:18px"), 110), None),
        ("Verre, « + » en onglet prominent", "iOS 27 : rôle « prominent » sur un onglet. Le plus natif possible, zéro code de barre à maintenir.", phone_strip(L, native, 110), None),
        ("Verre sombre", "La même barre native en mode sombre : elle reste sombre (fini la barre qui devient blanche).", phone_strip(T["nuit"], tab_glass(T["nuit"], dark=True).replace("bottom:24px", "bottom:18px"), 110), None),
        ("Classique + bouton flottant", "Barre plate pleine largeur et bouton d'ajout flottant au-dessus. Lisible mais daté (2019).", phone_strip(L, minimal, 170), None),
    ]
    return board("Barre d'onglets", "6 options. Recommandation : verre natif (3 ou 4) ; la noire resserrée (2) si tu tiens au noir.", items)


def b_heroes():
    t = L
    cur = (f'<div style="padding:18px;border-radius:24px;background:#E3DDFB"><div style="font:500 13px Inter;color:#514A66">Mois budgétaire en cours</div>'
           f'<div class="row"><div style="font:800 30px Gabarito">Novembre</div><span class="sp"></span><div style="font:800 24px Gabarito;color:#11734B">+662,51{NBS}€</div></div>'
           f'<div style="font:400 13px Inter;color:#514A66">Du 5 nov. au 4 déc. · jour 21 sur 30</div>'
           f'<div style="margin-top:12px;display:inline-block;padding:8px 14px;border-radius:16px;background:#fff;font:600 14px Inter">Voir le budget ›</div></div>')
    big = (f'<div style="padding:4px 4px"><div class="label">Solde réel</div><div class="num" style="font:800 50px Gabarito;letter-spacing:-1.5px">1{NB}284,50{NBS}€</div>'
           f'<div style="font-size:15px;color:{t["ink2"]}">à venir 1 134,10 € · <span style="color:{t["pos"]};font-weight:600">+662,51 € ce mois</span></div></div>')
    curve = (f'<div style="padding:14px;border-radius:20px;background:#fff"><div class="row"><span class="label">Solde réel</span><span class="sp"></span><span class="num" style="font:800 22px Gabarito">1{NB}284,50{NBS}€</span></div>'
             f'<div style="margin-top:8px">{courbe(330, 90, t["accent"], "#B9B7B2", t["accent"], fill=t["accentSoft"])}</div>'
             f'<div style="font-size:12px;color:{t["ink2"]};margin-top:4px">Glissez le doigt : le solde de chaque jour s’affiche (Swift Charts).</div></div>')
    dots = "".join(f'<div style="flex:1;height:8px;border-radius:4px;background:{"#141414" if i < 21 else "rgba(20,20,20,.15)"}"></div>' for i in range(30))
    beurre = (f'<div style="padding:18px;border-radius:26px;background:#FFD54A;color:#141414"><div style="font:600 14px Figtree">Aujourd’hui, vous pouvez dépenser</div>'
              f'<div class="num" style="font:900 50px Gabarito;letter-spacing:-1.5px">14,99{NBS}€</div><div style="display:flex;gap:3px;margin-top:10px">{dots}</div>'
              f'<div class="row" style="font:600 12px Figtree;margin-top:6px"><span>jour 21 / 30</span><span class="sp"></span><span>+662,51 €</span></div></div>')
    import math
    r = 46; c = 2 * math.pi * r
    ring = (f'<div style="padding:16px;border-radius:24px;background:#fff" class="row"><svg width="116" height="116" viewBox="0 0 116 116"><circle cx="58" cy="58" r="{r}" fill="none" stroke="{t["surface2"]}" stroke-width="10"/>'
            f'<circle cx="58" cy="58" r="{r}" fill="none" stroke="{t["ink"]}" stroke-width="10" stroke-linecap="round" stroke-dasharray="{c*0.62:.1f} {c:.1f}" transform="rotate(-90 58 58)"/>'
            f'<circle cx="58" cy="58" r="{r}" fill="none" stroke="{t["accent"]}" stroke-width="3" stroke-dasharray="2 {c:.1f}" stroke-dashoffset="{-c*0.70:.1f}" transform="rotate(-90 58 58)"/></svg>'
            f'<div style="margin-left:8px"><div class="label">Budget dépensé</div><div style="font:800 30px Gabarito">62 %</div><div class="cap">du mois écoulé : 70 %<br>vous êtes en avance</div></div></div>')
    saison = (f'<div style="padding:18px;border-radius:24px;background:linear-gradient(160deg,#F2CDBE,#F6DDD3);color:#3A1D13">'
              f'<div class="row" style="font:600 13px Instrument Sans;color:#6E3B2A"><span>‹ oct.</span><span class="sp"></span><span>déc. ›</span></div>'
              f'<div style="font:900 42px Gabarito;letter-spacing:-1px">Novembre</div><div style="font:400 14px Instrument Sans;color:#6E3B2A">encore 10 jours</div>'
              f'<div class="row" style="margin-top:10px;gap:22px"><div><div style="font:400 12px Instrument Sans">Solde</div><div style="font:800 22px Gabarito">1{NB}284,50{NBS}€</div></div>'
              f'<div><div style="font:400 12px Instrument Sans">Résultat</div><div style="font:800 22px Gabarito;color:#0F5E3C">+662,51{NBS}€</div></div></div></div>')
    wrap = lambda x: f'<div style="width:360px;padding:12px;border-radius:24px;background:{t["bg"]};font-family:\'SF Pro\', -apple-system;color:{t["ink"]}">{x}</div>'
    items = [("Actuelle", "Carte lavande : beaucoup d'informations de même poids, bouton « Voir le budget » redondant avec l'onglet.", wrap(cur), None),
             ("Le grand chiffre", "Pas de carte : le solde réel en très grand, le reste en une ligne. La hiérarchie est évidente.", wrap(big), None),
             ("La courbe du mois", "Le solde jour par jour, réel puis prévu en pointillés. Interactive au doigt. Inspiré de Copilot.", wrap(curve), None),
             ("Le jour, en jaune", "La question du quotidien : « combien je peux dépenser aujourd'hui ». 30 traits = 30 jours.", wrap(beurre), None),
             ("Dépensé vs écoulé", "Un anneau, et un repère : 62 % du budget dépensé pour 70 % du mois. Dit tout de suite si on est dans les clous.", wrap(ring), None),
             ("La couleur du mois", "Chaque mois sa teinte, navigation ‹ › entre les mois. Le plus « Moni ».", wrap(saison), None)]
    return board("En-tête de l'accueil", "6 façons de répondre à « où j'en suis ce mois-ci ? ».", items)


def b_rows():
    t = L
    cur = (f'<div class="row" style="padding:12px 14px;border-radius:20px;background:#fff"><div style="width:44px;height:44px;border-radius:14px;background:#E8E7E3;display:flex;align-items:center;justify-content:center;font:800 14px Inter">D</div>'
           f'<div style="flex:1"><div style="font:600 16px Inter">Carrefour</div><div style="font:400 13px Inter;color:#6B6B6B">Courses · 25 nov.</div></div><div style="font:700 16px Inter">−86,40{NBS}€</div>'
           f'<div style="width:26px;height:26px;border-radius:13px;border:2px solid #1A1A1A"></div></div>')
    plain = lambda inner: f'<div style="width:360px;background:#fff;border-radius:16px;overflow:hidden;font-family:\'SF Pro\', -apple-system;color:{t["ink"]}">{inner}</div>'
    def r_round(e, lab, sub, a, cl):
        tick = f'<div style="width:24px;height:24px;border-radius:12px;background:{t["ink"]};display:flex;align-items:center;justify-content:center">{ico("check", 14, "#fff", 2.6)}</div>' if cl else f'<div style="width:24px;height:24px;border-radius:12px;border:2px solid #C9C7C2"></div>'
        return (f'<div class="row" style="padding:10px 14px;border-bottom:1px solid {t["sep"]}"><div class="emoji" style="width:38px;height:38px;border-radius:19px;background:{t["surface2"]};display:flex;align-items:center;justify-content:center;font-size:19px">{e}</div>'
                f'<div style="flex:1"><div style="font-size:16px;font-weight:600">{lab}</div><div class="cap">{sub}</div></div><div class="num" style="font-size:16px;font-weight:600;color:{t["pos"] if a > 0 else t["ink"]}">{eur(a, sign=a > 0)}</div>{tick}</div>')
    def r_bare(e, lab, sub, a, cl):
        return (f'<div class="row" style="padding:12px 16px;border-bottom:1px solid {t["sep"]}"><span class="emoji" style="font-size:24px;width:30px">{e}</span>'
                f'<div style="flex:1"><div style="font-size:17px">{lab}</div><div class="cap">{sub}</div></div>'
                f'<div style="text-align:right"><div class="num" style="font-size:17px;font-weight:600;color:{t["pos"] if a > 0 else t["ink"]}">{eur(a, sign=a > 0)}</div>'
                f'<div style="font-size:12px;color:{t["ink2"] if cl else "#B26B00"}">{"pointée" if cl else "à pointer"}</div></div></div>')
    pastel = {"Courses": "#E4F1DC", "Essence": "#FDE7D6", "Shopping": "#F3E1F1", "Sorties": "#FFF1C9", "Vacances": "#DDEBF7"}
    def r_tint(e, lab, sub, a, cl):
        cat = sub.split(" · ")[0]
        return (f'<div class="row" style="padding:10px 14px;border-bottom:1px solid {t["sep"]}"><div class="emoji" style="width:40px;height:40px;border-radius:12px;background:{pastel.get(cat, "#eee")};display:flex;align-items:center;justify-content:center;font-size:20px">{e}</div>'
                f'<div style="flex:1"><div style="font-size:16px;font-weight:600">{lab}</div><div class="cap">{sub}</div></div><div class="num" style="font-size:16px;font-weight:600;color:{t["pos"] if a > 0 else t["ink"]}">{eur(a, sign=a > 0)}</div>'
                f'{"" if cl else "<div style=\"width:8px;height:8px;border-radius:4px;background:#E39B2D\"></div>"}</div>')
    data = [("🛒", "Carrefour", "Courses · 25 nov.", -86.40, False), ("⛽️", "TotalEnergies", "Essence · 24 nov.", -48.50, True), ("🛍️", "Retour Zara", "Shopping · 23 nov.", 32.0, True)]
    byday = (f'<div style="padding:10px 16px 6px;display:flex;font-size:13px;color:{t["ink2"]};font-weight:600;background:{t["bg"]}"><span>Mercredi 25 nov.</span><span class="sp"></span><span>−86,40 €</span></div>'
             + r_round(*data[0]) + f'<div style="padding:10px 16px 6px;display:flex;font-size:13px;color:{t["ink2"]};font-weight:600;background:{t["bg"]}"><span>Mardi 24 nov.</span><span class="sp"></span><span>−48,50 €</span></div>' + r_round(*data[1]))
    swipe = (f'<div style="position:relative;height:62px;overflow:hidden"><div style="position:absolute;right:0;top:0;bottom:0;width:140px;display:flex">'
             f'<div style="flex:1;background:#2E7D4F;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;font:600 12px \'SF Pro\', -apple-system">{ico("check", 20, "#fff", 2.4)}Pointer</div>'
             f'<div style="flex:1;background:#D92D20;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;font:600 12px \'SF Pro\', -apple-system">{ico("close", 20, "#fff", 2.4)}Supprimer</div></div>'
             f'<div style="position:absolute;left:-140px;width:360px;background:#fff">{r_round(*data[0])}</div></div>')
    items = [("Actuelle", "Carte par ligne, pastille « D » répétée qui ne dit rien, rond de pointage partout.", f'<div style="width:360px;padding:10px;background:#F4F2EC;border-radius:24px">{cur}</div>', None),
             ("Liste, emoji rond", "Une liste (pas des cartes) : deux fois plus de lignes à l'écran. L'emoji remplace le « D ».", plain("".join(r_round(*d) for d in data)), None),
             ("Liste, emoji nu", "Le plus calme : emoji sans fond, état « à pointer » écrit sous le montant.", plain("".join(r_bare(*d) for d in data)), None),
             ("Emoji sur pastel de catégorie", "Chaque catégorie a sa teinte douce : repérage instantané dans une longue liste. Point orange = à pointer.", plain("".join(r_tint(*d) for d in data)), None),
             ("Groupée par jour", "En-têtes de jour avec le total du jour, comme Wallet. Idéal pour l'onglet Transactions.", plain(byday), None),
             ("Glisser pour pointer", "Le pointage passe au balayage (natif iOS) : la ligne s'allège, plus de rond à chaque ligne.", plain(swipe), None)]
    return board("Ligne de transaction", "Le composant le plus vu de l'app. Recommandation : liste + emoji (2 ou 4), glisser pour pointer (6).", items)


def b_cats():
    t = L
    w = lambda x: f'<div style="width:360px;font-family:\'SF Pro\', -apple-system;color:{t["ink"]}">{x}</div>'
    cur = (f'<div class="row" style="gap:10px;background:#F4F2EC;padding:10px;border-radius:24px">' + "".join(
        f'<div style="flex:1;padding:14px;border-radius:22px;background:#fff"><span style="padding:3px 9px;border-radius:9px;font:700 11px Inter;background:{bg};color:{fg}">{tg}</span>'
        f'<div style="font:600 15px Inter;color:#6B6B6B;margin-top:8px">{n}</div><div style="font:800 24px Gabarito;color:{fg2}">{v}</div>'
        f'<div style="height:6px;border-radius:3px;background:#F4F2EC;margin-top:8px"><div style="height:6px;border-radius:3px;width:{p}%;background:{bc}"></div></div></div>'
        for tg, bg, fg, n, v, fg2, p, bc in [("Dépassé", "#FFCFC9", "#B10202", "Sorties", "−14,00 €", "#B10202", 100, "#B10202"), ("Dans le budget", "#E8E7E3", "#1A1A1A", "Essence", "21,50 €", "#1A1A1A", 82, "#6B5FCF")]) + '</div>')
    lines = f'<div style="background:#fff;border-radius:16px;overflow:hidden">{cat_row(t, *CATS[2])}{cat_row(t, *CATS[1])}{cat_row(t, *CATS[0], sep=False)}</div>'
    def pace(e, n, s, p):
        pct = min(1, s / p); over = s > p
        return (f'<div style="padding:12px 16px;border-bottom:1px solid {t["sep"]}"><div class="row"><span class="emoji">{e}</span><span style="font-weight:600;font-size:16px">{n}</span><span class="sp"></span>'
                f'<span class="num" style="font-weight:700;color:{t["neg"] if over else t["ink"]}">{eur(p - s)}</span></div>'
                f'<div style="position:relative;height:10px;margin-top:8px;border-radius:5px;background:{t["surface2"]}"><div style="height:10px;border-radius:5px;width:{pct*100:.0f}%;background:{t["neg"] if over else (t["accent"] if pct < .7 else "#E39B2D")}"></div>'
                f'<div style="position:absolute;left:70%;top:-3px;width:2px;height:16px;background:{t["ink"]}"></div></div>'
                f'<div class="cap" style="font-size:12px;margin-top:4px">{"dépassé" if over else ("en avance sur le mois" if pct < .7 else "un peu vite")} · repère = jour 21/30</div></div>')
    pacing = f'<div style="background:#fff;border-radius:16px;overflow:hidden">{pace(*CATS[2])}{pace(*CATS[1])}{pace(*CATS[0])}</div>'
    import math
    def mini_ring(e, n, s, p):
        r = 26; c = 2 * math.pi * r; pct = min(1, s / p); over = s > p
        return (f'<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;padding:12px 4px;background:#fff;border-radius:18px">'
                f'<div style="position:relative;width:64px;height:64px"><svg width="64" height="64" viewBox="0 0 64 64"><circle cx="32" cy="32" r="{r}" fill="none" stroke="{t["surface2"]}" stroke-width="6"/>'
                f'<circle cx="32" cy="32" r="{r}" fill="none" stroke="{t["neg"] if over else t["ink"]}" stroke-width="6" stroke-linecap="round" stroke-dasharray="{c*pct:.1f} {c:.1f}" transform="rotate(-90 32 32)"/></svg>'
                f'<div class="emoji" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:22px">{e}</div></div>'
                f'<div style="font-size:13px;font-weight:600">{n}</div><div class="num" style="font:800 15px Gabarito;color:{t["neg"] if over else t["ink"]}">{eur(p - s, cents=False)}</div></div>')
    rings = f'<div class="row" style="gap:8px">{"".join(mini_ring(*c) for c in CATS[:4])}</div>'
    def numonly(e, n, s, p):
        over = s > p
        return (f'<div class="row" style="padding:13px 16px;border-bottom:1px solid {t["sep"]}"><span class="emoji" style="font-size:20px">{e}</span><span style="font-size:17px">{n}</span><span class="sp"></span>'
                f'<span class="num" style="font:800 20px Gabarito;color:{t["neg"] if over else t["ink"]}">{eur(p - s)}</span><span class="cap" style="width:52px;text-align:right">/ {int(p)} €</span></div>')
    nums = f'<div style="background:#fff;border-radius:16px;overflow:hidden">{"".join(numonly(*c) for c in CATS[:4])}</div>'
    def vbar(e, n, s, p):
        pct = min(1, s / p); over = s > p
        return (f'<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:6px"><div style="width:44px;height:120px;border-radius:22px;background:{t["surface2"]};display:flex;align-items:flex-end;overflow:hidden">'
                f'<div style="width:44px;height:{max(16, pct*120):.0f}px;border-radius:22px;background:{t["neg"] if over else t["ink"]}"></div></div><span class="emoji" style="font-size:18px">{e}</span>'
                f'<span class="num" style="font:700 13px Gabarito;color:{t["neg"] if over else t["ink"]}">{eur(p - s, cents=False)}</span></div>')
    vbars = f'<div class="row" style="padding:14px;background:#fff;border-radius:18px">{"".join(vbar(*c) for c in CATS[:4])}</div>'
    items = [("Actuelle", "Cartes deux par deux avec étiquette, barre et fraction : beaucoup de place pour 2 catégories.", w(cur), None),
             ("Ligne + barre fine", "Une ligne par catégorie : le reste en gros, la barre fine, la fraction en petit.", w(lines), None),
             ("Barre + repère du jour", "Le trait noir = où on devrait en être au jour 21. Orange si on va trop vite. L'info la plus utile.", w(pacing), None),
             ("Anneaux", "Compact, 4 catégories sur une ligne, l'emoji au centre de l'anneau.", w(rings), None),
             ("Chiffre seul", "Aucune barre : le montant restant, rouge si dépassé. Le plus sobre (direction Encre).", w(nums), None),
             ("Jauges verticales", "Réservoirs qui se remplissent, ludique (direction Beurre).", w(vbars), None)]
    return board("Catégorie de budget", "Recommandation : « Barre + repère du jour » (3) partout où on montre un reste.", items)


def b_misc():
    t = L
    btns = (f'<div style="display:flex;flex-direction:column;gap:10px;width:360px">'
            f'<div style="padding:17px;border-radius:30px;background:#111;color:#fff;text-align:center;font:700 17px \'SF Pro\', -apple-system">Enregistrer</div>'
            f'<div style="padding:17px;border-radius:14px;background:#111;color:#fff;text-align:center;font:600 17px \'SF Pro\', -apple-system">Enregistrer</div>'
            f'<div style="padding:17px;border-radius:30px;background:{t["accent"]};color:#fff;text-align:center;font:700 17px \'SF Pro\', -apple-system">Enregistrer</div>'
            f'<div style="padding:17px;border-radius:30px;background:rgba(255,255,255,.7);border:1px solid rgba(0,0,0,.08);box-shadow:0 6px 18px rgba(0,0,0,.08);text-align:center;font:600 17px \'SF Pro\', -apple-system">Annuler</div>'
            f'<div style="padding:12px;text-align:center;font:600 17px \'SF Pro\', -apple-system;color:{t["accent"]}">Répartir sur plusieurs catégories</div></div>')
    seg = (f'<div style="display:flex;flex-direction:column;gap:14px;width:360px;font-family:\'SF Pro\', -apple-system">'
           f'<div style="display:flex;padding:3px;border-radius:12px;background:#E9E7E2">' + "".join(f'<div style="flex:1;padding:8px 0;text-align:center;border-radius:9px;font:600 14px \'SF Pro\', -apple-system;{"background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.12)" if i==1 else "color:#555"}">{x}</div>' for i, x in enumerate(["Revenu", "Dépense", "Épargne", "Autre"])) + '</div>'
           f'<div class="row" style="gap:8px;flex-wrap:wrap">' + "".join(f'<span style="padding:8px 14px;border-radius:18px;font:600 14px \'SF Pro\', -apple-system;{"background:#111;color:#fff" if i==0 else "background:#fff;color:#555;border:1px solid #E5E2DC"}">{x}</span>' for i, x in enumerate(["Mois", "3 mois", "Année", "Tout"])) + '</div>'
           f'<div class="row" style="gap:8px">' + "".join(f'<div class="emoji" style="width:62px;height:62px;border-radius:18px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-size:24px;{"background:#111" if i==0 else "background:#fff"}">{e}<span style="font:600 10px \'SF Pro\', -apple-system;color:{"#fff" if i==0 else "#555"}">{n}</span></div>' for i, (e, n) in enumerate([("🛒", "Courses"), ("⛽️", "Essence"), ("🍻", "Sorties"), ("🛍️", "Shopping"), ("🎁", "Cadeaux")])) + '</div></div>')
    empty1 = (f'<div style="width:360px;height:260px;border-radius:24px;background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;font-family:\'SF Pro\', -apple-system;text-align:center;padding:24px">'
              f'<div class="emoji" style="font-size:44px">🧾</div><div style="font:800 20px Gabarito">Aucune transaction ce mois-ci</div>'
              f'<div style="font-size:15px;color:#6E6D72">Ajoutez la première, ou importez votre Budget Planner.</div>'
              f'<div style="margin-top:6px;padding:12px 20px;border-radius:24px;background:#111;color:#fff;font-weight:600">Ajouter une transaction</div></div>')
    tags = (f'<div style="display:flex;flex-direction:column;gap:12px;width:360px;font-family:\'SF Pro\', -apple-system">'
            f'<div class="row" style="gap:8px">'
            + f'<span style="padding:4px 10px;border-radius:8px;background:{t["negBg"]};color:{t["neg"]};font-weight:700;font-size:13px">Dépassé</span>'
            + f'<span style="padding:4px 10px;border-radius:8px;background:{t["posBg"]};color:{t["pos"]};font-weight:700;font-size:13px">Dans le budget</span>'
            + f'<span style="padding:4px 10px;border-radius:8px;background:#FFF0D6;color:#8A5300;font-weight:700;font-size:13px">À pointer</span></div>'
            f'<div class="row" style="gap:14px;font-size:14px;font-weight:600"><span style="color:{t["neg"]}">● Dépassé</span><span style="color:{t["pos"]}">● OK</span><span style="color:#B26B00">● À pointer</span></div>'
            f'<div style="font-size:13px;color:#777">Statut en texte coloré + forme (pas la couleur seule), jamais de capitales.</div></div>')
    items = [("Boutons", "Pilule noire (actuel), rectangle iOS, accent, verre secondaire, lien texte.", btns, None),
             ("Sélecteurs", "Segmenté iOS pour le type (4 choix max), pilules pour les périodes, grille d'emojis pour les catégories.", seg, None),
             ("État vide", "Un emoji, une ligne, un bouton : jamais de « Rien ici ».", empty1, None),
             ("Statuts", "Deux façons de marquer un état sans crier.", tags, None)]
    return board("Contrôles et états", "Briques communes à toutes les directions.", items)


def build_components():
    body = b_tabbars() + b_heroes() + b_rows() + b_cats() + b_misc()
    open(os.path.join(OUT, "composants.html"), "w").write(page(body))





# ================================================================ ÉCRANS CLÉS
def sheet_top(t, title, left="Annuler", right=None, dark=False):
    btn = lambda x, strong=False: (f'<div style="padding:9px 15px;border-radius:20px;background:{"rgba(255,255,255,.10)" if dark else "rgba(255,255,255,.85)"};'
                                   f'border:1px solid {"rgba(255,255,255,.08)" if dark else "rgba(0,0,0,.06)"};box-shadow:0 2px 8px rgba(0,0,0,.06);font:{"700" if strong else "500"} 16px \'SF Pro\', -apple-system">{x}</div>')
    return (f'<div style="width:38px;height:5px;border-radius:3px;background:{t["sep"]};margin:8px auto 0"></div>'
            f'<div class="row" style="padding:10px 16px 0">{btn(left)}<span class="sp"></span><span style="font:600 17px \'SF Pro\', -apple-system;white-space:nowrap">{title}</span><span class="sp"></span>'
            f'{btn(right, True) if right else "<div style=width:80px></div>"}</div>')


def keypad(t, ok_label="Enregistrer"):
    keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "⌫"]
    cells = "".join(f'<div style="height:52px;border-radius:14px;background:{t["surface"]};display:flex;align-items:center;justify-content:center;font:500 26px \'SF Pro\', -apple-system">{k if k != "⌫" else ico("delete", 26, t["ink"], 1.8)}</div>' for k in keys)
    ops = "".join(f'<div style="flex:1;height:40px;border-radius:12px;background:{t["surface2"]};display:flex;align-items:center;justify-content:center;font:600 20px \'SF Pro\', -apple-system;color:{t["ink2"]}">{o}</div>' for o in ["+", "−", "×", "÷"])
    return (f'<div style="position:absolute;left:0;right:0;bottom:0;padding:10px 10px 30px;background:{t["surface2"]};border-radius:28px 28px 0 0">'
            f'<div class="row" style="gap:6px;margin-bottom:8px">{ops}</div>'
            f'<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">{cells}</div>'
            f'<div style="margin-top:8px;height:54px;border-radius:27px;background:{t["action"]};color:{t["onAction"]};display:flex;align-items:center;justify-content:center;font:700 17px \'SF Pro\', -apple-system">{ok_label}</div></div>')


def saisie_calc(t):
    h = statusbar().replace("9:41", "") + sheet_top(t, "Nouvelle dépense")
    h += (f'<div style="text-align:center;padding:16px 0 0"><div class="num" style="font:800 64px Gabarito;letter-spacing:-2px">86,40<span style="color:{t["ink2"]}">{NBS}€</span></div>'
          f'<div class="row" style="justify-content:center;gap:8px;margin-top:6px">'
          f'<span style="padding:6px 12px;border-radius:14px;background:{t["surface"]};font-size:14px;font-weight:600">Aujourd’hui ▾</span>'
          f'<span style="padding:6px 12px;border-radius:14px;background:{t["surface"]};font-size:14px;font-weight:600">Compte courant ▾</span>'
          f'<span style="padding:6px 10px;border-radius:14px;background:{t["surface"]};display:flex">{ico("mic", 16, t["ink"])}</span></div></div>')
    seg = "".join(f'<div style="flex:1;padding:7px 0;text-align:center;border-radius:9px;font:600 14px \'SF Pro\', -apple-system;{"background:" + t["surface"] + ";box-shadow:0 1px 3px rgba(0,0,0,.12)" if i == 1 else "color:" + t["ink2"]}">{x}</div>' for i, x in enumerate(["Revenu", "Dépense", "Épargne", "Plus…"]))
    h += f'<div style="margin:16px 16px 0;display:flex;padding:3px;border-radius:12px;background:{t["surface2"]}">{seg}</div>'
    cats = "".join(f'<div class="emoji" style="min-width:66px;height:66px;border-radius:18px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-size:24px;'
                   f'{"background:" + t["action"] if i == 0 else "background:" + t["surface"]}">{e}<span style="font:600 10px \'SF Pro\', -apple-system;color:{t["onAction"] if i == 0 else t["ink2"]}">{n}</span></div>'
                   for i, (e, n) in enumerate([("🛒", "Courses"), ("⛽️", "Essence"), ("🍻", "Sorties"), ("🛍️", "Shopping"), ("🎁", "Cadeaux")]))
    h += f'<div class="row" style="gap:8px;padding:12px 16px 0;overflow:hidden">{cats}</div>'
    h += f'<div style="margin:12px 16px 0;padding:12px 14px;border-radius:14px;background:{t["surface"]};color:{t["ink2"]};font-size:16px">Carrefour <span style="float:right;font-size:13px">Note, libellé…</span></div>'
    return h + keypad(t)


def saisie_form(t):
    h = statusbar().replace("9:41", "") + sheet_top(t, "Nouvelle transaction", "Annuler", "Ajouter")
    h += (f'<div style="text-align:center;padding:22px 0 6px"><div class="cap" style="font-size:14px">Dépense</div>'
          f'<div class="num" style="font:800 56px Gabarito;letter-spacing:-1.5px">−86,40{NBS}€</div></div>')
    def cell(lab, val, last=False, emoji=None):
        return (f'<div class="row" style="padding:13px 16px;{"" if last else "border-bottom:.5px solid " + t["sep"]}"><span style="font-size:17px">{lab}</span><span class="sp"></span>'
                f'{f"<span class=emoji style=font-size:17px>{emoji}</span>" if emoji else ""}<span style="font-size:17px;color:{t["ink2"]}">{val}</span>{ico("chev", 14, "#C4C4C7", 2.6)}</div>')
    grp = lambda x: f'<div style="margin:14px 16px 0;background:{t["surface"]};border-radius:{t["radius"]}px;overflow:hidden">{x}</div>'
    h += grp(cell("Type", "Dépense") + cell("Catégorie", "Courses", emoji="🛒") + cell("Compte", "Compte courant", last=True))
    h += grp(cell("Date", "Aujourd’hui") + cell("Libellé", "Carrefour") + f'<div class="row" style="padding:12px 16px"><span style="font-size:17px">Déjà passée en banque</span><span class="sp"></span>'
             f'<div style="width:51px;height:31px;border-radius:16px;background:{t["pos"]};position:relative"><div style="position:absolute;right:2px;top:2px;width:27px;height:27px;border-radius:14px;background:#fff"></div></div></div>')
    h += f'<div style="margin:14px 32px 0;font-size:15px;color:{t.get("link", t["accent"])}">Répartir sur plusieurs catégories</div>'
    kb = (f'<div style="position:absolute;left:0;right:0;bottom:0;height:290px;background:#D1D3D9;padding:8px 6px 0">'
          f'<div class="row" style="gap:6px;margin-bottom:6px">' + "".join(f'<div style="flex:1;height:36px;border-radius:18px;background:rgba(255,255,255,.7);display:flex;align-items:center;justify-content:center;font:600 18px \'SF Pro\', -apple-system">{o}</div>' for o in ["+", "−", "×", "÷", "="]) + '</div>'
          f'<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">' + "".join(f'<div style="height:46px;border-radius:8px;background:#fff;display:flex;align-items:center;justify-content:center;font:400 25px \'SF Pro\', -apple-system">{k}</div>' for k in ["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "⌫"]) + '</div></div>')
    return h + kb


def saisie_steps(t):
    h = statusbar().replace("9:41", "") + sheet_top(t, "Étape 2 sur 2", "Retour", None)
    h += (f'<div style="padding:20px 20px 0"><div class="num" style="font:800 40px Gabarito">86,40{NBS}€</div>'
          f'<div style="font:800 26px Gabarito;margin-top:14px">C’était pour quoi ?</div></div>')
    grid = "".join(f'<div class="emoji" style="height:96px;border-radius:22px;background:{t["accent"] if i == 0 else t["surface"]};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;font-size:34px">'
                   f'{e}<span style="font:600 14px {t["body"]}, -apple-system;color:{t["onAccent"] if i == 0 else t["ink"]}">{n}</span>'
                   f'<span class="num" style="font:500 11px {t["body"]}, -apple-system;color:{t["onAccent"] if i == 0 else t["ink2"]};opacity:.85">{r}</span></div>'
                   for i, (e, n, r) in enumerate([("🛒", "Courses", "reste 87 €"), ("⛽️", "Essence", "reste 21 €"), ("🍻", "Sorties", "dépassé"),
                                                  ("🛍️", "Shopping", "reste 55 €"), ("🎁", "Cadeaux", "—"), ("🏠", "Loyer", "payé"),
                                                  ("⚡️", "Électricité", "payé"), ("🚗", "Crédit auto", "payé"), ("➕", "Nouvelle", "")]))
    h += f'<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:18px 16px 0">{grid}</div>'
    h += (f'<div class="cap" style="padding:14px 20px 0;font-size:14px">Le reste de chaque catégorie s’affiche avant de choisir : on sait tout de suite si l’achat passe.</div>'
          f'<div style="position:absolute;left:16px;right:16px;bottom:34px;height:56px;border-radius:28px;background:{t["action"]};color:{t["onAction"]};display:flex;align-items:center;justify-content:center;font:700 17px {t["body"]}, -apple-system">Enregistrer dans Courses</div>')
    return h


def budget_lin(t):
    h = statusbar() + header_simple(t, "Budget", "novembre · jour 21 sur 30")
    seg = "".join(f'<div style="flex:1;padding:7px 0;text-align:center;border-radius:9px;font:600 14px \'SF Pro\', -apple-system;{"background:" + t["surface"] + ";box-shadow:0 1px 3px rgba(0,0,0,.12)" if i == 0 else "color:" + t["ink2"]}">{x}</div>' for i, x in enumerate(["Mois", "Prévisionnel", "Annuel"]))
    h += f'<div style="margin:14px 16px 0;display:flex;padding:3px;border-radius:12px;background:{t["surface2"]}">{seg}</div>'
    h += (f'<div class="row" style="padding:18px 20px 0;gap:0">' + "".join(
        f'<div style="flex:1"><div class="cap">{a}</div><div class="num" style="font:800 20px Gabarito;color:{c}">{b}</div></div>'
        for a, b, c in [("Revenus", "2 482 €", t["ink"]), ("Dépenses", "1 899 €", t["ink"]), ("Résultat", "+662 €", t["pos"])]) + '</div>')
    def pace(e, n, s, p, last=False):
        pct = min(1, s / p) if p else 0; over = s > p
        col = t["neg"] if over else ("#D98A1C" if pct > .70 else t["accent"])
        return (f'<div style="padding:12px 16px;{"" if last else "border-bottom:1px solid " + t["sep"]}"><div class="row"><span class="emoji">{e}</span><span style="font-weight:600;font-size:16px">{n}</span><span class="sp"></span>'
                f'<span class="num" style="font-weight:700;color:{t["neg"] if over else t["ink"]}">{eur(p - s)}</span></div>'
                f'<div style="position:relative;height:8px;margin-top:8px;border-radius:4px;background:{t["surface2"]}"><div style="height:8px;border-radius:4px;width:{pct*100:.0f}%;background:{col}"></div>'
                f'<div style="position:absolute;left:70%;top:-3px;width:2px;height:14px;background:{t["ink"]};border-radius:1px"></div></div></div>')
    h += group(t, "".join(pace(*c) for c in CATS[:3]) + pace(*CATS[3], last=True), "Dépenses variables", "1 199 € prévus", mt=20)
    bills = [("🏠", "Loyer", "750,00 €", "payé"), ("⚡️", "EDF", "82,40 €", "payé"), ("🚗", "Crédit auto", "215,00 €", "payé"), ("🛡️", "MAIF", "90,00 €", "payé")]
    inner = "".join(f'<div class="row" style="padding:12px 16px;border-bottom:1px solid {t["sep"]}"><span class="emoji">{e}</span><span style="font-size:16px">{n}</span><span class="sp"></span>'
                    f'<span class="num" style="font-size:16px">{v}</span><span style="font-size:12px;color:{t["pos"]};font-weight:600;width:36px;text-align:right">{s_}</span></div>' for e, n, v, s_ in bills)
    h += group(t, inner, "Factures", "4/5 payées")
    return h + scrollfade(t) + tab_glass(t, "chart")


def budget_nuit(t):
    h = statusbar()
    h += (f'<div class="row" style="padding:8px 20px 0"><span style="font:700 28px Gabarito">Budget</span><span class="sp"></span>'
          f'<span style="font-size:15px;color:{t["ink2"]}">‹ nov. ›</span></div>')
    # barres par catégorie (prévu vs réel)
    bars = ""
    maxv = 400
    for e, n, s_, p in CATS[:4]:
        over = s_ > p
        bars += (f'<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:6px">'
                 f'<div style="height:170px;width:100%;display:flex;align-items:flex-end;justify-content:center;gap:4px">'
                 f'<div style="width:16px;height:{p/maxv*170:.0f}px;border-radius:5px;background:{t["surface2"]}"></div>'
                 f'<div style="width:16px;height:{s_/maxv*170:.0f}px;border-radius:5px;background:{t["neg"] if over else t["accent"]}"></div></div>'
                 f'<span class="emoji" style="font-size:18px">{e}</span><span style="font-size:12px;color:{t["ink2"]}">{n}</span></div>')
    h += (f'<div style="margin:16px 16px 0;padding:16px;border-radius:{t["radius"]}px;background:{t["surface"]}">'
          f'<div class="row"><span class="label">Dépensé</span><span class="sp"></span><span class="num" style="font:700 22px Gabarito">620,10{NBS}€</span><span class="cap" style="margin-left:6px">/ 770 €</span></div>'
          f'<div class="row" style="gap:6px;margin-top:14px">{bars}</div>'
          f'<div class="row" style="gap:14px;margin-top:10px;font-size:12px;color:{t["ink2"]}"><span><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:{t["surface2"]}"></span> prévu</span>'
          f'<span><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:{t["accent"]}"></span> dépensé</span>'
          f'<span class="sp"></span><span>touchez une barre pour le détail</span></div></div>')
    inner = "".join(f'<div class="row" style="padding:13px 16px;border-bottom:1px solid {t["sep"]}"><span class="emoji">{e}</span><span style="font-size:16px">{n}</span><span class="sp"></span>'
                    f'<span class="num" style="font:700 17px Gabarito;color:{t["neg"] if s_ > p else t["ink"]}">{eur(p - s_)}</span></div>' for e, n, s_, p in CATS[:4])
    h += group(t, inner, "Reste par catégorie", mt=20)
    return h + scrollfade(t) + tab_glass(t, "chart", dark=True)


def budget_encre(t):
    h = statusbar()
    h += (f'<div style="padding:12px 24px 0"><div class="cap" style="font-size:15px">Budget de novembre</div>'
          f'<div class="num" style="font:800 64px Gabarito;letter-spacing:-2px;line-height:1.05">150<span style="color:{t["ink2"]}">,03</span></div>'
          f'<div class="cap" style="font-size:15px">euros encore disponibles sur 770 € de dépenses variables</div></div>')
    def tbl(title, rows):
        r = "".join(f'<div class="row" style="padding:11px 0;border-bottom:1px solid {t["sep"]}"><span class="emoji" style="width:24px">{e}</span><span style="font-size:16px;flex:1">{n}</span>'
                    f'<span class="num cap" style="width:70px;text-align:right;font-size:14px">{int(p)} €</span><span class="num" style="width:90px;text-align:right;font-size:16px;font-weight:600;color:{t["neg"] if s_ > p else t["ink"]}">{eur(p - s_)}</span></div>' for e, n, s_, p in rows)
        return (f'<div style="padding:26px 24px 0"><div class="row" style="padding-bottom:6px;border-bottom:1.5px solid {t["ink"]}"><span style="font:800 15px Gabarito;flex:1">{title}</span>'
                f'<span class="cap" style="width:70px;text-align:right">prévu</span><span class="cap" style="width:90px;text-align:right">reste</span></div>{r}</div>')
    h += tbl("Variables", CATS[:4])
    h += tbl("Factures", [("🏠", "Loyer", 750, 750), ("⚡️", "Électricité", 82.4, 85), ("🌐", "Internet", 29.99, 29.99)])
    return h + scrollfade(t) + tab_glass(t, "chart")


def transactions_lin(t):
    h = statusbar()
    h += (f'<div style="padding:8px 20px 0;font:{t["dispW"]} 34px Gabarito">Transactions</div>'
          f'<div class="row" style="margin:12px 16px 0;padding:10px 12px;border-radius:12px;background:{t["surface2"]};color:{t["ink2"]};font-size:16px;gap:8px">{ico("search", 18, t["ink2"])}Rechercher un libellé, un montant…</div>')
    chips = "".join(f'<span style="padding:7px 13px;border-radius:16px;font-size:14px;font-weight:600;white-space:nowrap;{"background:" + t["action"] + ";color:" + t["onAction"] if i == 0 else "background:" + t["surface"] + ";color:" + t["ink2"]}">{x}</span>' for i, x in enumerate(["Novembre", "À pointer · 2", "Dépenses", "Revenus"]))
    h += f'<div class="row" style="gap:8px;padding:12px 16px 0">{chips}</div>'
    day = lambda d, tot: f'<div class="row" style="padding:16px 20px 6px;font-size:13px;font-weight:600;color:{t["ink2"]}"><span>{d}</span><span class="sp"></span><span class="num">{tot}</span></div>'
    h += day("Aujourd’hui", "−86,40 €") + group(t, tx_row(t, *TXS[0], sep=False), mt=0)
    h += day("Mardi 24 nov.", "−48,50 €") + group(t, tx_row(t, *TXS[1], sep=False), mt=0)
    h += day("Lundi 23 nov.", "+32,00 €") + group(t, tx_row(t, *TXS[2], sep=False), mt=0)
    h += day("Dimanche 22 nov.", "−64,00 €") + group(t, tx_row(t, *TXS[3], sep=False), mt=0)
    return h + scrollfade(t) + tab_glass(t, "list")


def plus_lin(t):
    h = statusbar().replace("9:41", "") + sheet_top(t, "", "Fermer")
    h += (f'<div class="row" style="padding:14px 20px 0"><div style="width:56px;height:56px;border-radius:28px;background:{t["accentSoft"]};display:flex;align-items:center;justify-content:center;font:800 20px Gabarito">CA</div>'
          f'<div style="margin-left:4px"><div style="font:800 22px Gabarito">Camille</div><div class="cap">Espace « Foyer » · partagé avec Lola</div></div><span class="sp"></span>{ico("chev", 16, t["ink2"], 2.4)}</div>')
    def cell(e, n, v="", last=False):
        return (f'<div class="row" style="padding:12px 16px;{"" if last else "border-bottom:.5px solid " + t["sep"]}"><div class="emoji" style="width:30px;height:30px;border-radius:8px;background:{t["surface2"]};display:flex;align-items:center;justify-content:center;font-size:16px">{e}</div>'
                f'<span style="font-size:17px">{n}</span><span class="sp"></span><span style="font-size:16px;color:{t["ink2"]}">{v}</span>{ico("chev", 14, "#C4C4C7", 2.6)}</div>')
    grp = lambda title, x: (f'<div style="padding:20px 32px 6px;font-size:13px;font-weight:600;color:{t["ink2"]}">{title}</div>'
                            f'<div style="margin:0 16px;background:{t["surface"]};border-radius:{t["radius"]}px;overflow:hidden">{x}</div>')
    h += grp("Argent", cell("🏦", "Comptes", "4") + cell("📈", "Prévisionnel") + cell("📅", "Calendrier") + cell("🚗", "Crédits et dettes", "1") + cell("🔁", "Abonnements", "4", True))
    h += grp("Outils", cell("📝", "Mémo", "2") + cell("📊", "Statistiques") + cell("🩺", "Santé financière") + cell("🤔", "Et si…") + cell("🏁", "Défis", last=True))
    h += grp("Réglages", cell("🗓️", "Cycle budgétaire", "du 5 au 4") + cell("🏷️", "Catégories", "14", True))
    return h


def bilan_saison(t):
    h = (f'<div style="position:absolute;inset:0;background:#F2CDBE"></div><div style="position:relative;color:#3A1D13">{statusbar()}'
         f'<div class="row" style="gap:4px;padding:4px 16px 0">' + "".join(f'<div style="flex:1;height:3px;border-radius:2px;background:{"#3A1D13" if i < 2 else "rgba(58,29,19,.2)"}"></div>' for i in range(5)) + '</div>'
         f'<div style="padding:40px 28px 0"><div style="font:600 16px Instrument Sans;color:#6E3B2A">Novembre 2026</div>'
         f'<div style="font:900 46px/1.02 Gabarito;letter-spacing:-1px;margin-top:8px">Vous avez mis de côté 250{NBS}€.</div>'
         f'<div style="font:400 18px/1.4 Instrument Sans;margin-top:14px;color:#6E3B2A">C’est 10 % de vos revenus. Le mois dernier : 8 %.</div></div>'
         f'<div style="margin:36px 20px 0;padding:20px;border-radius:24px;background:rgba(255,255,255,.55)">'
         + "".join(f'<div class="row" style="padding:8px 0"><span class="emoji" style="font-size:20px">{e}</span><span style="font:500 16px Instrument Sans;flex:1">{n}</span><span class="num" style="font:800 18px Gabarito">{v}</span></div>'
                   for e, n, v in [("🛟", "Fonds d’urgence", "+150 €"), ("🏖️", "Vacances", "+100 €"), ("🎄", "Noël", "+0 €")]) + '</div>'
         f'<div class="row" style="position:absolute;left:20px;right:20px;top:760px;gap:10px">'
         f'<div style="flex:1;padding:15px;border-radius:26px;border:1.5px solid rgba(58,29,19,.3);text-align:center;font:600 16px Instrument Sans">Masquer les montants</div>'
         f'<div style="padding:15px 22px;border-radius:26px;background:#3A1D13;color:#fff;font:600 16px Instrument Sans">Partager</div></div></div>')
    return h


def bilan_encre(t):
    h = statusbar()
    h += (f'<div class="row" style="gap:4px;padding:4px 16px 0">' + "".join(f'<div style="flex:1;height:3px;border-radius:2px;background:{"#111" if i < 3 else "#E5E5E5"}"></div>' for i in range(5)) + '</div>'
          f'<div style="padding:44px 28px 0"><div class="cap" style="font-size:16px">Novembre, en un chiffre</div>'
          f'<div class="num" style="font:800 96px Gabarito;letter-spacing:-4px;line-height:1;margin-top:12px">+662</div>'
          f'<div style="font:400 19px/1.4 Inter;margin-top:12px">euros de plus que dépensé. C’est 152 € de mieux que prévu.</div></div>'
          f'<div style="margin:40px 28px 0;border-top:1.5px solid #111">' + "".join(
              f'<div class="row" style="padding:14px 0;border-bottom:1px solid #EAEAEA"><span style="font-size:16px;flex:1">{a}</span><span class="num" style="font-size:17px;font-weight:600">{b}</span></div>'
              for a, b in [("Plus grosse dépense", "Loyer · 750 €"), ("Catégorie la plus dépassée", "🍻 Sorties · 14 €"), ("Jours sans dépense", "9"), ("Transactions", "17")]) + '</div>')
    return h


SCREENS = [
    ("Saisie — Calculette (Lin)", "Clavier intégré à l'écran : plus de couches qui se chevauchent. Type en segmenté, catégories en emojis, « Enregistrer » est la touche principale.", "lin", saisie_calc),
    ("Saisie — Calculette (Beurre)", "La même, en direction Beurre.", "beurre", saisie_calc),
    ("Saisie — Formulaire natif (Natif)", "Feuille iOS classique : montant en haut, liste groupée, clavier système. Le plus familier.", "natif", saisie_form),
    ("Saisie — En deux temps (Pêche)", "Montant d'abord, puis une grande grille de catégories qui affiche le reste de chacune avant de choisir.", "peche", saisie_steps),
    ("Budget — Liste et repères (Lin)", "Segmenté Mois / Prévisionnel / Annuel, résumé en 3 chiffres, barres avec le repère du jour.", "lin", budget_lin),
    ("Budget — Graphique (Nuit)", "Prévu contre dépensé par catégorie, en barres touchables, puis la liste des restes.", "nuit", budget_nuit),
    ("Budget — Relevé (Encre)", "Un seul grand chiffre (ce qui reste), puis des tableaux prévu / reste.", "encre", budget_encre),
    ("Transactions — Par jour (Lin)", "Recherche native, filtres en pilules, regroupement par jour avec total.", "lin", transactions_lin),
    ("Plus — Liste groupée (Lin)", "Fini la grille de tuiles : trois sections (Argent, Outils, Réglages), le profil en tête.", "lin", plus_lin),
    ("Bilan — Saison", "Le bilan du mois sans dégradé violet ni capitales : une phrase, un chiffre, la couleur du mois.", "saison", bilan_saison),
    ("Bilan — Encre", "Une seule page forte : un très grand chiffre et quatre faits.", "encre", bilan_encre),
]


def build_screens():
    body = ""
    for title, why, k, f in SCREENS:
        t = T[k]
        body += (f'<div class="capture" style="display:flex;flex-direction:column;gap:12px;width:390px">'
                 f'<div style="font:800 22px Gabarito;color:#111">{title}</div>'
                 f'<div style="font:400 14px/1.4 Inter;color:#555;height:60px">{why}</div>'
                 f'<div class="screen" style="{tvars(t)}">{f(t)}</div></div>')
    open(os.path.join(OUT, "ecrans.html"), "w").write(page(body))


if __name__ == "__main__":
    build_homes(); build_directions(); build_components(); build_screens()
    print("ok")
