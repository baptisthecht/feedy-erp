/** L'inscription d'un restaurant : crée le compte, son premier établissement et son gérant, puis ouvre la session. */
import { CircleX } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link, Navigate } from "react-router";
import { api, ErreurApi, messageDe } from "../api";
import { Bouton, Champ, ErreurChamp, Ic } from "../outils";
import { useSession } from "../session";
import { Entree } from "./Entree";

type Champs = "restaurant" | "pays" | "nom" | "email" | "motDePasse";
/** Le champ de l'écran pour chaque champ nommé par l'API dans un refus. */
const CHAMP_API: Record<string, Champs> = { compte: "restaurant", "etablissement.nom": "restaurant", "gerant.nom": "nom", "gerant.email": "email", "gerant.motDePasse": "motDePasse" };
const ID: Record<Champs, string> = { restaurant: "restaurant", pays: "pays", nom: "nom", email: "email", motDePasse: "mdp" };

export function Inscription() {
  const { etat, connecter } = useSession();
  const [v, setV] = useState<Record<Champs, string>>({ restaurant: "", pays: "BE", nom: "", email: "", motDePasse: "" });
  const [erreurs, setErreurs] = useState<Partial<Record<Champs, string>>>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const regler = (c: Champs) => (valeur: string) => setV((x) => ({ ...x, [c]: valeur }));

  if (etat.phase === "prete") return <Navigate to="/carte" replace />;

  const envoyer = async (e: FormEvent) => {
    e.preventDefault();
    const err: Partial<Record<Champs, string>> = {};
    if (!v.restaurant.trim()) err.restaurant = "Indiquez le nom de votre restaurant.";
    if (!v.nom.trim()) err.nom = "Indiquez votre nom.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) err.email = "Indiquez une adresse e-mail valide, par exemple nom@restaurant.fr.";
    if (v.motDePasse.length < 10) err.motDePasse = "Choisissez un mot de passe d’au moins 10 caractères.";
    setErreurs(err);
    setRefus(null);
    if (Object.keys(err).length) return;
    setOccupe(true);
    try {
      await api("POST", "/inscription", { compte: v.restaurant.trim(), etablissement: { nom: v.restaurant.trim(), pays: v.pays }, gerant: { nom: v.nom.trim(), email: v.email.trim(), motDePasse: v.motDePasse } }, { sansSession: true });
      await connecter(v.email.trim(), v.motDePasse);
    } catch (e2) {
      const code = e2 instanceof ErreurApi ? e2.code : "";
      // l'API dit quel champ ne va pas (detail.champ, sinon son code) : le message va sous ce champ
      const vise = e2 instanceof ErreurApi && typeof e2.detail?.champ === "string" ? CHAMP_API[e2.detail.champ] : undefined;
      if (vise) { setErreurs({ [vise]: messageDe(e2) }); document.getElementById(ID[vise])?.focus(); }
      else if (code === "email-pris" || code === "email-invalide") setErreurs({ email: messageDe(e2) });
      else if (code === "mot-de-passe-court") setErreurs({ motDePasse: messageDe(e2) });
      else if (code === "pays-indisponible") setErreurs({ pays: messageDe(e2) });
      else setRefus(messageDe(e2));
    } finally {
      setOccupe(false);
    }
  };

  return (
    <Entree titre="Inscrire mon restaurant" sous="Quelques informations, et votre restaurant est créé."
      pied={<>Déjà un compte ? <Link to="/connexion">Se connecter</Link></>}>
      <form className="st-col st-entree-form" onSubmit={envoyer} noValidate>
        {refus && (
          <div className="fd-banner fd-banner--alert" role="alert"><Ic i={CircleX} /><div className="fd-banner-main"><b>Le restaurant n’est pas créé.</b><span>{refus}</span></div></div>
        )}
        <Champ id="restaurant" libelle="Nom du restaurant" valeur={v.restaurant} onChange={regler("restaurant")} erreur={erreurs.restaurant} autoComplete="organization" placeholder="Ex. Le Comptoir des Halles" />
        <div className="fd-field">
          <label htmlFor="pays">Pays</label>
          <select className="fd-input" id="pays" value={v.pays} onChange={(e) => regler("pays")(e.target.value)} aria-invalid={erreurs.pays ? true : undefined} aria-describedby="pays-a">
            <option value="BE">Belgique</option>
            <option value="FR">France</option>
          </select>
          <ErreurChamp id="pays-e">{erreurs.pays}</ErreurChamp>
          <small id="pays-a">Le pays fixe la monnaie et les règles de TVA. Il ne se change pas ensuite.</small>
        </div>
        <Champ id="nom" libelle="Votre nom" valeur={v.nom} onChange={regler("nom")} erreur={erreurs.nom} autoComplete="name" />
        <Champ id="email" libelle="Adresse e-mail" type="email" inputMode="email" valeur={v.email} onChange={regler("email")} erreur={erreurs.email} autoComplete="username" placeholder="Ex. nom@restaurant.fr" />
        <Champ id="mdp" libelle="Mot de passe" type="password" valeur={v.motDePasse} onChange={regler("motDePasse")} erreur={erreurs.motDePasse} autoComplete="new-password" aide="Au moins 10 caractères." />
        <Bouton type="submit" occupe={occupe}>Créer mon restaurant</Bouton>
      </form>
    </Entree>
  );
}
