import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { formatRupiahCompact, formatPercent } from "@/lib/format";

const DEFAULT_CENTER = [-2.3, 118.0];
const DEFAULT_ZOOM = 5;
const INDONESIA_BOUNDS = [
  [-15.5, 89.0],
  [11.5, 147.0],
];

// Format Leaflet: [lat, lon]
const PROVINCE_CENTERS = {
  11: { name: "Aceh", coords: [4.6951, 96.7494] },
  12: { name: "Sumatera Utara", coords: [2.1154, 99.1451] },
  13: { name: "Sumatera Barat", coords: [-0.7399, 100.8] },
  14: { name: "Riau", coords: [0.2933, 101.7068] },
  15: { name: "Jambi", coords: [-1.6101, 102.4381] },
  16: { name: "Sumatera Selatan", coords: [-3.3194, 104.7458] },
  17: { name: "Bengkulu", coords: [-3.5778, 102.2655] },
  18: { name: "Lampung", coords: [-4.5586, 105.4068] },
  19: { name: "Kep. Bangka Belitung", coords: [-2.7411, 106.4406] },
  21: { name: "Kepulauan Riau", coords: [0.9188, 104.5245] },
  31: { name: "DKI Jakarta", coords: [-6.2088, 106.8456] },
  32: { name: "Jawa Barat", coords: [-6.9175, 107.6191] },
  33: { name: "Jawa Tengah", coords: [-7.151, 110.1403] },
  34: { name: "DI Yogyakarta", coords: [-7.8754, 110.4262] },
  35: { name: "Jawa Timur", coords: [-7.5361, 112.2384] },
  36: { name: "Banten", coords: [-6.4058, 106.064] },
  51: { name: "Bali", coords: [-8.4095, 115.1889] },
  52: { name: "Nusa Tenggara Barat", coords: [-8.6529, 117.3616] },
  53: { name: "Nusa Tenggara Timur", coords: [-8.6574, 121.0794] },
  61: { name: "Kalimantan Barat", coords: [-0.2788, 111.4753] },
  62: { name: "Kalimantan Tengah", coords: [-1.6815, 113.3824] },
  63: { name: "Kalimantan Selatan", coords: [-3.0926, 115.2838] },
  64: { name: "Kalimantan Timur", coords: [0.5387, 116.4194] },
  65: { name: "Kalimantan Utara", coords: [3.0731, 116.216] },
  71: { name: "Sulawesi Utara", coords: [0.6247, 123.975] },
  72: { name: "Sulawesi Tengah", coords: [-1.43, 121.4456] },
  73: { name: "Sulawesi Selatan", coords: [-3.6688, 119.9741] },
  74: { name: "Sulawesi Tenggara", coords: [-4.1449, 122.1746] },
  75: { name: "Gorontalo", coords: [0.6999, 122.4467] },
  76: { name: "Sulawesi Barat", coords: [-2.8441, 119.2321] },
  81: { name: "Maluku", coords: [-3.2385, 130.1453] },
  82: { name: "Maluku Utara", coords: [1.5709, 127.8088] },
  91: { name: "Papua", coords: [-2.6, 139.6] },
  92: { name: "Papua Barat", coords: [-1.3361, 133.1747] },
  93: { name: "Papua Selatan", coords: [-7.8, 140.4] },
  94: { name: "Papua Tengah", coords: [-3.5, 136.5] },
  95: { name: "Papua Pegunungan", coords: [-4.2, 139.0] },
  96: { name: "Papua Barat Daya", coords: [-0.9, 131.5] },
};

const ISLAND_GROUPS = [
  {
    id: "SUMATERA",
    name: "Sumatera",
    coords: [-0.5, 101.5],
    prefixes: ["11", "12", "13", "14", "15", "16", "17", "18", "19", "21"],
  },
  {
    id: "JAWA",
    name: "Jawa & Bali",
    coords: [-7.25, 109.9],
    prefixes: ["31", "32", "33", "34", "35", "36", "51"],
  },
  {
    id: "NUSA_TENGGARA",
    name: "Nusa Tenggara",
    coords: [-8.6, 120.9],
    prefixes: ["52", "53"],
  },
  {
    id: "KALIMANTAN",
    name: "Kalimantan",
    coords: [-0.3, 114.2],
    prefixes: ["61", "62", "63", "64", "65"],
  },
  {
    id: "SULAWESI",
    name: "Sulawesi",
    coords: [-1.6, 120.5],
    prefixes: ["71", "72", "73", "74", "75", "76"],
  },
  {
    id: "MALUKU_PAPUA",
    name: "Maluku & Papua",
    coords: [-3.95, 137.0],
    prefixes: ["81", "82", "91", "92", "93", "94", "95", "96"],
  },
];

const BASEMAPS = {
  physical: {
    label: "Relief",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Physical_Map/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri — US National Park Service",
    maxNativeZoom: 8,
    maxZoom: 12,
  },
  satellite: {
    label: "Satelit",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri, Maxar, Earthstar Geographics",
    maxNativeZoom: 17,
    maxZoom: 17,
  },
  topo: {
    label: "Topo",
    url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap contributors, SRTM | &copy; OpenTopoMap",
    maxNativeZoom: 15,
    maxZoom: 17,
  },
};

const LEGEND_ITEMS = [
  { color: "#E11D48", label: "Anomali" },
  { color: "#059669", label: "Serapan ≥ 75%" },
  { color: "#0284C7", label: "45–74%" },
  { color: "#D97706", label: "< 45%" },
  { color: "#64748B", label: "Belum ada data" },
];

const MAP_STYLES = `
  .pnr-leaflet-host .leaflet-tile {
    max-width: none !important;
    max-height: none !important;
  }
  .pnr-leaflet-host.pnr-dark .leaflet-tile-pane {
    filter: brightness(0.76) contrast(1.08) saturate(0.9);
  }
  .pnr-leaflet-host .leaflet-control-attribution {
    background: rgba(255, 255, 255, 0.72) !important;
    backdrop-filter: blur(4px);
    color: #334155 !important;
    font-size: 9.5px !important;
    padding: 1px 6px !important;
    border-top-left-radius: 6px;
  }
  .pnr-leaflet-host.pnr-dark .leaflet-control-attribution {
    background: rgba(15, 37, 68, 0.72) !important;
    color: #CBD5E1 !important;
  }
  .pnr-leaflet-host .leaflet-control-attribution a {
    color: inherit !important;
  }
  .pnr-tooltip.leaflet-tooltip {
    background: #0F2544;
    border: 1px solid #C99A3B;
    border-radius: 6px;
    color: #FAF8F4;
    font-family: "Public Sans", sans-serif;
    font-size: 12px;
    padding: 9px 12px;
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.3);
  }
  .pnr-tooltip.leaflet-tooltip-top::before {
    border-top-color: #C99A3B;
  }
  .pnr-tooltip.leaflet-tooltip-bottom::before {
    border-bottom-color: #C99A3B;
  }
  .pnr-pin-wrapper {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    cursor: pointer;
    transition: transform 0.18s ease;
    transform-origin: center 36px;
  }
  .pnr-pin-wrapper:hover {
    transform: scale(1.09);
  }
  .pnr-pin-pulse {
    position: absolute;
    top: 30px;
    left: 50%;
    width: 14px;
    height: 14px;
    margin-left: -7px;
    border-radius: 999px;
    border: 2px solid var(--pnr-ripple, #0284C7);
    opacity: 0;
    pointer-events: none;
    animation: pnr-pulse var(--pnr-period, 3.6s) ease-out infinite;
  }
  .pnr-pin-badge {
    margin-top: 2px;
    padding: 3px 8px;
    border-radius: 8px;
    text-align: center;
    white-space: nowrap;
    line-height: 1.25;
    box-shadow: 0 3px 10px rgba(15, 23, 42, 0.22);
    border: 1px solid rgba(15, 37, 68, 0.16);
    background: rgba(255, 255, 255, 0.94);
    backdrop-filter: blur(4px);
  }
  .pnr-pin-badge.is-dark {
    background: rgba(15, 37, 68, 0.92);
    border-color: rgba(201, 154, 59, 0.42);
  }
  @keyframes pnr-pulse {
    0% {
      transform: scale(0.7);
      opacity: 0.85;
    }
    100% {
      transform: scale(3.2);
      opacity: 0;
    }
  }
`;

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => {
    const map = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return map[char];
  });

const getAbsorptionTheme = ({
  absorption = 0,
  anomalies = 0,
  hasBudget = false,
  dark = false,
}) => {
  const rate = Number(absorption) || 0;

  let pin = {
    top: "#94A3B8",
    bottom: "#475569",
    ripple: "#64748B",
    textColor: dark ? "#CBD5E1" : "#64748B",
  };

  if (hasBudget) {
    if (rate >= 75) {
      pin = {
        top: "#10B981",
        bottom: "#047857",
        ripple: "#10B981",
        textColor: dark ? "#6EE7B7" : "#047857",
      };
    } else if (rate >= 45) {
      pin = {
        top: "#38BDF8",
        bottom: "#0369A1",
        ripple: "#0EA5E9",
        textColor: dark ? "#7DD3FC" : "#0369A1",
      };
    } else {
      pin = {
        top: "#FBBF24",
        bottom: "#B45309",
        ripple: "#F59E0B",
        textColor: dark ? "#FCD34D" : "#B45309",
      };
    }
  }

  if (anomalies > 0) {
    pin = {
      top: "#F43F5E",
      bottom: "#BE123C",
      ripple: "#F43F5E",
      textColor: dark ? "#FDA4AF" : "#BE123C",
    };
  }

  return pin;
};

const getPinSize = (value) => {
  const v = Number(value) || 0;
  const h =
    v <= 0
      ? 34
      : Math.round(Math.min(46, Math.max(36, 30 + Math.log10(v) * 1.4)));
  const w = Math.round(h * (36 / 46));
  return [w, h];
};

const buildPinSvg = ({ top, bottom, hasAlert, width, height, uid }) => {
  const safeId = String(uid).replace(/[^a-zA-Z0-9_-]/g, "");
  const innerIcon = hasAlert
    ? `<rect x="16.75" y="11.4" width="2.5" height="5.4" rx="1.25" fill="${bottom}" />
       <circle cx="18" cy="19.1" r="1.4" fill="${bottom}" />`
    : `<circle cx="18" cy="16" r="3.1" fill="${bottom}" />`;

  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 36 46" style="display:block;filter:drop-shadow(0 3px 5px rgba(15,23,42,0.34))">
      <defs>
        <linearGradient id="g_${safeId}" x1="0" y1="0" x2="0.2" y2="1">
          <stop offset="0%" stop-color="${top}" />
          <stop offset="100%" stop-color="${bottom}" />
        </linearGradient>
      </defs>
      <path d="M18 42 C18 42 5 27.5 5 16 A13 13 0 1 1 31 16 C31 27.5 18 42 18 42 Z"
            fill="url(#g_${safeId})" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round" />
      <path d="M9.5 13 A9 9 0 0 1 18 6.5" fill="none" stroke="rgba(255,255,255,0.48)"
            stroke-width="2" stroke-linecap="round" />
      <circle cx="18" cy="16" r="6.4" fill="#FFFFFF" />
      ${innerIcon}
    </svg>
  `.trim();
};

const getFitZoomForWidth = (width) => {
  if (width >= 1150) return 5;
  if (width >= 820) return 4.6;
  return 4;
};

/**
 * Peta Indonesia realistis berbasis Leaflet + raster relief/batimetri (Esri World Physical Map),
 * dengan switcher Satelit & Topo, pin pulau, dan titik interaktif 38 provinsi.
 */
export function IndonesiaMap({
  regions = [],
  onSelectRegion,
  height = 420,
  dark = false,
  showProvinceDots = true,
  scrollWheelZoom = false,
  defaultBasemap = "physical",
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const tileLayerRef = useRef(null);
  const islandLayerRef = useRef(null);
  const provinceLayerRef = useRef(null);
  const onSelectRegionRef = useRef(onSelectRegion);

  const [basemap, setBasemap] = useState(
    BASEMAPS[defaultBasemap] ? defaultBasemap : "physical",
  );

  useEffect(() => {
    onSelectRegionRef.current = onSelectRegion;
  }, [onSelectRegion]);

  // Inisialisasi peta Leaflet sekali saja
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialZoom = getFitZoomForWidth(containerRef.current.clientWidth);
    const map = L.map(containerRef.current, {
      center: DEFAULT_CENTER,
      zoom: initialZoom,
      minZoom: 3.5,
      maxZoom: 12,
      zoomSnap: 0.25,
      zoomControl: false,
      scrollWheelZoom,
      maxBounds: INDONESIA_BOUNDS,
      maxBoundsViscosity: 0.85,
      attributionControl: true,
    });

    map.attributionControl.setPrefix(false);

    // Pisahkan pane agar pin pulau selalu di atas titik provinsi
    const provPane = map.createPane("pnrProvincePane");
    provPane.style.zIndex = 430;
    const islandPane = map.createPane("pnrIslandPane");
    islandPane.style.zIndex = 620;

    provinceLayerRef.current = L.layerGroup().addTo(map);
    islandLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const onResize = () => map.invalidateSize();
    let resizeObserver;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(onResize);
      resizeObserver.observe(containerRef.current);
    } else {
      window.addEventListener("resize", onResize);
    }

    // Pastikan ukuran tile langsung sinkron setelah mount di dalam card/tab
    const frameId = requestAnimationFrame(() => map.invalidateSize());

    return () => {
      cancelAnimationFrame(frameId);
      if (resizeObserver) resizeObserver.disconnect();
      else window.removeEventListener("resize", onResize);
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      islandLayerRef.current = null;
      provinceLayerRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Sinkronkan toggle scrollWheelZoom jika berubah
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (scrollWheelZoom) map.scrollWheelZoom.enable();
    else map.scrollWheelZoom.disable();
  }, [scrollWheelZoom]);

  // Ganti basemap tanpa me-reset posisi pan/zoom pengguna
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const cfg = BASEMAPS[basemap] || BASEMAPS.physical;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const layer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxNativeZoom: cfg.maxNativeZoom,
      maxZoom: cfg.maxZoom,
      crossOrigin: true,
    }).addTo(map);

    tileLayerRef.current = layer;
    map.setMaxZoom(cfg.maxZoom);
  }, [basemap]);

  // Gambar ulang pin pulau & titik provinsi setiap data/tema berubah
  useEffect(() => {
    const map = mapRef.current;
    const islandLayer = islandLayerRef.current;
    const provinceLayer = provinceLayerRef.current;
    if (!map || !islandLayer || !provinceLayer) return;

    islandLayer.clearLayers();
    provinceLayer.clearLayers();

    // Titik Provinsi
    if (showProvinceDots) {
      regions.forEach((r) => {
        const bps2 = String(r.region_code).slice(0, 2);
        const center =
          PROVINCE_CENTERS[r.region_code] || PROVINCE_CENTERS[bps2];
        if (!center) return;

        const absorption = Number(r.overall_absorption_rate) || 0;
        const anomalies = Number(r.unclarified_anomalies_count) || 0;
        const allocated = Number(r.total_allocated) || 0;
        const theme = getAbsorptionTheme({
          absorption,
          anomalies,
          hasBudget: allocated > 0,
          dark,
        });

        const dot = L.circleMarker(center.coords, {
          pane: "pnrProvincePane",
          radius: allocated > 0 ? 5.5 : 4.5,
          fillColor: anomalies > 0 ? "#E11D48" : theme.bottom,
          color: "#FFFFFF",
          weight: 1.8,
          fillOpacity: 1,
        });

        dot.bindTooltip(
          `
            <div style="font-weight:700;margin-bottom:4px;color:#FDE68A">${escapeHtml(r.region_name || center.name)}</div>
            <div>Disalurkan: <span style="font-family:JetBrains Mono,monospace;font-weight:600">${formatRupiahCompact(allocated)}</span></div>
            <div>Serapan: <span style="font-family:JetBrains Mono,monospace;font-weight:600">${formatPercent(absorption)}</span></div>
            ${anomalies > 0 ? `<div style="color:#FDA4AF;margin-top:3px;font-weight:600">⚠ ${anomalies} anomali</div>` : ""}
          `,
          { direction: "top", offset: [0, -6], className: "pnr-tooltip" },
        );

        dot.on("mouseover", () => dot.setStyle({ radius: 7.5, weight: 2.2 }));
        dot.on("mouseout", () =>
          dot.setStyle({ radius: allocated > 0 ? 5.5 : 4.5, weight: 1.8 }),
        );
        dot.on("click", () => {
          if (r.region_code) onSelectRegionRef.current?.(r.region_code);
        });

        dot.addTo(provinceLayer);
      });
    }

    // Pin Pulau
    ISLAND_GROUPS.forEach((group, index) => {
      const matched = regions.filter((r) =>
        group.prefixes.some((p) => String(r.region_code).startsWith(p)),
      );
      const allocated = matched.reduce(
        (acc, r) => acc + (Number(r.total_allocated) || 0),
        0,
      );
      const spent = matched.reduce(
        (acc, r) => acc + (Number(r.total_spent) || 0),
        0,
      );
      const anomalies = matched.reduce(
        (acc, r) => acc + (Number(r.unclarified_anomalies_count) || 0),
        0,
      );
      const absorption = allocated > 0 ? (spent / allocated) * 100 : 0;
      const primaryCode = matched[0]?.region_code || null;

      const theme = getAbsorptionTheme({
        absorption,
        anomalies,
        hasBudget: allocated > 0,
        dark,
      });

      const [pinW, pinH] = getPinSize(allocated);
      const svgHtml = buildPinSvg({
        top: theme.top,
        bottom: theme.bottom,
        hasAlert: anomalies > 0,
        width: pinW,
        height: pinH,
        uid: `isl_${index}_${group.id}`,
      });

      const labelHtml =
        allocated > 0
          ? `<div class="pnr-pin-badge ${dark ? "is-dark" : ""}">
               <div style="font-family:'Public Sans',sans-serif;font-size:10px;font-weight:700;color:${dark ? "#FAF8F4" : "#0F2544"}">${escapeHtml(group.name)}</div>
               <div style="font-family:'JetBrains Mono',monospace;font-size:9.5px;font-weight:700;color:${theme.textColor}">${formatRupiahCompact(allocated)}</div>
             </div>`
          : `<div class="pnr-pin-badge ${dark ? "is-dark" : ""}">
               <div style="font-family:'Public Sans',sans-serif;font-size:10px;font-weight:700;color:${dark ? "#FAF8F4" : "#0F2544"}">${escapeHtml(group.name)}</div>
             </div>`;

      const icon = L.divIcon({
        className: "pnr-div-icon",
        html: `
          <div class="pnr-pin-wrapper" style="--pnr-ripple:${theme.ripple};--pnr-period:${anomalies > 0 ? "2.6s" : "4.2s"}">
            <span class="pnr-pin-pulse"></span>
            ${svgHtml}
            ${labelHtml}
          </div>
        `,
        iconSize: [120, pinH + 38],
        iconAnchor: [60, pinH - 2],
      });

      const marker = L.marker(group.coords, {
        icon,
        pane: "pnrIslandPane",
        zIndexOffset: anomalies > 0 ? 500 : 100,
      });

      marker.bindTooltip(
        `
          <div style="font-weight:700;margin-bottom:5px;color:#FDE68A">Pulau ${escapeHtml(group.name)}</div>
          <div>Disalurkan: <span style="font-family:JetBrains Mono,monospace;font-weight:600">${formatRupiahCompact(allocated)}</span></div>
          <div>Serapan: <span style="font-family:JetBrains Mono,monospace;font-weight:600">${formatPercent(absorption)}</span></div>
          <div style="opacity:0.78;font-size:11px;margin-top:2px">${matched.length} wilayah terdata</div>
          ${anomalies > 0 ? `<div style="color:#FDA4AF;margin-top:4px;font-weight:600">⚠ ${anomalies} anomali belum diklarifikasi</div>` : ""}
        `,
        {
          direction: "top",
          offset: [0, -(pinH + 2)],
          className: "pnr-tooltip",
        },
      );

      if (primaryCode) {
        marker.on("click", () => onSelectRegionRef.current?.(primaryCode));
      }

      marker.addTo(islandLayer);
    });
  }, [regions, dark, showProvinceDots]);

  const handleZoomIn = () => mapRef.current?.zoomIn();
  const handleZoomOut = () => mapRef.current?.zoomOut();
  const handleReset = () => {
    const map = mapRef.current;
    if (!map) return;
    map.setView(
      DEFAULT_CENTER,
      getFitZoomForWidth(containerRef.current?.clientWidth || 1200),
      { animate: true },
    );
  };

  const controlSurface = {
    backgroundColor: dark
      ? "rgba(15, 37, 68, 0.86)"
      : "rgba(255, 255, 255, 0.92)",
    backdropFilter: "blur(6px)",
    border: `1px solid ${
      dark ? "rgba(157, 178, 206, 0.25)" : "rgba(15, 37, 68, 0.14)"
    }`,
    color: dark ? "#E2E8F0" : "#0F2544",
    boxShadow: "0 4px 12px rgba(15, 23, 42, 0.16)",
  };

  return (
    <div
      className={`pnr-leaflet-host ${dark ? "pnr-dark" : ""}`}
      style={{
        position: "relative",
        width: "100%",
        height: `${height}px`,
        minHeight: `${height}px`,
        boxSizing: "border-box",
        borderRadius: "12px",
        overflow: "hidden",
        border: `1px solid ${
          dark ? "rgba(157, 178, 206, 0.24)" : "rgba(15, 37, 68, 0.12)"
        }`,
        backgroundColor: "#0B4A7E",
      }}
    >
      <style>{MAP_STYLES}</style>

      <div
        ref={containerRef}
        style={{ width: "100%", height: "100%" }}
        aria-label="Peta sebaran anggaran Indonesia"
      />

      {/* Basemap Switcher (Relief / Satelit / Topo) */}
      <div
        style={{
          position: "absolute",
          top: "12px",
          right: "12px",
          zIndex: 800,
          display: "inline-flex",
          padding: "3px",
          borderRadius: "999px",
          gap: "2px",
          ...controlSurface,
        }}
      >
        {Object.entries(BASEMAPS).map(([key, cfg]) => {
          const active = basemap === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setBasemap(key)}
              style={{
                border: "none",
                borderRadius: "999px",
                padding: "4px 10px",
                fontSize: "11px",
                fontWeight: 700,
                fontFamily: "Public Sans, sans-serif",
                cursor: "pointer",
                backgroundColor: active
                  ? dark
                    ? "#C99A3B"
                    : "#0F2544"
                  : "transparent",
                color: active
                  ? dark
                    ? "#0F2544"
                    : "#FAF8F4"
                  : dark
                    ? "#CBD5E1"
                    : "#475569",
              }}
            >
              {cfg.label}
            </button>
          );
        })}
      </div>

      {/* Zoom & Reset Controls */}
      <div
        style={{
          position: "absolute",
          right: "12px",
          bottom: "28px",
          zIndex: 800,
          display: "flex",
          flexDirection: "column",
          borderRadius: "8px",
          overflow: "hidden",
          ...controlSurface,
        }}
      >
        {[
          { label: "+", title: "Perbesar", onClick: handleZoomIn },
          { label: "−", title: "Perkecil", onClick: handleZoomOut },
          { label: "↺", title: "Reset posisi peta", onClick: handleReset },
        ].map((btn, i) => (
          <button
            key={btn.title}
            type="button"
            title={btn.title}
            aria-label={btn.title}
            onClick={btn.onClick}
            style={{
              width: "28px",
              height: "28px",
              border: "none",
              borderTop:
                i === 0
                  ? "none"
                  : `1px solid ${
                      dark
                        ? "rgba(157, 178, 206, 0.2)"
                        : "rgba(15, 37, 68, 0.1)"
                    }`,
              backgroundColor: "transparent",
              color: dark ? "#FAF8F4" : "#0F2544",
              fontSize: i === 2 ? "13px" : "15px",
              fontWeight: 700,
              lineHeight: 1,
              cursor: "pointer",
            }}
          >
            {btn.label}
          </button>
        ))}
      </div>

      {/* Legend */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          left: "12px",
          bottom: "12px",
          zIndex: 800,
          display: "flex",
          flexWrap: "wrap",
          gap: "8px 12px",
          padding: "6px 10px",
          borderRadius: "999px",
          pointerEvents: "none",
          fontFamily: "Public Sans, sans-serif",
          fontSize: "10.5px",
          fontWeight: 600,
          ...controlSurface,
        }}
      >
        {LEGEND_ITEMS.map((item) => (
          <span
            key={item.label}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
            }}
          >
            <span
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "999px",
                backgroundColor: item.color,
                boxShadow: "0 0 0 1.5px rgba(255,255,255,0.9)",
              }}
            />
            {item.label}
          </span>
        ))}
      </div>
    </div>
  );
}
