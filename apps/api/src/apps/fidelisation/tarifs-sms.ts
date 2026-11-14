/**
 * EXEMPLE : prix d'un SMS par pays, en centimes d'euro par segment (160 caractères).
 * Ces prix sont des valeurs d'exemple pour afficher une estimation avant l'envoi. Ils ne viennent d'aucun contrat.
 * À remplacer par les tarifs réels du fournisseur de SMS quand il sera choisi.
 */
export const EXEMPLE = true;
/** Centimes d'euro par segment de SMS (valeurs d'exemple). */
export const PRIX_SMS_EXEMPLE: Record<string, number> = { BE: 8, FR: 7, LU: 8, CH: 9, DEFAUT: 10 };
export const prixSms = (pays: string): number => PRIX_SMS_EXEMPLE[pays.toUpperCase()] ?? PRIX_SMS_EXEMPLE.DEFAUT!;
