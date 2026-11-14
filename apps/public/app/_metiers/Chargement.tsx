/** Pendant que la page arrive : un squelette neutre (le restaurant n'est pas encore connu). */
export function Chargement({ nom }: { nom: string }) {
  return (
    <div className="pc-app pc-attend" data-density="comfort">
      <div className="fd-screen-top">
        <div className="pc-line pc-serre"><span className="fd-skeleton pc-sq-rond" /><span className="fd-skeleton fd-skeleton--text pc-sq-nom" /></div>
      </div>
      <main className="fd-sheet" aria-busy="true" aria-label={nom}>
        <span className="fd-skeleton pc-sq-bloc" /><span className="fd-skeleton pc-sq-bloc" /><span className="fd-skeleton pc-sq-bloc" />
      </main>
    </div>
  );
}
