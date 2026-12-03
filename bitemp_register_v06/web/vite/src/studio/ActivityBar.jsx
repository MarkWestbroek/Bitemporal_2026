/**
 * ActivityBar — verticale iconenbalk links (VS Code-stijl).
 *
 * Leest uitsluitend uit het activityRegistry, dus volledig uitbreidbaar: een nieuwe
 * functie verschijnt automatisch zodra ze geregistreerd is. Gegroepeerd via
 * descriptor.groep (scheidingslijn tussen groepen); de "beheer"-groep staat
 * onderaan, gescheiden door een flexibele ruimte (zoals het tandwiel in VS Code).
 *
 * Wat de balk toont is configureerbaar (consolidatieplan fase 1, instellingen
 * in Studio-instellingen → Activiteiten); álles blijft bereikbaar via menu
 * Ga naar en het opdrachtenpalet. Niet in de balk:
 *  - status "concept" (nog te maken — een lege pagina hoort niet in de
 *    primaire navigatie) en verborgenInBalk: true (descriptor);
 *  - door de gebruiker verborgen activiteiten (balkVerborgen);
 *  - bij Labs uit: preview-activiteiten (tenzij favoriet).
 * Favorieten (gepind) staan bovenin, in pinvolgorde, en niet nóg eens in hun
 * eigen groep.
 */
import React, { useEffect, useState } from "react";
import { menuBus } from "./menuBus.js";
import { lijstMeldingen, telMeldingen, MELDINGEN_GEWIJZIGD } from "../meldingen/meldingApi.js";
import useStudioStore from "./useStudioStore";
import { groepLabel } from "./activityRegistry";

/** Groepeer met behoud van volgorde: [{ groep, activiteiten: [...] }]. */
function groepeer(activiteiten) {
  const groepen = [];
  for (const a of activiteiten) {
    const laatste = groepen[groepen.length - 1];
    if (laatste && laatste.groep === a.groep) laatste.activiteiten.push(a);
    else groepen.push({ groep: a.groep, activiteiten: [a] });
  }
  return groepen;
}

function ActiviteitKnop({ activiteit, actief, favoriet, onClick }) {
  const tooltip =
    activiteit.label +
    (activiteit.status ? ` (${activiteit.status})` : "") +
    (favoriet ? " — favoriet" : activiteit.groep ? ` — ${groepLabel(activiteit.groep)}` : "");
  return (
    <button
      type="button"
      className={"studio-activitybar__btn" + (actief ? " is-actief" : "")}
      title={tooltip}
      aria-pressed={actief}
      onClick={onClick}
    >
      <span className="studio-activitybar__icon">{activiteit.icon}</span>
      {activiteit.status && (
        <span
          className={`studio-activitybar__badge studio-activitybar__badge--${activiteit.status}`}
          aria-hidden
        />
      )}
    </button>
  );
}

/**
 * Meldingen voor de beheerder (HELP-5): een knop onderin met het aantal openstaande meldingen.
 * Opent het overzicht. Alleen voor wie alle meldingen mag zien; anderen vinden hun eigen
 * meldingen onder Help. Telt opnieuw na een wijziging in deze Studio en elke vijf minuten.
 */
function MeldingenKnop() {
  const [aantal, setAantal] = useState(null); // {open, nieuw} of null = geen beheerder / geen antwoord
  useEffect(() => {
    let weg = false;
    const tel = () =>
      lijstMeldingen()
        .then((d) => { if (!weg) setAantal(d?.beheerder ? telMeldingen(d.meldingen) : null); })
        .catch(() => { if (!weg) setAantal(null); });
    tel();
    const klok = setInterval(tel, 5 * 60 * 1000);
    window.addEventListener(MELDINGEN_GEWIJZIGD, tel);
    return () => { weg = true; clearInterval(klok); window.removeEventListener(MELDINGEN_GEWIJZIGD, tel); };
  }, []);
  if (!aantal) return null;
  const nieuw = aantal.nieuw || 0;
  const uitleg = aantal.open
    ? `Meldingen: ${aantal.open} open${nieuw ? `, waarvan ${nieuw} nieuw` : ""}`
    : "Meldingen: geen openstaande";
  return (
    <button type="button" className="studio-activitybar__btn" title={uitleg} aria-label={uitleg} data-testid="meldingen-knop"
      onClick={() => menuBus.emit("help:mijn-meldingen")}>
      <span className="studio-activitybar__icon" aria-hidden>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 5h16v11H9l-5 4z" />
        </svg>
      </span>
      {aantal.open > 0 && <span className="studio-activitybar__teller" data-testid="meldingen-teller">{aantal.open > 99 ? "99+" : aantal.open}</span>}
    </button>
  );
}

export default function ActivityBar({ activiteiten }) {
  const activeId = useStudioStore((s) => s.activeId);
  const setActief = useStudioStore((s) => s.setActief);
  const balkVerborgen = useStudioStore((s) => s.balkVerborgen);
  const labsAan = useStudioStore((s) => s.labsAan);
  const favorieten = useStudioStore((s) => s.favorieten);

  const favorietenSet = new Set(favorieten);
  const zichtbaar = activiteiten.filter(
    (a) =>
      a.status !== "concept" &&
      !a.verborgenInBalk &&
      // Tri-state: gebruikerskeuze wint van de descriptor-default
      // (standaardVerborgen — bv. losse editors die Modelleren al dekt).
      !(balkVerborgen[a.id] ?? a.standaardVerborgen) &&
      (labsAan || a.status !== "preview" || favorietenSet.has(a.id))
  );

  // Favorieten bovenin (pinvolgorde); de rest gegroepeerd, zonder dubbelingen.
  const byId = new Map(zichtbaar.map((a) => [a.id, a]));
  const favActiviteiten = favorieten.map((id) => byId.get(id)).filter(Boolean);
  const rest = zichtbaar.filter((a) => !favorietenSet.has(a.id));
  const groepen = groepeer(rest);
  const boven = groepen.filter((g) => g.groep !== "beheer");
  const onder = groepen.filter((g) => g.groep === "beheer");

  const knop = (a, favoriet = false) => (
    <ActiviteitKnop
      key={a.id}
      activiteit={a}
      actief={a.id === activeId}
      favoriet={favoriet}
      onClick={() => setActief(a.id)}
    />
  );

  const renderGroep = (g, i, eersteVanSectie) => (
    <React.Fragment key={`groep-${g.groep ?? i}`}>
      {!eersteVanSectie && <div className="studio-activitybar__sep" />}
      {g.activiteiten.map((a) => knop(a))}
    </React.Fragment>
  );

  return (
    <nav className="studio-activitybar" aria-label="Hoofdfuncties" data-tour="activiteiten">
      {favActiviteiten.length > 0 && (
        <>
          {favActiviteiten.map((a) => knop(a, true))}
          <div className="studio-activitybar__sep studio-activitybar__sep--fav" />
        </>
      )}
      {boven.map((g, i) => renderGroep(g, i, i === 0 && favActiviteiten.length === 0))}
      {onder.length > 0 && <div className="studio-activitybar__spacer" />}
      <MeldingenKnop />
      {onder.map((g, i) => renderGroep(g, i, true))}
    </nav>
  );
}
