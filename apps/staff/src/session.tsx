/** La session : qui est connecté, dans quel compte et dans quel établissement. */
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, type CompteDe, type Connexion, type ContexteVu, ErreurApi, type Etablissement, memoire, type Moi, surSessionPerdue } from "./api";

type Etat =
  | { phase: "chargement" }
  | { phase: "absente" }
  | { phase: "erreur"; message: string }
  | { phase: "choix"; nom: string; comptes: CompteDe[] }
  | { phase: "prete"; nom: string; comptes: CompteDe[]; contexte: ContexteVu; etablissements: Etablissement[]; etablissementId: string | null };

interface Session {
  etat: Etat;
  connecter: (email: string, motDePasse: string) => Promise<void>;
  choisirCompte: (compteId: string) => Promise<void>;
  choisirEtablissement: (id: string) => void;
  /** Recharge les établissements (après un changement de teinte, par exemple). */
  rafraichir: () => Promise<void>;
  deconnecter: () => Promise<void>;
  reessayer: () => void;
}

const Ctx = createContext<Session | null>(null);
export const useSession = (): Session => {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession s'utilise sous <FournirSession>.");
  return s;
};

/** Ce dont un écran a besoin une fois connecté. À n'utiliser que sous la structure. */
export function useEtablissement() {
  const { etat } = useSession();
  if (etat.phase !== "prete") throw new Error("Aucune session ouverte.");
  const etablissement = etat.etablissements.find((e) => e.id === etat.etablissementId) ?? null;
  if (!etablissement) throw new Error("Aucun établissement.");
  const peut = (droit: string) => etat.contexte.droits.includes(droit);
  return { etablissement, base: `/etablissements/${etablissement.id}`, peut };
}

export function FournirSession({ children }: { children: ReactNode }) {
  const [etat, setEtat] = useState<Etat>({ phase: "chargement" });

  const ouvrirCompte = useCallback(async (nom: string, comptes: CompteDe[], compteId: string) => {
    memoire.garderCompte(compteId);
    const [contexte, etablissements] = await Promise.all([api<ContexteVu>("GET", "/contexte"), api<Etablissement[]>("GET", "/etablissements")]);
    const garde = memoire.etablissement();
    const etablissementId = etablissements.find((e) => e.id === garde)?.id ?? etablissements[0]?.id ?? null;
    memoire.garderEtablissement(etablissementId);
    setEtat({ phase: "prete", nom, comptes, contexte, etablissements, etablissementId });
  }, []);

  const entrer = useCallback(async (nom: string, comptes: CompteDe[]) => {
    const garde = memoire.compte();
    const compte = comptes.find((c) => c.compteId === garde) ?? (comptes.length === 1 ? comptes[0] : undefined);
    if (compte) await ouvrirCompte(nom, comptes, compte.compteId);
    else { memoire.garderCompte(null); setEtat({ phase: "choix", nom, comptes }); }
  }, [ouvrirCompte]);

  const demarrer = useCallback(async () => {
    if (!memoire.jeton()) { setEtat({ phase: "absente" }); return; }
    setEtat({ phase: "chargement" });
    try {
      const moi = await api<Moi>("GET", "/moi");
      await entrer(moi.nom, moi.comptes);
    } catch (e) {
      // un 401 a déjà renvoyé à la connexion ; le reste est une panne, on propose de réessayer
      if (!(e instanceof ErreurApi && e.statut === 401)) setEtat({ phase: "erreur", message: e instanceof ErreurApi ? e.message : "Feedy ne répond pas. Réessayez dans un instant." });
    }
  }, [entrer]);

  useEffect(() => {
    surSessionPerdue(() => { memoire.vider(); setEtat({ phase: "absente" }); });
    void demarrer();
  }, [demarrer]);

  const session = useMemo<Session>(() => ({
    etat,
    async connecter(email, motDePasse) {
      const c = await api<Connexion>("POST", "/connexion", { email, motDePasse }, { sansSession: true });
      memoire.garderJeton(c.jeton);
      await entrer(c.nom, c.comptes);
    },
    async choisirCompte(compteId) {
      if (etat.phase !== "choix" && etat.phase !== "prete") return;
      memoire.garderEtablissement(null);
      await ouvrirCompte(etat.nom, etat.comptes, compteId);
    },
    choisirEtablissement(id) {
      if (etat.phase !== "prete") return;
      memoire.garderEtablissement(id);
      setEtat({ ...etat, etablissementId: id });
    },
    async rafraichir() {
      if (etat.phase !== "prete") return;
      const etablissements = await api<Etablissement[]>("GET", "/etablissements");
      setEtat((e) => (e.phase === "prete" ? { ...e, etablissements } : e));
    },
    async deconnecter() {
      try { await api("POST", "/deconnexion"); } catch { /* la session locale est fermée de toute façon */ }
      memoire.vider();
      setEtat({ phase: "absente" });
    },
    reessayer() { void demarrer(); },
  }), [etat, entrer, ouvrirCompte, demarrer]);

  return <Ctx.Provider value={session}>{children}</Ctx.Provider>;
}
