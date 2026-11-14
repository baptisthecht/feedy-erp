#!/usr/bin/env python3
"""Tour 3 (retours de Baptist du 5 nov. 2026 au soir) : direction Saison, feuille blanche arrondie qui tombe sur la
couleur du mois (pas de dégradé), rayon 18, enveloppes à arc sans couleur de thème. Tous les écrans de l'app.
Données fictives (scénario de novembre). Produit maquettes.html (page publiée) et maquettes-figma.html (import Figma)."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen2  # noqa: E402
from gen import ico, eur, NB, NBS, OUT  # noqa: E402
from gen2 import MOIS, PASTEL, CATS, DAY, F, pastel, arc, tx, dayhead, catbar  # noqa: E402

S = dict(gen2.S, btn=18, r=18)
N = dict(gen2.N, btn=18, r=18)
SHEET_R = 34


def tint(m, dark):
    return MOIS[m][3] if dark else MOIS[m][1]


def tink(m, dark):
    return MOIS[m][4] if dark else MOIS[m][2]


def sb(color):
    return (f'<div class="sb" style="color:{color}"><span>9:41</span><span class="sbr">'
            '<svg width="18" height="12" viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1" fill="currentColor"/>'
            '<rect x="5" y="5.5" width="3" height="6.5" rx="1" fill="currentColor"/><rect x="10" y="3" width="3" height="9" rx="1" fill="currentColor"/>'
            '<rect x="15" y="0" width="3" height="12" rx="1" fill="currentColor"/></svg><span class="bat"></span></span></div>')


def tabbar(t, active="house", dark=False):
    return gen2.tab_glass2(t, active, dark)


def fade(t):
    return f'<div class="fade" style="background:linear-gradient(to bottom,{t["bg"]}00,{t["bg"]} 72%)"></div>'


def phone(t, top, top_h, body, m=10, dark=False, tab=None, extra="", sheet=True, status=True):
    """Écran Saison : fond = couleur du mois ; feuille blanche arrondie posée à `top_h`."""
    ink = tink(m, dark)
    h = (f'<div class="screen col" style="background:{tint(m, dark)};color:{t["ink"]};font-family:{F(t)}">'
         f'<div style="position:relative;flex:none;color:{ink}">{sb(ink) if status else ""}{top}</div>')
    if sheet:
        h += (f'<div class="sheet" style="background:{t["bg"]};border-radius:{SHEET_R}px {SHEET_R}px 0 0;color:{t["ink"]}">{body}</div>')
    if tab:
        h += fade(t) + tabbar(t, tab, dark)
    return h + extra + "</div>"


def btn_round(icon, ink, dark):
    return (f'<div style="width:40px;height:40px;border-radius:20px;background:rgba(255,255,255,{0.12 if dark else 0.55});'
            f'display:flex;align-items:center;justify-content:center">{ico(icon, 21, ink)}</div>')


def hello(t, m, dark, discreet=False):
    ink = tink(m, dark)
    return (f'<div class="row" style="padding:6px 20px 0;gap:10px">'
            f'<div class="avatar" style="width:44px;height:44px;font-size:16px">CA</div>'
            f'<div style="flex:1"><div style="font:800 19px Gabarito">Bonjour Camille</div><div style="font:500 13px {F(t)};opacity:.75">mercredi 25 novembre</div></div>'
            f'{btn_round("eye", ink, dark)}{btn_round("bell", ink, dark)}</div>')


def title_bar(t, title, m, dark, left="chevl", right=None):
    ink = tink(m, dark)
    lb = btn_round(left, ink, dark) if left else '<div style="width:40px"></div>'
    rb = btn_round(right, ink, dark) if right else '<div style="width:40px"></div>'
    return (f'<div class="row" style="padding:6px 16px 0">{lb}<span class="sp"></span>'
            f'<span style="font:800 18px Gabarito;white-space:nowrap">{title}</span><span class="sp"></span>{rb}</div>')


def h2(t, title, link=None, pad="20px 20px 8px"):
    lk = f'<span style="font:600 15px {F(t)};color:{t["ink2"]}">{link}</span>' if link else ""
    return f'<div class="row" style="padding:{pad}"><span style="font:800 21px Gabarito">{title}</span><span class="sp"></span>{lk}</div>'


def env(t, c, dark=False):
    over = c[2] > c[3]
    return gen2.envelope(t, *c, dark=dark, style="arc", bg=None if over else t["surface2"])


def kv(t, k, v, sub=None, sep=True, vcol=None, chev=False):
    return (f'<div class="row" style="padding:13px 4px;{"border-bottom:1px solid " + t["sep"] if sep else ""}">'
            f'<div style="flex:1"><div style="font:500 16px {F(t)}">{k}</div>' + (f'<div class="cap2" style="color:{t["ink2"]}">{sub}</div>' if sub else "") + '</div>'
            f'<span class="num" style="font:600 16px {F(t)};color:{vcol or t["ink"]}">{v}</span>{ico("chev", 14, t["ink2"], 2.4) if chev else ""}</div>')


def big(v, size=40, color=None, w=800, ls=-1):
    return f'<div class="num" style="font:{w} {size}px Gabarito;letter-spacing:{ls}px;line-height:1.05;{"color:" + color if color else ""}">{v}</div>'


def lab(t, s, m=None, dark=False, op=.75):
    return f'<div style="font:500 14px {F(t)};opacity:{op}">{s}</div>'


def pill(t, s, on=False, ink=None):
    return (f'<span style="padding:8px 14px;border-radius:18px;font:600 14px {F(t)};white-space:nowrap;'
            f'{"background:" + (ink or t["action"]) + ";color:" + t["bg"] if on else "background:" + t["surface2"] + ";color:" + t["ink2"]}">{s}</span>')


def btn(t, s, kind="primary", w="100%"):
    if kind == "primary":
        st = f'background:{t["action"]};color:{t["onAction"]}'
    else:
        st = f'border:1.5px solid {t["ink"]};color:{t["ink"]}'
    return f'<div style="width:{w};height:54px;border-radius:{t["btn"]}px;{st};display:flex;align-items:center;justify-content:center;font:700 17px {F(t)}">{s}</div>'


# ================================================================ écrans repris (corrigés)
def accueil(t=S, m=10, dark=False, discreet=False):
    money = (lambda s: "••••") if discreet else (lambda s: s)
    top = hello(t, m, dark) + (
        f'<div style="padding:18px 20px 0"><div class="row"><span style="font:900 44px Gabarito;letter-spacing:-1.5px;line-height:1">{MOIS[m][0]}</span>'
        f'<span class="sp"></span><span style="font:600 14px {F(t)};opacity:.75;text-align:right">jour 21 sur 30<br>encore 10 jours</span></div>'
        f'<div class="row" style="margin-top:16px;gap:24px;align-items:flex-end">'
        f'<div>{lab(t, "Solde réel")}<div class="num" style="font:800 30px Gabarito">{money("1" + NB + "284,50" + NBS + "€")}</div></div>'
        f'<div>{lab(t, "Résultat")}<div class="num" style="font:800 30px Gabarito;color:{t["pos"] if not dark else "#7CE3A8"}">{money("+662,51" + NBS + "€")}</div></div></div>'
        f'<div style="font:600 14px {F(t)};margin-top:8px;opacity:.85">{money("14,99 €")} par jour jusqu’au 4 déc. · à venir {money("1 134,10 €")}</div></div>')
    envs = "".join(env(t, c, dark) for c in [CATS[2], CATS[1], CATS[0], CATS[3]])
    if discreet:
        envs = envs.replace("87,40", "••").replace("21,50", "••").replace("−14,00", "••").replace("55,00", "••")
    body = (h2(t, "Enveloppes", "Tout voir", "22px 20px 8px") + f'<div class="row hs" style="gap:10px;padding:0 16px">{envs}</div>'
            + h2(t, "À pointer", "2 · 150,40 €" if not discreet else "2")
            + f'<div style="padding:0 16px">{tx(t, "🛒", "Carrefour", "Courses", -86.40, False, dark)}{tx(t, "🍻", "Le Vieux Port", "Sorties", -64.00, False, dark, sep=False)}</div>'
            + h2(t, "Prochaines échéances", "Calendrier")
            + f'<div style="padding:0 16px">{tx(t, "🏠", "Loyer", "Loyer", -750, True, dark, sep=False).replace("Loyer</div><div", "Loyer</div><div").replace(">Loyer<", ">Loyer · 6 déc.<", 1)}</div>')
    if discreet:
        body = body.replace("−86,40" + NBS + "€", "••••").replace("−64,00" + NBS + "€", "••••").replace("−750,00" + NBS + "€", "••••")
    return phone(t, top, 262, body, m, dark, tab="house")


def transactions(t=S, m=10, dark=False, empty=False):
    ink = tink(m, dark)
    top = (f'<div class="row" style="padding:8px 20px 0"><span style="font:800 32px Gabarito">Transactions</span><span class="sp"></span>{btn_round("search", ink, dark)}</div>'
           f'<div class="row hs" style="gap:8px;padding:12px 16px 0">' + "".join(
               f'<span style="padding:8px 14px;border-radius:18px;font:600 14px {F(t)};white-space:nowrap;{"background:" + ink + ";color:" + tint(m, dark) if i == 0 else "background:rgba(255,255,255," + ("0.12" if dark else "0.55") + ")"}">{x}</span>'
               for i, x in enumerate(["Novembre", "À pointer · 2", "Dépenses", "Revenus", "Épargne"])) + '</div>')
    if empty:
        body = (f'<div style="padding:90px 36px 0;text-align:center"><div class="emoji" style="font-size:52px">🧾</div>'
                f'<div style="font:800 22px Gabarito;margin-top:12px">Aucune transaction en décembre</div>'
                f'<div style="font:500 15px/1.45 {F(t)};color:{t["ink2"]};margin-top:8px">Le mois commence le 5. Ajoutez la première dépense, ou laissez les récurrences arriver toutes seules.</div>'
                f'<div style="margin:22px auto 0;width:220px">{btn(t, "Ajouter une dépense")}</div></div>')
    else:
        body = ('<div style="padding:4px 16px 0">'
                + dayhead(t, "Aujourd’hui", "−86,40 €") + tx(t, "🛒", "Carrefour", "Courses", -86.40, False, dark, sep=False)
                + dayhead(t, "Mardi 24 nov.", "−48,50 €") + tx(t, "⛽️", "TotalEnergies", "Essence", -48.50, True, dark, sep=False)
                + dayhead(t, "Lundi 23 nov.", "+32,00 €") + tx(t, "🛍️", "Retour Zara", "Shopping", 32.00, True, dark, sep=False)
                + dayhead(t, "Dimanche 22 nov.", "−64,00 €") + tx(t, "🍻", "Le Vieux Port", "Sorties", -64.00, False, dark, sep=False)
                + dayhead(t, "Vendredi 20 nov.", "−250,00 €") + tx(t, "🏖️", "Épargne vacances", "Vacances", -100.00, True, dark)
                + tx(t, "🛟", "Fonds d’urgence", "Vacances", -150.00, True, dark, sep=False) + '</div>')
    return phone(t, top, 150, body, m if not empty else 11, dark, tab="list")


def budget(t=S, m=10, dark=False):
    ink = tink(m, dark)
    bars = ""
    for e, n, s_, p in CATS:
        over = s_ > p
        bars += (f'<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px">'
                 f'<div style="height:64px;width:100%;display:flex;align-items:flex-end;justify-content:center;gap:3px">'
                 f'<div class="grow" style="width:11px;height:{p/400*64:.0f}px;border-radius:4px;background:rgba(255,255,255,{0.14 if dark else 0.6})"></div>'
                 f'<div class="grow" style="width:11px;height:{s_/400*64:.0f}px;border-radius:4px;background:{t["neg"] if over else ink}"></div></div>'
                 f'<span class="emoji" style="font-size:14px">{e}</span></div>')
    top = (f'<div class="row" style="padding:8px 20px 0"><span style="font:800 32px Gabarito">Budget</span><span class="sp"></span>'
           f'<span style="font:600 15px {F(t)};opacity:.8">‹ novembre ›</span></div>'
           f'<div class="row" style="padding:12px 20px 0;gap:16px;align-items:flex-end"><div style="flex:1">{lab(t, "Dépensé sur le variable")}'
           f'<div class="num" style="font:800 34px Gabarito;letter-spacing:-1px">620,10{NBS}€<span style="font:600 15px {F(t)};opacity:.7"> / 770 €</span></div></div>'
           f'<div class="row" style="width:150px;gap:4px">{bars}</div></div>')
    body = (f'<div style="padding:6px 16px 0"><div class="row hs" style="gap:8px;padding:12px 0 2px">{pill(t, "Mois", True)}{pill(t, "Prévisionnel")}{pill(t, "Annuel")}</div>'
            f'<div class="row" style="padding:14px 4px 2px"><span style="font:800 20px Gabarito">Dépenses variables</span><span class="sp"></span>'
            f'<span class="num" style="font:700 15px {F(t)}">reste 150,03 €</span></div>'
            + "".join(catbar(t, *c, dark=dark, sep=i < 3) for i, c in enumerate(CATS))
            + f'<div class="row" style="padding:18px 4px 2px"><span style="font:800 20px Gabarito">Factures</span><span class="sp"></span>'
              f'<span class="num" style="font:700 15px {F(t)}">4 sur 5 payées</span></div>'
            + tx(t, "🏠", "Loyer", "Loyer", -750, True, dark) + '</div>')
    return phone(t, top, 172, body, m, dark, tab="chart")


def saisie(t=S, m=10, dark=False):
    ink = tink(m, dark)
    top = (f'<div style="width:38px;height:5px;border-radius:3px;background:{ink};opacity:.25;margin:10px auto 0"></div>'
           f'<div class="row" style="padding:8px 16px 0"><div style="padding:9px 15px;border-radius:20px;background:rgba(255,255,255,{0.12 if dark else 0.55});font:600 16px {F(t)}">Annuler</div>'
           f'<span class="sp"></span><span style="font:800 18px Gabarito;white-space:nowrap">Nouvelle dépense</span><span class="sp"></span><div style="width:84px"></div></div>'
           f'<div style="text-align:center;padding:14px 0 0"><div class="num caret" style="font:800 60px Gabarito;letter-spacing:-2px">86,40<span style="opacity:.45">{NBS}€</span></div>'
           f'<div class="row" style="justify-content:center;gap:8px;margin-top:6px">' + "".join(
               f'<span style="padding:7px 12px;border-radius:14px;background:rgba(255,255,255,{0.12 if dark else 0.55});font:600 14px {F(t)}">{x}</span>' for x in ["Aujourd’hui ▾", "Compte courant ▾", "🎙"]) + '</div></div>')
    seg = (f'<div style="margin:16px 16px 0;display:flex;padding:3px;border-radius:14px;background:{t["surface2"]}">' + "".join(
        f'<div style="flex:1;padding:8px 0;text-align:center;border-radius:11px;font:700 14px {F(t)};{"background:" + t["bg"] + ";box-shadow:0 1px 3px rgba(0,0,0,.12)" if i == 1 else "color:" + t["ink2"]}">{x}</div>'
        for i, x in enumerate(["Revenu", "Dépense", "Épargne", "Plus…"])) + '</div>')
    cats = "".join(f'<div class="emoji" style="min-width:64px;height:66px;border-radius:16px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-size:22px;'
                   f'background:{t["action"] if i == 0 else pastel(n, dark)}">{e}<span style="font:700 11px {F(t)};color:{t["onAction"] if i == 0 else t["ink"]}">{n}</span></div>'
                   for i, (e, n) in enumerate([("🛒", "Courses"), ("⛽️", "Essence"), ("🍻", "Sorties"), ("🛍️", "Shopping"), ("🎁", "Cadeaux")]))
    keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "⌫"]
    kb = "".join(f'<div style="height:46px;border-radius:14px;background:{t["surface2"]};display:flex;align-items:center;justify-content:center;font:600 24px {F(t)}">'
                 f'{k if k != "⌫" else ico("delete", 24, t["ink"], 1.8)}</div>' for k in keys)
    ops = "".join(f'<div style="flex:1;height:30px;display:flex;align-items:center;justify-content:center;font:700 18px {F(t)};color:{t["ink2"]}">{o}</div>' for o in ["+", "−", "×", "÷", "="])
    body = (seg + f'<div class="row hs" style="gap:8px;padding:12px 16px 0">{cats}</div>'
            f'<div style="margin:10px 16px 0;padding:11px 14px;border-radius:14px;border:1px solid {t["sep"]};color:{t["ink2"]};font:500 16px {F(t)}">Carrefour · ajouter une note</div>'
            f'<div style="position:absolute;left:10px;right:10px;bottom:28px"><div class="row" style="gap:4px">{ops}</div>'
            f'<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:4px">{kb}</div>'
            f'<div style="margin-top:8px">{btn(t, "Enregistrer")}</div></div>')
    return phone(t, top, 222, body, m, dark, status=False)


def plus(t=S, m=10, dark=False):
    ink = tink(m, dark)
    top = (f'<div style="width:38px;height:5px;border-radius:3px;background:{ink};opacity:.25;margin:10px auto 0"></div>'
           f'<div class="row" style="padding:14px 20px 0;gap:12px"><div class="avatar" style="width:58px;height:58px;font-size:20px">CA</div>'
           f'<div style="flex:1"><div style="font:800 22px Gabarito">Camille</div><div style="font:500 13px {F(t)};opacity:.75">Espace Foyer · partagé avec Lola</div></div>{btn_round("close", ink, dark)}</div>')
    tiles = [("wallet", "Comptes"), ("chart", "Prévisionnel"), ("cal", "Calendrier"), ("doc", "Mémo"), ("credit", "Crédits & dettes"), ("repeat", "Récurrences"),
             ("spark", "Statistiques"), ("target", "Santé financière"), ("flag", "Défis"), ("bolt", "Et si…"), ("repeat", "Abonnements"), ("share", "Exporter")]
    cells = "".join(f'<div style="height:92px;padding:14px;border-radius:{t["r"]}px;background:{t["surface2"]};display:flex;flex-direction:column;justify-content:space-between">'
                    f'{ico(i, 24, t["ink"], 1.9)}<span style="font:700 14px {F(t)};line-height:1.15">{n}</span></div>' for i, n in tiles)
    body = (f'<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:20px 16px 0">{cells}</div>'
            + h2(t, "Réglages", pad="22px 20px 4px") + '<div style="padding:0 16px">'
            + kv(t, "Apparence", "Saison · auto", chev=True) + kv(t, "Notifications", "3 actives", chev=True) + kv(t, "Cycle budgétaire", "du 5 au 4", chev=True)
            + kv(t, "Catégories", "14", chev=True) + kv(t, "Partage de l’espace", "Lola", chev=True, sep=False) + '</div>')
    return phone(t, top, 104, body, m, dark, status=False)


def bilan_story(t=S, m=10):
    """Bilan animé : 5 pages, avance seule (5 s) ou au toucher ; chiffres qui comptent, crans qui se remplissent."""
    ink = tink(m, False)
    pages = []
    pages.append(f'''<div class="pg on"><div class="kick a1">Novembre 2026</div><div class="h a2">Un mois dans le vert.</div>
      <div class="p a3">Vous terminez avec 152 € de mieux que prévu.</div>
      <div class="hero a4"><span class="count" data-to="662.51" data-sign="+">+0</span><span class="cents">,51 €</span></div>
      <div class="p a5" style="font-size:15px">résultat réel du mois</div></div>''')
    goals = [("🛟", "Fonds d’urgence", 3200, 5000, "+150 €"), ("🏖️", "Vacances", 1850, 2500, "+100 €"), ("🎄", "Noël", 600, 800, "+0 €")]
    g = "".join(f'''<div class="goal a{3+i}"><div class="row"><span class="emoji" style="font-size:22px">{e}</span><b>{n}</b><span class="sp"></span><b class="num">{d}</b></div>
       <div class="ticks" data-n="{round(v / gg * 20)}">{"".join("<i></i>" for _ in range(20))}</div>
       <div class="row small"><span>{int(v / gg * 100)}&nbsp;%</span><span class="sp"></span><span class="num">{eur(v, cents=False)} / {eur(gg, cents=False)}</span></div></div>''' for i, (e, n, v, gg, d) in enumerate(goals))
    pages.append(f'<div class="pg"><div class="kick a1">Épargne</div><div class="h a2">250 € mis de côté.</div><div class="p a3">10&nbsp;% de vos revenus. Le mois dernier : 8&nbsp;%.</div><div style="margin-top:22px">{g}</div></div>')
    # arc découpé animé
    segs = ""
    r, cx, cy, sw_ = 92, 120, 120, 18
    start, span = 150, 240
    tot = sum(p for *_, p in CATS)
    a0 = start
    for (e, n, s_, p), col in zip(CATS, ["#5C8A4E", "#D08A4E", "#B42318", "#A86BA0"]):
        seg = span * p / tot

        def pa(x0, x1):
            p0 = (cx + r * math.cos(math.radians(x0)), cy + r * math.sin(math.radians(x0)))
            p1 = (cx + r * math.cos(math.radians(x1)), cy + r * math.sin(math.radians(x1)))
            return f"M{p0[0]:.1f},{p0[1]:.1f} A{r},{r} 0 {1 if x1 - x0 > 180 else 0} 1 {p1[0]:.1f},{p1[1]:.1f}"
        L = math.radians(seg - 3) * r * min(1, s_ / p)
        segs += f'<path d="{pa(a0 + 1.5, a0 + seg - 1.5)}" stroke="{col}" stroke-opacity=".22" stroke-width="{sw_}" fill="none"/>'
        segs += f'<path class="draw" style="--len:{L:.0f}" d="{pa(a0 + 1.5, a0 + 1.5 + (seg - 3) * min(1, s_ / p))}" stroke="{col}" stroke-width="{sw_}" fill="none" stroke-linecap="butt"/>'
        a0 += seg
    legend = "".join(f'<div class="row small a{4+i}" style="padding:6px 0"><span class="emoji">{e}</span><span>{n}</span><span class="sp"></span><b class="num">{eur(s_, cents=False)}</b></div>' for i, (e, n, s_, p) in enumerate(CATS))
    pages.append(f'<div class="pg"><div class="kick a1">Dépenses du quotidien</div><div class="h a2">620 € sur 770 €.</div>'
                 f'<div style="position:relative;width:240px;height:240px;margin:16px auto 0" class="a3"><svg width="240" height="240">{segs}</svg>'
                 f'<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center"><span class="count num" data-to="620" style="font:900 44px Gabarito">0</span><span class="small">euros</span></div></div>'
                 f'<div style="margin-top:4px">{legend}</div></div>')
    facts = [("📅", "9", "jours sans dépense"), ("🍻", "−14 €", "seul dépassement : Sorties"), ("🧾", "17", "transactions"), ("✅", "15", "déjà pointées")]
    f_ = "".join(f'<div class="fact a{3+i}"><div class="emoji" style="font-size:26px">{e}</div><div style="font:900 30px Gabarito">{v}</div><div class="small">{lb}</div></div>' for i, (e, v, lb) in enumerate(facts))
    pages.append(f'<div class="pg"><div class="kick a1">En bref</div><div class="h a2">Le mois en quatre faits.</div><div class="facts">{f_}</div></div>')
    pages.append(f'<div class="pg"><div class="kick a1">Décembre arrive</div><div class="h a2">Votre budget de décembre est prêt.</div>'
                 f'<div class="p a3">Mêmes enveloppes, Noël en plus. Le solde de départ prévu est de 1 044,50 €.</div>'
                 f'<div class="nextm a4"><div style="font:900 40px Gabarito">Décembre</div><div class="small">du 5 déc. au 4 janv.</div></div></div>')
    bars = "".join('<div class="pb"><div></div></div>' for _ in pages)
    return (f'''<div class="screen story" id="story" style="background:{MOIS[m][1]};color:{ink};font-family:{F(t)}">{sb(ink)}
      <div class="pbs">{bars}</div>
      <div class="pages">{"".join(pages)}</div>
      <div class="row" style="position:absolute;left:20px;right:20px;bottom:32px;gap:10px">
        <div style="flex:1;height:54px;border-radius:18px;border:1.5px solid {ink};display:flex;align-items:center;justify-content:center;font:700 16px {F(t)};opacity:.85">Masquer les montants</div>
        <div style="height:54px;padding:0 24px;border-radius:18px;background:{ink};color:{MOIS[m][1]};display:flex;align-items:center;font:700 16px {F(t)}">Partager</div></div>
      <div class="tapzone" title="Toucher pour avancer"></div></div>''')


def stats(t=N, m=10, dark=True):
    top = (f'<div class="row" style="padding:8px 20px 0"><span style="font:800 32px Gabarito">Statistiques</span><span class="sp"></span>'
           f'<span style="font:600 15px {F(t)};opacity:.8">‹ novembre ›</span></div>')
    seg = "".join(f'<div style="padding:7px 14px;border-radius:16px;font:600 14px {F(t)};{"background:" + t["surface2"] if i == 1 else "color:" + t["ink2"]}">{x}</div>' for i, x in enumerate(["7 j", "Mois", "3 mois", "1 an"]))
    kpis = "".join(f'<div style="flex:1;padding:12px;border-radius:{t["r"]}px;background:{t["surface"]}"><div style="font:500 12px {F(t)};color:{t["ink2"]}">{a}</div>'
                   f'<div class="num" style="font:800 19px Gabarito;color:{c}">{b}</div><div style="font:600 11px {F(t)};color:{d}">{e}</div></div>'
                   for a, b, c, d, e in [("Revenus", "2 482 €", t["ink"], t["ink2"], "= oct."), ("Dépenses", "1 819 €", t["ink"], t["pos"], "−6 % vs oct."), ("Épargne", "10 %", t["action"], t["pos"], "+2 pts")])
    months = [("juin", 2350, 2210), ("juil.", 2400, 2580), ("août", 2380, 2290), ("sept.", 2450, 2050), ("oct.", 2482, 1935), ("nov.", 2482, 1819)]
    mb = "".join(f'<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px"><div style="height:90px;display:flex;align-items:flex-end;gap:3px">'
                 f'<div class="grow" style="width:10px;height:{a/2600*90:.0f}px;border-radius:3px;background:{t["surface2"]}"></div>'
                 f'<div class="grow" style="width:10px;height:{b/2600*90:.0f}px;border-radius:3px;background:{t["neg"] if b > a else t["action"]}"></div></div>'
                 f'<span style="font:600 11px {F(t)};color:{t["ink2"]}">{n}</span></div>' for n, a, b in months)
    top3 = "".join(tx(t, e, l, c, a, True, True, sep=i < 2) for i, (e, l, c, a) in enumerate([("🏠", "Loyer", "Loyer", -750), ("🛒", "Marché", "Courses", -116.20), ("🛒", "Lidl", "Courses", -110)]))
    cats = "".join(f'<div class="row" style="padding:7px 0;gap:10px"><span class="emoji">{e}</span><span style="width:76px;font:500 14px {F(t)}">{n}</span>'
                   f'<div style="flex:1;height:8px;border-radius:4px;background:{t["surface2"]}"><div class="grow-w" style="height:8px;border-radius:4px;width:{s_/320*100:.0f}%;background:{t["neg"] if s_ > p else t["action"]}"></div></div>'
                   f'<span class="num" style="width:56px;text-align:right;font:700 14px {F(t)}">{int(s_)} €</span></div>' for e, n, s_, p in sorted(CATS, key=lambda c: -c[2]))
    body = (f'<div class="row" style="justify-content:center;gap:4px;padding:16px 0 0">{seg}</div>'
            f'<div style="padding:12px 20px 0">{lab(t, "Solde réel · compte courant", op=.7)}<div class="num" style="font:800 40px Gabarito;letter-spacing:-1px">1{NB}284,50{NBS}€</div></div>'
            f'<div style="padding:8px 10px 0">{gen2.courbe(370, 120, t["action"], "#4A4D57", t["action"], fill="rgba(255,181,71,.10)")}</div>'
            f'<div class="row" style="padding:14px 16px 0;gap:8px">{kpis}</div>'
            + h2(t, "Revenus et dépenses", "6 mois") + f'<div class="row" style="padding:0 16px">{mb}</div>'
            + h2(t, "Où va l’argent", "variable") + f'<div style="padding:0 20px">{cats}</div>'
            + h2(t, "Plus grosses dépenses") + f'<div style="padding:0 16px 120px">{top3}</div>')
    return phone(t, top, 64, body, m, dark, tab="chart")


# ================================================================ écrans ajoutés
def epargnes(t=S, m=10, dark=False):
    top = (f'<div class="row" style="padding:8px 20px 0"><span style="font:800 32px Gabarito">Épargnes</span><span class="sp"></span>{btn_round("plus", tink(m, dark), dark)}</div>'
           f'<div style="padding:12px 20px 0">{lab(t, "Total épargné")}{big("6" + NB + "450,00" + NBS + "€", 36)}'
           f'<div style="font:600 14px {F(t)};opacity:.85;margin-top:2px">+250 € ce mois · taux d’épargne 10&nbsp;%</div></div>')
    goals = [("🛟", "Fonds d’urgence", 3200, 5000, "objectif sans date"), ("🏖️", "Vacances", 1850, 2500, "pour le 5 juil. 2027 · 82 €/mois"),
             ("🎄", "Noël", 600, 800, "pour le 5 déc. · il manque 200 €")]
    cards = ""
    for e, n, v, g, sub in goals:
        pct = v / g
        a = arc(pct, 64, 7, t["ink"], t["sep"])
        cards += (f'<div class="row" style="padding:14px 4px;border-bottom:1px solid {t["sep"]};gap:14px">'
                  f'<div style="position:relative;width:64px;height:64px">{a}<div class="emoji" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:24px">{e}</div></div>'
                  f'<div style="flex:1"><div style="font:700 16px {F(t)}">{n}</div><div class="cap2" style="color:{t["ink2"]}">{sub}</div></div>'
                  f'<div style="text-align:right"><div class="num" style="font:800 19px Gabarito">{eur(v, cents=False)}</div><div class="cap2" style="color:{t["ink2"]}">{int(pct*100)}&nbsp;% de {eur(g, cents=False)}</div></div></div>')
    body = (h2(t, "Objectifs", "3", "22px 20px 4px") + f'<div style="padding:0 16px">{cards}</div>'
            + f'<div style="margin:16px 16px 0;padding:16px;border-radius:{t["r"]}px;background:{t["surface2"]}" class="row">'
              f'<div style="flex:1"><div style="font:700 16px {F(t)}">Non affecté</div><div class="cap2" style="color:{t["ink2"]}">sur Livret A, à répartir</div></div>'
              f'<div class="num" style="font:800 20px Gabarito">800{NBS}€</div></div>'
            + h2(t, "Comptes d’épargne") + '<div style="padding:0 16px">' + kv(t, "Livret A", "4 350,00 €") + kv(t, "LEP", "2 100,00 €", sep=False) + '</div>')
    return phone(t, top, 176, body, m, dark, tab="target")


def comptes(t=S, m=10, dark=False):
    top = title_bar(t, "Comptes", m, dark, right="plus") + (f'<div style="padding:16px 20px 0">{lab(t, "Trésorerie totale (réel)")}{big("7" + NB + "734,50" + NBS + "€", 38)}'
                                                           f'<div style="font:600 14px {F(t)};opacity:.85">à venir 7 584,10 € · 150,40 € en attente</div></div>')
    def acc(e, n, kind, v, sub, bank=None):
        return (f'<div class="row" style="padding:14px 4px;border-bottom:1px solid {t["sep"]}"><div class="emoji" style="width:44px;height:44px;border-radius:14px;background:{t["surface2"]};display:flex;align-items:center;justify-content:center;font-size:22px">{e}</div>'
                f'<div style="flex:1"><div style="font:700 16px {F(t)}">{n}</div><div class="cap2" style="color:{t["ink2"]}">{kind}{" · " + bank if bank else ""}</div></div>'
                f'<div style="text-align:right"><div class="num" style="font:800 18px Gabarito">{v}</div><div class="cap2" style="color:{t["ink2"]}">{sub}</div></div></div>')
    body = (f'<div style="padding:10px 16px 0">'
            + acc("🏦", "Compte courant", "Principal", "1 284,50 €", "à venir 1 134,10 €", "relié · il y a 2 h")
            + acc("🐖", "Livret A", "Épargne", "4 350,00 €", "+250 € ce mois") + acc("🌱", "LEP", "Épargne", "2 100,00 €", "taux 3,5 %") + '</div>'
            + h2(t, "Évolution du courant", "12 mois") + f'<div style="padding:0 12px">{gen2.courbe(366, 90, t["ink"], "#C9C1BA", t["ink"])}</div>'
            + f'<div style="margin:18px 16px 0">{btn(t, "Rapprocher avec la banque", "secondary")}</div>')
    return phone(t, top, 160, body, m, dark)


def previsionnel(t=S, m=11, dark=False):
    top = title_bar(t, "Prévisionnel", m, dark, right="cal") + (
        f'<div class="row hs" style="gap:8px;padding:12px 16px 0">' + "".join(
            f'<span style="padding:8px 14px;border-radius:18px;font:600 14px {F(t)};white-space:nowrap;{"background:" + tink(m, dark) + ";color:" + tint(m, dark) if x.startswith("déc") else "background:rgba(255,255,255,.55)"}">{x}</span>'
            for x in ["nov. 2026", "déc. 2026", "janv. 2027", "févr. 2027", "mars 2027"]) + '</div>'
        f'<div style="padding:14px 20px 0"><div class="row">{lab(t, "Solde de début")}<span class="sp"></span><span style="padding:3px 9px;border-radius:9px;background:rgba(255,255,255,.6);font:700 12px {F(t)}">forcé</span></div>'
        f'{big("1" + NB + "044,50" + NBS + "€", 34)}</div>')
    rows = [("💼", "Salaire", "+2 450,00 €"), ("🏠", "Loyer", "−750,00 €"), ("⚡️", "Électricité", "−85,00 €"), ("🚗", "Crédit auto", "−215,00 €"),
            ("🛒", "Courses", "−400,00 €"), ("⛽️", "Essence", "−120,00 €"), ("🎁", "Cadeaux", "−130,00 €"), ("🛟", "Fonds d’urgence", "−150,00 €")]
    body = (f'<div class="row" style="padding:18px 20px 0;gap:12px">'
            f'<div style="flex:1;padding:14px;border-radius:{t["r"]}px;background:{t["surface2"]}"><div class="cap2" style="color:{t["ink2"]}">Disponible prévu</div><div class="num" style="font:800 22px Gabarito">1 124,51 €</div></div>'
            f'<div style="flex:1;padding:14px;border-radius:{t["r"]}px;background:{t["posBg"]}"><div class="cap2" style="color:{t["pos"]}">Reste à répartir</div><div class="num" style="font:800 22px Gabarito;color:{t["pos"]}">80,01 €</div></div></div>'
            + h2(t, "Prévu en décembre", "Grille 2026") + '<div style="padding:0 16px">'
            + "".join(f'<div class="row" style="padding:11px 4px;border-bottom:1px solid {t["sep"]}"><span class="emoji" style="font-size:18px">{e}</span><span style="flex:1;font:500 16px {F(t)}">{n}</span>'
                      f'<span class="num" style="font:600 16px {F(t)};color:{t["pos"] if v.startswith("+") else t["ink"]}">{v}</span></div>' for e, n, v in rows) + '</div>')
    return phone(t, top, 222, body, m, dark)


def calendrier(t=S, m=10, dark=False):
    top = title_bar(t, "Calendrier", m, dark) + (f'<div class="row" style="padding:14px 20px 0;gap:22px">'
                                                f'<div>{lab(t, "Point bas prévu")}<div class="num" style="font:800 24px Gabarito">1 054,10 €</div><div style="font:600 13px {F(t)};opacity:.75">le 28 nov.</div></div>'
                                                f'<div>{lab(t, "Fin du mois")}<div class="num" style="font:800 24px Gabarito">1 054,10 €</div><div style="font:600 13px {F(t)};opacity:.75">le 4 déc.</div></div></div>')
    days = [(5, 3172, "in"), (6, 2422, "out"), (7, 2312, "out"), (8, 2229, "out"), (9, 2179, "out"), (10, 1934, "out"), (11, 1934, ""), (12, 1844, "out"), (13, 1767, "out"), (14, 1667, "out"),
            (15, 1551, "out"), (16, 1551, ""), (17, 1551, ""), (18, 1551, ""), (19, 1551, ""), (20, 1301, "sav"), (21, 1301, ""), (22, 1237, "out"), (23, 1269, "in"), (24, 1221, "out"),
            (25, 1134, "out"), (26, 1134, ""), (27, 1134, ""), (28, 1054, "out"), (29, 1054, ""), (30, 1054, ""), (1, 1054, ""), (2, 1054, ""), (3, 1054, ""), (4, 1054, "")]
    dot = {"in": t["pos"], "out": t["ink2"], "sav": "#8B7FD6", "": "transparent"}
    cells = "".join('<div></div>' for _ in range(3))
    for d, v, k in days:
        today = d == 25
        cells += (f'<div style="height:54px;border-radius:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;'
                  f'{"background:" + t["action"] + ";color:" + t["onAction"] if today else ""}"><span style="font:700 15px {F(t)}">{d}</span>'
                  f'<span style="width:5px;height:5px;border-radius:3px;background:{dot[k] if not today else t["onAction"]};opacity:{1 if k else 0}"></span>'
                  f'<span class="num" style="font:500 9.5px {F(t)};opacity:.7">{v:,}</span></div>'.replace(",", NB))
    body = (f'<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:2px;padding:16px 12px 0;text-align:center;font:600 12px {F(t)};color:{t["ink2"]}">'
            + "".join(f"<div>{x}</div>" for x in "LMMJVSD") + cells + '</div>'
            + h2(t, "Aujourd’hui", "ce soir 1 134,10 €") + f'<div style="padding:0 16px">{tx(t, "🛒", "Carrefour", "Courses", -86.40, False, dark, sep=False)}</div>')
    return phone(t, top, 160, body, m, dark)


def memo(t=S, m=10, dark=False):
    top = title_bar(t, "Mémo", m, dark, right="plus") + (
        f'<div class="row" style="gap:8px;padding:14px 16px 0">' + "".join(
            f'<span style="padding:8px 16px;border-radius:18px;font:700 15px {F(t)};{"background:" + tink(m, dark) + ";color:" + tint(m, dark) if y == "2026" else "background:rgba(255,255,255,.55)"}">{y}</span>' for y in ["2026", "2027", "2028"]) + '</div>'
        f'<div style="padding:14px 20px 0">{lab(t, "Prévu dans le mémo en 2026")}{big("390,00" + NBS + "€", 32)}</div>')
    def item(e, l, a, done=False):
        return (f'<div class="row" style="padding:12px 4px;border-bottom:1px solid {t["sep"]}"><span class="emoji" style="font-size:20px">{e}</span>'
                f'<span style="flex:1;font:500 16px {F(t)};{"text-decoration:line-through;color:" + t["ink2"] if done else ""}">{l}</span>'
                f'<span class="num" style="font:600 16px {F(t)}">{a}</span>'
                f'{"<span style=font-size:16px>✅</span>" if done else ""}</div>')
    body = ('<div style="padding:8px 16px 0">'
            + dayhead(t, "Décembre", "210,00 €") + item("🎁", "Cadeaux de Noël · lié au prévisionnel", "130,00 €") + item("🥂", "Réveillon", "80,00 €")
            + dayhead(t, "Novembre", "180,00 €") + item("🚗", "Pneus hiver", "180,00 €", True) + '</div>'
            f'<div style="margin:22px 16px 0">{btn(t, "Reconduire sur 2027", "secondary")}</div>'
            f'<div style="text-align:center;font:500 13px {F(t)};color:{t["ink2"]};margin-top:8px">Toutes les lignes ou une sélection · jamais de doublon</div>')
    return phone(t, top, 196, body, m, dark)


def credits(t=S, m=10, dark=False):
    ink = tink(m, dark)
    g = arc(0.38, 132, 12, ink, "rgba(255,255,255,.5)")
    top = title_bar(t, "Crédits & dettes", m, dark, right="plus") + (
        f'<div class="row" style="padding:12px 20px 0;gap:16px"><div style="position:relative;width:132px;height:132px">{g}'
        f'<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center"><b style="font:900 28px Gabarito">38&nbsp;%</b><span style="font:600 12px {F(t)};opacity:.75">remboursé</span></div></div>'
        f'<div>{lab(t, "Reste dû")}{big("7" + NB + "955" + NBS + "€", 34)}<div style="font:600 14px {F(t)};opacity:.85">37 échéances de 215 €</div>'
        f'<div style="font:600 14px {F(t)};opacity:.85">fin en déc. 2029</div></div></div>')
    body = ('<div style="padding:14px 16px 0">' + tx(t, "🚗", "Crédit auto", "Crédit auto", -215, True, dark).replace("Crédit auto</div><div", "Crédit auto</div><div")
            + '</div>' + h2(t, "Taux d’endettement") +
            f'<div style="padding:0 20px"><div class="row"><span class="num" style="font:800 30px Gabarito">8,8&nbsp;%</span><span class="sp"></span><span class="cap2" style="color:{t["ink2"]}">seuil 35&nbsp;%</span></div>'
            f'<div style="position:relative;height:10px;border-radius:5px;background:{t["sep"]};margin-top:8px"><div style="width:{8.8/50*100:.0f}%;height:10px;border-radius:5px;background:{t["ink"]}"></div>'
            f'<div style="position:absolute;left:70%;top:-3px;width:2px;height:16px;background:{t["neg"]}"></div></div></div>'
            + h2(t, "Tableau d’amortissement", "Tout voir") + '<div style="padding:0 16px">'
            + kv(t, "Décembre 2026", "215,00 €", "capital 196,40 € · intérêts 18,60 €") + kv(t, "Janvier 2027", "215,00 €", "capital 196,90 € · intérêts 18,10 €", sep=False) + '</div>')
    return phone(t, top, 196, body, m, dark)


def abonnements(t=S, m=10, dark=False):
    top = title_bar(t, "Abonnements", m, dark) + (f'<div style="padding:16px 20px 0">{lab(t, "Coût sur un an")}{big("735,54" + NBS + "€", 38)}'
                                                  f'<div style="font:600 14px {F(t)};opacity:.85">61,30 € par mois · 4 abonnements</div></div>')
    subs = [("🏋️", "Basic-Fit", "le 8 déc.", "29,99 €/mois", None), ("🎬", "Netflix", "le 12 déc.", "13,49 €/mois", None),
            ("🎧", "Spotify", "le 3 déc.", "11,99 €/mois", "+1,00 €"), ("📦", "Amazon Prime", "le 14 mars", "69,90 €/an", None)]
    rows = ""
    for e, n, d, a, hike in subs:
        rows += (f'<div class="row" style="padding:12px 4px;border-bottom:1px solid {t["sep"]}"><div class="emoji" style="width:42px;height:42px;border-radius:14px;background:{t["surface2"]};display:flex;align-items:center;justify-content:center;font-size:20px">{e}</div>'
                 f'<div style="flex:1"><div style="font:700 16px {F(t)}">{n}</div><div class="cap2" style="color:{t["ink2"]}">prochain {d}</div></div>'
                 f'<div style="text-align:right"><div class="num" style="font:700 16px {F(t)}">{a}</div>'
                 + (f'<span style="padding:2px 8px;border-radius:8px;background:{t["negBg"]};color:{t["neg"]};font-size:12px;font-weight:700">hausse {hike}</span>' if hike else "")
                 + '</div></div>')
    body = (h2(t, "Détectés dans vos dépenses", "4", "22px 20px 4px") + f'<div style="padding:0 16px">{rows}</div>'
            + f'<div style="margin:16px 16px 0;padding:14px;border-radius:{t["r"]}px;background:{t["surface2"]};font:500 14px/1.45 {F(t)};color:{t["ink2"]}">'
              f'Touchez un abonnement pour en faire une récurrence, ou glissez pour dire « ce n’est pas un abonnement ».</div>')
    return phone(t, top, 160, body, m, dark)


def recurrences(t=S, m=10, dark=False):
    top = title_bar(t, "Récurrences", m, dark, right="plus") + (f'<div style="padding:16px 20px 0">{lab(t, "Chaque mois, automatiquement")}'
                                                                 f'<div class="row" style="gap:22px;margin-top:4px"><div>{big("+2 450 €", 28, None)}</div><div>{big("−1 330 €", 28)}</div></div></div>')
    rules = [("💼", "Salaire", "le 5 · Revenu", "+2 450,00 €"), ("🏠", "Loyer", "le 6 · Facture", "−750,00 €"), ("⚡️", "EDF", "le 8 · montant variable", "≈ −85,00 €"),
             ("🌐", "Free", "le 10 · Facture", "−29,99 €"), ("🚗", "Crédit auto", "le 10 · Facture", "−215,00 €"), ("🛡️", "MAIF", "le 12 · Facture", "−90,00 €"),
             ("🏖️", "Épargne vacances", "le 20 · vers Livret A", "−100,00 €")]
    body = ('<div style="padding:10px 16px 0">' + "".join(
        f'<div class="row" style="padding:12px 4px;border-bottom:1px solid {t["sep"]}"><span class="emoji" style="font-size:20px;width:30px">{e}</span>'
        f'<div style="flex:1"><div style="font:700 16px {F(t)}">{n}</div><div class="cap2" style="color:{t["ink2"]}">{s}</div></div>'
        f'<span class="num" style="font:600 16px {F(t)};color:{t["pos"] if v.startswith("+") else t["ink"]}">{v}</span></div>' for e, n, s, v in rules) + '</div>')
    return phone(t, top, 150, body, m, dark)


def sante(t=S, m=10, dark=False):
    ink = tink(m, dark)
    g = arc(0.78, 170, 14, ink, "rgba(255,255,255,.5)")
    top = title_bar(t, "Santé financière", m, dark) + (
        f'<div style="position:relative;width:170px;height:170px;margin:10px auto 0">{g}<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center">'
        f'<b style="font:900 48px Gabarito;line-height:1">78</b><span style="font:600 13px {F(t)};opacity:.75">sur 100 · bonne</span></div></div>')
    crit = [("✅", "Fonds d’urgence", "2,5 mois de dépenses", t["pos"]), ("✅", "Endettement", "8,8 % (seuil 35 %)", t["pos"]), ("🟠", "Taux d’épargne", "10 % (visez 15 %)", t["warn"]),
            ("✅", "Dépassements", "1 catégorie ce mois", t["pos"]), ("🟠", "Pointage", "2 opérations en attente", t["warn"])]
    body = ('<div style="padding:12px 16px 0">' + "".join(
        f'<div class="row" style="padding:13px 4px;border-bottom:1px solid {t["sep"]}"><span style="font-size:16px">{e}</span><span style="flex:1;font:600 16px {F(t)}">{n}</span>'
        f'<span style="font:600 14px {F(t)};color:{c}">{v}</span></div>' for e, n, v, c in crit) + '</div>'
        f'<div style="margin:16px 16px 0;padding:14px;border-radius:{t["r"]}px;background:{t["surface2"]};font:500 15px/1.45 {F(t)}">'
        f'<b>Prochain pas :</b> passer l’épargne vacances de 100 à 150 € ferait monter le score à 83.</div>')
    return phone(t, top, 236, body, m, dark)


def etsi(t=S, m=10, dark=False):
    top = title_bar(t, "Et si…", m, dark, right="plus") + (
        f'<div style="padding:12px 20px 0">{lab(t, "Solde dans 12 mois, avec vos hypothèses")}{big("4" + NB + "980" + NBS + "€", 40)}'
        f'<div style="font:600 14px {F(t)};opacity:.85">au lieu de 6 180 € · selon vos habitudes</div></div>')
    hyp = [("🏋️", "Résilier Basic-Fit", "+29,99 €/mois", True), ("✈️", "Voyage au Japon en avril", "−2 400 € une fois", True), ("💼", "Augmentation en mars", "+150 €/mois", False)]
    body = (f'<div class="row" style="gap:8px;padding:18px 16px 0">{pill(t, "Selon mes habitudes", True)}{pill(t, "Selon le prévisionnel")}</div>'
            + h2(t, "Hypothèses") + '<div style="padding:0 16px">' + "".join(
                f'<div class="row" style="padding:12px 4px;border-bottom:1px solid {t["sep"]}"><span class="emoji" style="font-size:20px">{e}</span><div style="flex:1"><div style="font:600 16px {F(t)}">{n}</div>'
                f'<div class="cap2" style="color:{t["ink2"]}">{v}</div></div>'
                f'<div style="width:51px;height:31px;border-radius:16px;background:{t["ink"] if on else t["sep"]};position:relative"><div style="position:absolute;{"right" if on else "left"}:2px;top:2px;width:27px;height:27px;border-radius:14px;background:#fff"></div></div></div>'
                for e, n, v, on in hyp) + '</div>'
            + h2(t, "Mois par mois", "Comprendre le calcul") + f'<div style="padding:0 12px">{gen2.courbe(366, 90, t["ink"], "#C9C1BA", t["ink"])}</div>')
    return phone(t, top, 156, body, m, dark)


def defis(t=S, m=10, dark=False):
    top = title_bar(t, "Défis", m, dark) + (f'<div style="padding:16px 20px 0">{lab(t, "En cours")}{big("2 défis", 34)}<div style="font:600 14px {F(t)};opacity:.85">3 réussis depuis janvier</div></div>')
    def defi(e, n, sub, p, done=False):
        dots = "".join(f'<div style="flex:1;height:8px;border-radius:3px;background:{t["ink"]};opacity:{1 if i < p else .15}"></div>' for i in range(7))
        return (f'<div style="padding:16px;border-radius:{t["r"]}px;background:{t["surface2"]};margin-bottom:10px"><div class="row"><span class="emoji" style="font-size:26px">{e}</span>'
                f'<div style="flex:1"><div style="font:700 16px {F(t)}">{n}</div><div class="cap2" style="color:{t["ink2"]}">{sub}</div></div>{"<span>🏅</span>" if done else ""}</div>'
                f'<div class="row" style="gap:4px;margin-top:12px">{dots}</div></div>')
    body = ('<div style="padding:18px 16px 0">' + defi("🍽️", "Semaine sans resto", "jour 5 sur 7 · on tient", 5) + defi("☕️", "Café maison", "jour 2 sur 7", 2)
            + '</div>' + h2(t, "Réussis") + '<div style="padding:0 16px">' + defi("🛍️", "Zéro shopping en octobre", "réussi · 100 € économisés", 7, True) + '</div>'
            f'<div style="margin:6px 16px 0">{btn(t, "Lancer un défi", "secondary")}</div>')
    return phone(t, top, 156, body, m, dark)


def detail_tx(t=S, m=10, dark=False):
    top = title_bar(t, "", m, dark, right="ellipsis" if False else "doc") + (
        f'<div style="text-align:center;padding:6px 0 0"><div class="emoji" style="width:64px;height:64px;border-radius:20px;background:{pastel("Courses", dark)};display:inline-flex;align-items:center;justify-content:center;font-size:32px">🛒</div>'
        f'<div style="font:800 22px Gabarito;margin-top:8px">Carrefour</div>{big("−86,40" + NBS + "€", 44)}'
        f'<span style="display:inline-block;margin-top:6px;padding:4px 10px;border-radius:10px;background:#FFF0D6;color:#8A5300;font:700 13px {F(t)}">à pointer</span></div>')
    body = ('<div style="padding:16px 16px 0">' + kv(t, "Type", "Dépense", chev=True) + kv(t, "Catégorie", "🛒 Courses", chev=True) + kv(t, "Compte", "Compte courant", chev=True)
            + kv(t, "Date", "mercredi 25 nov.", chev=True) + kv(t, "Note", "courses de la semaine", chev=True, sep=False) + '</div>'
            f'<div style="padding:12px 20px 0;font:500 14px {F(t)};color:{t["ink2"]}">Reste en Courses après cette dépense : <b style="color:{t["ink"]}">87,40 €</b></div>'
            f'<div class="row" style="gap:10px;padding:18px 16px 0">{btn(t, "Pointer")}</div>'
            f'<div class="row" style="gap:10px;padding:10px 16px 0">{btn(t, "Répartir", "secondary")}{btn(t, "Dupliquer", "secondary")}</div>'
            f'<div style="text-align:center;font:600 16px {F(t)};color:{t["neg"]};margin-top:16px">Supprimer</div>')
    return phone(t, top, 222, body, m, dark)


def detail_cat(t=S, m=10, dark=False):
    ink = tink(m, dark)
    g = arc(312.6 / 400, 120, 11, ink, "rgba(255,255,255,.5)", marker=DAY, marker_color=ink)
    top = title_bar(t, "🛒 Courses", m, dark, right="doc") + (
        f'<div class="row" style="padding:10px 20px 0;gap:16px"><div style="position:relative;width:120px;height:120px">{g}'
        f'<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center"><b class="num" style="font:900 24px Gabarito">87,40 €</b><span style="font:600 12px {F(t)};opacity:.75">restant</span></div></div>'
        f'<div>{lab(t, "Dépensé")}{big("312,60 €", 28)}<div style="font:600 14px {F(t)};opacity:.85">sur 400 € prévus</div><div style="font:700 14px {F(t)};color:{t["warn"]};margin-top:4px">un peu vite (78&nbsp;% au jour 21)</div></div></div>')
    hist = [("juin", 372), ("juil.", 410), ("août", 388), ("sept.", 355), ("oct.", 398), ("nov.", 312.6)]
    hb = "".join(f'<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px"><div style="height:80px;display:flex;align-items:flex-end">'
                 f'<div class="grow" style="width:24px;height:{v/420*80:.0f}px;border-radius:6px;background:{t["neg"] if v > 400 else (t["ink"] if n == "nov." else t["sep"])}"></div></div>'
                 f'<span style="font:600 11px {F(t)};color:{t["ink2"]}">{n}</span></div>' for n, v in hist)
    body = (h2(t, "6 derniers mois", "moy. 373 €", "20px 20px 8px") + f'<div class="row" style="padding:0 16px">{hb}</div>'
            + h2(t, "Ce mois-ci", "3") + '<div style="padding:0 16px">' + tx(t, "🛒", "Carrefour", "Courses", -86.40, False, dark)
            + tx(t, "🛒", "Marché", "Courses", -116.20, True, dark) + tx(t, "🛒", "Lidl", "Courses", -110.00, True, dark, sep=False) + '</div>')
    return phone(t, top, 196, body, m, dark)


def onboarding(t=S, step=1, m=10):
    ink = tink(m, False)
    dots = "".join(f'<div style="width:{22 if i == step else 8}px;height:8px;border-radius:4px;background:{ink};opacity:{1 if i == step else .25}"></div>' for i in (1, 2, 3))
    if step == 1:
        top = (f'<div style="padding:60px 28px 0"><div style="font:900 64px/0.95 Gabarito;letter-spacing:-2px">Moni</div>'
               f'<div style="font:800 28px/1.15 Gabarito;margin-top:26px">Votre budget, mois par mois.</div>'
               f'<div style="font:500 17px/1.45 {F(t)};margin-top:14px;opacity:.8">Saisissez vos dépenses, pointez-les quand elles passent en banque, et sachez chaque jour combien il vous reste.</div></div>'
               f'<div class="row hs" style="gap:10px;padding:34px 20px 0">' + "".join(env(t, c) for c in [CATS[0], CATS[1], CATS[2]]) + '</div>')
        body = f'<div style="padding:26px 20px 0"><div class="row" style="gap:6px;justify-content:center">{dots}</div><div style="margin-top:22px">{btn(t, "Commencer")}</div><div style="text-align:center;margin-top:14px;font:600 15px {F(t)};color:{t["ink2"]}">J’ai déjà un Budget Planner · Importer</div></div>'
        return phone(t, top, 600, body, m)
    if step == 2:
        top = (f'<div style="padding:50px 28px 0"><div style="font:800 30px/1.15 Gabarito">Quand commence votre mois ?</div>'
               f'<div style="font:500 16px/1.45 {F(t)};margin-top:12px;opacity:.8">Le plus simple : le jour où tombe votre salaire.</div>'
               f'<div style="font:900 120px Gabarito;letter-spacing:-4px;margin-top:20px;line-height:1">5</div>'
               f'<div style="font:700 17px {F(t)}">du 5 au 4 du mois suivant</div></div>')
        days = "".join(f'<div style="height:40px;border-radius:12px;display:flex;align-items:center;justify-content:center;font:700 15px {F(t)};{"background:" + t["action"] + ";color:#fff" if d == 5 else "background:" + t["surface2"]}">{d}</div>' for d in range(1, 29))
        body = (f'<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px;padding:22px 16px 0">{days}</div>'
                f'<div style="padding:20px 20px 0"><div class="row" style="gap:6px;justify-content:center">{dots}</div><div style="margin-top:18px">{btn(t, "Continuer")}</div></div>')
        return phone(t, top, 380, body, m)
    top = (f'<div style="padding:50px 28px 0"><div style="font:800 30px/1.15 Gabarito">Vos comptes</div>'
           f'<div style="font:500 16px/1.45 {F(t)};margin-top:12px;opacity:.8">Indiquez le solde d’aujourd’hui. Vous pourrez relier votre banque plus tard.</div></div>')
    body = ('<div style="padding:22px 16px 0">'
            + f'<div style="padding:16px;border-radius:{t["r"]}px;border:1.5px solid {t["ink"]};margin-bottom:10px"><div class="row"><span class="emoji" style="font-size:22px">🏦</span><b style="font:700 16px {F(t)};flex:1">Compte courant</b><span class="num" style="font:800 22px Gabarito">1 284,50 €</span></div></div>'
            + f'<div style="padding:16px;border-radius:{t["r"]}px;background:{t["surface2"]};margin-bottom:10px"><div class="row"><span class="emoji" style="font-size:22px">🐖</span><b style="font:700 16px {F(t)};flex:1">Livret A</b><span class="num" style="font:800 22px Gabarito">4 350,00 €</span></div></div>'
            + f'<div style="padding:16px;border-radius:{t["r"]}px;border:1.5px dashed {t["sep"]};text-align:center;font:600 15px {F(t)};color:{t["ink2"]}">+ Ajouter un compte</div>'
            + f'<div style="padding:20px 4px 0"><div class="row" style="gap:6px;justify-content:center">{dots}</div><div style="margin-top:18px">{btn(t, "Terminer")}</div></div></div>')
    return phone(t, top, 230, body, m)


def paywall(t=S, m=10):
    top = (f'<div class="row" style="padding:6px 16px 0;justify-content:flex-end">{btn_round("close", tink(m, False), False)}</div>'
           f'<div style="padding:4px 28px 0"><div style="font:900 44px/1 Gabarito;letter-spacing:-1px">Moni Premium</div>'
           f'<div style="font:500 17px/1.45 {F(t)};margin-top:10px;opacity:.85">Un mois offert, puis l’abonnement de votre choix. Annulable à tout moment.</div></div>')
    feats = [("👥", "Partage avec votre conjoint"), ("☁️", "Synchronisation iCloud"), ("🏦", "Banque reliée"), ("📊", "Statistiques et Bilan du mois")]
    plan = lambda n, p, sub, on: (f'<div style="flex:1;padding:16px;border-radius:{t["r"]}px;{"border:2px solid " + t["ink"] if on else "background:" + t["surface2"]}">'
                                  f'<div style="font:700 15px {F(t)}">{n}</div><div class="num" style="font:800 24px Gabarito;margin-top:4px">{p}</div><div class="cap2" style="color:{t["ink2"]}">{sub}</div></div>')
    body = ('<div style="padding:20px 20px 0">' + "".join(f'<div class="row" style="padding:8px 0;gap:12px"><span class="emoji" style="font-size:22px">{e}</span><span style="font:600 16px {F(t)}">{f}</span></div>' for e, f in feats) + '</div>'
            f'<div class="row" style="gap:10px;padding:16px 16px 0">{plan("Annuel", "39,99 €", "soit 3,33 €/mois", True)}{plan("Mensuel", "5,99 €", "par mois", False)}</div>'
            f'<div style="padding:8px 16px 0">{plan("À vie", "99,99 €", "une seule fois", False)}</div>'
            f'<div style="padding:16px 16px 0">{btn(t, "Essayer un mois gratuitement")}</div>'
            f'<div style="text-align:center;font:500 12px {F(t)};color:{t["ink2"]};margin-top:10px">Restaurer · Conditions · Confidentialité</div>')
    return phone(t, top, 216, body, m)


def import_bp(t=S, m=10):
    top = title_bar(t, "Importer", m, False, left="close") + (
        f'<div style="padding:16px 28px 0"><div style="font:800 28px/1.15 Gabarito">Reprendre votre Budget Planner</div>'
        f'<div style="font:500 16px/1.45 {F(t)};margin-top:10px;opacity:.85">Exportez le Google Sheet en .xlsx, puis choisissez le fichier.</div></div>')
    steps = [("✅", "Fichier lu", "Budget Planner 2026.xlsx"), ("✅", "12 mois trouvés", "janv. → déc. 2026"), ("✅", "214 transactions", "dont 3 doublons ignorés"), ("⏳", "Soldes recalculés", "identiques au fichier")]
    body = ('<div style="padding:18px 16px 0">' + "".join(
        f'<div class="row" style="padding:13px 4px;border-bottom:1px solid {t["sep"]}"><span style="font-size:18px">{e}</span><div style="flex:1"><div style="font:700 16px {F(t)}">{a}</div><div class="cap2" style="color:{t["ink2"]}">{b}</div></div></div>'
        for e, a, b in steps) + '</div>'
        f'<div style="margin:16px 16px 0;padding:16px;border-radius:{t["r"]}px;background:{t["posBg"]};color:{t["pos"]};font:600 15px/1.4 {F(t)}">Solde du compte courant au 25 nov. : 1 284,50 €, comme dans votre fichier.</div>'
        f'<div style="padding:18px 16px 0">{btn(t, "Terminer l’import")}</div>')
    return phone(t, top, 210, body, m)


def reglages(t=S, m=10, dark=False):
    top = title_bar(t, "Apparence", m, dark)
    sw = "".join(f'<div style="display:flex;flex-direction:column;align-items:center;gap:4px"><div style="width:44px;height:44px;border-radius:14px;background:{x[1]};{"outline:2.5px solid " + t["ink"] + ";outline-offset:2px" if i == 10 else ""}"></div>'
                 f'<span style="font:600 10px {F(t)};color:{t["ink2"]}">{x[0][:4]}.</span></div>' for i, x in enumerate(MOIS))
    body = ('<div style="padding:16px 16px 0">' + f'<div style="display:flex;padding:3px;border-radius:14px;background:{t["surface2"]}">' + "".join(
        f'<div style="flex:1;padding:9px 0;text-align:center;border-radius:11px;font:700 14px {F(t)};{"background:" + t["bg"] + ";box-shadow:0 1px 3px rgba(0,0,0,.12)" if i == 0 else "color:" + t["ink2"]}">{x}</div>'
        for i, x in enumerate(["Automatique", "Clair", "Sombre"])) + '</div></div>'
        + h2(t, "Couleur du mois") + f'<div style="display:grid;grid-template-columns:repeat(6,1fr);gap:10px 6px;padding:0 16px">{sw}</div>'
        + f'<div style="padding:10px 20px 0;font:500 14px/1.4 {F(t)};color:{t["ink2"]}">La couleur change toute seule au début de chaque mois budgétaire. Vous pouvez en figer une.</div>'
        + '<div style="padding:12px 16px 0">' + kv(t, "Suivre le mois", "Oui") + kv(t, "Noir pur (OLED)", "Non") + kv(t, "Icône de l’app", "Saison", chev=True) + kv(t, "Mode discret au lancement", "Non", sep=False) + '</div>')
    return phone(t, top, 74, body, m, dark)


def widgets_board(t=S, m=10):
    ink, ti = tink(m, False), tint(m, False)
    small = (f'<div style="width:170px;height:170px;border-radius:24px;background:{ti};color:{ink};padding:16px;font-family:{F(t)};display:flex;flex-direction:column;justify-content:space-between">'
             f'<div style="font:700 13px {F(t)};opacity:.8">Novembre · j21</div><div><div style="font:600 12px {F(t)};opacity:.8">Reste à vivre</div>'
             f'<div style="font:900 34px Gabarito;line-height:1">14,99 €</div><div style="font:600 12px {F(t)};opacity:.8">par jour · 10 jours</div></div></div>')
    medium = (f'<div style="width:364px;height:170px;border-radius:24px;background:#fff;color:{t["ink"]};padding:16px;font-family:{F(t)};display:flex;gap:12px">'
              f'<div style="flex:1;display:flex;flex-direction:column;justify-content:space-between;border-radius:16px;background:{ti};color:{ink};padding:12px">'
              f'<div style="font:700 12px {F(t)};opacity:.8">Solde réel</div><div style="font:900 24px Gabarito">1 284,50 €</div><div style="font:700 12px {F(t)};color:{t["pos"]}">+662,51 €</div></div>'
              f'<div style="flex:1.2;display:flex;flex-direction:column;justify-content:center;gap:8px">' + "".join(
                  f'<div class="row" style="gap:8px"><span class="emoji">{e}</span><span style="flex:1;font:600 13px {F(t)}">{n}</span><b class="num" style="font:800 14px Gabarito;color:{t["neg"] if s_ > p else t["ink"]}">{eur(p - s_, cents=False)}</b></div>' for e, n, s_, p in CATS[:3]) + '</div></div>')
    lock = (f'<div style="width:170px;height:76px;border-radius:20px;background:rgba(0,0,0,.65);color:#fff;padding:12px;font-family:{F(t)}">'
            f'<div style="font:600 11px {F(t)};opacity:.8">Moni · reste aujourd’hui</div><div style="font:900 26px Gabarito">14,99 €</div></div>')
    watch = (f'<div style="width:200px;height:244px;border-radius:52px;background:#000;color:#fff;padding:26px 20px;font-family:{F(t)};display:flex;flex-direction:column;gap:6px">'
             f'<div style="font:700 13px {F(t)};color:{ti}">Novembre · j21</div><div style="font:900 34px Gabarito;line-height:1">14,99 €</div><div style="font:600 12px {F(t)};opacity:.7">par jour</div>'
             f'<div style="margin-top:auto;height:40px;border-radius:20px;background:{ti};color:{ink};display:flex;align-items:center;justify-content:center;font:800 15px {F(t)}">+ Dépense</div></div>')
    live = (f'<div style="width:364px;height:84px;border-radius:26px;background:rgba(20,20,20,.9);color:#fff;padding:14px 18px;font-family:{F(t)};display:flex;align-items:center;gap:12px">'
            f'<div class="emoji" style="width:42px;height:42px;border-radius:14px;background:{ti};display:flex;align-items:center;justify-content:center;font-size:22px">🛒</div>'
            f'<div style="flex:1"><div style="font:700 14px {F(t)}">Courses</div><div style="font:500 12px {F(t)};opacity:.7">reste 87,40 € · un peu vite</div></div><b style="font:900 22px Gabarito">78 %</b></div>')
    return (f'<div class="wg"><div><div class="lbl">Widget petit</div>{small}</div><div><div class="lbl">Widget moyen</div>{medium}</div>'
            f'<div><div class="lbl">Écran verrouillé</div>{lock}</div><div><div class="lbl">Activité en direct (magasin)</div>{live}</div><div><div class="lbl">Apple Watch</div>{watch}</div></div>')


# ================================================================ page
GROUPS = [
    ("retours", "Tes retours appliqués", [
        ("Accueil", "A, feuille blanche arrondie sur la couleur du mois (plus de dégradé).", lambda: accueil()),
        ("Accueil sombre", "Couleurs Nuit.", lambda: accueil(N, 10, True)),
        ("Transactions", "Validé.", lambda: transactions()),
        ("Budget", "Validé, avec la feuille.", lambda: budget()),
        ("Saisie", "Un seul écran, corrigé : plus rien ne se chevauche, le clavier vit dans la feuille.", lambda: saisie()),
        ("Plus", "Validé ; « Exporter » rejoint la grille.", lambda: plus()),
        ("Bilan du mois (animé)", "5 pages qui défilent seules, ou touchez l’écran. Chiffres qui comptent, crans qui se remplissent, arc qui se dessine.", lambda: bilan_story()),
        ("Statistiques", "Rempli : courbe, chiffres clés, 6 mois, où va l’argent, plus grosses dépenses.", lambda: stats()),
    ]),
    ("nouveaux", "Écrans qui manquaient", [
        ("Épargnes", "L’onglet : objectifs en arcs, non affecté, comptes d’épargne.", lambda: epargnes()),
        ("Comptes", "Trésorerie, comptes, évolution, rapprochement.", lambda: comptes()),
        ("Prévisionnel", "Mois en pilules sans limite, solde de début (forcé), reste à répartir.", lambda: previsionnel()),
        ("Calendrier", "Solde prévu chaque soir, point bas.", lambda: calendrier()),
        ("Mémo", "Années civiles, reconduire sur 2027.", lambda: memo()),
        ("Crédits & dettes", "Un seul arc, reste dû, endettement avec seuil.", lambda: credits()),
        ("Abonnements", "Coût annuel, hausse de prix en statut.", lambda: abonnements()),
        ("Récurrences", "Ce qui arrive tout seul chaque mois.", lambda: recurrences()),
        ("Santé financière", "Score en arc, critères, prochain pas.", lambda: sante()),
        ("Et si…", "Hypothèses activables, habitudes ou prévisionnel.", lambda: etsi()),
        ("Défis", "Défis en cours en 7 crans.", lambda: defis()),
        ("Détail d’une transaction", "", lambda: detail_tx()),
        ("Détail d’une catégorie", "Arc + repère du jour, 6 derniers mois.", lambda: detail_cat()),
        ("Apparence", "Mode, couleur du mois, noir pur.", lambda: reglages()),
    ]),
    ("parcours", "Premier lancement et achat", [
        ("Bienvenue", "", lambda: onboarding(step=1)),
        ("Début du mois", "", lambda: onboarding(step=2)),
        ("Comptes", "", lambda: onboarding(step=3)),
        ("Abonnement", "", lambda: paywall()),
        ("Import Budget Planner", "", lambda: import_bp()),
    ]),
    ("etats", "États", [
        ("Mode discret", "Montants masqués d’un geste (l’œil).", lambda: accueil(discreet=True)),
        ("Mois vide", "Décembre, avant la première dépense.", lambda: transactions(empty=True)),
        ("Accueil en décembre", "La couleur suit le mois.", lambda: accueil(S, 11)),
    ]),
]

CSS = """
:root{--ground:#E8E5E0;--ink:#1B1714;--ink2:#6F6760}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--ground);color:var(--ink);font-family:Figtree,-apple-system,sans-serif;padding-block:28px 60px;
 padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px))}
.wrap{max-width:1720px;margin:0 auto}
header.top h1{font:900 clamp(36px,6vw,64px)/1 Gabarito,sans-serif;letter-spacing:-1.5px;text-wrap:balance}
header.top p{font:500 16px/1.5 Figtree,sans-serif;color:var(--ink2);max-width:62ch;margin-top:10px}
nav.toc{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0 6px}
nav.toc a{padding:8px 14px;border-radius:18px;background:#fff;color:var(--ink);text-decoration:none;font:700 14px Figtree,sans-serif}
nav.toc a:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
section.grp{margin-top:42px}
section.grp>h2{font:900 32px Gabarito,sans-serif;letter-spacing:-.5px;margin-bottom:18px}
.grid{display:flex;flex-wrap:wrap;gap:36px 28px}
.item{width:390px;display:flex;flex-direction:column;gap:6px}
.item h3{font:800 20px Gabarito,sans-serif}
.item p{font:500 14px/1.4 Figtree,sans-serif;color:var(--ink2);min-height:20px}
.num{font-variant-numeric:tabular-nums}
.screen{width:390px;height:844px;position:relative;overflow:hidden;border-radius:48px;box-shadow:0 1px 0 rgba(0,0,0,.04),0 20px 50px -20px rgba(60,40,20,.25)}
.col{display:flex;flex-direction:column}.sheet{position:relative;flex:1;margin-top:18px;overflow:hidden;min-height:0}
.fade{position:absolute;left:0;right:0;bottom:0;height:130px;pointer-events:none}
.sb{height:54px;display:flex;justify-content:space-between;align-items:center;padding:14px 32px 0 40px;font:600 17px -apple-system,'SF Pro',sans-serif}
.sbr{display:flex;gap:6px;align-items:center}
.bat{width:26px;height:12px;border:1.5px solid currentColor;border-radius:4px;position:relative}
.bat::after{content:'';position:absolute;inset:1.5px;right:5px;background:currentColor;border-radius:1.5px}
.row{display:flex;align-items:center;gap:12px}
.sp{flex:1}
.hs{overflow:hidden}
.cap2{font-size:13px;font-weight:500}
.emoji{font-family:'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif}
.avatar{border-radius:50%;background:linear-gradient(135deg,#C98B6E,#8C5A44);color:#fff;display:flex;align-items:center;justify-content:center;font-family:Gabarito,sans-serif;font-weight:800;border:2px solid rgba(255,255,255,.7)}
.wg{display:flex;flex-wrap:wrap;gap:28px;align-items:flex-end}
.wg .lbl{font:700 14px Figtree,sans-serif;color:var(--ink2);margin-bottom:8px}
.caret::after{content:'';display:inline-block;width:3px;height:52px;background:currentColor;margin-left:3px;vertical-align:-6px}.live .caret::after{animation:blink 1s steps(1) infinite}
@keyframes blink{50%{opacity:0}}
.live .grow{transform-origin:bottom;animation:grow .9s cubic-bezier(.2,.8,.2,1) both}
.live .grow-w{transform-origin:left;animation:growx .9s cubic-bezier(.2,.8,.2,1) both}
@keyframes grow{from{transform:scaleY(.05)}}
@keyframes growx{from{transform:scaleX(.05)}}
/* Bilan animé */
.story .pbs{display:flex;gap:4px;padding:4px 16px 0}
.story .pb{flex:1;height:3px;border-radius:2px;background:currentColor;opacity:.25;overflow:hidden;position:relative}
.story .pb.done{opacity:1}
.story .pb.on{opacity:1;background:transparent}
.story .pb.on>div{position:absolute;inset:0;background:currentColor;transform-origin:left;animation:prog 5s linear forwards}
.story .pb.on::before{content:'';position:absolute;inset:0;background:currentColor;opacity:.25}
@keyframes prog{from{transform:scaleX(0)}to{transform:scaleX(1)}}
.story .pages{position:relative;height:640px}
.story .pg{position:absolute;inset:0;padding:34px 28px 0;visibility:hidden}
.story .pg.on{visibility:visible}
.story .kick{font:700 15px Figtree,sans-serif;opacity:.7}
.story .h{font:900 44px/1.02 Gabarito,sans-serif;letter-spacing:-1px;margin-top:8px;text-wrap:balance}
.story .p{font:500 18px/1.4 Figtree,sans-serif;margin-top:12px;opacity:.85}
.story .hero{font:900 96px/1 Gabarito,sans-serif;letter-spacing:-4px;margin-top:34px;font-variant-numeric:tabular-nums}
.story .hero .cents{font-size:40px;letter-spacing:-1px}
.story .small{font:600 13px Figtree,sans-serif;opacity:.75}
.story .goal{padding:10px 0}
.story .goal b{font:800 17px Figtree,sans-serif}
.story .ticks{display:flex;gap:3px;margin-top:9px}
.story .ticks i{flex:1;height:12px;border-radius:3px;background:currentColor;opacity:.15;transition:opacity .25s}
.story .ticks i.f{opacity:1}
.story .facts{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:26px}
.story .fact{padding:16px;border-radius:20px;background:rgba(255,255,255,.5)}
.story .nextm{margin-top:40px;padding:22px;border-radius:24px;background:#CFE0D6;color:#173A2B}
.story .draw{stroke-dasharray:var(--len) 999;stroke-dashoffset:var(--len)}
.story .pg.on .draw{animation:draw 1.4s .5s cubic-bezier(.3,.7,.2,1) forwards}
@keyframes draw{to{stroke-dashoffset:0}}
.story .pg.on [class*=" a"],.story .pg.on [class^="a"]{animation:rise .7s cubic-bezier(.2,.8,.2,1) both}
.story .pg.on .a1{animation-delay:.05s}.story .pg.on .a2{animation-delay:.18s}.story .pg.on .a3{animation-delay:.32s}
.story .pg.on .a4{animation-delay:.48s}.story .pg.on .a5{animation-delay:.62s}.story .pg.on .a6{animation-delay:.76s}.story .pg.on .a7{animation-delay:.9s}
@keyframes rise{from{opacity:0;transform:translateY(18px) scale(.98)}to{opacity:1;transform:none}}
.story .tapzone{position:absolute;inset:60px 0 110px;cursor:pointer}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}.story .draw{stroke-dashoffset:0}}
@media (max-width:440px){.item{width:100%;align-items:center}.item h3,.item p{align-self:flex-start}.screen,.item>.screen{zoom:.9}}
"""

JS = """
(function(){
 const s=document.getElementById('story'); if(!s) return;
 const pages=[...s.querySelectorAll('.pg')], bars=[...s.querySelectorAll('.pb')]; let i=0, timer=null;
 const fmt=(v,dec)=>v.toLocaleString('fr-FR',{minimumFractionDigits:dec,maximumFractionDigits:dec}).replace(/\\u00a0/g,'\\u202f');
 function count(el){const to=parseFloat(el.dataset.to), sign=el.dataset.sign||'', t0=performance.now(), d=1400;
   const int=Math.floor(to);(function f(t){const k=Math.min(1,(t-t0)/d), e=1-Math.pow(1-k,3);el.textContent=sign+fmt(Math.round(int*e),0);if(k<1)requestAnimationFrame(f)})(t0)}
 function ticks(pg){pg.querySelectorAll('.ticks').forEach((tk,j)=>{const n=+tk.dataset.n;[...tk.children].forEach((c,k)=>{c.classList.remove('f');if(k<n)setTimeout(()=>c.classList.add('f'),500+j*250+k*45)})})}
 function show(n){i=(n+pages.length)%pages.length;pages.forEach((p,k)=>p.classList.toggle('on',k===i));
   bars.forEach((b,k)=>{b.classList.toggle('done',k<i);b.classList.remove('on');void b.offsetWidth;if(k===i)b.classList.add('on')});
   pages[i].querySelectorAll('.count').forEach(count);ticks(pages[i]);clearTimeout(timer);timer=setTimeout(()=>show(i+1),5000)}
 s.querySelector('.tapzone').addEventListener('click',e=>{const r=s.getBoundingClientRect();show(e.clientX-r.left<r.width/3?i-1:i+1)});
 show(0);
})();
"""


def build():
    toc = "".join(f'<a href="#{gid}">{gt}</a>' for gid, gt, _ in GROUPS) + '<a href="#objets">Widgets et montre</a>'
    secs = ""
    for gid, gt, items in GROUPS:
        cards = "".join(f'<div class="item"><h3>{n}</h3><p>{w}</p>{f()}</div>' for n, w, f in items)
        secs += f'<section class="grp" id="{gid}"><h2>{gt}</h2><div class="grid">{cards}</div></section>'
    secs += f'<section class="grp" id="objets"><h2>Widgets, activité en direct et montre</h2>{widgets_board()}</section>'
    head = ("<title>Moni Saison</title>\n<meta name=\"claude:viewport-fit-sides\" content=\"cover\">\n"
            "<link rel=\"preconnect\" href=\"https://fonts.googleapis.com\"><link rel=\"preconnect\" href=\"https://fonts.gstatic.com\" crossorigin>"
            "<link href=\"https://fonts.googleapis.com/css2?family=Gabarito:wght@400..900&family=Figtree:wght@400..900&display=swap\" rel=\"stylesheet\">\n"
            f"<style>{CSS}</style>\n")
    intro = ('<header class="top"><h1>Moni Saison</h1><p>Toutes les maquettes du troisième tour, avec tes retours : feuille blanche arrondie sur la couleur du mois, '
             'boutons à 18, enveloppes à arc aux seules couleurs de statut, saisie en un écran, Bilan animé, Statistiques complètes, et tous les écrans qui manquaient. '
             'Données fictives de novembre 2026.</p></header>')
    page_html = head + f'<div class="wrap live">{intro}<nav class="toc">{toc}</nav>{secs}</div><script>{JS}</script>'
    open(os.path.join(OUT, "maquettes.html"), "w").write(page_html)
    full = ("<!doctype html><html lang='fr'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>" + head + "</head><body>"
            + f'<div class="wrap">{intro}<nav class="toc">{toc}</nav>{secs}</div><script>{JS}</script></body></html>')
    open(os.path.join(OUT, "maquettes-local.html"), "w").write(full)
    print("ok", len(page_html) // 1024, "Ko")


if __name__ == "__main__":
    build()
