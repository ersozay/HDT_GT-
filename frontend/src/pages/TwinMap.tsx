import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { api, PolygonClassRow, LatLonResult, MapLayerMeta, MapMeta } from "../api/client";
import Spinner from "../components/Spinner";
import { CLASS_IDS, triggerClasses } from "../triggerClasses";
import { useLang, numLocale, lithoName, Lang } from "../i18n";
import { dnJibson, triggerClass, pgaJoynerBoore, distanceKm, radiusForPga } from "../twinPhysics";

type Cls = 1 | 2 | 3 | 4;
type Scen = "real" | "custom" | "fixed";
type Sel = { kind: "inv"; id: number } | { kind: "pt"; lat: number; lon: number } | null;

const KEY = import.meta.env.VITE_MAPTILER_KEY as string | undefined;
const STYLES = [
  { id: "outdoor-v2", label: "Arazi", en: "Terrain" },
  { id: "hybrid", label: "Uydu", en: "Satellite" },
  { id: "topo-v2", label: "Topo", en: "Topo" },
  { id: "dataviz-dark", label: "Koyu", en: "Dark" },
];
// USGS ShakeMap episantrları
const EPICENTERS = [
  { name: "Pazarcık Mw 7.8", lon: 37.0143, lat: 37.2256 },
  { name: "Elbistan Mw 7.5", lon: 37.1962, lat: 38.0106 },
];
const PGA_BINS = ["<0.2 g", "0.2–0.4 g", "0.4–0.6 g", "≥0.6 g"];
const pgaBin = (g: number) => (g < 0.2 ? 0 : g < 0.4 ? 1 : g < 0.6 ? 2 : 3);
const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);
let LOC = "tr-TR"; // TwinMap her render'da dile göre ayarlar
const fmt = (v: number | null | undefined, d = 2) =>
  v == null || !Number.isFinite(v) ? (v === Infinity ? "∞" : "–") : v.toLocaleString(LOC, { maximumFractionDigits: d });

// MapTiler anahtarı yoksa OSM raster altlığı
const styleFor = (id: string): string | maplibregl.StyleSpecification =>
  KEY
    ? `https://api.maptiler.com/maps/${id}/style.json?key=${KEY}`
    : {
        version: 8,
        sources: { osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, attribution: "© OpenStreetMap" } },
        layers: [{ id: "osm", type: "raster", source: "osm" }],
      };

// Leaflet sırası [[güney, batı], [kuzey, doğu]] → MapLibre köşeleri
const corners = (b: [[number, number], [number, number]]): [[number, number], [number, number], [number, number], [number, number]] => [
  [b[0][1], b[1][0]], [b[1][1], b[1][0]], [b[1][1], b[0][0]], [b[0][1], b[0][0]],
];

function explain(cls: Cls, pga: number, ky: number, dn: number, lang: Lang) {
  const P = fmt(pga), K = fmt(ky);
  if (lang === "en") {
    if (cls === 4) return `Shaking (${P} g) is well below the critical acceleration the slope can withstand (Kᵧ = ${K} g). The earthquake alone will not move it; other factors such as water, lithology or prior damage are needed.`;
    if (cls === 3) return `Shaking (${P} g) is very close to the critical acceleration (Kᵧ = ${K} g). A little water or weak ground is enough to start sliding.`;
    if (ky <= 0.02) return `The slope is marginal even without an earthquake (Kᵧ ≈ ${K} g, static safety ≈ 1). Even the smallest shaking (${P} g) moves it; Dₙ reaches the physical upper bound (${fmt(dn, 0)} cm).`;
    const tail = cls === 1 ? "This is above the 10 cm landslide threshold." : "Sliding stays below the 10 cm threshold; a movement worth monitoring.";
    return `Shaking (${P} g) exceeds the critical acceleration (Kᵧ = ${K} g). The slope is expected to slide about ${fmt(dn, 1)} cm. ${tail}`;
  }
  if (cls === 4) return `Sarsıntı (${P} g), yamacın dayanabildiği kritik ivmenin (Kᵧ = ${K} g) belirgin altında. Deprem tek başına kaydırmaz; su, litoloji ya da önceki hasar gibi başka etkenler gerekir.`;
  if (cls === 3) return `Sarsıntı (${P} g) kritik ivmeye (Kᵧ = ${K} g) çok yakın. Biraz su ya da zayıf zemin kaymayı başlatmaya yeter.`;
  if (ky <= 0.02) return `Yamaç deprem olmadan da sınırda (Kᵧ ≈ ${K} g, statik güvenlik ≈ 1). En küçük sarsıntı (${P} g) bile kaydırır; Dₙ fiziksel üst sınıra (${fmt(dn, 0)} cm) ulaşıyor.`;
  const tail = cls === 1 ? "Bu, 10 cm heyelan eşiğinin üstünde." : "Kayma 10 cm eşiğinin altında, izlenmesi gereken bir hareket.";
  return `Sarsıntı (${P} g) kritik ivmeyi (Kᵧ = ${K} g) aşıyor. Yamacın yaklaşık ${fmt(dn, 1)} cm kayması bekleniyor. ${tail}`;
}

export default function TwinMap() {
  const { lang, t, tb } = useLang();
  const en = lang === "en";
  LOC = numLocale(lang);
  const TRIGGER_CLASSES = triggerClasses(lang);
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [styleVer, setStyleVer] = useState(0);
  const [styleId, setStyleId] = useState(KEY ? "outdoor-v2" : "osm");

  const [rows, setRows] = useState<PolygonClassRow[] | null>(null);
  const [inv, setInv] = useState<GeoJSON.FeatureCollection | null>(null);
  const [faults, setFaults] = useState<GeoJSON.FeatureCollection | null>(null);
  const [pgaMeta, setPgaMeta] = useState<MapLayerMeta | null>(null);
  const [susMeta, setSusMeta] = useState<MapMeta | null>(null);
  const [err, setErr] = useState(false);

  const [scen, setScen] = useState<Scen>("real");
  const [mw, setMw] = useState(7.0);
  const [epi, setEpi] = useState<[number, number]>([EPICENTERS[0].lon, EPICENTERS[0].lat]);
  const [pgaFixed, setPgaFixed] = useState(0.3);
  const [pickEpi, setPickEpi] = useState(false);
  const [show3d, setShow3d] = useState(false);
  const [showPga, setShowPga] = useState(true);
  const [showSus, setShowSus] = useState(false);
  const [showFaults, setShowFaults] = useState(true);
  const [hidden, setHidden] = useState<Set<Cls>>(new Set());

  const [sel, setSel] = useState<Sel>(null);
  const [pt, setPt] = useState<(LatLonResult & { scenPga: number; cls: Cls }) | null>(null);
  const [ptBusy, setPtBusy] = useState(false);
  const [ptErr, setPtErr] = useState("");
  const [qLat, setQLat] = useState("");
  const [qLon, setQLon] = useState("");
  const [qId, setQId] = useState("");

  const pickRef = useRef(pickEpi);
  pickRef.current = pickEpi;

  useEffect(() => {
    api.polygonClasses().then((d) => setRows(d.rows)).catch(() => setErr(true));
    api.inventoryGeojson().then(setInv).catch(() => setErr(true));
    api.faultsGeojson().then(setFaults).catch(() => {});
    api.mapLayerMeta("pga_g").then(setPgaMeta).catch(() => {});
    api.mapMeta().then(setSusMeta).catch(() => {});
  }, []);

  const scenarioPga = (lon: number, lat: number, real: number) =>
    scen === "fixed" ? pgaFixed : scen === "custom" ? pgaJoynerBoore(mw, distanceKm(lon, lat, epi[0], epi[1])) : real;

  // Her poligon için senaryo sonucu: gerçek olayda scripts/25 (zaman-tanım Dₙ), senaryoda Jibson 2007
  const results = useMemo(() => {
    if (!rows) return [];
    return rows.map((r) => {
      if (scen === "real") return { id: r.polygon_id, pga: r.pga_g, dn: r.dn_cm, cls: r.trigger_class as Cls };
      // shortcut: özel depremde merkez uzaklığı kullanılır, uzun kırılmalarda (Mw 7+) PGA'yı düşük verir; fay izi eklenirse düzelir
      const pga = scenarioPga(r.lon, r.lat, r.pga_g);
      const dn = dnJibson(r.ky_g, pga);
      return { id: r.polygon_id, pga, dn, cls: triggerClass(dn, pga, r.ky_g) };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, scen, mw, epi, pgaFixed]);
  const resById = useMemo(() => new Map(results.map((r) => [r.id, r])), [results]);
  const rowById = useMemo(() => new Map((rows ?? []).map((r) => [r.polygon_id, r])), [rows]);

  const counts = useMemo(() => {
    const c: Record<Cls, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    results.forEach((r) => c[r.cls]++);
    return c;
  }, [results]);
  const chart = useMemo(() => {
    const d = PGA_BINS.map((bin) => ({ bin, c1: 0, c2: 0, c3: 0, c4: 0 }));
    results.forEach((r) => d[pgaBin(r.pga)][`c${r.cls}` as "c1"]++);
    return d;
  }, [results]);

  // ---- harita kurulumu ----
  useEffect(() => {
    if (!box.current || mapRef.current) return;
    const map = new maplibregl.Map({ container: box.current, style: styleFor(styleId), bounds: [35.7, 35.9, 39.3, 38.7], fitBoundsOptions: { padding: 20 } });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    map.addControl(new maplibregl.ScaleControl(), "bottom-right");
    map.on("style.load", () => setStyleVer((v) => v + 1));
    map.on("click", (e) => {
      if (pickRef.current) {
        setEpi([e.lngLat.lng, e.lngLat.lat]);
        setPickEpi(false);
        return;
      }
      const layers = ["ls-fill", "ls-pt"].filter((l) => map.getLayer(l));
      const f = map.queryRenderedFeatures(e.point, { layers })[0];
      if (f) setSel({ kind: "inv", id: Number(f.properties?.id ?? f.id) });
      else setSel({ kind: "pt", lat: e.lngLat.lat, lon: e.lngLat.lng });
    });
    for (const l of ["ls-fill", "ls-pt"]) {
      map.on("mouseenter", l, () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", l, () => (map.getCanvas().style.cursor = ""));
    }
    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Stil her yüklendiğinde kaynak/katmanları ekle (stil değişince silinirler)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleVer || !inv || !rows) return;
    const before = map.getStyle().layers?.find((l) => l.type === "symbol")?.id;
    const add = (id: string, src: maplibregl.SourceSpecification) => { if (!map.getSource(id)) map.addSource(id, src); };
    if (KEY) add("dem", { type: "raster-dem", url: `https://api.maptiler.com/tiles/terrain-rgb-v2/tiles.json?key=${KEY}` });
    if (pgaMeta && !map.getLayer("pga")) {
      add("pga", { type: "image", url: api.mapLayerUrl("pga_g"), coordinates: corners(pgaMeta.bounds) });
      map.addLayer({ id: "pga", type: "raster", source: "pga", paint: { "raster-opacity": 0.45 } }, before);
    }
    if (susMeta && !map.getLayer("sus")) {
      add("sus", { type: "image", url: api.overlayUrl(), coordinates: corners(susMeta.bounds) });
      map.addLayer({ id: "sus", type: "raster", source: "sus", paint: { "raster-opacity": 0.6 } }, before);
    }
    if (faults && !map.getLayer("fault-line")) {
      add("faults", { type: "geojson", data: faults });
      map.addLayer({ id: "fault-line", type: "line", source: "faults", filter: ["==", ["get", "kind"], "active_fault"],
        paint: { "line-color": "#1f2937", "line-width": 1.2, "line-dasharray": [3, 2], "line-opacity": 0.8 } }, before);
      map.addLayer({ id: "rupture-casing", type: "line", source: "faults", filter: ["==", ["get", "kind"], "rupture_2023"],
        paint: { "line-color": "#fff", "line-width": 6, "line-opacity": 0.85 } }, before);
      map.addLayer({ id: "rupture-line", type: "line", source: "faults", filter: ["==", ["get", "kind"], "rupture_2023"],
        paint: { "line-color": "#3d0008", "line-width": 3 } }, before);
    }
    add("rings", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    if (!map.getLayer("rings")) map.addLayer({ id: "rings", type: "line", source: "rings", paint: { "line-color": ["get", "col"], "line-width": 2, "line-dasharray": [3, 2] } });
    add("ls", { type: "geojson", data: inv, promoteId: "id" });
    add("ls-pts", { type: "geojson", data: { type: "FeatureCollection", features: rows.map((r) => ({
      type: "Feature", id: r.polygon_id, properties: { id: r.polygon_id, area: r.area_ha * 1e4 }, geometry: { type: "Point", coordinates: [r.lon, r.lat] } })) } });
    const color: maplibregl.ExpressionSpecification = ["coalesce", ["feature-state", "color"], "#888"];
    const vis = (on: number, off: number): maplibregl.ExpressionSpecification => ["case", ["boolean", ["feature-state", "hidden"], false], off, on];
    if (!map.getLayer("ls-fill")) {
      map.addLayer({ id: "ls-fill", type: "fill", source: "ls", minzoom: 10, paint: { "fill-color": color, "fill-opacity": vis(0.6, 0.04) } });
      map.addLayer({ id: "ls-line", type: "line", source: "ls", minzoom: 10, paint: { "line-color": color, "line-width": 1.6, "line-opacity": vis(1, 0.1) } });
      map.addLayer({ id: "ls-pt", type: "circle", source: "ls-pts", maxzoom: 12, paint: {
        "circle-color": color,
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, ["min", 10, ["+", 2.2, ["/", ["sqrt", ["get", "area"]], 300]]], 11, ["min", 16, ["+", 4, ["/", ["sqrt", ["get", "area"]], 80]]]],
        "circle-opacity": vis(0.9, 0.05), "circle-stroke-color": "#fff", "circle-stroke-width": 0.6, "circle-stroke-opacity": vis(0.7, 0),
      } });
    }
    if (show3d && KEY) map.setTerrain({ source: "dem", exaggeration: 1.6 });
  }, [styleVer, inv, rows, faults, pgaMeta, susMeta, show3d]);

  // Sınıf renkleri ve gizleme
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getSource("ls") || !map.getSource("ls-pts")) return;
    for (const r of results) {
      const st = { color: TRIGGER_CLASSES[r.cls].color, hidden: hidden.has(r.cls) };
      map.setFeatureState({ source: "ls", id: String(r.id) }, st);
      map.setFeatureState({ source: "ls-pts", id: r.id }, st);
    }
  }, [results, hidden, styleVer, inv, rows]);

  // Katman görünürlüğü
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const setVis = (id: string, on: boolean) => map.getLayer(id) && map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    setVis("pga", showPga && scen === "real");
    setVis("sus", showSus);
    ["fault-line", "rupture-casing", "rupture-line"].forEach((id) => setVis(id, showFaults));
  }, [showPga, showSus, showFaults, scen, styleVer, pgaMeta, susMeta, faults, inv, rows]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleVer || !KEY) return;
    if (show3d) { map.setTerrain({ source: "dem", exaggeration: 1.6 }); map.easeTo({ pitch: 60, duration: 800 }); }
    else { map.setTerrain(null); map.easeTo({ pitch: 0, duration: 800 }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show3d]);

  useEffect(() => {
    const map = mapRef.current;
    if (map && styleVer) map.setStyle(styleFor(styleId), { diff: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleId]);

  // Eş-PGA halkaları (özel deprem)
  useEffect(() => {
    const src = mapRef.current?.getSource("rings") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    const feats: GeoJSON.Feature[] = [];
    if (scen === "custom") {
      for (const [lv, col] of [[0.1, "#f59e0b"], [0.2, "#ea580c"], [0.4, "#b91c1c"]] as [number, string][]) {
        const d = radiusForPga(mw, lv);
        if (d == null) continue;
        const ring = Array.from({ length: 97 }, (_, i) => {
          const a = (2 * Math.PI * i) / 96;
          return [epi[0] + (d * Math.sin(a)) / (111.195 * Math.cos((epi[1] * Math.PI) / 180)), epi[1] + (d * Math.cos(a)) / 111.195];
        });
        feats.push({ type: "Feature", properties: { col }, geometry: { type: "LineString", coordinates: ring } });
      }
    }
    src.setData({ type: "FeatureCollection", features: feats });
  }, [scen, mw, epi, styleVer, inv, rows]);

  // Episantr işaretleri
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const mk = (color: string, title: string) => {
      const el = document.createElement("div");
      el.style.cssText = `width:18px;height:18px;border-radius:50%;background:#fff;border:4px solid ${color};box-shadow:0 0 0 6px ${color}55;`;
      el.title = title;
      return el;
    };
    const markers: maplibregl.Marker[] = [];
    if (scen === "real") {
      EPICENTERS.forEach((e) => markers.push(new maplibregl.Marker({ element: mk("#dc2626", e.name) }).setLngLat([e.lon, e.lat])
        .setPopup(new maplibregl.Popup({ offset: 14 }).setText(en ? `${e.name} epicentre` : `${e.name} episantrı`)).addTo(map)));
    } else if (scen === "custom") {
      const m = new maplibregl.Marker({ element: mk("#0ea5e9", t("Senaryo merkezi (sürükle)", "Scenario epicentre (drag)")), draggable: true }).setLngLat(epi).addTo(map);
      m.on("dragend", () => { const p = m.getLngLat(); setEpi([p.lng, p.lat]); });
      markers.push(m);
    }
    return () => markers.forEach((m) => m.remove());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scen, epi, lang]);

  // Seçilen nokta: backend (PINN + DEM + litoloji) → senaryo PGA ile yeniden tahmin
  useEffect(() => {
    if (sel?.kind !== "pt") { setPt(null); return; }
    let live = true;
    setPtBusy(true); setPtErr("");
    (async () => {
      const base = await api.mapPoint(sel.lat, sel.lon);
      if (!base.in_bounds) throw new Error(t("Nokta çalışma alanının dışında.", "Point is outside the study area."));
      const scenPga = scenarioPga(sel.lon, sel.lat, base.pga);
      const res = scen === "real" ? base : { ...base, ...(await api.predictPoint({
        slope: base.slope, elevation: base.elevation, aspect: base.aspect, litho_id: base.litho_id, pga: scenPga })) };
      if (live) setPt({ ...res, scenPga, cls: triggerClass(res.dn_cm, scenPga, res.ky) });
    })()
      .catch((e) => live && setPtErr(e instanceof Error ? e.message : t("Tahmin alınamadı.", "Prediction failed.")))
      .finally(() => live && setPtBusy(false));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, scen, mw, epi, pgaFixed]);

  // Seçili nokta işareti
  useEffect(() => {
    const map = mapRef.current;
    if (!map || sel?.kind !== "pt") return;
    const el = document.createElement("div");
    el.style.cssText = `width:16px;height:16px;border-radius:50%;border:3px solid #fff;background:${pt ? TRIGGER_CLASSES[pt.cls].color : "#64748b"};box-shadow:0 0 8px #0008;`;
    const m = new maplibregl.Marker({ element: el }).setLngLat([sel.lon, sel.lat]).addTo(map);
    return () => { m.remove(); };
  }, [sel, pt]);

  const flyToId = (id: number) => {
    const f = inv?.features.find((x) => String(x.properties?.id) === String(id));
    const map = mapRef.current;
    if (!f || !map) return;
    const g = f.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon;
    const pts = (g.type === "MultiPolygon" ? g.coordinates.flat(2) : g.coordinates.flat(1)) as number[][];
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    map.fitBounds([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], { padding: 120, maxZoom: 16, duration: 1200 });
  };
  const goId = () => { if (qId !== "") { setSel({ kind: "inv", id: +qId }); flyToId(+qId); } };

  const toggleCls = (k: Cls) => setHidden((h) => { const s = new Set(h); if (s.has(k)) s.delete(k); else s.add(k); return s; });

  if (err) return <div className="card p-5 text-sm text-rose-500">{t("Harita verisi alınamadı. Backend çalışıyor mu ve", "Could not load map data. Is the backend running and has")} <code>scripts/25_polygon_classes.py</code> {t("çalıştırıldı mı?", "been run?")}</div>;

  const n = results.length;
  const eq = counts[1] + counts[2];
  const invSel = sel?.kind === "inv" ? rowById.get(sel.id) : undefined;
  const invRes = sel?.kind === "inv" ? resById.get(sel.id) : undefined;
  const seg = (on: boolean) => `flex-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${on ? "bg-brand-600 text-white" : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"}`;
  const chip = "flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/90 px-2.5 py-1.5 text-xs text-slate-700 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/85 dark:text-slate-200";
  const input = "w-full rounded-lg border border-slate-200 bg-transparent px-2 py-1.5 text-sm dark:border-slate-700";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{t("Dijital İkiz Haritası", "Digital Twin Map")}</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t("Bir deprem seç, 2.596 heyelanın hangisinin kayacağını gör. Haritada herhangi bir noktaya tıkla, o nokta aynı depremle simüle edilsin.", "Pick an earthquake and see which of the 2,596 landslides would slide. Click anywhere on the map to simulate that point with the same earthquake.")}
          </p>
        </div>
        <Link to="/map/katmanlar" className="text-xs text-brand-600 underline dark:text-brand-300">{t("Katman haritası (litoloji, yağış, animasyon) →", "Layer map (lithology, rainfall, animation) →")}</Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        {/* Harita */}
        <div className="relative h-[72vh] min-h-[460px] overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
          <div ref={box} className="h-full w-full" />
          {!rows && <div className="absolute inset-0 grid place-items-center bg-slate-950/40"><Spinner label={t("Envanter yükleniyor…", "Loading inventory…")} /></div>}
          <div className="absolute left-3 top-3 z-10 flex flex-wrap gap-2">
            {KEY && (
              <div className={`${chip} gap-0.5 p-1`}>
                {STYLES.map((s) => (
                  <button key={s.id} onClick={() => setStyleId(s.id)} className={`rounded-md px-2 py-1 ${styleId === s.id ? "bg-brand-600 text-white" : ""}`}>{en ? s.en : s.label}</button>
                ))}
              </div>
            )}
            {KEY && <label className={chip}><input type="checkbox" checked={show3d} onChange={(e) => setShow3d(e.target.checked)} />{t("3B arazi", "3D terrain")}</label>}
            <label className={chip}><input type="checkbox" checked={showPga} onChange={(e) => setShowPga(e.target.checked)} />PGA</label>
            <label className={chip}><input type="checkbox" checked={showSus} onChange={(e) => setShowSus(e.target.checked)} />{t("PINN duyarlılık", "PINN susceptibility")}</label>
            <label className={chip}><input type="checkbox" checked={showFaults} onChange={(e) => setShowFaults(e.target.checked)} />{t("Fay + 2023 kırığı", "Faults + 2023 rupture")}</label>
          </div>
          <div className="absolute bottom-8 left-3 z-10 w-[270px] rounded-lg border border-slate-200 bg-white/90 p-3 text-xs text-slate-700 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/85 dark:text-slate-200">
            <div className="mb-1 font-semibold">{t("Deprem tetikleme sınıfı", "Seismic trigger class")}</div>
            {CLASS_IDS.map((k) => (
              <button key={k} onClick={() => toggleCls(k)} className={`flex w-full items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 ${hidden.has(k) ? "opacity-35" : ""}`}>
                <span className="h-3 w-3 flex-none rounded-sm" style={{ background: TRIGGER_CLASSES[k].color }} />
                {TRIGGER_CLASSES[k].label}<span className="ml-auto tabular-nums text-slate-400">{counts[k]}</span>
              </button>
            ))}
            {showPga && scen === "real" && pgaMeta?.gradient && (
              <>
                <div className="mt-2">PGA (g), USGS ShakeMap</div>
                <div className="mt-1 h-2 rounded" style={{ background: `linear-gradient(90deg, ${pgaMeta.gradient.join(",")})` }} />
                <div className="flex justify-between text-[10px] text-slate-400"><span>{fmt(pgaMeta.vmin)}</span><span>{fmt(pgaMeta.vmax)}</span></div>
              </>
            )}
            {scen === "custom" && <div className="mt-2 text-[11px] text-slate-400">{t("Kesikli halkalar: 0,1 / 0,2 / 0,4 g eş-PGA", "Dashed rings: 0.1 / 0.2 / 0.4 g iso-PGA")}</div>}
          </div>
        </div>

        {/* Panel */}
        <div className="space-y-4 lg:max-h-[72vh] lg:overflow-y-auto lg:pr-1">
          <div className="card p-4">
            <h3 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">{t("1 · Deprem senaryosu", "1 · Earthquake scenario")}</h3>
            <div className="flex gap-1 rounded-lg border border-slate-200 p-1 dark:border-slate-700">
              <button className={seg(scen === "real")} onClick={() => setScen("real")}>{t("6 Şubat (gerçek)", "6 Feb (real)")}</button>
              <button className={seg(scen === "custom")} onClick={() => setScen("custom")}>{t("Kendi depremim", "Custom quake")}</button>
              <button className={seg(scen === "fixed")} onClick={() => setScen("fixed")}>{t("Sabit PGA", "Fixed PGA")}</button>
            </div>
            {scen === "real" && (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{t("USGS ShakeMap PGA ve AFAD kayıtlarıyla zaman-tanım Newmark (scripts/13, 25).", "USGS ShakeMap PGA and time-domain Newmark with AFAD records (scripts/13, 25).")}</p>
            )}
            {scen === "custom" && (
              <div className="mt-3 space-y-2 text-xs text-slate-500 dark:text-slate-400">
                <label className="block">{t("Büyüklük", "Magnitude")} <b className="text-slate-800 dark:text-white">Mw {mw.toFixed(1)}</b>
                  <input type="range" className="input-range" min={5} max={8} step={0.1} value={mw} onChange={(e) => setMw(+e.target.value)} /></label>
                <div className="grid grid-cols-2 gap-2">
                  <label>{t("Enlem", "Latitude")}<input className={input} type="number" step={0.001} value={epi[1].toFixed(4)} onChange={(e) => +e.target.value && setEpi([epi[0], +e.target.value])} /></label>
                  <label>{t("Boylam", "Longitude")}<input className={input} type="number" step={0.001} value={epi[0].toFixed(4)} onChange={(e) => +e.target.value && setEpi([+e.target.value, epi[1]])} /></label>
                </div>
                <button onClick={() => setPickEpi((p) => !p)} className={`btn w-full border ${pickEpi ? "border-amber-500 bg-amber-500 text-black" : "border-brand-600 text-brand-600 dark:text-brand-300"}`}>
                  {pickEpi ? t("Haritaya tıkla…", "Click the map…") : t("Merkezi haritadan seç", "Pick epicentre on map")}
                </button>
                <p>{t("PGA: Joyner & Boore (1981), merkez uzaklığı. Dₙ: Jibson (2007), poligonun Kᵧ'si ile. Merkezi haritada sürükleyebilirsin.", "PGA: Joyner & Boore (1981), epicentral distance. Dₙ: Jibson (2007) with each polygon's Kᵧ. You can drag the epicentre on the map.")}</p>
              </div>
            )}
            {scen === "fixed" && (
              <label className="mt-3 block text-xs text-slate-500 dark:text-slate-400">PGA <b className="text-slate-800 dark:text-white">{pgaFixed.toFixed(2)} g</b>
                <input type="range" className="input-range" min={0.02} max={1.5} step={0.01} value={pgaFixed} onChange={(e) => setPgaFixed(+e.target.value)} />
                <span>{t('Bütün sahaya aynı ivme: "kaç g\'de kayar?"', 'Same acceleration everywhere: "at how many g does it slide?"')}</span></label>
            )}
          </div>

          <div className="card p-4">
            <h3 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">{t("2 · Sonuç", "2 · Result")}</h3>
            <div className="grid grid-cols-4 gap-1.5">
              {CLASS_IDS.map((k) => (
                <button key={k} onClick={() => toggleCls(k)} title={`${TRIGGER_CLASSES[k].rule} · ${t("haritada gizle/göster", "show/hide on map")}`}
                  className={`rounded-lg border border-slate-200 border-t-4 p-2 text-center dark:border-slate-700 ${hidden.has(k) ? "opacity-35" : ""}`} style={{ borderTopColor: TRIGGER_CLASSES[k].color }}>
                  <div className="text-lg font-bold" style={{ color: TRIGGER_CLASSES[k].color }}>{counts[k]}</div>
                  <div className="text-[10px] text-slate-400">{en ? `${pct(counts[k], n)}%` : `%${pct(counts[k], n)}`}</div>
                  <div className="text-[10px] leading-tight text-slate-500 dark:text-slate-400">{TRIGGER_CLASSES[k].short}</div>
                </button>
              ))}
            </div>
            <p className="mt-3 text-[13px] leading-relaxed text-slate-700 dark:text-slate-200">
              {en ? (
                <>In this scenario <b>{eq}</b> landslides ({pct(eq, n)}%) <b>slide from shaking alone</b>. <b>{counts[3]}</b> are at the threshold.
                For <b>{counts[4]}</b> landslides ({pct(counts[4], n)}%) the earthquake alone is not enough; other parameters need to be considered.</>
              ) : (
                <>Bu senaryoda <b>{eq}</b> heyelan (%{pct(eq, n)}) <b>yalnızca sarsıntıyla kayıyor</b>. <b>{counts[3]}</b> tanesi eşikte.
                <b> {counts[4]}</b> heyelanda (%{pct(counts[4], n)}) deprem tek başına yetmiyor, diğer parametrelere bakmak gerekiyor.</>
              )}
            </p>
            <div className="mt-3 h-40">
              <ResponsiveContainer>
                <BarChart data={chart} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#33415555" />
                  <XAxis dataKey="bin" tick={{ fontSize: 10, fill: "#94a3b8" }} />
                  <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                  {CLASS_IDS.map((k) => <Bar key={k} dataKey={`c${k}`} name={TRIGGER_CLASSES[k].label} stackId="a" fill={TRIGGER_CLASSES[k].color} />)}
                </BarChart>
              </ResponsiveContainer>
            </div>
            <Link to="/classes" className="mt-1 inline-block text-xs text-brand-600 underline dark:text-brand-300">{t("Tüm kırılımlar ve doğrulama (AUC 0,965) →", "All breakdowns and validation (AUC 0.965) →")}</Link>
          </div>

          <div className="card p-4">
            <h3 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">{t("3 · Nokta simülasyonu", "3 · Point simulation")}</h3>
            <div className="grid grid-cols-2 gap-2 text-xs text-slate-500">
              <label>{t("Enlem", "Latitude")}<input className={input} type="number" step={0.0001} placeholder={en ? "37.75" : "37,75"} value={qLat} onChange={(e) => setQLat(e.target.value)} /></label>
              <label>{t("Boylam", "Longitude")}<input className={input} type="number" step={0.0001} placeholder={en ? "37.98" : "37,98"} value={qLon} onChange={(e) => setQLon(e.target.value)} /></label>
              <button className="btn-primary px-3 py-1.5" onClick={() => {
                const lat = parseFloat(qLat), lon = parseFloat(qLon);
                if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
                mapRef.current?.flyTo({ center: [lon, lat], zoom: Math.max(mapRef.current.getZoom(), 12) });
                setSel({ kind: "pt", lat, lon });
              }}>{t("Koordinatı simüle et", "Simulate coordinate")}</button>
              <div className="flex gap-1">
                <input className={input} type="number" min={0} placeholder="ID 1327" value={qId} onChange={(e) => setQId(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") goId(); }} />
                <button className="btn-primary px-3 py-1.5" onClick={goId}>{t("Git", "Go")}</button>
              </div>
            </div>

            <div className="mt-3 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700">
              {!sel && <span className="text-slate-400">{t("Haritaya tıkla, koordinat ya da envanter ID'si gir.", "Click the map, or enter a coordinate or inventory ID.")}</span>}
              {sel?.kind === "inv" && !invSel && <span className="text-slate-400">{t(`ID ${sel.id} envanterde yok (0–2595).`, `ID ${sel.id} is not in the inventory (0–2595).`)}</span>}
              {invSel && invRes && (
                <SiteCard title={t(`Envanter ID ${invSel.polygon_id}`, `Inventory ID ${invSel.polygon_id}`)} cls={invRes.cls} text={explain(invRes.cls, invRes.pga, invSel.ky_g, invRes.dn, lang)} rows={[
                  [t("Koordinat", "Coordinate"), `${fmt(invSel.lat, 4)}, ${fmt(invSel.lon, 4)}`],
                  [t("Alan", "Area"), `${fmt(invSel.area_ha, 2)} ha`],
                  [t("Eğim", "Slope"), `${fmt(invSel.slope, 1)}°`],
                  [t("PGA (senaryo)", "PGA (scenario)"), `${fmt(invRes.pga)} g`],
                  [t("Kritik ivme Kᵧ", "Critical accel. Kᵧ"), `${fmt(invSel.ky_g)} g`],
                  [t("Kayma Dₙ", "Displacement Dₙ"), `${fmt(invRes.dn, 1)} cm`],
                  [t("Statik FS", "Static FS"), fmt(invSel.fs)],
                  [t("2023 kırığına", "To 2023 rupture"), `${fmt(invSel.dist_rupture_km, 1)} km`],
                  [t("Aktif faya", "To active fault"), `${fmt(invSel.dist_fault_km, 1)} km`],
                  [t("Tahmini tip", "Inferred type"), tb(invSel.shape_type)],
                ]} />
              )}
              {sel?.kind === "pt" && ptBusy && <Spinner label={t("Nokta hesaplanıyor…", "Computing point…")} />}
              {sel?.kind === "pt" && !ptBusy && ptErr && <span className="text-rose-500">{ptErr}</span>}
              {sel?.kind === "pt" && !ptBusy && pt && (
                <SiteCard title={t("Seçilen nokta", "Selected point")} cls={pt.cls} text={explain(pt.cls, pt.scenPga, pt.ky, pt.dn_cm, lang)} rows={[
                  [t("Koordinat", "Coordinate"), `${fmt(pt.lat, 4)}, ${fmt(pt.lon, 4)}`],
                  [t("Eğim", "Slope"), `${fmt(pt.slope, 1)}°`],
                  [t("Yükselti", "Elevation"), `${fmt(pt.elevation, 0)} m`],
                  [t("Litoloji", "Lithology"), lithoName(pt.litho_name, lang)],
                  [t("PGA (senaryo)", "PGA (scenario)"), `${fmt(pt.scenPga)} g`],
                  [t("Kritik ivme Kᵧ", "Critical accel. Kᵧ"), `${fmt(pt.ky)} g`],
                  [t("Kayma Dₙ", "Displacement Dₙ"), `${fmt(pt.dn_cm, 1)} cm`],
                  [t("Dijital ikiz (PINN) P", "Digital twin (PINN) P"), en ? `${Math.round(pt.p * 100)}%` : `%${Math.round(pt.p * 100)}`],
                ]} />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function SiteCard({ title, cls, text, rows }: { title: string; cls: Cls; text: string; rows: [string, string][] }) {
  const { lang } = useLang();
  const c = triggerClasses(lang)[cls];
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <b className="text-slate-800 dark:text-white">{title}</b>
        <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white" style={{ background: c.color }}>{c.label}</span>
      </div>
      <p className="mt-2 text-[13px] text-slate-600 dark:text-slate-300">{text}</p>
      <dl className="mt-2 grid grid-cols-2 gap-1.5">
        {rows.map(([k, v]) => (
          <div key={k} className="rounded-lg border border-slate-200 px-2 py-1 dark:border-slate-800">
            <dt className="text-[10px] text-slate-400">{k}</dt>
            <dd className="text-xs font-semibold text-slate-700 dark:text-slate-200">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
