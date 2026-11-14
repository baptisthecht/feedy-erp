/** Écran 20 : la connexion. E-mail et mot de passe, puis le choix du compte s'il y en a plusieurs. */
import { ChevronRight, CircleX, Store } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link, Navigate } from "react-router";
import { ErreurApi, messageDe } from "../api";
import { Bouton, Champ, Ic } from "../outils";
import { useSession } from "../session";
import { Entree } from "./Entree";

export function Connexion() {
  const { etat, connecter, choisirCompte, deconnecter, reessayer } = useSession();
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [champs, setChamps] = useState<{ email?: string; motDePasse?: string }>({});
  const [refus, setRefus] = useState<{ titre: string; suite: string } | null>(null);
  const [occupe, setOccupe] = useState(false);

  if (etat.phase === "prete") return <Navigate to="/carte" replace />;

  const envoyer = async (e: FormEvent) => {
    e.preventDefault();
    const manque = {
      email: email.trim() ? undefined : "Indiquez votre adresse e-mail.",
      motDePasse: motDePasse ? undefined : "Indiquez votre mot de passe.",
    };
    setChamps(manque);
    setRefus(null);
    if (manque.email || manque.motDePasse) return;
    setOccupe(true);
    try {
      await connecter(email, motDePasse);
    } catch (err) {
      // la saisie est gardée ; l'erreur ne dit pas lequel des deux est faux
      if (err instanceof ErreurApi && err.statut === 401) setRefus({ titre: "L’adresse ou le mot de passe ne correspond pas.", suite: "Vérifiez les deux, ou demandez un nouveau mot de passe." });
      else setRefus({ titre: "La connexion n’a pas abouti.", suite: messageDe(err) });
    } finally {
      setOccupe(false);
    }
  };

  if (etat.phase === "choix") return (
    <Entree titre={`Bonjour, ${etat.nom}`} sous="Vous travaillez dans plusieurs restaurants. Choisissez celui que vous ouvrez."
      pied={<button type="button" className="st-lien" onClick={() => void deconnecter()}>Se connecter avec une autre adresse</button>}>
      {refus && <Refus {...refus} />}
      <div role="list" aria-label="Vos restaurants">
        {etat.comptes.map((c, n) => (
          <div role="listitem" key={c.compteId}>
            <button type="button" className="fd-row" disabled={occupe} onClick={async () => {
              setOccupe(true); setRefus(null);
              try { await choisirCompte(c.compteId); } catch (err) { setRefus({ titre: "Ce restaurant ne s’ouvre pas.", suite: messageDe(err) }); } finally { setOccupe(false); }
            }}>
              <span className="fd-badge" data-pastel={(n % 8) + 1} aria-hidden="true"><Ic i={Store} /></span>
              <span className="fd-row-main"><span className="fd-row-title">{c.nom}</span></span>
              <span className="fd-row-end"><Ic i={ChevronRight} /></span>
            </button>
          </div>
        ))}
      </div>
    </Entree>
  );

  if (etat.phase === "chargement") return (
    <Entree titre="Bonjour" sous="Feedy ouvre votre restaurant.">
      <span className="fd-skeleton" style={{ height: "var(--fd-input-h)" }} aria-hidden="true" />
      <span className="fd-skeleton" style={{ height: "var(--fd-input-h)" }} aria-hidden="true" />
      <span className="fd-sr" role="status">Chargement en cours</span>
    </Entree>
  );

  if (etat.phase === "erreur") return (
    <Entree titre="Bonjour" sous="Feedy n’a pas pu ouvrir votre restaurant.">
      <Refus titre="Feedy ne répond pas." suite={etat.message} />
      <Bouton onClick={reessayer}>Réessayer</Bouton>
      <Bouton classe="fd-btn--secondary" onClick={() => void deconnecter()}>Se déconnecter</Bouton>
    </Entree>
  );

  return (
    <Entree titre="Bonjour" sous="Connectez-vous pour ouvrir votre restaurant."
      pied={<>Pas encore de compte ? <Link to="/inscription">Inscrire mon restaurant</Link></>}>
      <form className="st-col st-entree-form" onSubmit={envoyer} noValidate>
        {refus && <Refus {...refus} />}
        <Champ id="email" libelle="Adresse e-mail" type="email" valeur={email} onChange={setEmail} erreur={champs.email} autoComplete="username" placeholder="Ex. nom@restaurant.fr" inputMode="email" />
        <Champ id="mdp" libelle="Mot de passe" type="password" valeur={motDePasse} onChange={setMotDePasse} erreur={champs.motDePasse} autoComplete="current-password" />
        <Link className="st-lien st-debut" to="/mot-de-passe" state={{ email: email.trim() }}>Mot de passe oublié ?</Link>
        <Bouton type="submit" occupe={occupe}>Se connecter</Bouton>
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
