// Schrijft registraties als replay-bestand (de vorm van `replay files/*.json`), af te spelen met
// scripts/speel_replay_af.py. Zo komt het voorbeeld op een andere instantie zonder dat dit script
// daar een token of netwerktoegang nodig heeft.
import fs from "node:fs";

/** Eén replay-entry: een registratie die als `POST /registratie/` wordt afgespeeld. */
export function replayEntry(beschrijving, body, tijdstip) {
  return {
    registratietype: "registratie",
    tijdstip,
    request_path: "/registratie/",
    request_method: "POST",
    description: beschrijving,
    expected_response_code: 201,
    request_body: body,
  };
}

/** Schrijft het bestand en geeft het aantal entries terug. `stappen` = [{ beschrijving, body }]. */
export function schrijfReplay(pad, { bron, beschrijving, stappen, nu = new Date() }) {
  const tijdstip = nu.toISOString().replace(/\.\d+Z$/, "Z");
  const replay = {
    version: 1,
    exported_at: tijdstip,
    source: bron,
    description: beschrijving,
    count: stappen.length,
    entries: stappen.map((s) => replayEntry(s.beschrijving, s.body, tijdstip)),
  };
  fs.writeFileSync(pad, `${JSON.stringify(replay, null, 1)}\n`);
  return stappen.length;
}
