/**
 * Le contenu d'une facture, calculé sans base de données : lignes, TVA par taux, texte, et le fichier électronique.
 * ATTENTION : le fichier UBL ci-dessous suit la structure de la norme européenne (EN 16931, profil Peppol BIS Billing 3.0)
 * mais n'a pas été passé dans un validateur officiel, et l'envoi par le réseau Peppol demande un point d'accès agréé.
 * À faire valider avant tout usage réel.
 */
import { ecrireMontant, ecrireTaux, repartir, tvaComprise } from "@feedy/core";

export interface LigneFacture { libelle: string; quantite: number; prixUnitaire: number; taux: number }
export interface Partie { nom: string; adresse?: string | null; codePostal?: string | null; ville?: string | null; pays?: string | null; numeroTva?: string | null; email?: string | null }
export interface Totaux { tva: { taux: number; ht: number; tva: number; ttc: number }[]; totalTtc: number; totalHt: number }

/** Les lignes d'une facture d'après une addition : les plats dus, puis la remise répartie par taux, en lignes négatives. */
export function lignesDepuisAddition(lignes: { nom: string; quantite: number; prixUnitaire: number; tauxTva: number; etat: string; offert: boolean }[], remise: number): LigneFacture[] {
  const dues = lignes.filter((l) => ["envoyee", "en-preparation", "prete", "servie"].includes(l.etat) && !l.offert);
  const o: LigneFacture[] = dues.map((l) => ({ libelle: l.nom, quantite: l.quantite, prixUnitaire: l.prixUnitaire, taux: l.tauxTva }));
  if (remise > 0) {
    const taux = [...new Set(dues.map((l) => l.tauxTva))].sort((a, b) => a - b);
    const parts = repartir(remise, taux.map((t) => dues.filter((l) => l.tauxTva === t).reduce((a, l) => a + l.prixUnitaire * l.quantite, 0)));
    taux.forEach((t, i) => { if (parts[i]) o.push({ libelle: `Remise (TVA ${ecrireTaux(t)})`, quantite: 1, prixUnitaire: -parts[i]!, taux: t }); });
  }
  return o;
}
/** La TVA par taux (règle A38-R3) et les totaux. Les prix des lignes sont toutes taxes comprises, comme sur la carte. */
export function totaux(lignes: LigneFacture[]): Totaux {
  const parTaux = new Map<number, number>();
  for (const l of lignes) parTaux.set(l.taux, (parTaux.get(l.taux) ?? 0) + l.prixUnitaire * l.quantite);
  const tva = [...parTaux.entries()].sort((a, b) => a[0] - b[0]).map(([taux, ttc]) => { const t = Math.sign(ttc) * tvaComprise(Math.abs(ttc), taux); return { taux, ht: ttc - t, tva: t, ttc }; });
  return { tva, totalTtc: tva.reduce((a, t) => a + t.ttc, 0), totalHt: tva.reduce((a, t) => a + t.ht, 0) };
}
/** Un avoir reprend la facture à l'envers. */
export const inverser = (lignes: LigneFacture[]): LigneFacture[] => lignes.map((l) => ({ ...l, prixUnitaire: -l.prixUnitaire }));

export interface Facture { numero: string; sorte: "facture" | "avoir"; emiseLe: Date; vendeur: Partie; client: Partie; lignes: LigneFacture[]; totaux: Totaux; mentions: string; corrige?: string | null; raison?: string | null }

/** Le texte de la facture, pour l'e-mail et l'aperçu. */
export function texte(f: Facture, fuseau = "Europe/Brussels"): string {
  const le = new Intl.DateTimeFormat("fr-FR", { timeZone: fuseau, dateStyle: "long" }).format(f.emiseLe);
  const partie = (p: Partie) => [p.nom, p.adresse, [p.codePostal, p.ville].filter(Boolean).join(" "), p.numeroTva ? `TVA ${p.numeroTva}` : ""].filter(Boolean).join("\n");
  const o = [f.sorte === "avoir" ? `AVOIR n° ${f.numero}` : `FACTURE n° ${f.numero}`, `Le ${le}`, ...(f.corrige ? [`Annule la facture n° ${f.corrige}${f.raison ? ` : ${f.raison}` : ""}`] : []), "", partie(f.vendeur), "", "Client :", partie(f.client), ""];
  for (const l of f.lignes) o.push(`${l.quantite} x ${l.libelle} : ${ecrireMontant(l.prixUnitaire * l.quantite)}`);
  o.push("");
  for (const t of f.totaux.tva) o.push(`TVA ${ecrireTaux(t.taux)} : ${ecrireMontant(t.ht)} hors taxes, ${ecrireMontant(t.tva)} de TVA`);
  o.push(`Total hors taxes : ${ecrireMontant(f.totaux.totalHt)}`, `Total toutes taxes comprises : ${ecrireMontant(f.totaux.totalTtc)}`);
  if (f.mentions) o.push("", f.mentions);
  return o.join("\n");
}

const x = (s: string | null | undefined) => (s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const euros = (c: number) => (c / 100).toFixed(2);
/** La facture électronique, au format UBL 2.1. Voir l'avertissement en tête de fichier. */
export function ubl(f: Facture, monnaie = "EUR"): string {
  const partie = (balise: string, p: Partie) => `<cac:${balise}><cac:Party>${p.numeroTva ? `<cbc:EndpointID schemeID="9925">${x(p.numeroTva.replace(/[^A-Z0-9]/gi, ""))}</cbc:EndpointID>` : ""}<cac:PartyName><cbc:Name>${x(p.nom)}</cbc:Name></cac:PartyName>`
    + `<cac:PostalAddress><cbc:StreetName>${x(p.adresse)}</cbc:StreetName><cbc:CityName>${x(p.ville)}</cbc:CityName><cbc:PostalZone>${x(p.codePostal)}</cbc:PostalZone><cac:Country><cbc:IdentificationCode>${x(p.pays ?? "BE")}</cbc:IdentificationCode></cac:Country></cac:PostalAddress>`
    + (p.numeroTva ? `<cac:PartyTaxScheme><cbc:CompanyID>${x(p.numeroTva.replace(/[^A-Z0-9]/gi, ""))}</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>` : "")
    + `<cac:PartyLegalEntity><cbc:RegistrationName>${x(p.nom)}</cbc:RegistrationName></cac:PartyLegalEntity></cac:Party></cac:${balise}>`;
  const avoir = f.sorte === "avoir", racine = avoir ? "CreditNote" : "Invoice", signe = avoir ? -1 : 1, T = f.totaux;
  const lignes = f.lignes.map((l, i) => {
    const ttc = l.prixUnitaire * l.quantite, ht = ttc - Math.sign(ttc) * tvaComprise(Math.abs(ttc), l.taux);
    return `<cac:${racine}Line><cbc:ID>${i + 1}</cbc:ID><cbc:${avoir ? "Credited" : "Invoiced"}Quantity unitCode="C62">${l.quantite}</cbc:${avoir ? "Credited" : "Invoiced"}Quantity><cbc:LineExtensionAmount currencyID="${monnaie}">${euros(signe * ht)}</cbc:LineExtensionAmount>`
      + `<cac:Item><cbc:Name>${x(l.libelle)}</cbc:Name><cac:ClassifiedTaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>${l.taux / 10}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory></cac:Item>`
      + `<cac:Price><cbc:PriceAmount currencyID="${monnaie}">${euros(signe * ht / l.quantite)}</cbc:PriceAmount></cac:Price></cac:${racine}Line>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><${racine} xmlns="urn:oasis:names:specification:ubl:schema:xsd:${racine}-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">`
    + `<cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0</cbc:CustomizationID><cbc:ProfileID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</cbc:ProfileID>`
    + `<cbc:ID>${x(f.numero)}</cbc:ID><cbc:IssueDate>${f.emiseLe.toISOString().slice(0, 10)}</cbc:IssueDate><cbc:${avoir ? "CreditNoteTypeCode>381</cbc:CreditNoteTypeCode" : "InvoiceTypeCode>380</cbc:InvoiceTypeCode"}><cbc:DocumentCurrencyCode>${monnaie}</cbc:DocumentCurrencyCode>`
    + (f.corrige ? `<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>${x(f.corrige)}</cbc:ID></cac:InvoiceDocumentReference></cac:BillingReference>` : "")
    + partie("AccountingSupplierParty", f.vendeur) + partie("AccountingCustomerParty", f.client)
    + `<cac:TaxTotal><cbc:TaxAmount currencyID="${monnaie}">${euros(signe * T.tva.reduce((a, t) => a + t.tva, 0))}</cbc:TaxAmount>`
    + T.tva.map((t) => `<cac:TaxSubtotal><cbc:TaxableAmount currencyID="${monnaie}">${euros(signe * t.ht)}</cbc:TaxableAmount><cbc:TaxAmount currencyID="${monnaie}">${euros(signe * t.tva)}</cbc:TaxAmount><cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>${t.taux / 10}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal>`).join("")
    + `</cac:TaxTotal><cac:LegalMonetaryTotal><cbc:LineExtensionAmount currencyID="${monnaie}">${euros(signe * T.totalHt)}</cbc:LineExtensionAmount><cbc:TaxExclusiveAmount currencyID="${monnaie}">${euros(signe * T.totalHt)}</cbc:TaxExclusiveAmount>`
    + `<cbc:TaxInclusiveAmount currencyID="${monnaie}">${euros(signe * T.totalTtc)}</cbc:TaxInclusiveAmount><cbc:PayableAmount currencyID="${monnaie}">${euros(signe * T.totalTtc)}</cbc:PayableAmount></cac:LegalMonetaryTotal>${lignes}</${racine}>`;
}
