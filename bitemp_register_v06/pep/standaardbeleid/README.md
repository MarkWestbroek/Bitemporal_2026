# Ingebouwd toegangsbeleid

Bundels in deze map zitten in elke image en gelden naast een eigen beleid van de server
(`TOEGANG_BUNDEL`), elk binnen hun eigen reikwijdte (`pep/standaardbeleid.go`,
`toegang/samengesteld.go`; besluit Mark 13-12-2026).

Per beleid: de bron `<naam>.toegangsspraak` en de gecompileerde `<naam>.bundel.json`.
Compileren (vanuit `web/vite`), tegen een API waarin het domein gebouwd is:

    node scripts/toegangsbundel.mjs ../../pep/standaardbeleid/<naam>.toegangsspraak --api http://localhost:<poort>

Of met een opgeslagen veldenlijst (`--velden <velden.json>`).
