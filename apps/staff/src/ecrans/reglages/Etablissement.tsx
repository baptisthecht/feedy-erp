/** Écran 16 : l'établissement. Ses coordonnées, ses deux teintes et ce qu'il montre à ses clients. Un seul bouton « Enregistrer ». */
import { ecrireMontant } from "@feedy/core";
import { CircleX, Info, Plus, Trash2, Upload } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { api, adressePhoto, deposerPhoto, type Etablissement as Etab, messageDe, type Plat } from "../../api";
import { Bouton, Champ, ErreurChamp, Ic, useDire } from "../../outils";
import { useEtablissement, useSession } from "../../session";
import { Cadre, TEINTES } from "./commun";

interface Saisie {
  nom: string; adresse: string; codePostal: string; ville: string; telephone: string; email: string; numeroEntreprise: string;
  teinteClients: string; teinteEquipe: string; logo: string;
  tempsEstime: boolean; suiviParPlat: boolean; platsIndisponibles: "masques" | "gris"; pourboireParDefaut: number | null;
  commandeClient: "directe" | "validation"; tempsViseCuisine: string;
}
type Erreurs = Partial<Record<"nom" | "email" | "tempsViseCuisine", string>>;

/** Les réglages gardés dans « reglages », avec les mêmes valeurs par défaut que l'API. */
const depuis = (e: Etab): Saisie => {
  const r = e.reglages;
  return {
    nom: e.nom, adresse: e.adresse ?? "", codePostal: e.codePostal ?? "", ville: e.ville ?? "", telephone: e.telephone ?? "", email: e.email ?? "", numeroEntreprise: e.numeroEntreprise ?? "",
    teinteClients: e.teinteClients, teinteEquipe: e.teinteEquipe, logo: e.logo ?? "",
    tempsEstime: r.tempsEstime !== false, suiviParPlat: r.suiviParPlat !== false, platsIndisponibles: r.platsIndisponibles === "gris" ? "gris" : "masques",
    pourboireParDefaut: typeof r.pourboireParDefaut === "number" ? r.pourboireParDefaut : null,
    commandeClient: r.commandeClient === "validation" ? "validation" : "directe",
    tempsViseCuisine: String(typeof r.tempsViseCuisine === "number" ? r.tempsViseCuisine : 15),
  };
};
const initiales = (nom: string) => nom.split(/\s+/).filter((m) => /^[A-ZÀ-Ý]/.test(m)).slice(0, 2).map((m) => m[0]).join("") || nom.slice(0, 2).toUpperCase();

export function Etablissement() {
  const { rafraichir } = useSession();
  const { etablissement, base, peut } = useEtablissement();
  const dire = useDire();
  const [s, setS] = useState<Saisie>(() => depuis(etablissement));
  const [erreurs, setErreurs] = useState<Erreurs>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const refLogo = useRef<HTMLInputElement>(null);
  const [depot, setDepot] = useState(false);
  const [exemple, setExemple] = useState<Plat | null>(null);
  const peutModifier = peut("etablissements.modifier");
  // on change d'établissement : la saisie repart de ses valeurs
  useEffect(() => { setS(depuis(etablissement)); setErreurs({}); setRefus(null); }, [etablissement.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // l'aperçu montre un vrai plat de la carte quand il y en a un ; sinon il se passe de plat
  useEffect(() => {
    let vivant = true;
    api<Plat[]>("GET", `${base}/carte`).then((ps) => { if (vivant) setExemple(ps.find((p) => p.etat === "en-vente" && p.photo) ?? ps.find((p) => p.etat === "en-vente") ?? null); }).catch(() => { if (vivant) setExemple(null); });
    return () => { vivant = false; };
  }, [base]);

  const regler = <K extends keyof Saisie>(cle: K, valeur: Saisie[K]) => {
    setS((x) => ({ ...x, [cle]: valeur }));
    if (cle in erreurs) setErreurs(({ [cle as keyof Erreurs]: _corrigee, ...reste }) => reste);
  };
  const deposerLogo = async (f: File | undefined) => {
    if (!f) return;
    setDepot(true);
    try { regler("logo", (await deposerPhoto(etablissement.id, f)).adresse); dire("Le logo est prêt. Enregistrez pour l’afficher à vos clients."); }
    catch (e2) { dire(messageDe(e2), { alerte: true }); } finally { setDepot(false); if (refLogo.current) refLogo.current.value = ""; }
  };

  const enregistrer = async (e: FormEvent) => {
    e.preventDefault();
    const err: Erreurs = {};
    if (!s.nom.trim()) err.nom = "Donnez un nom à votre restaurant.";
    if (s.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email.trim())) err.email = "Indiquez une adresse e-mail valide, par exemple bonjour@restaurant.fr.";
    const minutes = Number(s.tempsViseCuisine.trim());
    if (!/^\d+$/.test(s.tempsViseCuisine.trim()) || minutes < 1 || minutes > 180) err.tempsViseCuisine = "Indiquez un nombre de minutes entre 1 et 180, par exemple 15.";
    setErreurs(err);
    if (Object.keys(err).length) {
      setRefus("Corrigez les champs signalés ci-dessous. Le reste de votre saisie est gardé.");
      document.getElementById(err.nom ? "et-nom" : err.email ? "et-email" : "et-temps")?.focus();
      return;
    }
    setRefus(null); setOccupe(true);
    try {
      await api("PATCH", base, {
        nom: s.nom.trim(), adresse: s.adresse, codePostal: s.codePostal, ville: s.ville, telephone: s.telephone, email: s.email, numeroEntreprise: s.numeroEntreprise,
        teinteClients: s.teinteClients, teinteEquipe: s.teinteEquipe, logo: s.logo || null,
        reglages: { tempsEstime: s.tempsEstime, suiviParPlat: s.suiviParPlat, platsIndisponibles: s.platsIndisponibles, pourboireParDefaut: s.pourboireParDefaut, commandeClient: s.commandeClient, tempsViseCuisine: minutes },
      });
      await rafraichir();
      dire("Les réglages de l’établissement sont enregistrés.");
    } catch (e2) { setRefus(messageDe(e2)); } finally { setOccupe(false); }
  };

  const nuancier = (cle: "teinteClients" | "teinteEquipe", libelle: string) => (
    <div className="st-swatches" role="group" aria-label={libelle}>
      {TEINTES.map(([t, nom]) => (
        <button type="button" className="fd-swatch" key={t} data-tint={t} data-tip={nom} aria-label={`Teinte ${nom.toLowerCase()}`} aria-pressed={t === s[cle]} disabled={!peutModifier} onClick={() => regler(cle, t)} />
      ))}
    </div>
  );
  const nomTeinte = (cle: string) => TEINTES.find(([t]) => t === cle)?.[1] ?? cle;
  const pilules = <V extends string | number | null>(cle: "platsIndisponibles" | "pourboireParDefaut" | "commandeClient", libelle: string, choix: [V, string][]) => (
    <div className="fd-pills" role="group" aria-label={libelle}>
      {choix.map(([valeur, mot]) => (
        <button type="button" className="fd-pill st-cible" key={mot} aria-pressed={s[cle] === valeur} disabled={!peutModifier} onClick={() => regler(cle, valeur as never)}>{mot}</button>
      ))}
    </div>
  );

  return (
    <form onSubmit={enregistrer} noValidate>
      <Cadre onglet="etablissement" titre={etablissement.nom} actions={<Bouton type="submit" classe="fd-btn--inline" occupe={occupe} disabled={!peutModifier}>Enregistrer</Bouton>}>
        {refus && (
          <div className="fd-banner fd-banner--alert st-banner" role="alert"><Ic i={CircleX} /><div className="fd-banner-main"><b>Les réglages ne sont pas enregistrés.</b><span>{refus}</span></div></div>
        )}
        {!peutModifier && (
          <div className="fd-banner st-banner"><Ic i={Info} /><div className="fd-banner-main"><b>Vous pouvez lire ces réglages, pas les modifier.</b><span>Pour en changer un, demandez-le au gérant.</span></div></div>
        )}
        <div className="st-cols st-cols--apercu">
          <fieldset className="st-col st-col--large st-groupe" disabled={!peutModifier}>
            <div>
              <h2 className="fd-section-title st-bloc-titre">Coordonnées</h2>
              <div className="fd-form">
                <Champ id="et-nom" libelle="Nom du restaurant" classe="is-wide" valeur={s.nom} onChange={(v) => regler("nom", v)} erreur={erreurs.nom} autoComplete="organization" />
                <Champ id="et-adresse" libelle="Adresse" classe="is-wide" valeur={s.adresse} onChange={(v) => regler("adresse", v)} autoComplete="street-address" />
                <Champ id="et-cp" libelle="Code postal" valeur={s.codePostal} onChange={(v) => regler("codePostal", v)} autoComplete="postal-code" />
                <Champ id="et-ville" libelle="Ville" valeur={s.ville} onChange={(v) => regler("ville", v)} autoComplete="address-level2" />
                <Champ id="et-tel" libelle="Téléphone" type="tel" valeur={s.telephone} onChange={(v) => regler("telephone", v)} autoComplete="tel" />
                <Champ id="et-email" libelle="E-mail" type="email" inputMode="email" valeur={s.email} onChange={(v) => regler("email", v)} erreur={erreurs.email} autoComplete="email" />
                <Champ id="et-numero" libelle={etablissement.pays === "FR" ? "Numéro SIRET" : "Numéro d’entreprise"} classe="is-wide" valeur={s.numeroEntreprise} onChange={(v) => regler("numeroEntreprise", v)} autoComplete="off"
                  aide="Il figure sur vos tickets, avec le nom et l’adresse." />
              </div>
            </div>

            <div className="st-col">
              <div><h2 className="fd-section-title">Ce que voient vos clients</h2><p className="st-entree-sous">Sur la carte, la commande et le paiement, c’est votre restaurant qui s’affiche, pas Feedy.</p></div>
              <div>
                <div className="fd-label st-bloc-titre">Votre logo</div>
                <div className="st-line st-logo-ligne">
                  {s.logo ? <img className="fd-avatar st-logo" src={adressePhoto(s.logo)} alt="Logo du restaurant" /> : <span className="fd-avatar st-logo st-logo--vide" aria-hidden="true">{initiales(s.nom || etablissement.nom)}</span>}
                  <input ref={refLogo} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(ev) => void deposerLogo(ev.target.files?.[0])} />
                  <Bouton classe="fd-btn--secondary fd-btn--small" occupe={depot} onClick={() => refLogo.current?.click()}><Ic i={Upload} />{s.logo ? "Changer le logo" : "Ajouter un logo"}</Bouton>
                  {s.logo && <Bouton classe="fd-btn--secondary fd-btn--small" onClick={() => regler("logo", "")}><Ic i={Trash2} />Retirer</Bouton>}
                </div>
                <p className="fd-caption st-note">{s.logo ? "Il remplace vos initiales en haut des écrans de vos clients, après l’enregistrement." : "Sans logo, vos clients voient les initiales du restaurant."} Une image carrée rend le mieux.</p>
              </div>
              <div>
                <div className="fd-label st-bloc-titre">Votre teinte</div>
                {nuancier("teinteClients", "Teinte de vos clients")}
                <p className="fd-caption st-note">Teinte choisie : {nomTeinte(s.teinteClients)}. Elle colore le haut de chaque écran de vos clients.</p>
              </div>
            </div>

            <div>
              <h2 className="fd-section-title st-bloc-titre">Votre équipe</h2>
              <div className="fd-label st-bloc-titre">La teinte du logiciel pour l’équipe</div>
              {nuancier("teinteEquipe", "Teinte de l’équipe")}
              <p className="fd-caption st-note">Teinte choisie : {nomTeinte(s.teinteEquipe)}. Elle s’applique à toute l’équipe après l’enregistrement.</p>
            </div>

            <div>
              <h2 className="fd-section-title st-bloc-titre">Ce que vous montrez</h2>
              <label className="fd-setting">
                <span className="st-setting-texte"><b>Temps estimé de préparation</b><span className="fd-caption">Après l’envoi d’une commande</span></span>
                <input className="fd-switch" type="checkbox" role="switch" checked={s.tempsEstime} onChange={(e) => regler("tempsEstime", e.target.checked)} />
              </label>
              <label className="fd-setting">
                <span className="st-setting-texte"><b>Suivi plat par plat</b><span className="fd-caption">Sinon, seulement les quatre étapes</span></span>
                <input className="fd-switch" type="checkbox" role="switch" checked={s.suiviParPlat} onChange={(e) => regler("suiviParPlat", e.target.checked)} />
              </label>
              <div className="fd-setting st-setting-choix">
                <span className="st-setting-texte"><b>Plats indisponibles</b><span className="fd-caption">Épuisés, ou désactivés par une rupture</span></span>
                {pilules("platsIndisponibles", "Plats indisponibles", [["masques", "Masqués"], ["gris", "En gris"]])}
              </div>
              <div className="fd-setting st-setting-choix">
                <span className="st-setting-texte"><b>Pourboire proposé d’avance</b><span className="fd-caption">Au moment de payer</span></span>
                {pilules<number | null>("pourboireParDefaut", "Pourboire proposé d’avance", [[null, "Aucun"], [5, "5 %"], [10, "10 %"], [15, "15 %"]])}
              </div>
              <div className="fd-setting st-setting-choix">
                <span className="st-setting-texte"><b>Commandes de vos clients</b>
                  <span className="fd-caption">{s.commandeClient === "directe" ? "Les commandes de vos clients partent directement en cuisine." : "Les commandes de vos clients attendent la validation d’un serveur."}</span></span>
                {pilules("commandeClient", "Commandes de vos clients", [["directe", "Directement en cuisine"], ["validation", "Validées par un serveur"]])}
              </div>
              <div className="fd-setting st-setting-choix">
                <label className="st-setting-texte" htmlFor="et-temps"><b>Temps visé en cuisine</b><span className="fd-caption">Au-delà, un bon est signalé en retard</span></label>
                <span className="st-line st-line--serre st-minutes">
                  <input className="fd-input fd-num" id="et-temps" inputMode="numeric" value={s.tempsViseCuisine} onChange={(e) => regler("tempsViseCuisine", e.target.value)} aria-invalid={erreurs.tempsViseCuisine ? true : undefined} aria-describedby="et-temps-e" autoComplete="off" />
                  <span>minutes</span>
                </span>
              </div>
              <ErreurChamp id="et-temps-e">{erreurs.tempsViseCuisine}</ErreurChamp>
            </div>
          </fieldset>

          <div className="st-col st-apercu-col">
            <div className="fd-label">Aperçu sur le téléphone d’un client</div>
            {/* Une image de l'écran du client, pas un écran : rien n'y est cliquable, et les lecteurs d'écran le passent. */}
            <div className="st-apercu" data-tint={s.teinteClients} data-density="comfort" aria-hidden="true">
              <div className="fd-screen-top">
                <div className="st-line st-apercu-tete">{s.logo ? <img className="fd-avatar st-apercu-avatar st-logo" src={adressePhoto(s.logo)} alt="" /> : <span className="fd-avatar st-apercu-avatar">{initiales(s.nom || etablissement.nom)}</span>}<div><div className="fd-card-title">{s.nom || etablissement.nom}</div><div className="fd-label">Table 12</div></div></div>
                <div className="fd-pills st-apercu-pills"><span className="fd-pill fd-pill--tint" aria-pressed="true">Entrées</span><span className="fd-pill fd-pill--tint">Plats</span><span className="fd-pill fd-pill--tint">Desserts</span></div>
              </div>
              <div className="fd-sheet">
                {exemple ? (
                  <div className="fd-dish">
                    <div className="fd-dish-main"><div className="fd-dish-name">{exemple.nom}</div>{exemple.description && <div className="fd-dish-desc">{exemple.description}</div>}<span className="fd-dish-price">{ecrireMontant(exemple.prix.surPlace)}</span></div>
                    {exemple.photo ? <div className="fd-dish-media"><img className="fd-dish-photo" src={adressePhoto(exemple.photo)} alt="" /><span className="fd-add"><Ic i={Plus} /></span></div>
                      : <div className="fd-dish-side"><span className="fd-add"><Ic i={Plus} /></span></div>}
                  </div>
                ) : <p className="fd-caption st-note">Vos plats s’afficheront ici.</p>}
              </div>
            </div>
            <p className="fd-caption st-note">L’aperçu suit la teinte choisie, avant même d’enregistrer.</p>
          </div>
        </div>
      </Cadre>
    </form>
  );
}
