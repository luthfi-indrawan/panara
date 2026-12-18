import React, { useEffect, useRef, useState } from "react";
import * as echarts from "echarts";
import { formatRupiahCompact, formatPercent } from "@/lib/format";

/**
 * Peta Indonesia interaktif berbasis GeoJSON lokal (/geo/indonesia-islands.json).
 * Menampilkan pin total anggaran per pulau serta titik wilayah provinsi dari API.
 */
export function IndonesiaMap({ regions = [], onSelectRegion, height = 420 }) {
  const chartRef = useRef(null);
  const [geoData, setGeoData] = useState(null);

  useEffect(() => {
    let active = true;
    fetch("/geo/indonesia-islands.json")
      .then((res) => res.json())
      .then((json) => {
        if (active) setGeoData(json);
      })
      .catch(() => {
        // Silent — handled cleanly by empty map container
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!chartRef.current || !geoData) return;

    echarts.registerMap("indonesia_islands", geoData);
    const chart = echarts.init(chartRef.current);

    const islandGroups = geoData.metadata?.island_groups || [];
    const provinceCenters = geoData.metadata?.province_centers || {};

    // Aggregate island pins from real API regions
    const islandPins = islandGroups.map((group) => {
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
      return {
        name: group.name,
        value: [...group.coords, allocated],
        spent,
        absorption,
        anomalies,
        regionCount: matched.length,
        primaryCode: matched[0]?.region_code || null,
      };
    });

    const provinceScatter = regions
      .map((r) => {
        const center = provinceCenters[r.region_code];
        if (!center) return null;
        return {
          name: r.region_name,
          regionCode: r.region_code,
          value: [...center.coords, Number(r.total_allocated) || 0],
          absorption: r.overall_absorption_rate,
          anomalies: Number(r.unclarified_anomalies_count) || 0,
        };
      })
      .filter(Boolean);

    chart.setOption({
      backgroundColor: "transparent",
      tooltip: {
        trigger: "item",
        backgroundColor: "#0F2544",
        borderColor: "#B8892E",
        borderWidth: 1,
        textStyle: {
          color: "#FAF8F4",
          fontFamily: "Public Sans, sans-serif",
          fontSize: 12,
        },
        formatter: (params) => {
          const d = params.data;
          if (!d) return params.name;
          if (params.seriesName === "Pin Pulau") {
            return `
              <div style="font-weight:700;margin-bottom:4px">Pulau ${d.name}</div>
              <div>Total Disalurkan: <span style="font-family:JetBrains Mono,monospace">${formatRupiahCompact(d.value[2])}</span></div>
              <div>Serapan: <span style="font-family:JetBrains Mono,monospace">${formatPercent(d.absorption)}</span></div>
              ${d.anomalies > 0 ? `<div style="color:#FCA5A5;margin-top:2px">⚠ ${d.anomalies} item anomali belum diklarifikasi</div>` : ""}
            `;
          }
          if (params.seriesName === "Provinsi") {
            return `
              <div style="font-weight:600;margin-bottom:3px">${d.name}</div>
              <div>Disalurkan: <span style="font-family:JetBrains Mono,monospace">${formatRupiahCompact(d.value[2])}</span></div>
              <div>Serapan: <span style="font-family:JetBrains Mono,monospace">${formatPercent(d.absorption)}</span></div>
              ${d.anomalies > 0 ? `<div style="color:#FCA5A5">⚠ ${d.anomalies} anomali</div>` : ""}
            `;
          }
          return params.name;
        },
      },
      geo: {
        map: "indonesia_islands",
        roam: true,
        zoom: 1.18,
        center: [117.5, -2.5],
        itemStyle: {
          areaColor: "#EBF0F6",
          borderColor: "#9DB2CE",
          borderWidth: 1,
        },
        emphasis: {
          itemStyle: { areaColor: "#D6E0EE" },
          label: { show: false },
        },
      },
      series: [
        {
          name: "Pin Pulau",
          type: "scatter",
          coordinateSystem: "geo",
          symbolSize: (val) => {
            const v = val?.[2] || 0;
            if (v <= 0) return 14;
            return Math.min(34, Math.max(16, 12 + Math.log10(v) * 1.4));
          },
          itemStyle: {
            color: (params) =>
              params.data?.anomalies > 0 ? "#B42318" : "#0F2544",
            borderColor: "#FAF8F4",
            borderWidth: 2,
          },
          label: {
            show: true,
            position: "bottom",
            formatter: (params) => {
              const amt = params.data?.value?.[2] || 0;
              return `${params.data.name}${amt > 0 ? `\n${formatRupiahCompact(amt)}` : ""}`;
            },
            color: "#111318",
            fontFamily: "Public Sans, sans-serif",
            fontSize: 10,
            fontWeight: 600,
            backgroundColor: "rgba(250, 248, 244, 0.85)",
            padding: [2, 4],
            borderRadius: 2,
          },
          data: islandPins,
          zlevel: 2,
        },
        {
          name: "Provinsi",
          type: "scatter",
          coordinateSystem: "geo",
          symbolSize: 8,
          itemStyle: {
            color: (params) =>
              params.data?.anomalies > 0 ? "#B45309" : "#1C5D4B",
            borderColor: "#FFFFFF",
            borderWidth: 1,
          },
          data: provinceScatter,
          zlevel: 3,
        },
      ],
    });

    chart.on("click", (params) => {
      if (!onSelectRegion) return;
      const code = params.data?.regionCode || params.data?.primaryCode;
      if (code) onSelectRegion(code);
    });

    const onResize = () => chart.resize();
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
      chart.dispose();
    };
  }, [geoData, regions, onSelectRegion]);

  return (
    <div
      ref={chartRef}
      style={{ width: "100%", height: `${height}px` }}
      aria-label="Peta sebaran anggaran Indonesia"
    />
  );
}
