/** Mot de passe oublié, et la page où l'on choisit son mot de passe avec le lien reçu par e-mail (oubli ou invitation). */
import { CircleX, MailCheck } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { api, ErreurApi, messageDe } from "../api";
import { Bouton, Champ, Ic } from "../outils";
import { useSession } from "../session";
import { Entree } from "./Entree";

const retour = <Link to="/connexion">Revenir à la connexion</Link>;

/** « Mot de passe oublié ? » : la réponse est la même que l'adresse ait un compte ou non. */
export function MotDePasseOublie() {
  const depart = (useLocation().state as { email?: string } | null)?.email ?? "";
  const [email, setEmail] = useState(depart);
  const [erreur, setErreur] = useState<string>();
  const [refus, setRefus] = useState<string | null>(null);
  const [envoye, setEnvoye] = useState(false);
  const [occupe, setOccupe] = useState(false);

  const envoyer = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setErreur("Indiquez votre adresse e-mail, par exemple nom@restaurant.fr."); return; }
    setErreur(undefined); setRefus(null); setOccupe(true);
    try {
      await api("POST", "/mot-de-passe/oublie", { email: email.trim() }, { sansSession: true });
      setEnvoye(true);
    } catch (err) { setRefus(messageDe(err)); } finally { setOccupe(false); }
  };

  if (envoye) return (
    <Entree titre="C’est envoyé" sous="Regardez votre boîte de réception." pied={retour}>
      <div className="fd-banner fd-banner--positive" role="status">
        <Ic i={MailCheck} />
        <div className="fd-banner-main"><b>Si cette adresse a un compte, un e-mail vient de partir.</b><span>Il est envoyé à {email.trim()}. Le lien qu’il contient reste valable une heure.</span></div>
      </div>
      {refus && <Refus titre="Le lien n’est pas reparti." suite={refus} />}
      <Bouton classe="fd-btn--secondary" occupe={occupe} onClick={() => void envoyer()}>Renvoyer le lien</Bouton>
    </Entree>
  );
  return (
    <Entree titre="Mot de passe oublié" sous="Indiquez votre adresse : nous vous envoyons un lien pour en choisir un nouveau." pied={retour}>
      <form className="st-col st-entree-form" onSubmit={envoyer} noValidate>
        {refus && <Refus titre="Le lien n’est pas parti." suite={refus} />}
        <Champ id="email" libelle="Adresse e-mail" type="email" inputMode="email" valeur={email} onChange={(v) => { setEmail(v); setErreur(undefined); }} erreur={erreur} autoComplete="username" placeholder="Ex. nom@restaurant.fr" />
        <Bouton type="submit" occupe={occupe}>Recevoir le lien</Bouton>
      </form>
    </Entree>
  );
}

/** La page du lien reçu par e-mail : on y choisit son mot de passe, puis la session s'ouvre. */
export function MotDePasseChoisir() {
  const { jeton = "" } = useParams();
  const { connecter } = useSession();
  const aller = useNavigate();
  const [motDePasse, setMotDePasse] = useState("");
  const [encore, setEncore] = useState("");
  const [erreurs, setErreurs] = useState<{ motDePasse?: string; encore?: string }>({});
  const [refus, setRefus] = useState<{ titre: string; suite: string; perime?: boolean } | null>(null);
  const [occupe, setOccupe] = useState(false);

  const envoyer = async (e: FormEvent) => {
    e.preventDefault();
    const err: typeof erreurs = {};
    if (motDePasse.length < 10) err.motDePasse = "Choisissez un mot de passe d’au moins 10 caractères.";
    else if (encore !== motDePasse) err.encore = "Les deux mots de passe sont différents. Retapez le second.";
    setErreurs(err); setRefus(null);
    if (Object.keys(err).length) { document.getElementById(err.motDePasse ? "mdp" : "mdp2")?.focus(); return; }
    setOccupe(true);
    try {
      const { email } = await api<{ email: string }>("POST", "/mot-de-passe/choisir", { jeton, motDePasse }, { sansSession: true });
      // le mot de passe est choisi : on ouvre la session ; si cela échoue, la personne se connecte elle-même
      try { await connecter(email, motDePasse); } catch { /* la page de connexion prend le relais */ }
      aller("/connexion", { replace: true });
    } catch (e2) {
      if (e2 instanceof ErreurApi && e2.code === "lien-invalide") setRefus({ titre: "Ce lien n’est plus valable.", suite: "Un lien ne sert qu’une fois et s’éteint au bout d’un moment. Demandez-en un nouveau.", perime: true });
      else if (e2 instanceof ErreurApi && e2.code === "mot-de-passe-court") setErreurs({ motDePasse: messageDe(e2) });
      else setRefus({ titre: "Le mot de passe n’est pas enregistré.", suite: messageDe(e2) });
      setOccupe(false);
    }
  };

  return (
    <Entree titre="Votre mot de passe" sous="Choisissez le mot de passe qui ouvrira votre restaurant." pied={retour}>
      <form className="st-col st-entree-form" onSubmit={envoyer} noValidate>
        {refus && <Refus titre={refus.titre} suite={refus.suite} />}
        {refus?.perime && <Link className="fd-btn fd-btn--secondary" to="/mot-de-passe">Demander un nouveau lien</Link>}
        <Champ id="mdp" libelle="Nouveau mot de passe" type="password" valeur={motDePasse} onChange={(v) => { setMotDePasse(v); setErreurs({}); }} erreur={erreurs.motDePasse} autoComplete="new-password" aide="Au moins 10 caractères." />
        <Champ id="mdp2" libelle="Le même, une seconde fois" type="password" valeur={encore} onChange={(v) => { setEncore(v); setErreurs({}); }} erreur={erreurs.encore} autoComplete="new-password" />
        <Bouton type="submit" occupe={occupe}>Enregistrer et ouvrir mon restaurant</Bouton>
      </form>
    </Entree>
  );
}

function Refus({ titre, suite }: { titre: string; suite: string }) {
  return (
    <div className="fd-banner fd-banner--alert" role="alert">
      <Ic i={CircleX} />
      <div className="fd-banner-main"><b>{titre}</b><span>{suite}</span></div>
    </div>
  );
}
