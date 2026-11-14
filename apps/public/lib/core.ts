/**
 * Ce que le côté clients prend dans @feedy/core : l'argent (centimes entiers) et les allergènes.
 * On vise les fichiers eux-mêmes, pas l'index du paquet : l'index réexporte en « ./argent.js » (convention NodeNext),
 * que Turbopack ne sait pas ramener au fichier .ts quand le paquet est lu en TypeScript source.
 */
export { ecrireMontant, partagerEnPartsEgales, pourcentage } from "@feedy/core/src/argent";
export { ALLERGENES, type Allergene } from "@feedy/core/src/allergenes";
