/** Les formes que renvoie la façade HTTP de Livraison, Bornes, Hôtels et Site du restaurant. */

export interface LivreurVu { id: string; ficheId: string; nom: string; telephone: string | null; vehicule: string | null; actif: boolean; presentMaintenant: boolean; coursesEnCours: number }
export interface ReglagesLivraison { parTournee: number; delaiParCourse: number }
export type EtapeCourse = "attribuee" | "partie" | "livree" | "echec";
export interface ADevoir { reste: number; frais: number; total: number }
export interface ALivrer {
  commandeId: string; numero: number; client: { nom: string | null; telephone: string | null }; adresse: string | null; prevueLe: string | null; prete: boolean; aEncaisser: ADevoir;
  course: { id: string; etape: EtapeCourse; livreur: string; livreurId: string; tourneeId: string | null; rang: number; arriveeEstimee: string | null } | null; dernierEchec: string | null;
}
export interface TourneeVue { id: string; livreur: string; etat: string; courses: { id: string; commandeId: string; numero: number; rang: number; etape: EtapeCourse }[] }
export interface CourseLivreur {
  id: string; etape: EtapeCourse; tourneeId: string | null; rang: number; numero: number; prete: boolean; arriveeEstimee: string | null;
  client: { nom: string | null; telephone: string | null; appel: string | null }; adresse: string | null; carte: string | null; allergies: string | null;
  lignes: { nom: string; quantite: number; options: string[]; note: string | null }[]; aEncaisser: ADevoir; paye: boolean;
}
export interface MesCourses { livreur: { id: string; nom: string }; courses: CourseLivreur[] }
export interface FicheVue { id: string; nom: string; departLe?: string | null; accesCoupeLe?: string | null }

export interface BorneVue { id: string; nom: string; adresse: string; horsService: boolean; message: string | null; vuLe: string | null; etat: "jamais-connectee" | "hors-ligne" | "en-ligne"; commandesDuJour: number }
export interface ReglagesBorne { suggestions: boolean; langues: string[]; inactiviteSecondes: number; surPlace: boolean; aEmporter: boolean }

export type FormuleHotel = "chambre-seule" | "petit-dejeuner" | "demi-pension" | "pension-complete";
export interface ChambreVue { id: string; numero: string; adresse: string; sejour: { id: string; client: string; formule: FormuleHotel; arrivee: string; depart: string } | null }
export interface SejourVu { id: string; chambre: string; client: string; arrivee: string; depart: string; formule: FormuleHotel; personnes: number; repasCompris: string[] }
export interface PorteeVue { id: string; sorte: "porte" | "compris"; montant: number; repas: string | null; jour: string; libelle: string; le: string; envoye: boolean }
export interface NoteChambre { chambre: string; client: string; formule: FormuleHotel; logiciel: string; lignes: PorteeVue[]; total: number; compris: { repas: PorteeVue[]; nombre: number; valeur: number; parRepas: Record<string, number> }; nonEnvoyees: number }
export interface ComprisVu { du: string; au: string; nombre: number; valeur: number; parJour: unknown[]; repas: { jour: string; repas: string; chambre: string; client: string; valeur: number }[] }
export interface CommandeChambre { commandeId: string; numero: number; chambre: string; client: string; lieu: "chambre" | "restaurant"; repas: string | null; compris: boolean; reste: number }
export interface ReglagesHotel { logicielRelie: boolean }

export interface ReglagesSite {
  slug: string | null; actif: boolean; domaine: string | null; logo: string | null; presentation: string; histoire: string; cuisine: string | null;
  equipe: { nom: string; role?: string; photo?: string }[]; photos: { url: string; legende?: string }[]; pages: string[]; langues: string[];
  traductions: Record<string, { presentation?: string; histoire?: string; description?: string }>;
  adresse: string | null; propose: string; manque: string[];
}
export interface AnnonceVue { id: string; sorte: "fermeture" | "soiree" | "menu" | "info"; titre: string; texte: string; debut: string | null; fin: string | null }
export interface ApercuSite {
  restaurant: { nom: string; cuisine: string | null; adresse: string | null; codePostal: string | null; ville: string | null; telephone: string | null; email: string | null };
  pages: string[]; langue: string; langues: string[]; presentation: string; histoire: string;
  horaires: { jour: number; nom: string; ferme: boolean; services: { de: string; a: string }[] }[];
  carte: { sections: { nom: string; plats: { nom: string; prix: number }[] }[] };
  annonces: AnnonceVue[]; liens: { reserver: string | null; commander: string | null };
  seo: { titre: string; description: string; url: string | null }; domaine: string | null;
}
