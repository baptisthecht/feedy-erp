// Essaie un seul lot : node apps/api/scripts/demo/essai.mjs <lot> <e-mail du compte>
import { connecter } from "./outils.mjs";
const [lot, email] = process.argv.slice(2);
const ctx = await connecter(email);
const { semer } = await import(`./${lot}.mjs`);
console.log(JSON.stringify(await semer(ctx), null, 1));
