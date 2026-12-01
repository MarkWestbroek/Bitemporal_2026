import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useLocation } from "react-router";
import { Tree } from "react-arborist";
import { useSchema } from "../../context/SchemaContext";

/* ── Iconen per knooptype ────────────────────────────────── */
const ICONS = {
  domain: "📁",
  categorie: "📂",
  entiteit: "📦",
  referentielijstItem: "📌",
};

/* ── Boomdata bouwen uit inhoudNavigatieGroepen ──────────── */
function buildTree(groepen) {
  return groepen.map((groep) => {
    const children = [];

    if (groep.entiteiten.length > 0) {
      children.push({
        id: `cat_ent_${groep.domein}`,
        name: `ENT-en (${groep.entiteiten.length})`,
        nodeType: "categorie",
        children: groep.entiteiten.map((meta) => ({
          id: meta.typenaam,
          name: meta.klassenaam || meta.typenaam,
          nodeType: "entiteit",
          kleur: meta.kleur,
          padnaam: meta.padnaam || meta.meervoud || meta.veldnaam,
        })),
      });
    }

    if (groep.referentielijstItems.length > 0) {
      children.push({
        id: `cat_ref_${groep.domein}`,
        name: `Referentielijst-items (${groep.referentielijstItems.length})`,
        nodeType: "categorie",
        children: groep.referentielijstItems.map((meta) => ({
          id: meta.typenaam,
          name: meta.klassenaam || meta.typenaam,
          nodeType: "referentielijstItem",
          kleur: meta.kleur,
          padnaam: meta.padnaam || meta.meervoud || meta.veldnaam,
        })),
      });
    }

    return {
      id: `domain_${groep.domein}`,
      name: groep.domein,
      nodeType: "domain",
      children,
    };
  });
}

/* ── Node-renderer (licht thema) ─────────────────────────── */
function TreeNode({ node, style }) {
  const navigate = useNavigate();
  const location = useLocation();
  const isLeaf = !node.children || node.children.length === 0;
  const pad = node.data.padnaam;
  const isActive = isLeaf && pad && location.hash === `#/t/${pad}`;

  const handleClick = () => {
    if (isLeaf && pad) {
      navigate(`/t/${pad}`);
    } else {
      node.toggle();
    }
  };

  return (
    <div
      className={`cg-tree-node${isActive ? " cg-tree-node--active" : ""}`}
      style={{ ...style, paddingLeft: node.level * 16 + 8 }}
      onClick={handleClick}
    >
      {/* Chevron voor folders */}
      {!isLeaf ? (
        <span
          className="cg-tree-node__chevron"
          onClick={(e) => { e.stopPropagation(); node.toggle(); }}
        >
          {node.isOpen ? "▾" : "▸"}
        </span>
      ) : (
        <span className="cg-tree-node__chevron-spacer" />
      )}

      {/* Icoon */}
      <span className="cg-tree-node__icon">
        {ICONS[node.data.nodeType] || "•"}
      </span>

      {/* Kleurbol voor entiteiten/ref-items */}
      {node.data.kleur && (
        <span
          className="cg-tree-node__color-dot"
          style={{ background: node.data.kleur }}
        />
      )}

      {/* Label */}
      <span className="cg-tree-node__label">{node.data.name}</span>
    </div>
  );
}

/* ── Zijbalk: vastpinnen of automatisch verbergen, en breedte slepen ──
 * Zelfde gedrag als de zijpanelen van de Studio (studio/SidePanel.jsx), in de Common Ground-stijl:
 *   • vastgepind (standaard): de zijbalk neemt ruimte in; sleep de rechterrand voor de breedte;
 *   • losgemaakt: alleen een smalle rail; aanwijzen toont de zijbalk als overlay over de inhoud,
 *     die na het verlaten weer inklapt. Prettig voor wie vooral in één lijst werkt.
 * Stand en breedte blijven per browser bewaard (localStorage). */
const OPSLAG_VAST = "inhoud.zijbalk.vast";
const OPSLAG_BREEDTE = "inhoud.zijbalk.breedte";
const MIN_BREEDTE = 180;
const MAX_BREEDTE = 600;
const VERBERG_VERTRAGING = 350; // ms voordat de overlay weer inklapt

function leesOpslag(sleutel, standaard) {
  try {
    const w = window.localStorage.getItem(sleutel);
    return w == null ? standaard : JSON.parse(w);
  } catch {
    return standaard;
  }
}
function schrijfOpslag(sleutel, waarde) {
  try { window.localStorage.setItem(sleutel, JSON.stringify(waarde)); } catch { /* privémodus e.d. */ }
}

/**
 * EditorNavigatie — zijbalk met in-/uitklapbare boom per domein.
 * Gebruikt react-arborist met een licht thema. Vast te pinnen of automatisch te verbergen,
 * en in breedte te verslepen.
 */
export default function EditorNavigatie() {
  const { inhoudNavigatieGroepen, loading } = useSchema();
  const treeRef = useRef(null);
  const [vast, setVast] = useState(() => leesOpslag(OPSLAG_VAST, true) !== false);
  const [breedte, setBreedte] = useState(() => {
    const b = Number(leesOpslag(OPSLAG_BREEDTE, 240));
    return Number.isFinite(b) ? Math.min(MAX_BREEDTE, Math.max(MIN_BREEDTE, b)) : 240;
  });
  const [overlayOpen, setOverlayOpen] = useState(false);
  const verbergTimer = useRef(null);

  useEffect(() => () => clearTimeout(verbergTimer.current), []);
  useEffect(() => { schrijfOpslag(OPSLAG_VAST, vast); if (vast) setOverlayOpen(false); }, [vast]);
  useEffect(() => { schrijfOpslag(OPSLAG_BREEDTE, breedte); }, [breedte]);

  const toon = useCallback(() => { clearTimeout(verbergTimer.current); setOverlayOpen(true); }, []);
  const plansVerberg = useCallback(() => {
    clearTimeout(verbergTimer.current);
    verbergTimer.current = setTimeout(() => setOverlayOpen(false), VERBERG_VERTRAGING);
  }, []);

  const startResize = useCallback((e) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = breedte;
    const onMove = (ev) => setBreedte(Math.min(MAX_BREEDTE, Math.max(MIN_BREEDTE, startW + ev.clientX - startX)));
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, [breedte]);

  const treeData = useMemo(
    () => buildTree(inhoudNavigatieGroepen),
    [inhoudNavigatieGroepen]
  );

  const paneel = (overlay) => (
    <nav
      className={`cg-editor-sidebar${overlay ? " cg-editor-sidebar--overlay" : ""}`}
      aria-label="Registerinhoud navigatie"
      style={{ width: breedte }}
      onMouseEnter={overlay ? toon : undefined}
      onMouseLeave={overlay ? plansVerberg : undefined}
    >
      <div className="cg-editor-sidebar__heading cg-editor-sidebar__kop">
        <span>Inhoud per domein</span>
        <button
          type="button"
          className={`cg-editor-sidebar__pin${vast ? " is-vast" : ""}`}
          onClick={() => setVast((v) => !v)}
          title={vast ? "Losmaken: zijbalk automatisch verbergen" : "Vastpinnen"}
          aria-pressed={vast}
        >
          {vast ? "📌" : "📍"}
        </button>
      </div>
      {loading && <div style={{ padding: "0.5rem 1rem", fontSize: "0.875rem" }}>Schema laden…</div>}
      {!loading && inhoudNavigatieGroepen.length === 0 && (
        <div style={{ padding: "0.5rem 1rem", fontSize: "0.875rem", color: "var(--cg-donkergrijs)" }}>
          Geen inhoudstypen gevonden.
        </div>
      )}

      {!loading && treeData.length > 0 && (
        <div className="cg-editor-tree">
          <Tree
            ref={treeRef}
            data={treeData}
            openByDefault={true}
            indent={16}
            rowHeight={30}
            width={breedte - 2}
            height={window.innerHeight - 140}
            disableDrag
            disableDrop
          >
            {TreeNode}
          </Tree>
        </div>
      )}
      <div
        className="cg-editor-sidebar__splitter"
        onMouseDown={startResize}
        role="separator"
        aria-orientation="vertical"
        aria-label="Breedte van de zijbalk"
        title="Sleep om de breedte te veranderen"
      />
    </nav>
  );

  if (vast) return paneel(false);

  return (
    <>
      <div
        className="cg-editor-rail"
        onMouseEnter={toon}
        onMouseLeave={plansVerberg}
        onClick={toon}
        title="Inhoud per domein — wijs aan om te tonen"
      >
        <span aria-hidden="true">›</span>
        <span className="cg-editor-rail__label">Inhoud</span>
      </div>
      {overlayOpen && paneel(true)}
    </>
  );
}
