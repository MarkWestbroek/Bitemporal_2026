// spiceWorker — ngspice als WASM (pakket eecircuit-engine, MIT) in een Web Worker: het rekenen
// blokkeert de Studio niet, en het pakket (20 MB) wordt pas geladen als iemand een schakeling
// simuleert. Gesprek: { netlijst } → { data: [{name, values: Float64Array}], punten } | { fout }.
import { Simulation } from "eecircuit-engine";

/** @type {Promise<any>|null} */
let motor = null;
const start = () => {
  if (!motor) {
    motor = (async () => {
      const sim = new Simulation();
      await sim.start();
      return sim;
    })();
  }
  return motor;
};

self.onmessage = async (e) => {
  try {
    const sim = await start();
    sim.setNetList(String(e.data?.netlijst || ""));
    const r = await sim.runSim();
    const fouten = (sim.getError?.() || []).filter(Boolean);
    const data = (r?.data || []).map((d) => ({ name: d.name, values: Float64Array.from(d.values, (v) => (typeof v === "number" ? v : Number(v?.real ?? 0))) }));
    if (!data.length) {
      self.postMessage({ fout: fouten.join(" ") || "De simulator gaf geen uitkomst." });
      return;
    }
    self.postMessage({ data, punten: r.numPoints, waarschuwingen: fouten }, data.map((d) => d.values.buffer));
  } catch (err) {
    self.postMessage({ fout: String(err?.message || err) });
  }
};
