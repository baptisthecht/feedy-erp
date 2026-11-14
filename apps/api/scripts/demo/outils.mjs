// Outils communs aux scripts qui remplissent un restaurant de démonstration. Développement seulement.
// Tout passe par l'API (elle doit tourner : pnpm dev), comme le ferait un écran : les règles du serveur s'appliquent.
export const API = process.env.API_URL ?? "http://localhost:3000";
export const MOT_DE_PASSE = "demonstration-feedy";

/** Se connecte au compte de démonstration, active toutes les apps, et rend de quoi appeler l'API. */
export async function connecter(email) {
  let entetes = { "content-type": "application/json" };
  const api = async (methode, chemin, corps) => {
    const r = await fetch(API + chemin, { method: methode, headers: entetes, body: corps === undefined ? undefined : JSON.stringify(corps) });
    const texte = await r.text();
    if (!r.ok) throw Object.assign(new Error(`${methode} ${chemin} : ${r.status} ${texte.slice(0, 400)}`), { statut: r.status, corps: texte });
    return texte ? JSON.parse(texte) : null;
  };
  const c = await api("POST", "/connexion", { email, motDePasse: MOT_DE_PASSE });
  const compteId = c.comptes[0].compteId;
  entetes = { ...entetes, authorization: `Bearer ${c.jeton}`, "x-feedy-compte": compteId };
  // le lot « reseau » crée d'autres établissements dans le compte : on reste toujours sur le premier restaurant
  const tous = await api("GET", "/etablissements");
  const etablissement = tous.find((x) => x.nom === "Le Comptoir des Halles") ?? tous[0];
  const e = `/etablissements/${etablissement.id}`;
  for (const a of await api("GET", `${e}/apps`)) await api("POST", `${e}/apps/${a.cle}`, { avecCeQuIlFaut: true }).catch(() => undefined);
  /** Tente une action ; si elle échoue, le dit et continue (une donnée de démonstration en moins n'arrête pas le reste). */
  const essai = async (nom, fn) => { try { return await fn(); } catch (err) { console.log(`  raté : ${nom} : ${String(err.message).slice(0, 300)}`); return null; } };
  return { api, essai, e, etablissement, compteId, membreId: c.comptes[0].membreId, email, entetes: () => entetes };
}

/** Une date à j jours d'aujourd'hui, « AAAA-MM-JJ ». */
export const jour = (j = 0) => new Date(Date.now() + j * 86400000).toISOString().slice(0, 10);
/** Un instant à j jours d'aujourd'hui, à l'heure donnée (heure de la machine). */
export const instant = (j, h = 12, m = 0) => { const d = new Date(Date.now() + j * 86400000); d.setHours(h, m, 0, 0); return d.toISOString(); };
export const auHasard = (liste) => liste[Math.floor(Math.random() * liste.length)];
