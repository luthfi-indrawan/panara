import React, { useMemo } from "react";
import { Select } from "@/components/ui/Input";

export function RegionCascadingSelector({
  tree,
  value,
  onChange,
  label = "Pilih Wilayah",
}) {
  const provinces = useMemo(() => {
    if (!tree) return [];
    if (Array.isArray(tree)) {
      // Jika tree adalah array yang elemen pertamanya node root "00"
      if (
        tree.length === 1 &&
        tree[0]?.region_code === "00" &&
        Array.isArray(tree[0]?.children)
      ) {
        return tree[0].children;
      }
      // Jika tree langsung berisi daftar provinsi
      return tree.filter((item) => item.region_code !== "00");
    }
    return tree.children || [];
  }, [tree]);

  const { selectedProv, selectedCity } = useMemo(() => {
    if (!value || value === "00") return { selectedProv: "", selectedCity: "" };
    if (value.length === 2) return { selectedProv: value, selectedCity: "" };
    if (value.length === 5)
      return { selectedProv: value.slice(0, 2), selectedCity: value };
    return { selectedProv: "", selectedCity: "" };
  }, [value]);

  const cities = useMemo(() => {
    if (!selectedProv) return [];
    const prov = provinces.find(
      (p) => String(p.region_code) === String(selectedProv),
    );
    return prov?.children || [];
  }, [provinces, selectedProv]);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <Select
        label={`${label} — Provinsi`}
        value={selectedProv}
        onChange={(e) => {
          const provCode = e.target.value;
          onChange(provCode || "00");
        }}
      >
        <option value="">00 — Pemerintah Pusat (Nasional)</option>
        {provinces.map((p) => (
          <option key={p.region_code} value={p.region_code}>
            {p.region_code} — {p.name}
          </option>
        ))}
      </Select>

      <Select
        label="Kabupaten / Kota"
        value={selectedCity}
        disabled={!selectedProv || cities.length === 0}
        onChange={(e) => {
          const cityCode = e.target.value;
          onChange(cityCode || selectedProv || "00");
        }}
      >
        <option value="">Semua di Provinsi Ini</option>
        {cities.map((c) => (
          <option key={c.region_code} value={c.region_code}>
            {c.region_code} — {c.name}
          </option>
        ))}
      </Select>
    </div>
  );
}
