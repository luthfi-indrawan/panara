/**
 * 100% Client-Side Personal Tax Impact Simulator (UU PDP Compliant).
 * Tidak ada data penghasilan atau konsumsi yang dikirim ke server.
 *
 * Menggunakan tarif progresif PPh 21 UU HPP (lapisan PKP tahunan)
 * serta estimasi PPN efektif (11% atau 12% opsional).
 */

const PTKP_MAP = {
  "TK/0": 54_000_000,
  "TK/1": 58_500_000,
  "TK/2": 63_000_000,
  "TK/3": 67_500_000,
  "K/0": 58_500_000,
  "K/1": 63_000_000,
  "K/2": 67_500_000,
  "K/3": 72_000_000,
};

export const PTKP_OPTIONS = Object.entries(PTKP_MAP).map(([code, amount]) => ({
  value: code,
  label: `${code} — Rp ${(amount / 1_000_000).toFixed(1).replace(".", ",")} Jt/thn`,
  amount,
}));

const PPH21_BRACKETS = [
  { limit: 60_000_000, rate: 0.05 },
  { limit: 250_000_000, rate: 0.15 },
  { limit: 500_000_000, rate: 0.25 },
  { limit: 5_000_000_000, rate: 0.3 },
  { limit: Infinity, rate: 0.35 },
];

export function calculatePersonalTax({
  monthlyIncome = 0,
  ptkpStatus = "TK/0",
  monthlyTaxableSpend = 0,
  ppnRate = 0.11,
}) {
  const annualGross = Math.max(0, Number(monthlyIncome) || 0) * 12;
  // Biaya jabatan 5%, maksimal Rp 6.000.000/tahun
  const biayaJabatan = Math.min(annualGross * 0.05, 6_000_000);
  const annualNet = Math.max(0, annualGross - biayaJabatan);
  const ptkp = PTKP_MAP[ptkpStatus] ?? PTKP_MAP["TK/0"];
  const pkpRaw = Math.max(0, annualNet - ptkp);
  // Pembulatan PKP ke ribuan penuh ke bawah sesuai ketentuan DJP
  const pkp = Math.floor(pkpRaw / 1000) * 1000;

  let remaining = pkp;
  let prevLimit = 0;
  let annualPph21 = 0;
  for (const bracket of PPH21_BRACKETS) {
    if (remaining <= 0) break;
    const span = bracket.limit - prevLimit;
    const taxableInBracket = Math.min(remaining, span);
    annualPph21 += taxableInBracket * bracket.rate;
    remaining -= taxableInBracket;
    prevLimit = bracket.limit;
  }

  const annualSpend = Math.max(0, Number(monthlyTaxableSpend) || 0) * 12;
  const annualPpn = annualSpend * (Number(ppnRate) || 0.11);
  const totalAnnualTax = annualPph21 + annualPpn;

  return {
    annualGross,
    biayaJabatan,
    annualNet,
    ptkp,
    pkp,
    annualPph21,
    monthlyPph21: annualPph21 / 12,
    annualPpn,
    monthlyPpn: annualPpn / 12,
    totalAnnualTax,
    totalMonthlyTax: totalAnnualTax / 12,
  };
}
