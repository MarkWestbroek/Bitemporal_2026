// @ts-check
/**
 * beheerZicht — wat alleen een beheerder in de Studio ziet (Mark 16-11).
 *
 * De klassieke editors (profieltypen met `klassiek: true`: Canoniek model IDE (v1), DMN-model met
 * dmn-js, BPMN-proces met bpmn.io, Berichtdefinities) lopen niet mee in het project. Ze staan nog in
 * de boom en op de startpagina, maar alleen voor een beheerder, of voor iedereen als de login uit
 * staat (lokaal ontwikkelen).
 *
 * Naast de hook een modulevariabele, voor menu's die buiten React worden opgebouwd
 * (`nieuwDiagramItems`); de zijbalk houdt hem bij.
 */
import { useContext, useEffect, useState, useSyncExternalStore } from "react";
import { AuthContext } from "../context/AuthContext.jsx";
import { isBeheerder } from "../shared/rollen.js";
import { abonneerOpProfielkeuze, profielkeuze, profielkeuzeVersie, zetProfielGebruiker, neemServerVoorkeuren, zetVoorkeurenZender } from "./profielsets.js";
import { apiBase } from "../shared/apiBase.js";

// De keuze van talen gaat naar het account op de server (api 0.38.0; profielsets.js).
zetVoorkeurenZender(async (voorkeuren) => {
  const res = await fetch(`${apiBase()}/api/auth/voorkeuren`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ voorkeuren }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
});
import { abonneerOpProfieltypen, getProfieltypen, profieltypenVersie } from "./profieltypeRegistry.js";
import { profielInGebruik } from "./beheerZichtRegels.js";

/** Beheerder, of login uit. Buiten een AuthProvider: nee. */
export function useBeheerZicht() {
  const auth = useContext(AuthContext);
  if (!auth) return false;
  return !auth.authEnabled || isBeheerder(auth.gebruiker?.rol);
}

/**
 * De keuze van talen van de ingelogde gebruiker (profielsets.js); null = alle talen. De component
 * tekent opnieuw als de keuze verandert.
 */
export function useProfielkeuze() {
  const auth = useContext(AuthContext);
  const naam = auth?.gebruiker?.gebruikersnaam || "";
  const vanServer = auth?.gebruiker?.voorkeuren;
  useEffect(() => {
    zetProfielGebruiker(naam);
    neemServerVoorkeuren(vanServer);
  }, [naam, vanServer]);
  useSyncExternalStore(abonneerOpProfielkeuze, profielkeuzeVersie);
  return profielkeuze();
}

const talenInGebruik = () => getProfieltypen().filter(profielInGebruik).map((p) => p.id).join(",");

/**
 * Teken opnieuw zodra een taal inhoud krijgt of verliest. Een taal die uit staat, is niet in de
 * boom getekend en meldt zich dus niet vanzelf als bv. een import haar vult. Zonder keuze is er
 * niets verborgen en luisteren we nergens naar.
 * @param {object|null} keuze
 */
export function useTalenInGebruik(keuze) {
  const versie = useSyncExternalStore(abonneerOpProfieltypen, profieltypenVersie);
  const [stand, setStand] = useState(talenInGebruik);
  useEffect(() => {
    if (!keuze) return undefined;
    const bij = () => setStand(talenInGebruik());
    bij();
    const af = getProfieltypen()
      .filter((p) => !p.klassiek && p.useStore?.subscribe)
      .map((p) => p.useStore.subscribe(bij));
    return () => af.forEach((f) => f());
  }, [keuze, versie]);
  return stand;
}

export { zetBeheerZicht, heeftBeheerZicht, zichtbareProfielen, aangebodenProfielen, metProfielkeuze, profielInGebruik } from "./beheerZichtRegels.js";
