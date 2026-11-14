// Remplit un restaurant de démonstration dans toutes les apps, pour avoir de quoi regarder dans chaque écran.
// Usage : node apps/api/scripts/demo.mjs   (crée le restaurant, affiche son e-mail)
//         node apps/api/scripts/demo-complet.mjs <e-mail>
// Développement seulement. Le relancer sur le même compte ajoute des données en double.
import { connecter } from "./demo/outils.mjs";
const email = process.argv[2];
if (!email) { console.error("Donnez l'e-mail du compte de démonstration : node apps/api/scripts/demo-complet.mjs <e-mail>"); process.exit(1); }
const ctx = await connecter(email);
// La salle passe en dernier : elle laisse des tables occupées, et les autres lots ont besoin de tables libres pour leurs additions.
for (const lot of ["gestion", "clients", "reseau", "salle"]) {
  console.log(`\n== ${lot}`);
  try { const { semer } = await import(`./demo/${lot}.mjs`); console.log(JSON.stringify(await semer(ctx), null, 1)); }
  catch (err) { console.log(`  lot interrompu : ${String(err.message).slice(0, 400)}`); }
}
console.log("\nTerminé.");
