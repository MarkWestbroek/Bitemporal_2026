// uitrol.mjs — hoe de component draait: diensten uit docker-compose, de image uit de Dockerfile,
// een Helm-chart en de CI-workflows. Van omgevingsvariabelen bewaren we alleen de NAAM (een
// waarde kan een geheim zijn), plus naar welke andere dienst een waarde wijst.
import YAML from "yaml";

// Bekende images → wat die dienst is. Alles wat hier niet in staat en geen eigen image is: "overig".
const BEKEND = [
  [/postgis|postgres/i, "database", "PostgreSQL"], [/mysql|mariadb/i, "database", "MySQL/MariaDB"], [/mongo/i, "database", "MongoDB"],
  [/redis|valkey/i, "cache", "Redis"], [/memcached/i, "cache", "Memcached"], [/rabbitmq/i, "berichtenbus", "RabbitMQ"], [/kafka/i, "berichtenbus", "Kafka"],
  [/nginx|traefik|caddy|haproxy/i, "proxy", "reverse proxy"], [/elasticsearch|opensearch/i, "zoekmachine", "Elasticsearch"],
  [/keycloak/i, "identiteit", "Keycloak"], [/minio/i, "objectopslag", "MinIO"],
  [/otel|opentelemetry|grafana|prometheus|loki|tempo|jaeger/i, "observatie", "observatie"],
];

const lijst = (x) => (Array.isArray(x) ? x : x && typeof x === "object" ? Object.entries(x).map(([k, v]) => `${k}=${v ?? ""}`) : []);

export function leesUitrol(repo, feiten) {
  // ── Dockerfile ────────────────────────────────────────────────────────────
  const dockerfiles = repo.bestanden.filter((p) => /(^|\/)Dockerfile[^/]*$/.test(p));
  for (const bestand of dockerfiles) {
    const regels = (repo.lees(bestand) || "").split("\n");
    const basis = [], poorten = [];
    let start = "";
    regels.forEach((r) => {
      const m = /^\s*(FROM|EXPOSE|CMD|ENTRYPOINT)\s+(.*)$/i.exec(r);
      if (!m) return;
      const soort = m[1].toUpperCase();
      if (soort === "FROM") basis.push(m[2].split(/\s+/)[0]);
      else if (soort === "EXPOSE") poorten.push(...m[2].split(/\s+/));
      else start = `${soort} ${m[2]}`.slice(0, 200);
    });
    feiten.knoop("image", bestand, { basis: [...new Set(basis)], poorten, start }, { bestand, regel: 1 });
  }
  // ── docker-compose ────────────────────────────────────────────────────────
  const composes = repo.bestanden.filter((p) => /(^|\/)(docker-)?compose[^/]*\.ya?ml$/i.test(p));
  const hoofd = composes.find((p) => /^(docker-)?compose\.ya?ml$/i.test(p)) || composes[0];
  for (const bestand of composes) {
    const tekst = repo.lees(bestand) || "";
    let doc;
    try { doc = YAML.parse(tekst, { merge: true }); } catch (e) { feiten.meld("uitrol", `Niet te parsen: ${String(e.message).split("\n")[0]}`, { bestand }); continue; }
    const diensten = doc?.services || {};
    const namen = Object.keys(diensten);
    for (const [naam, d] of Object.entries(diensten)) {
      const image = String(d.image || "").replace(/\$\{[^}]*:-([^}]*)\}/g, "$1").replace(/\$\{[^}]*\}/g, "");
      const eigen = Boolean(d.build) || namen.some((n) => diensten[n].build && diensten[n].image === d.image);
      const bekend = BEKEND.find(([re]) => re.test(image));
      const opdracht = Array.isArray(d.command) ? d.command.join(" ") : String(d.command || "");
      let rol = eigen ? "applicatie" : bekend?.[1] || "overig";
      if (eigen && /flower/i.test(`${naam} ${opdracht}`)) rol = "monitor";
      else if (eigen && /celery.*beat|beat/i.test(`${naam} ${opdracht}`)) rol = "planner";
      else if (eigen && /celery|worker/i.test(`${naam} ${opdracht}`)) rol = "worker";
      else if (eigen && /init|migrate|setup/i.test(naam)) rol = "initialisatie";
      const env = lijst(d.environment);
      const sleutel = bestand === hoofd ? naam : `${bestand}#${naam}`;
      const id = feiten.knoop("dienst", sleutel, {
        naam, compose: bestand, hoofd: bestand === hoofd, image, eigen, rol, product: eigen ? "" : bekend?.[2] || "",
        poorten: (d.ports || []).map(String), opdracht: opdracht.slice(0, 200), omgeving: env.map((e) => e.split("=")[0]),
      }, { bestand, regel: tekst.slice(0, Math.max(0, tekst.search(new RegExp(`^  ${naam}:`, "m")))).split("\n").length });
      const dep = Array.isArray(d.depends_on) ? d.depends_on : Object.keys(d.depends_on || {});
      for (const ander of dep) feiten.verband("wachtOp", id, `dienst:${bestand === hoofd ? ander : `${bestand}#${ander}`}`, {}, { bestand });
      // Een waarde die naar een andere dienst wijst (host in een URL of `naam:poort`) is een gebruiksrelatie.
      for (const e of env) {
        const [k, ...rest] = e.split("=");
        const waarde = rest.join("=");
        for (const ander of namen.filter((n) => n !== naam)) {
          if (new RegExp(`(^|//|@)${ander}(:\\d+|/|$)`).test(waarde)) feiten.verband("gebruikt", id, `dienst:${bestand === hoofd ? ander : `${bestand}#${ander}`}`, { naam: k }, { bestand });
        }
      }
    }
  }
  // ── Helm en CI ────────────────────────────────────────────────────────────
  for (const bestand of repo.bestanden.filter((p) => /(^|\/)Chart\.ya?ml$/.test(p))) {
    try { const c = YAML.parse(repo.lees(bestand) || ""); feiten.knoop("helmchart", bestand, { naam: c?.name || "", versie: c?.version || "", afhankelijk: (c?.dependencies || []).map((x) => x.name) }, { bestand }); } catch { /* niet te lezen */ }
  }
  for (const bestand of repo.bestanden.filter((p) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(p))) {
    try { const w = YAML.parse(repo.lees(bestand) || ""); feiten.knoop("workflow", bestand, { naam: w?.name || bestand, taken: Object.keys(w?.jobs || {}) }, { bestand }); } catch { /* niet te lezen */ }
  }
  if (!dockerfiles.length) feiten.meld("uitrol", "Geen Dockerfile gevonden.");
  if (!composes.length) feiten.meld("uitrol", "Geen docker-compose gevonden.");
  if (!feiten.soort("helmchart").length) feiten.meld("uitrol", "Geen Helm-chart in de repo (staat mogelijk in een aparte charts-repo).");
}
