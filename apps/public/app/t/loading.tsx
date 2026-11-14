/** Pendant que la carte arrive : un squelette à la forme des plats (maquette 1, état « Chargement »). */
const Plat = ({ a, b }: { a: number; b: number }) => (
  <div className="fd-dish">
    <div className="fd-dish-main">
      <span className="fd-skeleton fd-skeleton--text" style={{ width: `${a}%`, height: 14 }} />
      <span className="fd-skeleton fd-skeleton--text" style={{ width: `${b}%`, marginTop: 9, opacity: 0.7 }} />
      <span className="fd-skeleton fd-skeleton--text" style={{ width: `${b - 25}%`, marginTop: 7, opacity: 0.5 }} />
    </div>
    <span className="fd-skeleton pc-sq-photo" />
  </div>
);

export default function Chargement() {
  return (
    <div className="pc-app pc-attend" data-density="comfort">
      <div className="fd-screen-top">
        <div className="pc-line pc-serre"><span className="fd-skeleton pc-sq-rond" /><span className="fd-skeleton fd-skeleton--text pc-sq-nom" /></div>
        <div className="pc-defile"><span className="fd-skeleton pc-sq-pilule" /><span className="fd-skeleton pc-sq-pilule" /><span className="fd-skeleton pc-sq-pilule" /></div>
      </div>
      <main className="fd-sheet" aria-busy="true" aria-label="Chargement de la carte">
        <span className="fd-skeleton pc-sq-bouton" />
        <div>
          <span className="fd-skeleton fd-skeleton--text pc-sq-titre" />
          <Plat a={62} b={88} /><Plat a={54} b={80} /><Plat a={70} b={84} /><Plat a={48} b={76} /><Plat a={58} b={82} />
        </div>
      </main>
    </div>
  );
}
