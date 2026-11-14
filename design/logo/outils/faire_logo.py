"""Génère tous les fichiers du logo Feedy : bol adouci + « feedy » en Gabarito 800, converti en tracé.
Usage : python faire_logo.py <dossier design/>   (besoin de fonttools, uharfbuzz, resvg-py)"""
import sys, io, os
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
import uharfbuzz as hb
import resvg_py

design = sys.argv[1]; out = os.path.join(design, 'logo'); png = os.path.join(out, 'png')
WORD = 'feedy'
inst = instantiateVariableFont(TTFont(os.path.join(design, 'fonts', 'Gabarito-Variable.ttf')), {'wght': 800})
buf = io.BytesIO(); inst.save(buf); data = buf.getvalue(); inst = TTFont(io.BytesIO(data))
upm = inst['head'].unitsPerEm; asc, desc = inst['hhea'].ascent, -inst['hhea'].descent
b = hb.Buffer(); b.add_str(WORD); b.guess_segment_properties(); hb.shape(hb.Font(hb.Face(data)), b, {'kern': True})
gs = inst.getGlyphSet(); order = inst.getGlyphOrder()

EM = 48.0; k = EM / upm                      # le symbole occupe un carré de 48 = hauteur du corps
GAP, LS = 0.20 * EM, -0.02 * EM              # écart symbole/nom, approche des lettres
top = (EM - 1.04 * EM) / 2                   # boîte de ligne centrée sur le symbole (marge basse de 0,04 em)
baseline = top + (EM - (asc + desc) * k) / 2 + asc * k
x = EM + GAP; paths = []; bb = [1e9, 1e9, -1e9, -1e9]
fmt = lambda v: ('%.3f' % v).rstrip('0').rstrip('.')
for info, pos in zip(b.glyph_infos, b.glyph_positions):
    n = order[info.codepoint]; t = (k, 0, 0, -k, x + pos.x_offset * k, baseline - pos.y_offset * k)
    sp = SVGPathPen(gs, ntos=fmt); gs[n].draw(TransformPen(sp, t)); paths.append(sp.getCommands())
    bp = BoundsPen(gs); gs[n].draw(TransformPen(bp, t))
    if bp.bounds: bb = [min(bb[0], bp.bounds[0]), min(bb[1], bp.bounds[1]), max(bb[2], bp.bounds[2]), max(bb[3], bp.bounds[3])]
    x += pos.x_advance * k + LS

BOL = '<path d="M7 19h34a3 3 0 0 1 3 3.2A20 20 0 0 1 4 22.2a3 3 0 0 1 3-3.2z"/><rect x="13" y="5" width="22" height="8" rx="4"/>'
NOM = '<path d="' + ' '.join(paths) + '"/>'
y0, y1 = min(5, bb[1]), max(42.2, bb[3])
vb = f'4 {fmt(y0)} {fmt(bb[2] - 4)} {fmt(y1 - y0)}'
svg = lambda viewbox, body: f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{viewbox}" role="img" aria-label="feedy">{body}</svg>\n'
files = {}
ENCRE, BLANC = '#1B1714', '#FFFFFF'
for nom, c in (('encre', ENCRE), ('blanc', BLANC)):
    files[f'feedy-logo-{nom}'] = (svg(vb, f'<g fill="{c}">{BOL}{NOM}</g>'), 1600)
    files[f'feedy-symbole-{nom}'] = (svg('0 0 48 48', f'<g fill="{c}">{BOL}</g>'), 1024)
    files[f'feedy-nom-{nom}'] = (svg(f'{fmt(bb[0])} {fmt(bb[1])} {fmt(bb[2]-bb[0])} {fmt(bb[3]-bb[1])}', f'<g fill="{c}">{NOM}</g>'), 1200)

def icone(bg, fg):
    s = 1024 * 0.58 / 48; o = (1024 - 48 * s) / 2
    return svg('0 0 1024 1024', f'<rect width="1024" height="1024" rx="226" fill="{bg}"/><g transform="translate({o:.2f} {o + 4:.2f}) scale({s:.4f})" fill="{fg}">{BOL}</g>')
files['feedy-icone-encre'] = (icone(ENCRE, BLANC), 1024)
files['feedy-icone-blanc'] = (icone('#F5F2EE', ENCRE), 1024)
MOIS = [('DCE6F0','1E3346'),('F3D6DC','4A1E2A'),('DDE8CF','2E4220'),('E3DCF2','352B52'),('F6E6A8','4A3B05'),('FBD9C2','5A2E12'),
        ('C9E6EE','123F4C'),('EEDDBF','4B3815'),('E2E1C4','3D3C16'),('F5D2A8','5A3008'),('F2CDBE','3A1D13'),('CFE0D6','173A2B')]
for i, (t, e) in enumerate(MOIS, 1):
    files[f'feedy-icone-mois-{i:02d}'] = (icone('#' + t, '#' + e), 512)
files['feedy-favicon'] = (icone(ENCRE, BLANC), 180)

for name, (content, w) in files.items():
    p = os.path.join(out, name + '.svg'); open(p, 'w').write(content)
    open(os.path.join(png, name + '.png'), 'wb').write(bytes(resvg_py.svg_to_bytes(svg_path=p, width=w)))
open(os.path.join(png, 'feedy-favicon-32.png'), 'wb').write(bytes(resvg_py.svg_to_bytes(svg_path=os.path.join(out, 'feedy-favicon.svg'), width=32)))
print(len(files), 'fichiers SVG ; viewBox du logo :', vb, '; hhea', asc, desc, upm)
