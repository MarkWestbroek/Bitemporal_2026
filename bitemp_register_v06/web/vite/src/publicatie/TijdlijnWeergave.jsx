/**
 * TijdlijnWeergave — de lijstweergave "tijdlijn" van de publicatiepagina (BACKLOG §44), naar het
 * ontwerp "Common Ground: de weg van idee tot gezamenlijke basis" (Mark, 30-11-2026).
 *
 * Links een zijbalk die meeloopt (sticky) met per moment een knop en een gele voortgangsbalk;
 * rechts de momenten. Het moment dat het dichtst bij het midden van het scherm staat is actief
 * (scherp, de rest vervaagd). Momenten in de toekomst (status gepland/verwacht) staan gestippeld.
 * In een iframe scrolt de iframe zelf; het werkt dan net zo, binnen de hoogte van de iframe.
 *
 * Toegankelijk: de momenten zijn gewone artikelen in de leesvolgorde (een schermlezer leest ze
 * allemaal, ook de vervaagde); de zijbalk is een navigatie met knoppen (aria-current op het
 * actieve moment). Minder beweging (prefers-reduced-motion): geen overgangen, geen smooth scroll.
 *
 * Props: momenten (naarMomenten in tijdlijn.js), statusLabels { status: tekst } (optioneel).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { actiefMoment } from "./tijdlijn";
import "./tijdlijn.css";

export default function TijdlijnWeergave({ momenten, statusLabels = {} }) {
  const [actief, setActief] = useState(0);
  const refs = useRef([]);

  const kies = useCallback(() => {
    const vakken = refs.current.filter(Boolean).map((el) => el.getBoundingClientRect());
    if (vakken.length) setActief(actiefMoment(vakken, window.innerHeight / 2));
  }, []);

  useEffect(() => {
    let wacht = false;
    const opScroll = () => {
      if (wacht) return;
      wacht = true;
      requestAnimationFrame(() => { kies(); wacht = false; });
    };
    window.addEventListener("scroll", opScroll, { passive: true });
    window.addEventListener("resize", kies);
    kies();
    return () => { window.removeEventListener("scroll", opScroll); window.removeEventListener("resize", kies); };
  }, [kies, momenten]);

  if (!momenten?.length) return <p className="cg-tijdlijn__leeg">Nog geen momenten op deze tijdlijn.</p>;

  const n = momenten.length;
  const vulling = n > 1 ? `calc((100% - 20vh) * ${actief / (n - 1)})` : "0";
  const naar = (i) => refs.current[i]?.scrollIntoView({ block: "center" });

  return (
    <section className="cg-tijdlijn" aria-label="Tijdlijn">
      <nav className="cg-tijdlijn__rail" aria-label="Momenten op de tijdlijn">
        <div className="cg-tijdlijn__spoor" />
        <div className="cg-tijdlijn__vulling" style={{ height: vulling }} />
        <ol>
          {momenten.map((m, i) => (
            <li key={m.id} className={[i === actief ? "is-actief" : "", i < actief ? "is-voorbij" : "", m.toekomst ? "is-toekomst" : ""].join(" ").trim()}>
              <button type="button" onClick={() => naar(i)} aria-current={i === actief ? "step" : undefined}
                aria-label={`${m.wanneer}: ${m.titel}`}>{m.rail}</button>
            </li>
          ))}
        </ol>
      </nav>
      <div className="cg-tijdlijn__momenten">
        {momenten.map((m, i) => (
          <article key={m.id} ref={(el) => { refs.current[i] = el; }}
            className={["cg-tijdlijn__moment", i === actief ? "is-actief" : "", m.toekomst ? "is-toekomst" : ""].join(" ").trim()}>
            <p className="cg-tijdlijn__wanneer">
              {m.wanneer}
              {m.toekomst && m.status && <span className="cg-tijdlijn__status"> ({statusLabels[m.status] || m.status})</span>}
            </p>
            <h3>{m.titel}</h3>
            {m.tekst && <p>{m.tekst}</p>}
          </article>
        ))}
      </div>
    </section>
  );
}
