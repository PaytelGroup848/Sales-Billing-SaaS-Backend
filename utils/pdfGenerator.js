const puppeteer = require("puppeteer");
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

// Uploaded company assets are stored under backend/uploads and referenced as
// "/uploads/...". Convert them to a base64 data URI so puppeteer can embed them.
const fileToDataUri = (storedPath) => {
  if (!storedPath) return null;
  if (/^https?:\/\//i.test(storedPath) || storedPath.startsWith("data:")) {
    return storedPath;
  }
  try {
    const diskPath = path.join(__dirname, "..", storedPath);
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

const getLogoBase64 = (company) => {
  const fromCompany = fileToDataUri(company?.logo);
  if (fromCompany) return fromCompany;

  try {
    const logoPath = path.join(__dirname, "../public/Cloudedata.svg");

    if (fs.existsSync(logoPath)) {
      const logoBuffer = fs.readFileSync(logoPath);
      const base64Logo = logoBuffer.toString("base64");
      return `data:image/svg+xml;base64,${base64Logo}`;
    } else {
      console.warn("Logo file not found at:", logoPath);

      return "https://cloudedata.com/Cloudedata.svg";
    }
  } catch (error) {
    console.error("Error reading logo:", error);
    return "https://cloudedata.com/Cloudedata.svg";
  }
};

// HSN codes per service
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

const GST_RATE = 18; // 18% GST
const CGST_RATE = GST_RATE / 2; // 9%
const SGST_RATE = GST_RATE / 2; // 9%
const DEFAULT_SELLER_STATE_CODE = "07"; // fallback (Delhi)

const getTaxType = (client, sellerStateCode = DEFAULT_SELLER_STATE_CODE) => {
  const country = String(client?.country || "").trim();
  const code = String(client?.stateCode || "").trim();
  if (!country) return "igst";
  if (!code) return "none";
  if (code === String(sellerStateCode || "").trim()) return "cgst_sgst";
  return "igst";
};

// ---------- Number to Words (Indian system) ----------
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
  }).format(amount);

// Terms & Conditions are fully dynamic now (stored per company in
// `company.termsAndConditions`) and rendered on the invoice itself.

// ---------- Generate HTML ----------
const generateHTML = (bill, client, company = {}, bank = {}, options = {}) => {
  const co = company || {};
  const bankInfo = bank || {};
  const logoUrl = getLogoBase64(co);
  const signatureUrl = fileToDataUri(co.signature);
  const jurisdiction = String(co.state || "").toUpperCase();
  // A caller may request a specific variant ("proforma" | "tax"); otherwise the
  // document type follows the bill status (draft => Proforma, else Tax Invoice).
  const isProforma = options.docType
    ? options.docType === "proforma"
    : bill.status === "draft";
  const isPaid = !isProforma && bill.status === "approved";
  // Show the number that matches the rendered variant.
  const invoiceNumber = isProforma
    ? bill.proformaNumber || bill.billNumber || ""
    : bill.billNumber;

  const baseAmount = parseFloat(bill.amount) || 0;
  const taxType = getTaxType(client, co.stateCode);

  const gstAmount =
    taxType === "none"
      ? 0
      : parseFloat(((baseAmount * GST_RATE) / 100).toFixed(2));
  const cgstAmount =
    taxType === "cgst_sgst"
      ? parseFloat(((baseAmount * CGST_RATE) / 100).toFixed(2))
      : 0;
  const sgstAmount =
    taxType === "cgst_sgst"
      ? parseFloat(((baseAmount * SGST_RATE) / 100).toFixed(2))
      : 0;
  const igstAmount = taxType === "igst" ? gstAmount : 0;
  const totalAmount = parseFloat((baseAmount + gstAmount).toFixed(2));

  const gstRateLabel =
    taxType === "none"
      ? "0%"
      : taxType === "cgst_sgst"
        ? `${CGST_RATE}%+${SGST_RATE}%`
        : `${GST_RATE}%`;

  const hsnCode = SERVICE_HSN[bill.service] || "998315";
  const serviceName = SERVICE_NAMES[bill.service] || bill.service;

  // ---- Tax rows (inside the items table) ----
  const makeTaxRow = (label, rate, amount) => `
      <tr>
        <td style="border-left:1px solid #aaa;border-right:1px solid #aaa;border-top:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;border-top:1px solid #aaa;padding:5px 6px;text-align:right;font-size:10.5px;color:#333;">
          ${label}
        </td>
        <td style="border-right:1px solid #aaa;border-top:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;border-top:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;border-top:1px solid #aaa;padding:5px 6px;text-align:center;font-size:10.5px;">${rate}</td>
        <td style="border-right:1px solid #aaa;border-top:1px solid #aaa;padding:5px 6px;text-align:center;font-size:10.5px;">%</td>
        <td style="border-right:1px solid #aaa;border-top:1px solid #aaa;padding:5px 6px;text-align:right;font-size:10.5px;">${formatINR(amount)}</td>
      </tr>`;

  let taxRowsHTML = "";
  if (taxType === "igst") {
    taxRowsHTML = makeTaxRow(
      `IGST Output-${GST_RATE}% (${co.state})`,
      GST_RATE,
      igstAmount,
    );
  } else if (taxType === "cgst_sgst") {
    taxRowsHTML =
      makeTaxRow(
        `CGST Output-${CGST_RATE}% (${co.state})`,
        CGST_RATE,
        cgstAmount,
      ) +
      makeTaxRow(
        `SGST Output-${SGST_RATE}% (${co.state})`,
        SGST_RATE,
        sgstAmount,
      );
  }

  // ---- GST / Tax breakup table ----
  let taxBreakupTableHTML = "";
  if (taxType === "none") {
    taxBreakupTableHTML = `
  <table class="tax-table">
    <thead>
      <tr>
        <th>HSN/SAC</th>
        <th>Taxable Value (₹)</th>
        <th>Total Amount (₹)</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>${hsnCode}</td>
        <td>${formatINR(baseAmount)}</td>
        <td><strong>${formatINR(totalAmount)}</strong></td>
      </tr>
    </tbody>
  </table>`;
  } else if (taxType === "cgst_sgst") {
    taxBreakupTableHTML = `
  <table class="tax-table">
    <thead>
      <tr>
        <th>HSN/SAC</th>
        <th>Taxable Value (₹)</th>
        <th>CGST Rate</th>
        <th>CGST Amount (₹)</th>
        <th>SGST Rate</th>
        <th>SGST Amount (₹)</th>
        <th>Total Amount (₹)</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>${hsnCode}</td>
        <td>${formatINR(baseAmount)}</td>
        <td>${CGST_RATE}%</td>
        <td>${formatINR(cgstAmount)}</td>
        <td>${SGST_RATE}%</td>
        <td>${formatINR(sgstAmount)}</td>
        <td><strong>${formatINR(totalAmount)}</strong></td>
      </tr>
    </tbody>
  </table>`;
  } else {
    taxBreakupTableHTML = `
  <table class="tax-table">
    <thead>
      <tr>
        <th>HSN/SAC</th>
        <th>Taxable Value (₹)</th>
        <th>IGST Rate</th>
        <th>IGST Amount (₹)</th>
        <th>Total Amount (₹)</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>${hsnCode}</td>
        <td>${formatINR(baseAmount)}</td>
        <td>${GST_RATE}%</td>
        <td>${formatINR(igstAmount)}</td>
        <td><strong>${formatINR(totalAmount)}</strong></td>
      </tr>
    </tbody>
  </table>`;
  }

  // ---- Amount breakup rows ----
  let taxAmountRowsHTML = "";
  if (taxType === "igst") {
    taxAmountRowsHTML = `
    <div class="amount-row">
      <span>IGST @ ${GST_RATE}%</span>
      <span>₹ ${formatINR(igstAmount)}</span>
    </div>`;
  } else if (taxType === "cgst_sgst") {
    taxAmountRowsHTML = `
    <div class="amount-row">
      <span>CGST @ ${CGST_RATE}%</span>
      <span>₹ ${formatINR(cgstAmount)}</span>
    </div>
    <div class="amount-row">
      <span>SGST @ ${SGST_RATE}%</span>
      <span>₹ ${formatINR(sgstAmount)}</span>
    </div>`;
  }

  // Build specs rows — exclude Amount, Billing date, Renewal date from table (shown separately)
  const excludedKeys = [
    "amount",
    "billing date",
    "renewal date",
    "billingdate",
    "renewaldate",
  ];
  const specRows = bill.specifications
    .filter(
      (s) => !excludedKeys.includes(s.key.toLowerCase().replace(/\s/g, "")),
    )
    .map(
      (s) => `
      <tr>
        <td style="border:1px solid #ccc;padding:7px 10px;font-size:11px;">${s.key}</td>
        <td style="border:1px solid #ccc;padding:7px 10px;font-size:11px;">${s.value || "—"}</td>
      </tr>`,
    )
    .join("");

  // Dynamic Terms & Conditions (per company). Rendered compactly on the
  // invoice itself; only very long text spills onto a second page.
  const termsText = String(co.termsAndConditions || "").trim();

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>Invoice ${bill.billNumber}</title>
  <style>
    @page { size: A4; margin: 0; }
    * { margin:0; padding:0; box-sizing:border-box; font-family: Arial, sans-serif; }

    body { background:#fff; color:#1e293b; }

    /* ===== PAGE 1 ===== */
    .page {
      width: 210mm;
      min-height: 297mm;
      padding: 5mm 14mm 0mm  14mm;
      position: relative;
      page-break-after: always;
      overflow: visible;
    }
    .page:last-child { page-break-after: avoid; }

    .invoice-header {
  position: relative;

  padding-bottom: 6px;
  margin-bottom: 5px;
  min-height: 30px;
}

.page::before {
  content: "";
  position: absolute;

  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%) rotate(-20deg);

  width: 120mm;   /* Adjust as needed */
  height: 120mm;

  background: url("${logoUrl}") no-repeat center;
  background-size: contain;

  opacity: 0.2;      /* 0.02 - 0.08 looks best */
  z-index: 0;

  pointer-events: none;
}

/* Everything else should stay above watermark */
.page > * {
  position: relative;
  z-index: 1;
}

.company-logo {
  position: absolute;
  top: 0;
  left: 0;
  width: 92px;     
  height: auto;
}

.invoice-title {
  text-align: center;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 1px;
  text-transform: uppercase;
  color: #1e293b;
  line-height: 42px; /* Vertically align with logo */
}

    /* Header */
  /*  .invoice-title {
      text-align:center;
      font-size:15px;
      font-weight:700;
      letter-spacing:1px;
      text-transform:uppercase;
      color:#1e293b;
      margin-bottom:8px;
      padding-bottom:6px;
      border-bottom:2px solid #1e293b;
    } */

    /* Top info grid */
    .top-grid {
      display:grid;
      grid-template-columns: 1fr 1fr;
      gap:0;
      border:1px solid #ccc;
      margin-bottom:0;
    }
    .top-grid .cell {
      padding:8px 10px;
      font-size:10.5px;
      line-height:1.55;
    }
    .top-grid .cell.border-right { border-right:1px solid #ccc; }
    .top-grid .cell.border-bottom { border-bottom:1px solid #ccc; }
    .company-name-top {
      font-size:13px;
      font-weight:700;
      color:#1e293b;
      margin-bottom:3px;
    }
    .label-sm {
      font-size:9.5px;
      font-weight:700;
      color:#64748b;
      text-transform:uppercase;
      letter-spacing:0.3px;
    }
    .value-md {
      font-size:11.5px;
      font-weight:700;
      color:#1e293b;
    }

    /* Bill To */
    .bill-to-section {
      border:1px solid #ccc;
      border-top:none;
      padding:4px 6px;
      font-size:10.5px;
      line-height:1.4;
    }
    .section-head {
      font-size:10px;
      font-weight:700;
      text-transform:uppercase;
      color:#64748b;
      letter-spacing:0.4px;
      margin-bottom:4px;
    }
    .buyer-name {
      font-size:13px;
      font-weight:700;
      color:#1e293b;
    }

    /* Service + Specs Table */
    .specs-table {
      width:100%;
      border-collapse:collapse;
      margin-top:8px;
      font-size:11px;
    }
    .specs-table thead tr {
      background:#f1f5f9;
    }
    .specs-table th {
      border:1px solid #ccc;
      padding:7px 10px;
      text-align:left;
      font-size:10px;
      font-weight:700;
      color:#475569;
      text-transform:uppercase;
      letter-spacing:0.3px;
    }
    .specs-table td {
      border:1px solid #ccc;
      padding:7px 10px;
      font-size:11px;
      color:#1e293b;
    }
    .specs-table tr:nth-child(even) td { background:#f8fafc; }

    /* Amount section */
    .amount-box {
      border:1px solid #ccc;
      border-top:none;
    }
    .amount-row {
      display:flex;
      justify-content:space-between;
      align-items:center;
      padding:6px 10px;
      font-size:11px;
      border-bottom:1px solid #f1f5f9;
    }
    .amount-row:last-child { border-bottom:none; }
    .amount-row.total-row {
      background:#EBEBEB;
      color:#000000;
      font-weight:700;
      font-size:12px;
    }
    .amount-row.words-row {
      font-size:10.5px;
      font-style:italic;
      color:#475569;
      background:#f8fafc;
    }

    /* Tax table */
    .tax-table {
      width:100%;
      border-collapse:collapse;
      margin-top:8px;
      font-size:10.5px;
    }
    .tax-table th {
      border:1px solid #ccc;
      padding:6px 10px;
      background:#f1f5f9;
      font-size:9.5px;
      font-weight:700;
      text-transform:uppercase;
      color:#475569;
      text-align:center;
    }
    .tax-table td {
      border:1px solid #ccc;
      padding:6px 10px;
      text-align:center;
      color:#1e293b;
    }

    /* Bank Details */
    .bank-section {
      margin-top:8px;
      border:1px solid #ccc;
      padding:8px 10px;
      font-size:10.5px;
      line-height:1.7;
    }
    .bank-grid {
      display:grid;
      grid-template-columns:160px 1fr;
      gap:2px 8px;
      font-size:10.5px;
    }
    .bank-key { color:#64748b; font-size:10px; }
    .bank-val { font-weight:600; color:#1e293b; }

    /* Signature row */
    .sig-row {
      display:flex;
      justify-content:space-between;
      margin-top:10px;
      font-size:10.5px;
    }
    .sig-box {
      text-align:center;
      width:180px;
    }
  

    /* Footer p1 */
  .page1-footer {
  position: absolute;
  left: 14mm;
  right: 14mm;
  bottom: 10mm;

  padding-top: 8px;
  border-top: 1px solid #e2e8f0;
  font-size: 9.5px;
  color: #94a3b8;
  text-align: center;
  line-height: 1.5;
}

    /* ===== PAGE 2 - Terms ===== */
    .terms-page {
      width:210mm;
      height:297mm;
      padding:14mm 14mm 14mm 14mm;
      position: relative;
      overflow: hidden;
  page-break-after: avoid;
  box-sizing: border-box;
    }
    .terms-title {
      font-size:12px;
      font-weight:700;
      color:#1e293b;
      text-transform:uppercase;
      letter-spacing:0.5px;
      margin-bottom:2px;
      padding-bottom:4px;
      margin-top:7px;
     border-bottom:1px solid #D5D5D5
; 
    }
    .terms-subtitle {
      font-size:10px;
      color:#64748b;
      margin-bottom:8px;
    }

    .terms-page::before {
  content: "";
  position: absolute;

  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%) rotate(-20deg);

  width: 120mm;
  height: 120mm;

  background: url("${logoUrl}") no-repeat center;
  background-size: contain;

  opacity: 0.2;
  z-index: 0;

  pointer-events: none;
}

.terms-page > * {
  position: relative;
  z-index: 1;
}

  .terms-footer {
  position: absolute;
  left: 14mm;
  right: 14mm;
  bottom: 4mm;

  padding-top: 10px;
  border-top: 1px solid #e2e8f0;
  font-size: 9.5px;
  color: #64748b;
  text-align: center;
  line-height: 1.6;
}
  </style>
</head>
<body>

<!-- ==================== PAGE 1: INVOICE ==================== -->
<div class="page">

  ${
    isPaid
      ? `
  <div style="
    position: absolute;
    top: 12%;
    left: 80%;
     transform: translate(-50%, -50%) ;
    z-index: 10;
    pointer-events: none;
    border: 5px solid #4CAF50;
    border-radius: 12px;
    padding: 8px 18px;
    text-align: center;
    opacity: 0.60;
  ">
    <div style="font-size:18px;font-weight:900;color:#4CAF50;letter-spacing:2px;line-height:1;">PAID</div>
    <div style="font-size:8px;font-weight:700;color:#4CAF50;letter-spacing:1px;">APPROVED</div>
  </div>`
      : ""
  }

     <div class="invoice-header">
    <img
      class="company-logo"
      src="${logoUrl}"
      alt="CloudeData Logo"
    />
    

    <div class="invoice-title"> ${isProforma ? "Proforma Invoice" : "Tax Invoice"}</div>
  </div>

  <!-- Top grid: Company info + Invoice details -->
  <div class="top-grid">
    <!-- Left: Company -->
    <div class="cell border-right border-bottom">
      <div class="company-name-top">${co.name || ""}</div>
      <div>${co.address || ""}</div>
      ${co.gstin ? `<div>GSTIN: <strong>${co.gstin}</strong></div>` : ""}
      <div>State: ${co.state || ""} | Code: ${co.stateCode || ""}</div>
      ${co.cin ? `<div>CIN: ${co.cin}</div>` : ""}
      ${co.pan ? `<div>PAN: ${co.pan}</div>` : ""}
      ${co.mobile ? `<div>Mobile: ${co.mobile}</div>` : ""}
      <div>Email: ${co.email || ""}</div>
      ${co.website ? `<div>Website: ${co.website}</div>` : ""}
      ${co.msmeNumber ? `<div>MSME: ${co.msmeNumber}</div>` : ""}
    </div>
    <!-- Right: Invoice meta -->
    <div class="cell border-bottom">
      <div style="margin-bottom:6px;">
        <div class="label-sm">Invoice No.</div>
        <div class="value-md">${invoiceNumber}</div>
      </div>
      <div style="margin-bottom:6px;">
        <div class="label-sm">Billing Date</div>
        <div class="value-md">${new Date(bill.billingDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</div>
      </div>
      <div style="margin-bottom:6px;">
        <div class="label-sm">Renewal Date</div>
        <div class="value-md">${new Date(bill.renewalDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</div>
      </div>
      <div>
        <div class="label-sm">Service</div>
        <div class="value-md">${serviceName}</div>
      </div>
    </div>
  </div>

  <!-- Bill To -->
  <div class="bill-to-section">
    <div class="section-head">Bill To</div>
    <div class="buyer-name">${client.companyName}</div>
    <div>Representative: <strong>${client.representativeName}</strong></div>
    ${client.phone ? `<div>Phone: ${client.phone}</div>` : ""}
    ${client.email ? `<div>Email: ${client.email}</div>` : ""}
    ${client.gstNumber ? `<div>GSTIN: <strong>${client.gstNumber}</strong></div>` : ""}
      ${client.state ? `<div>State: ${client?.state} | Code: ${client?.stateCode}</div>` : ""}
          ${client.address ? `<div>Address: ${client.address}</div>` : ""}
      ${client.country ? `<div>Country: <strong>${client.country}</strong></div>` : ""}

  </div>

  <!-- Specifications Table -->

  <table style="width:100%;border-collapse:collapse;margin-top:8px;font-size:11px;">
    <thead>
      <tr style="background:#F1F5F9;">
        <th style="border:1px solid #aaa;padding:5px 6px;text-align:center;width:5%;font-size:10px;">Sl<br>No.</th>
        <th style="border:1px solid #aaa;padding:5px 6px;text-align:center;width:36%;font-size:10px;">Description of<br>Services</th>
        <th style="border:1px solid #aaa;padding:5px 6px;text-align:center;width:7%;font-size:10px;">GST<br>Rate</th>
        <th style="border:1px solid #aaa;padding:5px 6px;text-align:center;width:10%;font-size:10px;">Quantity</th>
        <th style="border:1px solid #aaa;padding:5px 6px;text-align:right;width:12%;font-size:10px;">Rate</th>
        <th style="border:1px solid #aaa;padding:5px 6px;text-align:center;width:6%;font-size:10px;">per</th>
        <th style="border:1px solid #aaa;padding:5px 6px;text-align:right;width:14%;font-size:10px;">Amount</th>
      </tr>
    </thead>
    <tbody>

      <!-- Row 1: Main service — bold -->
      <tr>
        <td style="border-left:1px solid #aaa;border-right:1px solid #aaa;padding:5px 6px;text-align:center;font-size:11px;">1</td>
        <td style="border-right:1px solid #aaa;padding:5px 6px;">
          <div style="font-weight:700;font-size:11px;">${serviceName}</div>
          <div style="font-size:10px;color:#555;">From ${new Date(bill.billingDate).toLocaleDateString("en-IN", { day: "2-digit", month: "2-digit", year: "numeric" })} to ${new Date(bill.renewalDate).toLocaleDateString("en-IN", { day: "2-digit", month: "2-digit", year: "numeric" })}</div>
        </td>
        <td style="border-right:1px solid #aaa;padding:5px 6px;text-align:center;font-size:11px;">${gstRateLabel}</td>
        <td style="border-right:1px solid #aaa;padding:5px 6px;text-align:center;font-size:11px;">
          ${(() => {
            const qSpec = bill.specifications.find(
              (s) => s.key.toLowerCase() === "quantity",
            );
            return qSpec ? qSpec.value + " No." : "1 No.";
          })()}
        </td>
        <td style="border-right:1px solid #aaa;padding:5px 6px;text-align:right;font-size:11px;">${formatINR(baseAmount)}</td>
        <td style="border-right:1px solid #aaa;padding:5px 6px;text-align:center;font-size:11px;">No.</td>
        <td style="border-right:1px solid #aaa;padding:5px 6px;text-align:right;font-weight:700;font-size:11px;">${formatINR(baseAmount)}</td>
      </tr>

      <!-- Sub-rows: specs (exclude qty, amount, dates) — indented, no border between them -->
      ${bill.specifications
        .filter(
          (s) =>
            ![
              "quantity",
              "amount",
              "billing date",
              "renewal date",
              "billingdate",
              "renewaldate",
            ].includes(s.key.toLowerCase().replace(/\s/g, "")),
        )
        .map(
          (s) => `
        <tr >
          <td style="border-left:1px solid #aaa;border-right:1px solid #aaa;padding:3px 6px;"></td>
          <td style="border-right:1px solid #aaa;padding:3px 6px 3px 18px;font-size:10.5px;color:#333;">
            ${s.key}${s.value ? " - " + s.value : ""}
          </td>
          <td style="border-right:1px solid #aaa;"></td>
          <td style="border-right:1px solid #aaa;"></td>
          <td style="border-right:1px solid #aaa;"></td>
          <td style="border-right:1px solid #aaa;"></td>
          <td style="border-right:1px solid #aaa;"></td>
        </tr>`,
        )
        .join("")}

      <!-- Empty filler rows to push IGST down (like Tally) -->
      ${Array(6)
        .fill(
          `
        <tr style="height:18px;">
          <td style="border-left:1px solid #aaa;border-right:1px solid #aaa;"></td>
          <td style="border-right:1px solid #aaa;"></td>
          <td style="border-right:1px solid #aaa;"></td>
          <td style="border-right:1px solid #aaa;"></td>
          <td style="border-right:1px solid #aaa;"></td>
          <td style="border-right:1px solid #aaa;"></td>
          <td style="border-right:1px solid #aaa;"></td>
        </tr>`,
        )
        .join("")}

      <!-- Tax row(s) -->
      ${taxRowsHTML}

      <!-- Round Off row -->
      <tr>
        <td style="border-left:1px solid #aaa;border-right:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;padding:3px 6px;text-align:right;font-size:10.5px;color:#333;">Round Off</td>
        <td style="border-right:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;padding:3px 6px;text-align:right;font-size:10.5px;">
          ${(() => {
            const rounded = Math.round(totalAmount);
            const diff = rounded - totalAmount;
            return (diff >= 0 ? "+" : "") + formatINR(diff);
          })()}
        </td>
      </tr>

      <!-- Total row -->
      <tr style="background:#F1F5F9;border-top:2px solid #aaa;">
        <td style="border:1px solid #aaa;padding:6px;"></td>
        <td style="border:1px solid #aaa;padding:6px;font-weight:700;font-size:11px;">Total</td>
        <td style="border:1px solid #aaa;"></td>
        <td style="border:1px solid #aaa;padding:6px;text-align:center;font-weight:700;font-size:11px;">
          ${(() => {
            const qSpec = bill.specifications.find(
              (s) => s.key.toLowerCase() === "quantity",
            );
            return qSpec ? qSpec.value + " No." : "1 No.";
          })()}
        </td>
        <td style="border:1px solid #aaa;"></td>
        <td style="border:1px solid #aaa;"></td>
        <td style="border:1px solid #aaa;padding:6px;text-align:right;font-weight:700;font-size:12px;">₹ ${formatINR(Math.round(totalAmount))}</td>
      </tr>

    </tbody>
  </table>

  <!-- Amount in Words row (below table, Tally style) -->
  <div style="border:1px solid #aaa;border-top:none;display:flex;justify-content:space-between;padding:5px 8px;font-size:10.5px;background:#F1F5F9;">
    <span><strong>Amount Chargeable (in words):</strong> &nbsp; INR ${amountInWords(Math.round(totalAmount))}</span>
    <span style="color:#555;font-style:italic;">E. &amp; O.E.</span>
  </div>

  <!-- GST / Tax Breakup Table -->
  ${taxBreakupTableHTML}

  <!-- Amount Breakup Box -->
  <div class="amount-box" style="margin-top:0;">
    <div class="amount-row">
      <span>Taxable Amount (Before GST)</span>
      <span>₹ ${formatINR(baseAmount)}</span>
    </div>
    ${taxAmountRowsHTML}
    <div class="amount-row total-row">
      <span>Total Amount Payable</span>
      <span>₹ ${formatINR(totalAmount)}</span>
    </div>
  </div>

<!-- Bank Details + Signature -->

<!-- Bank Details -->
${
  bankInfo.bankName
    ? `
<div style="margin-top:8px;border:1px solid #aaa;padding:10px 14px;page-break-inside:avoid;">
  <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#64748b;letter-spacing:0.4px;margin-bottom:6px;">
    Company's Bank Details
  </div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 20px;font-size:10.5px;">
    <div style="display:flex;gap:8px;">
      <span style="color:#64748b;font-size:10px;min-width:100px;">Account Holder</span>
      <span style="font-weight:600;color:#1e293b;">: ${bankInfo.accountHolderName || ""}</span>
    </div>
    <div style="display:flex;gap:8px;">
      <span style="color:#64748b;font-size:10px;min-width:100px;">Account No.</span>
      <span style="font-weight:600;color:#1e293b;">: ${bankInfo.accountNumber || ""}</span>
    </div>
    <div style="display:flex;gap:8px;">
      <span style="color:#64748b;font-size:10px;min-width:100px;">Bank Name</span>
      <span style="font-weight:600;color:#1e293b;">: ${bankInfo.bankName || ""}</span>
    </div>
    <div style="display:flex;gap:8px;">
      <span style="color:#64748b;font-size:10px;min-width:100px;">Branch</span>
      <span style="font-weight:600;color:#1e293b;">: ${bankInfo.branchName || "-"}</span>
    </div>
    <div style="display:flex;gap:8px;">
      <span style="color:#64748b;font-size:10px;min-width:100px;">IFSC Code</span>
      <span style="font-weight:600;color:#1e293b;">: ${bankInfo.ifscCode || ""}</span>
    </div>
    ${
      bankInfo.swiftCode
        ? `<div style="display:flex;gap:8px;">
      <span style="color:#64748b;font-size:10px;min-width:100px;">SWIFT Code</span>
      <span style="font-weight:600;color:#1e293b;">: ${bankInfo.swiftCode}</span>
    </div>`
        : ""
    }
  </div>
</div>`
    : ""
}

${
  signatureUrl
    ? `
<div style="margin-top:10px;text-align:right;">
  <img src="${signatureUrl}" alt="Authorised Signature" style="height:50px;object-fit:contain;" />
  <div style="font-size:10px;color:#334155;border-top:1px solid #aaa;display:inline-block;padding-top:3px;min-width:140px;">Authorised Signatory</div>
</div>`
    : ""
}

  ${
    termsText
      ? `
 <div class="terms-title">Terms &amp; Conditions</div>
  <div class="terms-subtitle">
    Invoice No: <strong>${bill.billNumber}</strong> &nbsp;|&nbsp;
    ${co.name || ""} &nbsp;|&nbsp;
    ${co.website || ""}
  </div>
  <div style="font-size:10px;color:#334155;line-height:1.5;white-space:pre-wrap;">${termsText}</div>`
      : ""
  }

  <!-- Page Footer -->
 <div class="page1-footer" style="position:static;padding-top:8px;border-top:1px solid #e2e8f0;font-size:9.5px;color:#94a3b8;text-align:center;line-height:1.5; page-break-inside:avoid;">
    <strong>SUBJECT TO ${jurisdiction} JURISDICTION</strong> &nbsp;|&nbsp;
    This is a System Generated Invoice
  </div>
</div>

</body>
</html>`;
};

// ---------- Main export ----------
const generatePdf = async (bill, client, company = {}, bank = {}, options = {}) => {
  console.log(`Generating PDF for bill: ${bill.billNumber}`);

  let browser = null;
  try {
    browser = await puppeteer.launch({
      headless: "new",
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--no-zygote",
        "--single-process",
        "--disable-web-security",
        "--disable-features=IsolateOrigins",
      ],
    });

    const page = await browser.newPage();
    await page.setViewport({
      width: 1200,
      height: 1600,
      deviceScaleFactor: 1,
    });

    const html = generateHTML(bill, client, company, bank, options);

    console.log("Setting HTML content...");
    await page.setContent(html, {
      waitUntil: "domcontentloaded",
      timeout: 15000,
    });

    await new Promise((resolve) => setTimeout(resolve, 1000));

    console.log("Generating PDF...");
    const pdfBuffer = await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
      margin: {
        top: "20px",
        bottom: "20px",
        left: "20px",
        right: "20px",
      },
      displayHeaderFooter: false,
      landscape: false,
    });

    console.log(
      `PDF generated successfully. Size: ${(pdfBuffer.length / 1024).toFixed(2)} KB`,
    );

    // Save PDF for debugging (optional)
    const debugName = `${options.docType ? `${options.docType}-` : ""}${bill.billNumber}.pdf`;
    const debugPath = path.join(__dirname, "debug", debugName);
    if (!fs.existsSync(path.dirname(debugPath))) {
      fs.mkdirSync(path.dirname(debugPath), { recursive: true });
    }
    fs.writeFileSync(debugPath, pdfBuffer);
    console.log(`Debug PDF saved: ${debugPath}`);

    return Buffer.from(pdfBuffer);
  } catch (error) {
    console.error("Error generating PDF:", error);
    throw new Error(`Failed to generate PDF: ${error.message}`);
  } finally {
    if (browser) {
      await browser.close();
    }
  }
};
module.exports = { generatePdf };
