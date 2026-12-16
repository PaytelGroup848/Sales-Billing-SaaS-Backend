const fs = require("fs");
const path = require("path");



const MIME_BY_EXT = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

/* ---------------- Generic helpers ---------------- */

const has = (v) => {
  if (v === undefined || v === null) return false;
  const s = String(v).trim();
  if (!s) return false;
  const l = s.toLowerCase();
  return l !== "undefined" && l !== "null" && l !== "nan";
};

const esc = (v) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const fmtDate = (d) => {
  if (!has(d)) return "";
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return "";
  return dt.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const round2 = (n) => parseFloat((Number(n) || 0).toFixed(2));

const stateLine = (state, code) => {
  const parts = [];
  if (has(state)) parts.push(`State: ${esc(state)}`);
  if (has(code)) parts.push(`Code: ${esc(code)}`);
  return parts.join(" | ");
};

const fileToDataUri = (storedPath) => {
  if (!has(storedPath)) return null;
  if (/^https?:\/\//i.test(storedPath) || storedPath.startsWith("data:")) {
    return storedPath;
  }
  try {
    // This file lives in backend/utils/templates, so go up two levels to backend/.
    const diskPath = path.join(__dirname, "..", "..", storedPath);
    if (fs.existsSync(diskPath)) {
      const buffer = fs.readFileSync(diskPath);
      const mime =
        MIME_BY_EXT[path.extname(diskPath).toLowerCase()] || "image/png";
      return `data:${mime};base64,${buffer.toString("base64")}`;
    }
    console.warn("Asset file not found at:", diskPath);
  } catch (error) {
    console.error("Error reading asset:", error.message);
  }
  return null;
};

const CTRLBOOKS_LOGO = fileToDataUri("/public/ctrlbooksLogo.png");

/* ---------------- Constants ---------------- */

const SERVICE_HSN = {
  ERP_ON_CLOUD: "998315",
  CTRLBOOKS: "998315",
  FAIRWOOD: "998315",
};

const SERVICE_NAMES = {
  ERP_ON_CLOUD: "ERP On Cloud",
  CTRLBOOKS: "CTRLBOOKS",
  FAIRWOOD: "Fairwood",
};

const GST_RATE = 18;
const DEFAULT_SELLER_STATE_CODE = "07";

const getTaxType = (client, sellerStateCode = DEFAULT_SELLER_STATE_CODE) => {
  const country = String(client?.country || "").trim();
  const code = String(client?.stateCode || "").trim();
  if (!country) return "igst";
  if (!code) return "none";
  if (code === String(sellerStateCode || "").trim()) return "cgst_sgst";
  return "igst";
};

/* ---------------- Number to Words ---------------- */

const numberToWords = (num) => {
  if (num === 0) return "Zero";
  const ones = [
    "",
    "One",
    "Two",
    "Three",
    "Four",
    "Five",
    "Six",
    "Seven",
    "Eight",
    "Nine",
    "Ten",
    "Eleven",
    "Twelve",
    "Thirteen",
    "Fourteen",
    "Fifteen",
    "Sixteen",
    "Seventeen",
    "Eighteen",
    "Nineteen",
  ];
  const tens = [
    "",
    "",
    "Twenty",
    "Thirty",
    "Forty",
    "Fifty",
    "Sixty",
    "Seventy",
    "Eighty",
    "Ninety",
  ];
  if (num < 20) return ones[num];
  if (num < 100)
    return tens[Math.floor(num / 10)] + (num % 10 ? " " + ones[num % 10] : "");
  if (num < 1000)
    return (
      ones[Math.floor(num / 100)] +
      " Hundred" +
      (num % 100 ? " and " + numberToWords(num % 100) : "")
    );
  if (num < 100000)
    return (
      numberToWords(Math.floor(num / 1000)) +
      " Thousand" +
      (num % 1000 ? " " + numberToWords(num % 1000) : "")
    );
  if (num < 10000000)
    return (
      numberToWords(Math.floor(num / 100000)) +
      " Lakh" +
      (num % 100000 ? " " + numberToWords(num % 100000) : "")
    );
  return (
    numberToWords(Math.floor(num / 10000000)) +
    " Crore" +
    (num % 10000000 ? " " + numberToWords(num % 10000000) : "")
  );
};

const amountInWords = (amount) => {
  const rupees = Math.floor(amount);
  const paise = Math.round((amount - rupees) * 100);
  let words = numberToWords(rupees) + " Rupees";
  if (paise > 0) words += " and " + numberToWords(paise) + " Paise";
  words += " Only";
  return words;
};

const formatINR = (amount) =>
  new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);

/* ---------------- Tax grouping ---------------- */

// Effective tax rate for a line. Falls back to GST_RATE when taxRate is absent.
const rateOf = (line, gstRate = GST_RATE) => {
  const n = Number(line?.taxRate);
  return has(line?.taxRate) && !isNaN(n) && n >= 0 ? n : gstRate;
};

// Group line items by tax rate and compute the tax split for each bucket.
// Returns [{ rate, taxable, tax, cgst, sgst, half }].
const groupTaxes = (lineItems, gstType, gstRate = GST_RATE) => {
  const groupMap = {};
  (lineItems || []).forEach((line) => {
    const r = rateOf(line, gstRate);
    groupMap[r] = (groupMap[r] || 0) + (Number(line.amount) || 0);
  });

  return Object.keys(groupMap)
    .map(Number)
    .sort((a, b) => a - b)
    .map((rate) => {
      const taxable = groupMap[rate];
      const tax = gstType === "none" ? 0 : round2((taxable * rate) / 100);
      const cgst = gstType === "cgst_sgst" ? round2(tax / 2) : 0;
      const sgst = gstType === "cgst_sgst" ? round2(tax - cgst) : 0;
      return { rate, taxable, tax, cgst, sgst, half: rate / 2 };
    });
};

module.exports = {
  MIME_BY_EXT,
  has,
  esc,
  fmtDate,
  round2,
  stateLine,
  fileToDataUri,
  CTRLBOOKS_LOGO,
  SERVICE_HSN,
  SERVICE_NAMES,
  GST_RATE,
  DEFAULT_SELLER_STATE_CODE,
  getTaxType,
  numberToWords,
  amountInWords,
  formatINR,
  rateOf,
  groupTaxes,
};
