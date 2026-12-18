import React, { useEffect, useRef } from "react";
import * as echarts from "echarts";
import { formatRupiahCompact } from "@/lib/format";

export function SankeyChart({ data, height = 380, dark = false }) {
  const chartRef = useRef(null);
  const instanceRef = useRef(null);

  useEffect(() => {
    if (!chartRef.current || !data?.nodes?.length || !data?.links?.length)
      return;

    const chart = echarts.init(chartRef.current);
    instanceRef.current = chart;

    const nodes = data.nodes.map((n) => {
      let color = "#475569";
      if (n.category === "REGION") color = dark ? "#C99A3B" : "#0F2544";
      else if (n.id === "STATUS:SPENT") color = "#1C5D4B";
      else if (n.id === "STATUS:UNSPENT") color = dark ? "#64748B" : "#8A8F99";
      else color = dark ? "#9DB2CE" : "#334155";

      return {
        name: n.id,
        labelText: n.label,
        itemStyle: { color, borderColor: "transparent" },
      };
    });

    const nodeLabelMap = new Map(data.nodes.map((n) => [n.id, n.label]));

    const links = data.links
      .map((l) => ({
        source: l.source,
        target: l.target,
        value: Number(l.value) || 0,
      }))
      .filter((l) => l.value > 0);

    chart.setOption({
      tooltip: {
        trigger: "item",
        triggerOn: "mousemove",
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
            const src =
              nodeLabelMap.get(params.data.source) || params.data.source;
            const tgt =
              nodeLabelMap.get(params.data.target) || params.data.target;
            return `<div style="font-weight:600;margin-bottom:4px">${src} → ${tgt}</div><div style="font-family:JetBrains Mono,monospace">${formatRupiahCompact(params.data.value)}</div>`;
          }
          const lbl = nodeLabelMap.get(params.name) || params.name;
          return `<div style="font-weight:600">${lbl}</div>`;
        },
      },
      series: [
        {
          type: "sankey",
          left: 12,
          right: 160,
          top: 16,
          bottom: 16,
          emphasis: { focus: "adjacency" },
          nodeGap: 14,
          nodeWidth: 14,
          lineStyle: {
            color: "source",
            curveness: 0.45,
            opacity: dark ? 0.45 : 0.35,
          },
          label: {
            color: dark ? "#FAF8F4" : "#111318",
            fontFamily: "Public Sans, sans-serif",
            fontSize: 11,
            formatter: (params) => {
              const lbl = nodeLabelMap.get(params.name) || params.name;
              return lbl.length > 26 ? lbl.slice(0, 25) + "…" : lbl;
            },
          },
          data: nodes,
          links,
        },
      ],
    });

    const onResize = () => chart.resize();
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
      chart.dispose();
      instanceRef.current = null;
    };
  }, [data, dark]);

  if (!data?.nodes?.length || !data?.links?.length) {
    return null;
  }

  return (
    <div
      ref={chartRef}
      style={{ width: "100%", height: `${height}px` }}
      aria-label="Sankey Diagram aliran anggaran"
    />
  );
}
