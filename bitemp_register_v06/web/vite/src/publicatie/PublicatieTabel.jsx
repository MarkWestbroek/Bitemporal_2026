import { useState, useEffect, useMemo, useCallback } from "react";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  flexRender,
} from "@tanstack/react-table";
import { useParams, useNavigate, Link } from "react-router";
import { useSchema } from "../context/SchemaContext";
import { useWeergaveDefinitie } from "../hooks/useWeergaveDefinitie";
import { safeArray } from "../shared/schemaUtils";
import { bouwReflijstOptieLabel } from "../shared/celEvaluator";
import { isEmbedModus } from "./embed";
import WeergaveKiezer from "./WeergaveKiezer";
import { haalLijstViaDocument, resolveVeldpad, sanitizeKolId } from "./publicatieData.js";
import TijdlijnWeergave from "./TijdlijnWeergave";
import { naarMomenten } from "./tijdlijn.js";

/**
 * PublicatieTabel — configureerbare tabelweergave voor publicatie.
 *
 * Kolommen worden bepaald door de WeergaveDefinitie TabelConfig.
 * Als er geen WeergaveDefinitie is, wordt een fallback getoond met ID + alle GE-velden.
 * Met `"weergave": "tijdlijn"` in de tabelConfig: de tijdlijn in plaats van de tabel (tijdlijn.js,
 * TijdlijnWeergave.jsx); de paden staan dan in `tabelConfig.tijdlijn`.
 */
export default function PublicatieTabel() {
  const { typePad } = useParams();
  const navigate = useNavigate();
  const { baseUrl, allTypes: types, typeMetaByTypenaam } = useSchema();

  // Zoek de typeMeta voor het gegeven pad
  const typeMeta = useMemo(() => {
    return (types || []).find(
      (t) => (t.padnaam || t.meervoud || t.veldnaam) === typePad && t.metatype === "entiteit"
    );
  }, [types, typePad]);

  const wd = useWeergaveDefinitie(typeMeta?.typenaam);
  const { tabelConfig, detailTemplate, loading: wdLoading, error: wdError } = wd;

  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [sorting, setSorting] = useState([]);
  const [columnFilters, setColumnFilters] = useState([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 25 });
  // Cache voor ref-FK weergavenamen: { "TypeNaam": { "363": "Amsterdam (0363)" } }
  const [refNaamCache, setRefNaamCache] = useState({});

  const apiPath = typeMeta?.padnaam || typeMeta?.meervoud || typeMeta?.veldnaam;

  // Data ophalen: alles in één keer, zodat filter + sortering over de volledige
  // dataset werken. Client-side paginering via TanStack getPaginationRowModel.
  //
  // Twee bronnen: met `query` in de tabelConfig het opgeslagen document (QueryDefinitie,
  // in pagina's van 100 via documentId — de vaste selectie van de definitie, bv. alleen
  // geaccepteerde initiatieven); anders REST /full/ (alles, zoals vóór 24-09-2026).
  // De WeergaveDefinitie moet geladen zijn vóór we kiezen, anders laden we twee keer.
  const documentNaam = tabelConfig?.query || null;
  const fetchData = useCallback(async () => {
    if (!apiPath || !baseUrl || wdLoading) return;
    setLoading(true);
    setError(null);
    try {
      if (documentNaam) {
        setData(await haalLijstViaDocument({ baseUrl, documentId: documentNaam }));
      } else {
        const res = await fetch(
          `${baseUrl}/full/${apiPath}?page=1&size=9999`
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        const key = typeMeta?.meervoud || Object.keys(json).find((k) => Array.isArray(json[k]));
        setData(safeArray(json[key] || json));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [baseUrl, apiPath, typeMeta, documentNaam, wdLoading]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Pre-fetch weergavenamen voor ref-FK velden (bijv. gemeente → "Amsterdam (0363)").
  // Bepaalt welke ref-types nodig zijn op basis van de GE-velden van dit entiteittype.
  useEffect(() => {
    if (!typeMeta || !baseUrl) return;
    const toFetch = new Set();
    for (const child of safeArray(typeMeta?.onderliggende)) {
      const childMeta = typeMetaByTypenaam?.[child.doeltype];
      if (!childMeta) continue;
      const dataChild = safeArray(childMeta?.onderliggende).find(
        (c) => typeMetaByTypenaam?.[c.doeltype]?.ge_subtype === "data"
      );
      const veldenBron = dataChild ? typeMetaByTypenaam?.[dataChild.doeltype] : childMeta;
      for (const veld of safeArray(veldenBron?.velden)) {
        if (veld.ref) toFetch.add(veld.ref);
      }
    }
    if (toFetch.size === 0) return;
    Promise.all(
      [...toFetch].map(async (refType) => {
        const refMeta = typeMetaByTypenaam?.[refType];
        try {
          const res = await fetch(
            `${baseUrl}/api/viz/reflijst/${encodeURIComponent(refType)}/opties?size=500`
          );
          if (!res.ok) return [refType, {}];
          const json = await res.json();
          const lookup = {};
          for (const optie of safeArray(json?.opties)) {
            lookup[String(optie.id)] = bouwReflijstOptieLabel(optie, refMeta, typeMetaByTypenaam);
          }
          return [refType, lookup];
        } catch {
          return [refType, {}];
        }
      })
    ).then((entries) => setRefNaamCache(Object.fromEntries(entries)));
  }, [typeMeta, typeMetaByTypenaam, baseUrl]);


  // Elke rij krijgt naast de originele entity-velden ook voor elke kolom een
  // gesaniteerde sleutel (punten → __), zodat TanStack de waarde direct kan
  // opzoeken via een simpele accessorKey-string zonder dots.
  const resolvedData = useMemo(() => {
    if (!typeMeta || !tabelConfig?.kolommen?.length) return data;
    return data.map((entity) => {
      const row = { ...entity };
      for (const kol of tabelConfig.kolommen) {
        row[sanitizeKolId(kol.veldpad)] = resolveVeldpad(
          entity,
          kol.veldpad,
          typeMeta,
          typeMetaByTypenaam
        ) ?? null;
      }
      return row;
    });
  }, [data, tabelConfig, typeMeta, typeMetaByTypenaam]);

  // Lijstweergave "tijdlijn": dezelfde data, als momenten (veldpaden via resolveVeldpad).
  const isTijdlijn = tabelConfig?.weergave === "tijdlijn";
  const momenten = useMemo(() => (isTijdlijn && typeMeta
    ? naarMomenten(data, tabelConfig.tijdlijn || {}, (rij, pad) => resolveVeldpad(rij, pad, typeMeta, typeMetaByTypenaam))
    : []), [isTijdlijn, data, tabelConfig, typeMeta, typeMetaByTypenaam]);

  // Kolommen: uit WeergaveDefinitie of fallback
  const columns = useMemo(() => {
    if (!typeMeta) return [];

    // Als er een tabelConfig is, gebruik die kolommen.
    // accessorKey leest direct uit resolvedData[sanitizeKolId(veldpad)].
    // Geen dots in de key → geen TanStack nested-path interpretatie.
    if (tabelConfig?.kolommen?.length > 0) {
      return tabelConfig.kolommen.map((kol) => {
        const key = sanitizeKolId(kol.veldpad);
        return {
          id: key,
          header: kol.label || kol.veldpad,
          accessorFn: (row) => row[key] ?? null,
          cell: ({ getValue }) => {
            const val = getValue();
            if (val == null) return <span style={{ color: "var(--cg-donkergrijs)" }}>—</span>;
            return String(val);
          },
          enableSorting: kol.sorteerbaar !== false,
          enableColumnFilter: kol.filterbaar !== false,
          filterFn: "includesString",
          size: kol.breedte ? parseInt(kol.breedte, 10) || undefined : undefined,
        };
      });
    }

    // Fallback: ID + klassenaam per onderliggend GE
    const cols = [];
    const idKolom = typeMeta.idKolom || "id";
    cols.push({
      accessorKey: idKolom,
      header: idKolom,
      cell: ({ getValue }) => String(getValue() ?? "—"),
    });

    for (const child of safeArray(typeMeta?.onderliggende)) {
      const childMeta = typeMetaByTypenaam?.[child.doeltype];
      if (childMeta?.ge_subtype === "aanvang" || childMeta?.ge_subtype === "einde") continue;

      const dataChild = safeArray(childMeta?.onderliggende).find((c) => {
        const cm = typeMetaByTypenaam?.[c.doeltype];
        return cm?.ge_subtype === "data";
      });
      const veldenBron = dataChild ? typeMetaByTypenaam?.[dataChild.doeltype] : childMeta;
      const overTeSlaan = new Set(["id", "rel_id", "opvoer", "afvoer", "versie"]);
      if (childMeta?.idKolom) overTeSlaan.add(String(childMeta.idKolom).toLowerCase());
      if (childMeta?.entiteitIDKolom) overTeSlaan.add(String(childMeta.entiteitIDKolom).toLowerCase());

      const inhoudsvelden = safeArray(veldenBron?.velden).filter((v) => {
        const n = String(v.naam || "").toLowerCase();
        return !overTeSlaan.has(n) && !v.autoIncrement;
      });

      for (const veld of inhoudsvelden.slice(0, 3)) {
        const klassenaam = childMeta?.klassenaam || child.doeltype;
        const refType = veld.ref || null;
        cols.push({
          id: `${klassenaam}.${veld.naam}`,
          header: `${klassenaam} · ${veld.naam}`,
          accessorFn: (row) =>
            resolveVeldpad(row, `${klassenaam}.${veld.naam}`, typeMeta, typeMetaByTypenaam),
          cell: ({ getValue }) => {
            const val = getValue();
            if (val == null) return <span style={{ color: "var(--cg-donkergrijs)" }}>—</span>;
            if (refType) {
              const label = refNaamCache[refType]?.[String(val)];
              if (label) return label;
            }
            return String(val);
          },
        });
      }
    }

    return cols;
  }, [typeMeta, typeMetaByTypenaam, tabelConfig, refNaamCache]);

  // Initiële sortering uit tabelConfig
  const initialSorting = useMemo(() => {
    // standaardSortering kan "veldpad" of "veld" hebben (backward compat)
    const vp = tabelConfig?.standaardSortering?.veldpad || tabelConfig?.standaardSortering?.veld;
    if (!vp) return [];
    return [
      {
        // Gebruik dezelfde gesaniteerde sleutel als in de kolom-definitie
        id: sanitizeKolId(vp),
        desc: tabelConfig.standaardSortering.richting === "desc",
      },
    ];
  }, [tabelConfig]);

  useEffect(() => {
    if (initialSorting.length > 0) setSorting(initialSorting);
  }, [initialSorting]);

  // Pas paginagrootte aan als tabelConfig geladen is
  useEffect(() => {
    const ps = tabelConfig?.rijenPerPagina || 25;
    setPagination((p) => ({ ...p, pageSize: ps, pageIndex: 0 }));
  }, [tabelConfig]);

  // Reset naar pagina 1 zodra filter/sortering verandert
  useEffect(() => {
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }, [globalFilter, columnFilters, sorting]);

  const table = useReactTable({
    data: resolvedData,
    columns,
    state: { sorting, columnFilters, globalFilter, pagination },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onGlobalFilterChange: setGlobalFilter,
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    globalFilterFn: "includesString",
  });

  function handleRijKlik(row) {
    const idKolom = typeMeta?.idKolom || "id";
    const idWaarde = row.original[idKolom];
    if (idWaarde != null) {
      navigate(`/t/${typePad}/${idWaarde}`);
    }
  }

  if (!typeMeta) {
    return (
      <div style={{ padding: "2rem" }}>
        <p>Type &ldquo;{typePad}&rdquo; niet gevonden.</p>
        <Link to="/">← Terug</Link>
      </div>
    );
  }

  if (error || wdError) {
    return <div className="cg-feedback--fout">Fout: {error || wdError}</div>;
  }

  // In embed-modus (iframe) alleen zoekveld + tabel + paginering: geen terug-link en titel.
  const isEmbed = isEmbedModus();

  if (isTijdlijn) {
    return (
      <div>
        {!isEmbed && (
          <div style={{ display: "flex", alignItems: "center", gap: "1rem", marginBottom: "1rem" }}>
            <Link to="/" style={{ color: "var(--cg-blauw)", textDecoration: "none" }}>← Terug</Link>
            <h2 className="utrecht-heading-2" style={{ margin: 0 }}>{typeMeta.klassenaam || typeMeta.typenaam}</h2>
            <WeergaveKiezer alternatieven={wd.alternatieven} huidigId={wd.weergaveDefinitie?.id} />
          </div>
        )}
        {loading || wdLoading ? <p>Laden…</p> : <TijdlijnWeergave momenten={momenten} statusLabels={tabelConfig.tijdlijn?.statusLabels} />}
      </div>
    );
  }

  return (
    <div>
      {!isEmbed && (
        <div style={{ display: "flex", alignItems: "center", gap: "1rem", marginBottom: "1rem" }}>
          <Link to="/" style={{ color: "var(--cg-blauw)", textDecoration: "none" }}>
            ← Terug
          </Link>
          <h2 className="utrecht-heading-2" style={{ margin: 0 }}>
            {typeMeta.klassenaam || typeMeta.typenaam}
          </h2>
          <WeergaveKiezer alternatieven={wd.alternatieven} huidigId={wd.weergaveDefinitie?.id} />
        </div>
      )}

      {/* Zoekbalk */}
      <div style={{ marginBottom: "0.75rem" }}>
        <input
          type="search"
          value={globalFilter}
          onChange={(e) => setGlobalFilter(e.target.value)}
          placeholder="Zoeken in alle kolommen…"
          className="utrecht-textbox"
          style={{ maxWidth: 400, width: "100%" }}
        />
      </div>

      {(loading || wdLoading) && (
        <div style={{ padding: "0.5rem 0", color: "var(--cg-donkergrijs)" }}>Laden…</div>
      )}

      <div style={{ overflowX: "auto" }}>
        <table className="utrecht-table" style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id} className="utrecht-table__header-row">
                {hg.headers.map((header) => (
                  <th
                    key={header.id}
                    className="utrecht-table__header-cell"
                    style={{
                      cursor: header.column.getCanSort() ? "pointer" : "default",
                      whiteSpace: "nowrap",
                      userSelect: "none",
                      width: header.column.getSize() !== 150 ? header.column.getSize() : undefined,
                    }}
                    onClick={header.column.getToggleSortingHandler()}
                  >
                    {flexRender(header.column.columnDef.header, header.getContext())}
                    {header.column.getIsSorted() === "asc" && (
                      <span className="cg-sort-indicator">▲</span>
                    )}
                    {header.column.getIsSorted() === "desc" && (
                      <span className="cg-sort-indicator">▼</span>
                    )}
                  </th>
                ))}
              </tr>
            ))}
            {/* Filter rij per kolom */}
            <tr>
              {table.getHeaderGroups()[0]?.headers.map((header) => (
                <th
                  key={`filter-${header.id}`}
                  style={{ padding: "4px 6px", background: "var(--cg-lichtgrijs)" }}
                >
                  {header.column.getCanFilter() ? (
                    <input
                      type="text"
                      value={header.column.getFilterValue() ?? ""}
                      onChange={(e) =>
                        header.column.setFilterValue(e.target.value || undefined)
                      }
                      placeholder="Filter…"
                      className="cg-kolomfilter"
                    />
                  ) : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.getRowModel().rows.length === 0 && !loading && (
              <tr>
                <td
                  colSpan={columns.length}
                  style={{
                    textAlign: "center",
                    padding: "1rem",
                    color: "var(--cg-donkergrijs)",
                  }}
                >
                  Geen records gevonden.
                </td>
              </tr>
            )}
            {table.getRowModel().rows.map((row, i) => (
              <tr
                key={row.id}
                className="utrecht-table__row cg-table-row-clickable"
                style={{ background: i % 2 === 1 ? "var(--cg-lichtgrijs)" : undefined }}
                onClick={() => handleRijKlik(row)}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleRijKlik(row);
                }}
              >
                {row.getVisibleCells().map((cell) => (
                  <td
                    key={cell.id}
                    className="utrecht-table__cell"
                    style={{ padding: "0.5rem 0.75rem" }}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Client-side paginering */}
      <div className="cg-pagination">
        <button
          className="utrecht-button utrecht-button--secondary-action"
          onClick={() => table.previousPage()}
          disabled={!table.getCanPreviousPage() || loading}
        >
          ← Vorige
        </button>
        <span className="cg-pagination__status">
          Pagina {table.getState().pagination.pageIndex + 1} van {table.getPageCount()}
          {" "}({table.getFilteredRowModel().rows.length} van {data.length} records)
        </span>
        <button
          className="utrecht-button utrecht-button--secondary-action"
          onClick={() => table.nextPage()}
          disabled={!table.getCanNextPage() || loading}
        >
          Volgende →
        </button>
        <select
          value={table.getState().pagination.pageSize}
          onChange={(e) =>
            setPagination((p) => ({ ...p, pageSize: Number(e.target.value), pageIndex: 0 }))
          }
          className="cg-pagination__grootte"
          aria-label="Rijen per pagina"
        >
          {[10, 25, 50, 100].map((n) => (
            <option key={n} value={n}>{n} per pagina</option>
          ))}
        </select>
      </div>
    </div>
  );
}
