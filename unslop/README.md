# unslop

Un savoir-faire UX/UI complet, utilisable par une IA ou par un humain, pour **tout projet** (web, mobile, bureau) :
- nettoyer un produit généré par une IA pour qu'il soit bon et ne le paraisse plus ;
- coder avec une IA dans un projet existant sans qu'il dérive vers le look « fait par une IA » ;
- améliorer l'UX/UI d'un projet fait à la main sans y injecter de tics ;
- concevoir un projet neuf proprement ;
- critiquer un écran, une maquette ou une PR.

**Par où commencer**
1. **`UNSLOP.md`** : le savoir (diagnostic, principes, système de design, mise en page, patterns d'UX,
   accessibilité, mots, performance, pièges, méthode, vérification).
2. **`PROCESS-AGENTS.md`** : la marche à suivre selon la situation (5 modes).
3. **`prompts/prompts.md`** : les prompts à coller.

**Installer le skill pour Claude Code**
- Dans un projet :
  ```bash
  mkdir -p .claude/skills && cp -R ~/Desktop/unslop/skill/unslop .claude/skills/
  ```
- Ou pour tous les projets :
  ```bash
  mkdir -p ~/.claude/skills && cp -R ~/Desktop/unslop/skill/unslop ~/.claude/skills/
  ```
- Ensuite, dans une session : « utilise le skill unslop » ou `/unslop`. Le skill choisit le mode selon la situation.

**Audit rapide d'un projet** (lecture seule)
```bash
bash ~/Desktop/unslop/scripts/audit-slop.sh /chemin/vers/le/projet
```

**Contenu**

| Dossier | |
| --- | --- |
| `checklists/` | catalogue des tics (repérer, pourquoi, quoi faire), liste avant livraison, grille de critique notée |
| `templates/` | gabarit de maquette HTML (mobile et bureau côte à côte), squelettes de jetons CSS et Swift à valeurs neutres |
| `scripts/` | `audit-slop.sh` |
| `exemples/` | cas réels racontés en avant / après : des leçons, pas des modèles à copier |
| `sources/` | 9 dépôts de skills design (impeccable, frontend-design d'Anthropic, avoid-ai-design, design-taste, taste-skill, ui-ux-pro-max, hallmark, Jakub Krehel, Emil Kowalski) et des références web ; `INDEX.md` dit quoi lire |

**Le principe qui tient tout** : aucune direction n'est fournie toute faite. Le style d'un produit se tire de son
sujet, de son existant et des choix de son porteur ; ce dossier donne la méthode, les règles et les garde-fous.
