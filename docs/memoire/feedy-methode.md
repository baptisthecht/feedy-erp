---
name: feedy-methode
description: Comment Baptist veut que je travaille sur Feedy — tout développer puis tester, économe, réponses lisibles sur téléphone
metadata:
  type: feedback
---

Façon de travailler demandée par Baptist sur Feedy (nov. 2026) :

- **Tout développer d'abord, il teste à la fin** (« il faut tout dev puis après tester », « continue fais tout tout tout sans t'arrêter »). Ne pas s'arrêter pour demander entre deux lots ; noter ce qui reste à essayer dans `docs/A-TESTER.md` et les décisions dans `docs/DECISIONS.md`. Les clés Stripe viendront plus tard.
- **Économe** (« pq les tests sont super longs et t'as consommé 100 % en 20 min ? ») : sous-agents sur un modèle moins cher, sans navigateur ni captures ; chaque agent ne lance que ses propres tests sur sa propre base (`FEEDY_TEST_DB=…`) ; la suite complète une seule fois à la fin.
- **Il suit souvent depuis son iPhone** : le message de fin doit contenir la question et ses choix, il ne voit pas toujours les boutons. Messages courts, en français, tutoiement.
- **Choix de produit** : Belgique d'abord ; Stripe par défaut (contrats bancaires en v2) ; quand un choix dépend du restaurant, en faire un réglage ; Corbeille plutôt que suppression ; côté clients c'est la marque du restaurant.
- **Enregistrement** : on enregistre (commit) sur `main` à chaque lot, sans demander.

**Why:** dit par Baptist au fil des sessions de novembre 2026 ; il a peu de temps et teste tout d'un coup.

**How to apply:** à chaque nouvelle session sur Feedy. Reprise sur une autre machine : `docs/REPRISE.md`. Voir aussi [[feedy-design-lessons]] et [[feedy-offres]].
