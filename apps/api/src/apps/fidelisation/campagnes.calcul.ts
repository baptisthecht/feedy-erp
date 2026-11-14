/**
 * Les règles des Campagnes (A34), sans base de données : coût des SMS, anniversaires, fréquence maximale, texte des messages.
 */

// ---------- SMS
const GSM_SIMPLE = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const GSM_ETENDU = "^{}\\[~]|€";
/** Nombre de SMS facturés pour ce texte : 160 caractères en alphabet simple (153 par SMS au-delà), 70 s'il y a des caractères hors alphabet (67 au-delà). */
export function segmentsSms(texte: string): number {
  const signes = [...texte];
  if (!signes.length) return 0;
  const gsm = signes.every((c) => GSM_SIMPLE.includes(c) || GSM_ETENDU.includes(c));
  if (gsm) {
    const longueur = signes.reduce((a, c) => a + (GSM_ETENDU.includes(c) ? 2 : 1), 0);
    return longueur <= 160 ? 1 : Math.ceil(longueur / 153);
  }
  return signes.length <= 70 ? 1 : Math.ceil(signes.length / 67);
}
/** Le coût estimé d'un envoi de SMS : destinataires x segments x prix du segment, en centimes. */
export const coutSms = (destinataires: number, segments: number, prixSegment: number): number => destinataires * segments * prixSegment;

// ---------- Dates, à l'heure du restaurant
export interface DateLocale { annee: number; mois: number; jour: number; heure: number }
export function dateLocale(d: Date, fuseau: string): DateLocale {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: fuseau, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]));
  return { annee: Number(p.year), mois: Number(p.month), jour: Number(p.day), heure: Number(p.hour) };
}
const bissextile = (a: number) => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;
/** C'est l'anniversaire du client ce jour-là ? Celui du 29 février se fête le 28 les années qui n'ont pas de 29 février. */
export function estAnniversaire(mois: number, jour: number, auJour: { annee: number; mois: number; jour: number }): boolean {
  if (mois === 2 && jour === 29 && !bissextile(auJour.annee)) return auJour.mois === 2 && auJour.jour === 28;
  return auJour.mois === mois && auJour.jour === jour;
}
/** Une date jour-mois valable ? (30 février : non ; 29 février : oui.) */
export function jourMoisValide(mois: number, jour: number): boolean {
  return Number.isInteger(mois) && Number.isInteger(jour) && mois >= 1 && mois <= 12 && jour >= 1 && jour <= [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mois - 1]!;
}

// ---------- Fréquence maximale (par client)
/** Le client peut-il recevoir un message de plus ? « max » messages au plus sur les « jours » derniers jours. */
export function peutRecevoir(envois: Date[], max: number, jours: number, maintenant: Date): boolean {
  const debut = maintenant.getTime() - jours * 86_400_000;
  return envois.filter((d) => d.getTime() > debut && d.getTime() <= maintenant.getTime()).length < max;
}

// ---------- Les textes. Ton : vouvoiement, phrases simples (docs/TON.md).
export interface Variables { prenom: string; restaurant: string }
/** Remplace {prenom} et {restaurant} dans un texte de campagne. */
export const remplir = (texte: string, v: Variables): string => texte.replace(/\{prenom\}/g, v.prenom).replace(/\{restaurant\}/g, v.restaurant);
export const prenomDe = (nom: string): string => nom.trim().split(/\s+/)[0] ?? "";

/**
 * Le message tel qu'il part : le texte de la campagne, puis toujours le moyen de ne plus rien recevoir (fonction A34-F7). Le gérant ne peut pas le retirer.
 */
export function composer(o: { canal: "email" | "sms"; restaurant: string; prenom: string; corps: string; lien: string; adresseReponse?: string | null }): string {
  const corps = remplir(o.corps, { prenom: o.prenom, restaurant: o.restaurant }).trim();
  if (o.canal === "sms") return `${corps} ${o.restaurant}. Pour ne plus recevoir de messages : ${o.lien}`;
  return [o.prenom ? `Bonjour ${o.prenom},` : "Bonjour,", "", corps, "", o.restaurant,
    ...(o.adresseReponse ? ["", `Pour nous écrire : ${o.adresseReponse}`] : []), "",
    `Vous recevez ce message parce que vous avez accepté d'avoir des nouvelles de ${o.restaurant}. Pour ne plus en recevoir, une seule action suffit :`, o.lien].join("\n");
}

/** Des modèles pour commencer. Le restaurant peut les reprendre tels quels ou les enregistrer à sa façon. */
export const MODELES_DE_DEPART: { cle: string; nom: string; groupe: "habitues" | "perdus" | "anniversaire" | "tous"; sujet: string; corps: string; corpsSms: string }[] = [
  { cle: "anniversaire", nom: "Anniversaire", groupe: "anniversaire", sujet: "Joyeux anniversaire de la part de {restaurant}",
    corps: "Nous pensons à vous aujourd'hui : joyeux anniversaire. Si vous avez envie de le fêter à notre table, répondez à ce message ou réservez en ligne.",
    corpsSms: "Joyeux anniversaire {prenom}. Nous serions heureux de vous accueillir pour le fêter." },
  { cle: "perdus-de-vue", nom: "Cela fait un moment", groupe: "perdus", sujet: "Il y a longtemps, {prenom}",
    corps: "Nous ne vous avons pas vu depuis quelque temps. La carte a changé : nous serions heureux de vous retrouver. Vous pouvez réserver en ligne ou nous appeler.",
    corpsSms: "{prenom}, nous ne vous avons pas vu depuis un moment. La carte a changé : réservez votre table quand vous voulez." },
  { cle: "habitues", nom: "Merci de votre fidélité", groupe: "habitues", sujet: "Merci, {prenom}",
    corps: "Merci de votre fidélité. Nous avons pensé à vous pour vous prévenir des prochaines nouveautés de la carte et des soirées.",
    corpsSms: "Merci de votre fidélité {prenom}. Les prochaines nouveautés de la carte vous seront annoncées ici." },
  { cle: "nouvelle-carte", nom: "Nouvelle carte", groupe: "tous", sujet: "La nouvelle carte de {restaurant}",
    corps: "La nouvelle carte est arrivée. Venez la découvrir : vous pouvez réserver en ligne ou nous appeler.",
    corpsSms: "La nouvelle carte est arrivée. Réservez votre table en ligne ou par téléphone." },
];
