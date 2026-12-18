import React, { useEffect, useMemo, useRef } from "react";
import * as echarts from "echarts";
import { formatRupiahCompact } from "@/lib/format";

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

const truncateLabel = (text, maxLength) => {
  const clean = String(text ?? "").trim();
  if (clean.length <= maxLength) return clean;
  return clean.slice(0, Math.max(1, maxLength - 1)).trimEnd() + "…";
};

export function SankeyChart({
  data,
  height = 380,
  dark = false,
  labelMode = "minimal", // "minimal" | "hover" | "all"
  maxLabelLength = 14,
  minLabelShare = 0.05, // 5% dari total aliran untuk mode "minimal"
  emptyMessage = "Belum ada data aliran anggaran",
  emptyDescription = "Coba ubah filter atau periode untuk menampilkan grafik.",
}) {
  const chartRef = useRef(null);
  const instanceRef = useRef(null);

  const chartData = useMemo(() => {
    const rawNodes = data?.nodes ?? [];
    const rawLinks = data?.links ?? [];

    if (!rawNodes.length || !rawLinks.length) {
      return {
        nodes: [],
        links: [],
        nodeLabelMap: new Map(),
        hasData: false,
        isDense: false,
      };
    }

    const nodeLabelMap = new Map(rawNodes.map((n) => [n.id, n.label]));
    const nodeIds = new Set(rawNodes.map((n) => n.id));

    const links = rawLinks
      .map((l) => ({
        source: l.source,
        target: l.target,
        value: Number(l.value) || 0,
      }))
      .filter(
        (l) => l.value > 0 && nodeIds.has(l.source) && nodeIds.has(l.target),
      );

    if (!links.length) {
      return {
        nodes: [],
        links: [],
        nodeLabelMap,
        hasData: false,
        isDense: false,
      };
    }

    // Hitung total masuk/keluar tiap node untuk cek bobot & posisi kolom akhir
    const inFlow = new Map();
    const outFlow = new Map();

    for (const link of links) {
      outFlow.set(link.source, (outFlow.get(link.source) || 0) + link.value);
      inFlow.set(link.target, (inFlow.get(link.target) || 0) + link.value);
    }

    const nodeValues = rawNodes.map((n) =>
      Math.max(inFlow.get(n.id) || 0, outFlow.get(n.id) || 0),
    );
    const maxNodeValue = Math.max(...nodeValues, 1);

    // Total aliran root (node yang tidak punya link masuk)
    const rootTotal =
      rawNodes.reduce((sum, n) => {
        if ((inFlow.get(n.id) || 0) === 0) {
          return sum + (outFlow.get(n.id) || 0);
        }
        return sum;
      }, 0) || maxNodeValue;

    const nodes = rawNodes.map((n) => {
      let color = "#475569";
      if (n.category === "REGION") color = dark ? "#C99A3B" : "#0F2544";
      else if (n.id === "STATUS:SPENT") color = "#1C5D4B";
      else if (n.id === "STATUS:UNSPENT") color = dark ? "#64748B" : "#8A8F99";
      else color = dark ? "#9DB2CE" : "#334155";

      const value = Math.max(inFlow.get(n.id) || 0, outFlow.get(n.id) || 0);
      const share = value / rootTotal;
      const isTerminal = (outFlow.get(n.id) || 0) === 0;
      const isKeyNode =
        n.category === "REGION" ||
        n.id.startsWith("STATUS:") ||
        share >= minLabelShare;

      let showLabel = false;
      if (labelMode === "all") showLabel = true;
      else if (labelMode === "minimal") showLabel = isKeyNode;
      // labelMode === "hover" membiarkan showLabel = false

      return {
        name: n.id,
        itemStyle: { color, borderColor: "transparent" },
        label: {
          show: showLabel,
          // Node paling kanan diarahkan ke dalam biar ga makan gutter kanan
          position: isTerminal ? "left" : "right",
        },
        emphasis: {
          label: {
            show: true,
          },
        },
      };
    });

    return {
      nodes,
      links,
      nodeLabelMap,
      hasData: true,
      isDense: rawNodes.length > 18,
    };
  }, [data, dark, labelMode, minLabelShare]);

  useEffect(() => {
    if (!chartData.hasData || !chartRef.current) return;

    const chart = echarts.init(chartRef.current);
    instanceRef.current = chart;

    chart.setOption({
      tooltip: {
        trigger: "item",
        triggerOn: "mousemove",
        confine: true,
        backgroundColor: "#0F2544",
        borderColor: "#B8892E",
        borderWidth: 1,
        textStyle: {
          color: "#FAF8F4",
          fontFamily: "Public Sans, sans-serif",
          fontSize: 12,
        },
        formatter: (params) => {
          if (params.dataType === "edge") {
            const src = escapeHtml(
              chartData.nodeLabelMap.get(params.data.source) ||
                params.data.source,
            );
            const tgt = escapeHtml(
              chartData.nodeLabelMap.get(params.data.target) ||
                params.data.target,
            );
            return `<div style="font-weight:600;margin-bottom:4px">${src} → ${tgt}</div><div style="font-family:JetBrains Mono,monospace">${formatRupiahCompact(params.data.value)}</div>`;
          }

          const lbl = escapeHtml(
            chartData.nodeLabelMap.get(params.name) || params.name,
          );
          const val = Number(params.value);
          const valueHtml =
            val > 0
              ? `<div style="font-family:JetBrains Mono,monospace;margin-top:4px;opacity:0.9">${formatRupiahCompact(val)}</div>`
              : "";
          return `<div style="font-weight:600;max-width:260px;white-space:normal">${lbl}</div>${valueHtml}`;
        },
      },
      series: [
        {
          type: "sankey",
          // Margin tipis supaya diagram dominan memenuhi container
          left: 10,
          right: 10,
          top: 10,
          bottom: 10,
          emphasis: { focus: "adjacency" },
          nodeGap: chartData.isDense ? 6 : 10,
          nodeWidth: chartData.isDense ? 14 : 18,
          lineStyle: {
            color: "source",
            curveness: 0.45,
            opacity: dark ? 0.5 : 0.4,
          },
          labelLayout: {
            hideOverlap: true,
          },
          label: {
            color: dark ? "#FAF8F4" : "#111318",
            fontFamily: "Public Sans, sans-serif",
            fontSize: chartData.isDense ? 10 : 11,
            distance: 6,
            textShadowColor: dark
              ? "rgba(11, 25, 46, 0.9)"
              : "rgba(250, 248, 244, 0.95)",
            textShadowBlur: 4,
            formatter: (params) => {
              const lbl =
                chartData.nodeLabelMap.get(params.name) || params.name;
              return truncateLabel(lbl, maxLabelLength);
            },
          },
          data: chartData.nodes,
          links: chartData.links,
        },
      ],
    });

    const onResize = () => chart.resize();
    let resizeObserver;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(onResize);
      resizeObserver.observe(chartRef.current);
    } else {
      window.addEventListener("resize", onResize);
    }

    return () => {
      if (resizeObserver) resizeObserver.disconnect();
      else window.removeEventListener("resize", onResize);
      chart.dispose();
      instanceRef.current = null;
    };
  }, [chartData, dark, maxLabelLength]);

  if (!chartData.hasData) {
    const ghostAccent = dark ? "#C99A3B" : "#0F2544";
    const ghostMuted = dark ? "#9DB2CE" : "#475569";

    return (
      <div
        role="status"
        aria-label={`${emptyMessage}. ${emptyDescription}`}
        style={{
          position: "relative",
          width: "100%",
          height: `${height}px`,
          minHeight: `${height}px`,
          boxSizing: "border-box",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          borderRadius: "8px",
          border: `1px dashed ${
            dark ? "rgba(157, 178, 206, 0.25)" : "rgba(15, 37, 68, 0.16)"
          }`,
          backgroundColor: dark
            ? "rgba(15, 37, 68, 0.25)"
            : "rgba(15, 37, 68, 0.02)",
        }}
      >
        <svg
          viewBox="0 0 800 320"
          preserveAspectRatio="none"
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            pointerEvents: "none",
            opacity: dark ? 0.14 : 0.09,
          }}
        >
          <path
            d="M26 70 C 190 70, 190 58, 354 58 L 354 114 C 190 114, 190 130, 26 130 Z"
            fill={ghostMuted}
          />
          <path
            d="M26 136 C 190 136, 190 140, 354 140 L 354 206 C 190 206, 190 198, 26 198 Z"
            fill={ghostAccent}
          />
          <path
            d="M26 206 C 190 206, 190 226, 354 226 L 354 276 C 190 276, 190 264, 26 264 Z"
            fill={ghostMuted}
          />
          <path
            d="M368 58 C 560 58, 560 52, 774 52 L 774 154 C 560 154, 560 114, 368 114 Z"
            fill={ghostMuted}
          />
          <path
            d="M368 140 C 560 140, 560 158, 774 158 L 774 196 C 560 196, 560 184, 368 184 Z"
            fill={ghostAccent}
          />
          <path
            d="M368 184 C 560 184, 560 218, 774 218 L 774 246 C 560 246, 560 206, 368 206 Z"
            fill={ghostMuted}
          />
          <path
            d="M368 226 C 560 226, 560 250, 774 250 L 774 286 C 560 286, 560 276, 368 276 Z"
            fill={ghostMuted}
          />
          <rect
            x="12"
            y="70"
            width="14"
            height="194"
            rx="2"
            fill={ghostAccent}
          />
          <rect
            x="354"
            y="58"
            width="14"
            height="56"
            rx="2"
            fill={ghostMuted}
          />
          <rect
            x="354"
            y="140"
            width="14"
            height="66"
            rx="2"
            fill={ghostMuted}
          />
          <rect
            x="354"
            y="226"
            width="14"
            height="50"
            rx="2"
            fill={ghostMuted}
          />
          <rect x="774" y="52" width="14" height="144" rx="2" fill="#1C5D4B" />
          <rect
            x="774"
            y="218"
            width="14"
            height="68"
            rx="2"
            fill={ghostMuted}
          />
        </svg>

        <div
          style={{
            position: "relative",
            zIndex: 1,
            textAlign: "center",
            padding: "14px 20px",
            borderRadius: "8px",
            backgroundColor: dark
              ? "rgba(15, 37, 68, 0.82)"
              : "rgba(250, 248, 244, 0.88)",
            backdropFilter: "blur(4px)",
            border: `1px solid ${
              dark ? "rgba(201, 154, 59, 0.28)" : "rgba(15, 37, 68, 0.12)"
            }`,
            maxWidth: "320px",
          }}
        >
          <div
            style={{
              fontFamily: "Public Sans, sans-serif",
              fontSize: "13px",
              fontWeight: 600,
              color: dark ? "#FAF8F4" : "#111318",
              marginBottom: "4px",
            }}
          >
            {emptyMessage}
          </div>
          <div
            style={{
              fontFamily: "Public Sans, sans-serif",
              fontSize: "12px",
              color: dark ? "#9DB2CE" : "#64748B",
              lineHeight: 1.45,
            }}
          >
            {emptyDescription}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={chartRef}
      style={{ width: "100%", height: `${height}px`, minHeight: `${height}px` }}
      aria-label="Sankey Diagram aliran anggaran"
    />
  );
}
