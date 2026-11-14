/** Pendant que la page arrive : un squelette à la forme d'un formulaire. Avant de connaître le restaurant, le haut reste neutre. */
export default function Chargement() {
  return (
    <div className="pc-app pc-attend" data-density="comfort">
      <div className="fd-screen-top">
        <div className="pc-line pc-serre"><span className="fd-skeleton pc-sq-rond" /><span className="fd-skeleton fd-skeleton--text pc-sq-nom" /></div>
      </div>
      <main className="fd-sheet" aria-busy="true" aria-label="Chargement de la page">
        <span className="fd-skeleton fd-skeleton--text pc-sq-titre" />
        <span className="fd-skeleton pc-sq-bloc" />
        <span className="fd-skeleton pc-sq-ligne" />
        <span className="fd-skeleton pc-sq-ligne" />
        <span className="fd-skeleton pc-sq-ligne" />
      </main>
    </div>
  );
}
