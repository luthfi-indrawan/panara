/**
 * Safe formatting helpers for NUMERIC(18,2) and NUMERIC(6,4) decimal strings
 * returned by the PANARA backend.
 */

function toBigIntCents(value) {
  if (value === null || value === undefined || value === "") return 0n;
  const str = String(value).trim();
  const negative = str.startsWith("-");
  const clean = negative ? str.slice(1) : str;
  const [intPartRaw, fracPartRaw = ""] = clean.split(".");
  const intPart = intPartRaw.replace(/[^\d]/g, "") || "0";
  const fracPart = (fracPartRaw.replace(/[^\d]/g, "") + "00").slice(0, 2);
  const cents = BigInt(intPart) * 100n + BigInt(fracPart);
  return negative ? -cents : cents;
}

function groupThousands(intStr) {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function formatRupiah(value, { decimals = false } = {}) {
  const cents = toBigIntCents(value);
  const negative = cents < 0n;
  const abs = negative ? -cents : cents;
  const intStr = (abs / 100n).toString();
  const fracStr = (abs % 100n).toString().padStart(2, "0");
  const sign = negative ? "-" : "";
  if (decimals) {
    return `${sign}Rp ${groupThousands(intStr)},${fracStr}`;
  }
  return `${sign}Rp ${groupThousands(intStr)}`;
}

export function formatRupiahCompact(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "Rp 0";
  const abs = Math.abs(num);
  const sign = num < 0 ? "-" : "";
  if (abs >= 1e12) {
    return `${sign}Rp ${(abs / 1e12).toFixed(2).replace(".", ",")} T`;
  }
  if (abs >= 1e9) {
    return `${sign}Rp ${(abs / 1e9).toFixed(2).replace(".", ",")} M`;
  }
  if (abs >= 1e6) {
    return `${sign}Rp ${(abs / 1e6).toFixed(2).replace(".", ",")} Jt`;
  }
  return formatRupiah(value);
}

export function formatPercent(value, digits = 2) {
  if (value === null || value === undefined || value === "") return "0,00%";
  const num = Number(value);
  if (!Number.isFinite(num)) return `${value}%`;
  return `${num.toFixed(digits).replace(".", ",")}%`;
}

export function formatDecimal(value, digits = 4) {
  if (value === null || value === undefined || value === "") return "0";
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value);
  return num.toFixed(digits).replace(".", ",");
}

export function formatQty(value) {
  if (value === null || value === undefined || value === "") return "0";
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value);
  if (Number.isInteger(num)) return groupThousands(String(num));
  return num
    .toFixed(4)
    .replace(/\.?0+$/, "")
    .replace(".", ",");
}

export function formatDateID(dateStr) {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(d);
}

export function formatDateTimeWIB(dateStr) {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return (
    new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Jakarta",
    }).format(d) + " WIB"
  );
}

/**
 * Exact line-item total multiplication for form previews using decimal string parsing.
 */
export function multiplyLineItem(qtyStr, unitPriceStr) {
  const q = Number(qtyStr);
  const p = Number(unitPriceStr);
  if (!Number.isFinite(q) || !Number.isFinite(p) || q < 0 || p < 0)
    return "0.00";
  return (Math.round(q * p * 100) / 100).toFixed(2);
}
