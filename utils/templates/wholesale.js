const {
  has,
  esc,
  fmtDate,
  formatINR,
  amountInWords,
  rateOf,
  CTRLBOOKS_LOGO,
} = require("./sharedHelpers");

const path = require("path");
const fs = require("fs");

const MIME_BY_EXT = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

const fileToDataUri = (p) => {
  if (!p) return null;
  if (/^https?:\/\//i.test(p) || p.startsWith("data:")) return p;
  try {
    const disk = path.join(__dirname, "..", "..", "public", p);
    if (fs.existsSync(disk)) {
      const buf = fs.readFileSync(disk);
      const mime = MIME_BY_EXT[path.extname(disk).toLowerCase()] || "image/png";
      return `data:${mime};base64,${buf.toString("base64")}`;
    }
  } catch (e) {}
  return null;
};

// FSSAI logo (public/fssai.png)
const FSSAI_LOGO = fileToDataUri("fssai.png");

// Column widths in percent (must add up to 100)
const COLS = [4, 21, 7, 7, 6, 5, 7, 4, 8, 4, 6, 4, 6, 4, 7];

// Vertical line positions (cumulative %), excluding the last column edge
const COL_EDGES = COLS.slice(0, -1).reduce((acc, w) => {
  acc.push((acc.length ? acc[acc.length - 1] : 0) + w);
  return acc;
}, []);

const COLGROUP = `<colgroup>${COLS.map((w) => `<col style="width:${w}%"/>`).join("")}</colgroup>`;

module.exports = (data) => {
  const {
    bill,
    co,
    logoUrl,
    signatureUrl,
    invoiceNumber,
    lineItems,
    totalQty,
    totalUnit,
    gstType,
    baseAmount,
    roundedTotal,
    roundOff,
    taxGroups,
    sumCgst,
    sumSgst,
    billTo,
    shipTo,
    dispatch,
    bankRows,
    hasBank,
    billingDateStr,
    renewalDateStr,
    termsText,
    hasTerms,
  } = data;

  // Copy type
  const copyType = data.copyType || "Original";
  let copyLabel = "ORIGINAL FOR RECIPIENT";
  if (copyType === "Duplicate") copyLabel = "DUPLICATE FOR SUPPLIER";
  else if (copyType === "Challan") copyLabel = "CHALLAN";

  // Tax sums
  const sumIgst = taxGroups.reduce(
    (s, g) => s + (gstType === "igst" ? g.tax : 0),
    0,
  );
  const sumVat = taxGroups.reduce(
    (s, g) => s + (gstType === "vat" ? g.tax : 0),
    0,
  );

  // Sale type label, e.g. "GST SALE CENTRAL 5%"
  const uniformRate = taxGroups.length === 1 ? ` ${taxGroups[0].rate}%` : "";
  let saleType = "GST SALE";
  if (gstType === "igst") saleType = `GST SALE CENTRAL${uniformRate}`;
  else if (gstType === "cgst_sgst") saleType = `GST SALE LOCAL${uniformRate}`;
  else if (gstType === "vat") saleType = `VAT SALE${uniformRate}`;

  // Place of supply = customer's state (fallback: company state)
  const placeOfSupply = billTo?.state || billTo?.stateName || co.state || "";

  // Party block
  const partyBlock = (title, party) => {
    if (!party) return "";
    const state = party.state || party.stateName || "";
    const stateCode = party.stateCode || party.code || "";
    return `
      <div class="party-block">
        <div class="party-title">${title}</div>
        ${has(party.name) ? `<div class="party-name">${esc(party.name)}</div>` : ""}
        ${has(party.address) ? `<div class="party-line">${esc(party.address)}</div>` : ""}
        <div class="party-row"><span>State</span><b>: ${esc(state)}</b></div>
        <div class="party-row"><span>State Code</span><b>: ${esc(stateCode)}</b></div>
        <div class="party-row"><span>GSTIN No.</span><b>: ${esc(party.gstin || "")}</b></div>
      </div>`;
  };

  // Item rows (Batch No. has its own column)
  const itemRowsHTML = lineItems
    .map((line, index) => {
      const rate = rateOf(line);
      const qty = Number(line.quantity) || 0;
      const amount = Number(line.amount) || 0;
      const unit = has(line.units) ? esc(line.units) : "NOS";
      const hsn = has(line.hsnCode) ? esc(line.hsnCode) : "—";

      const batchField = (line.customFields || []).find(
        (f) =>
          (f.key || "").toLowerCase() === "batch" ||
          (f.key || "").toLowerCase() === "batchno" ||
          (f.label || "").toLowerCase() === "batch" ||
          (f.label || "").toLowerCase() === "batch no" ||
          (f.label || "").toLowerCase() === "batch no.",
      );
      const batchNo = batchField?.value || "—";

      const isIgst = gstType === "igst";
      const isCgstSgst = gstType === "cgst_sgst";
      const isVat = gstType === "vat";
      const isNone = gstType === "none";

      const taxAmt = isNone ? 0 : (amount * rate) / 100;
      const cgstRate = isCgstSgst ? rate / 2 : 0;
      const cgstAmt = isCgstSgst ? taxAmt / 2 : 0;
      const sgstRate = isCgstSgst ? rate / 2 : 0;
      const sgstAmt = isCgstSgst ? taxAmt / 2 : 0;
      const igstRate = isIgst || isVat ? rate : 0;
      const igstAmt = isIgst || isVat ? taxAmt : 0;

      const customSub = (line.customFields || [])
        .filter(
          (f) =>
            has(f.value) &&
            !(f.key || "").toLowerCase().includes("batch") &&
            !(f.label || "").toLowerCase().includes("batch"),
        )
        .map((f) => `<div class="sub">${esc(f.label)}: ${esc(f.value)}</div>`)
        .join("");

      return `
      <tr>
        <td class="c">${index + 1}</td>
        <td>
          <div class="iname">${esc(line.itemName || "")}</div>
          ${customSub}
        </td>
        <td class="c">${esc(batchNo)}</td>
        <td class="c">${hsn}</td>
        <td class="r">${qty}</td>
        <td class="c">${unit}</td>
        <td class="r">${formatINR(line.rate)}</td>
        <td class="c">0</td>
        <td class="r">${formatINR(amount)}</td>
        <td class="c">${isCgstSgst ? cgstRate + "%" : "0"}</td>
        <td class="r">${formatINR(cgstAmt)}</td>
        <td class="c">${isCgstSgst ? sgstRate + "%" : "0"}</td>
        <td class="r">${formatINR(sgstAmt)}</td>
        <td class="c">${isIgst || isVat ? igstRate + "%" : "0"}</td>
        <td class="r">${formatINR(igstAmt)}</td>
      </tr>`;
    })
    .join("");

  const totalRowHTML = `
    <tr>
      <td class="c"></td>
      <td>TOTAL</td>
      <td class="c"></td>
      <td class="c"></td>
      <td class="r">${totalQty}</td>
      <td class="c">${esc(totalUnit || "")}</td>
      <td class="r"></td>
      <td class="c"></td>
      <td class="r">${formatINR(baseAmount)}</td>
      <td class="c"></td>
      <td class="r">${formatINR(sumCgst)}</td>
      <td class="c"></td>
      <td class="r">${formatINR(sumSgst)}</td>
      <td class="c"></td>
      <td class="r">${formatINR(sumIgst)}</td>
    </tr>`;

  // Terms: strip any existing numbering ("1.", "2)") so the list is not double numbered
  const termsLines = hasTerms
    ? termsText
        .split("\n")
        .map((l) => l.trim().replace(/^\d+\s*[.)-]\s*/, ""))
        .filter(Boolean)
    : [
        "All Disputes are Subject to Faridabad Jurisdiction Only.",
        "Complaint if any with reference to this invoice should be lodged within 7 days from the date of invoice.",
        "In case the payment is not made within due date interest 18% p.a. will be charged.",
      ];

  const bankDetailRows = bankRows
    .map(
      ([label, value]) =>
        `<div class="bk-row"><span>${label}</span><b>${esc(value)}</b></div>`,
    )
    .join("");

  const vLinesHTML = COL_EDGES.map(
    (x) => `<div class="vline" style="left:calc(${x}% - 1px);"></div>`,
  ).join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>Invoice ${esc(bill.billNumber || "")}</title>
  <style>
    @page { size: A4; margin: 0; }
    * { margin: 0; padding: 0; box-sizing: border-box; font-family: Arial, Helvetica, sans-serif; }
    html, body, * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { background: #fff; color: #000; font-size: 9px; }

    /* ===== PAGE: frame fills the full A4 height ===== */
    .page {
      width: 210mm;
      min-height: 296mm;
      padding: 6mm 7mm 5mm 7mm;
      display: flex;
      flex-direction: column;
    }
    .frame {
      flex: 1;
      display: flex;
      flex-direction: column;
      border: 1px solid #000;
    }

    /* ===== HEADER ===== */
    .header-top {
      text-align: center;
      font-size: 12px;
      font-weight: 700;
      padding: 3px 0 2px;
    }
    .header-top .sub-line {
      font-size: 7px;
      font-weight: 400;
      font-style: italic;
      margin-top: 1px;
    }
    .header-grid {
      display: grid;
      grid-template-columns: 22% 56% 22%;
      align-items: center;
      padding: 3px 6px 4px 6px;
      border-bottom: 1px solid #000;
    }
    .header-left { text-align: left; }
    .header-center { text-align: center; }
    .header-center .cname { font-size: 16px; font-weight: 800; letter-spacing: 0.5px; }
    .header-center .caddr { font-size: 8.5px; font-weight: 600; line-height: 1.35; }
    .header-right { text-align: right; font-size: 8px; line-height: 1.3; }
    .header-right .copy-label { font-size: 10px; font-weight: 700; }
    .header-right .fssai-logo { max-height: 34px; max-width: 78px; margin-top: 3px; display: inline-block; }
    .logo-img { max-height: 38px; max-width: 95px; object-fit: contain; }

    /* ===== INFO GRID ===== */
    .info-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      border-bottom: 1px solid #000;
    }
    .info-left { border-right: 1px solid #000; padding: 4px 6px; }
    .info-right { padding: 4px 6px; }

    .party-block { margin-bottom: 4px; }
    .party-block:last-child { margin-bottom: 0; }
    .party-title { font-size: 8px; font-weight: 700; text-decoration: underline; margin-bottom: 2px; }
    .party-name { font-size: 9px; font-weight: 700; line-height: 1.3; }
    .party-line { font-size: 8px; line-height: 1.3; margin-bottom: 2px; }
    .party-row { display: flex; font-size: 8px; line-height: 1.35; }
    .party-row span { width: 62px; color: #333; }
    .party-row b { font-weight: 600; }

    .meta-table { width: 100%; table-layout: fixed; font-size: 8px; border-collapse: collapse; }
    .meta-table td { padding: 1.5px 2px; vertical-align: top; line-height: 1.4; word-wrap: break-word; }
    .meta-table .meta-label { font-weight: 600; color: #333; }
    .meta-table .meta-value { font-weight: 700; }
    .meta-table .meta-sep { color: #333; }
    .meta-table .inv-no { font-size: 12px; font-weight: 800; white-space: nowrap; }

    /* ===== ITEMS (head / body / total share the same colgroup) ===== */
    table.grid {
      width: 100%;
      table-layout: fixed;
      border-collapse: separate;
      border-spacing: 0;
      font-size: 8px;
    }
    table.grid th, table.grid td { overflow-wrap: anywhere; }

    table.head th {
      background: #f0f0f0;
      border-right: 1px solid #000;
      border-bottom: 1px solid #000;
      padding: 3px 2px;
      font-size: 7.5px;
      font-weight: 700;
      text-align: center;
      line-height: 1.2;
    }
    table.head th:last-child { border-right: none; }

    /* This box grows to fill all free space, so there is never a blank bottom */
    .items-box {
      position: relative;
      flex: 1 1 auto;
    }
    .items-box .vlines { position: absolute; top: 0; bottom: 0; left: 0; right: 0; pointer-events: none; }
    .items-box .vline { position: absolute; top: 0; bottom: 0; width: 1px; background: #000; }
    table.body { position: relative; z-index: 1; }
    table.body td {
      padding: 2px 3px;
      font-size: 8px;
      vertical-align: top;
      line-height: 1.3;
    }
    table.body tr { page-break-inside: avoid; }

    td.c { text-align: center; }
    td.r { text-align: right; }
    .iname { font-weight: 700; font-size: 8px; }
    .sub { font-size: 7px; color: #444; }

    table.total td {
      border-top: 1px solid #000;
      border-right: 1px solid #000;
      padding: 3px 3px;
      font-weight: 700;
      font-size: 8px;
      background: #fafafa;
    }
    table.total td:last-child { border-right: none; }

    /* ===== BOTTOM SECTION ===== */
    .bottom-grid {
      display: grid;
      grid-template-columns: 55% 45%;
      border-top: 1px solid #000;
      page-break-inside: avoid;
    }
    .bottom-left { border-right: 1px solid #000; padding: 4px 6px; display: flex; flex-direction: column; }
    .bottom-right { padding: 4px 6px; display: flex; flex-direction: column; }

    .bk-title { font-size: 8px; font-weight: 700; margin-bottom: 2px; }
    .bk-row { display: flex; font-size: 7.5px; line-height: 1.45; }
    .bk-row span { min-width: 80px; color: #333; }
    .bk-row b { font-weight: 600; }

    .words-block { margin-top: 4px; font-size: 7.5px; line-height: 1.45; }
    .words-block .label { font-weight: 700; }
    .bill-words { font-weight: 700; font-size: 8.5px; margin-top: 2px; }

    .declaration { margin-top: 4px; font-size: 7px; line-height: 1.4; }
    .declaration b { font-weight: 700; }

    .terms-block { margin-top: 4px; font-size: 7px; line-height: 1.4; }
    .terms-block .t-title { font-weight: 700; margin-bottom: 1px; }
    .terms-block ol { margin-left: 12px; padding-left: 0; }
    .terms-block li { margin-bottom: 1px; }

    .receiver-sign {
      margin-top: auto;
      border-top: 1px solid #000;
      padding-top: 3px;
      font-size: 7.5px;
      font-weight: 700;
      text-align: center;
    }

    .summary-table { width: 100%; border-collapse: collapse; font-size: 8px; }
    .summary-table td { padding: 2px 3px; vertical-align: top; line-height: 1.4; }
    .summary-table .s-label { text-align: left; }
    .summary-table .s-value { text-align: right; font-weight: 600; }
    .summary-table .grand-total td {
      font-weight: 700;
      font-size: 10px;
      border-top: 1px solid #000;
      border-bottom: 1px solid #000;
      padding: 3px;
    }
    .sign-block { margin-top: auto; }
    .for-company { font-size: 8.5px; font-weight: 700; text-align: right; }
    .sign-area {
      margin-top: 2px;
      height: 42px;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      justify-content: flex-end;
    }
    .sign-area img { max-height: 34px; max-width: 120px; }
    .sign-line {
      border-top: 1px solid #000;
      width: 150px;
      margin-left: auto;
      text-align: center;
      font-size: 7.5px;
      margin-top: 2px;
      padding-top: 1px;
      font-weight: 600;
    }
    .sign-meta { font-size: 7px; line-height: 1.5; margin-top: 3px; }

    /* ===== FOOTER (below the frame) ===== */
    .footer-notes { margin-top: 3px; font-size: 7px; line-height: 1.4; }
    .footer-notes .rev-charges { font-weight: 700; }
    .footer-software { font-size: 6.5px; color: #555; margin-top: 2px; }
  </style>
</head>
<body>

<div class="page">
  <div class="frame">

    <!-- ===== TOP HEADER ===== -->
    <div class="header-top">
      TAX INVOICE
      <div class="sub-line">(Under Section 31 Of CGST Act 2017 and Rule 7- Tax Invoice)</div>
    </div>

    <div class="header-grid">
      <div class="header-left">
        ${logoUrl ? `<img src="${logoUrl}" class="logo-img" alt="Logo"/>` : ""}
      </div>
      <div class="header-center">
        <div class="cname">${esc(co.name || "")}</div>
        ${has(co.address) ? `<div class="caddr">${esc(co.address)}</div>` : ""}
        ${has(co.state) ? `<div class="caddr">${esc(co.state)}</div>` : ""}
        <div class="caddr">
          ${has(co.mobile) ? `PH. NO. : ${esc(co.mobile)}` : ""}
          ${has(co.gstin) ? ` &nbsp; GSTIN NO. : ${esc(co.gstin)}` : ""}
        </div>
        <div class="caddr">
          ${has(co.pan) ? `PAN : ${esc(co.pan)}` : ""}
          ${has(co.msmeNumber) ? ` &nbsp; UDYAM-${esc(co.msmeNumber)}` : ""}
        </div>
      </div>
      <div class="header-right">
        <div class="copy-label">${copyLabel}</div>
        ${FSSAI_LOGO ? `<img src="${FSSAI_LOGO}" class="fssai-logo" alt="FSSAI"/>` : ""}
      </div>
    </div>

    <!-- ===== INFO GRID ===== -->
    <div class="info-grid">
      <div class="info-left">
        ${partyBlock("Details of Receiver (Billed To):", billTo)}
        ${partyBlock("Details of Consignee(Shipped To):", shipTo || billTo)}
      </div>
      <div class="info-right">
        <table class="meta-table">
          <colgroup>
            <col style="width:21%"/><col style="width:3%"/><col style="width:26%"/>
            <col style="width:21%"/><col style="width:3%"/><col style="width:26%"/>
          </colgroup>
          <tr>
            <td class="meta-label">Invoice No</td>
            <td class="meta-sep">:</td>
            <td class="meta-value inv-no" colspan="4">${esc(invoiceNumber || "")}</td>
          </tr>
          <tr>
            <td class="meta-label">Date</td>
            <td class="meta-sep">:</td>
            <td class="meta-value">${esc(billingDateStr || "")}</td>
            <td class="meta-label">Prepare Date</td>
            <td class="meta-sep">:</td>
            <td class="meta-value">${esc(billingDateStr || "")}</td>
          </tr>
          ${
            has(renewalDateStr)
              ? `
          <tr>
            <td class="meta-label">Renewal Date</td>
            <td class="meta-sep">:</td>
            <td class="meta-value" colspan="4">${esc(renewalDateStr)}</td>
          </tr>`
              : ""
          }
          <tr>
            <td class="meta-label">PO No</td>
            <td class="meta-sep">:</td>
            <td class="meta-value"></td>
            <td class="meta-label">PO Date</td>
            <td class="meta-sep">:</td>
            <td class="meta-value"></td>
          </tr>
          <tr>
            <td class="meta-label">Vendor Code</td>
            <td class="meta-sep">:</td>
            <td class="meta-value"></td>
            <td class="meta-label">Payment Terms</td>
            <td class="meta-sep">:</td>
            <td class="meta-value">0 Days</td>
          </tr>
          <tr>
            <td class="meta-label">Transport</td>
            <td class="meta-sep">:</td>
            <td class="meta-value">${esc(dispatch?.through || "")}</td>
            <td class="meta-label">Vehicle No.</td>
            <td class="meta-sep">:</td>
            <td class="meta-value">${esc(dispatch?.vehicleNo || "")}</td>
          </tr>
          <tr>
            <td class="meta-label">Carrier</td>
            <td class="meta-sep">:</td>
            <td class="meta-value"></td>
            <td class="meta-label">GR No</td>
            <td class="meta-sep">:</td>
            <td class="meta-value"></td>
          </tr>
          <tr>
            <td class="meta-label">Place of Supply</td>
            <td class="meta-sep">:</td>
            <td class="meta-value">${esc(placeOfSupply)}</td>
            <td class="meta-label">Sale Type</td>
            <td class="meta-sep">:</td>
            <td class="meta-value">${esc(saleType)}</td>
          </tr>
          <tr>
            <td class="meta-label">E.Way Bill No.</td>
            <td class="meta-sep">:</td>
            <td class="meta-value" colspan="4">${esc(dispatch?.documentNo || "")}</td>
          </tr>
        </table>
      </div>
    </div>

    <!-- ===== ITEMS: HEADER ===== -->
    <table class="grid head">
      ${COLGROUP}
      <thead>
        <tr>
          <th>Sr. No.</th>
          <th style="text-align:left;">Description of Goods</th>
          <th>Batch No.</th>
          <th>HSN Code</th>
          <th>Quantity</th>
          <th>Unit</th>
          <th>Rate</th>
          <th>Disc %</th>
          <th>Taxable Value</th>
          <th>CGST %</th>
          <th>CGST Amt</th>
          <th>SGST %</th>
          <th>SGST Amt</th>
          <th>IGST %</th>
          <th>IGST Amt</th>
        </tr>
      </thead>
    </table>

    <!-- ===== ITEMS: BODY (grows to fill the page) ===== -->
    <div class="items-box">
      <div class="vlines">${vLinesHTML}</div>
      <table class="grid body">
        ${COLGROUP}
        <tbody>
          ${itemRowsHTML}
        </tbody>
      </table>
    </div>

    <!-- ===== ITEMS: TOTAL ===== -->
    <table class="grid total">
      ${COLGROUP}
      <tbody>
        ${totalRowHTML}
      </tbody>
    </table>

    <!-- ===== BOTTOM SECTION ===== -->
    <div class="bottom-grid">
      <div class="bottom-left">
        ${
          hasBank
            ? `
        <div class="bk-title">Bank Details :</div>
        ${bankDetailRows}
        `
            : ""
        }

        <div class="words-block">
          <div><span class="label">CGST In Words</span> : ${amountInWords(sumCgst)}</div>
          <div><span class="label">SGST In Words</span> : ${amountInWords(sumSgst)}</div>
          ${sumIgst > 0 ? `<div><span class="label">IGST In Words</span> : ${amountInWords(sumIgst)}</div>` : ""}
          <div class="bill-words">Bill Amount in Words : ${amountInWords(roundedTotal)}</div>
        </div>

        <div class="declaration">
          <b>DECLARATION :</b> Certified that the particulars given above are true and correct and the amount indicated represent the price actually charged and that there is no flow of additional consideration directly or indirectly from the buyer.
        </div>

        <div class="terms-block">
          <div class="t-title">Terms &amp; Conditions :</div>
          <ol>
            ${termsLines.map((line) => `<li>${esc(line)}</li>`).join("")}
          </ol>
        </div>

        <div class="receiver-sign">Receiver's Signature</div>
      </div>

      <div class="bottom-right">
        <table class="summary-table">
          <tr>
            <td class="s-label">Total Amount Before Tax</td>
            <td class="s-value">${formatINR(baseAmount)}</td>
          </tr>
          <tr>
            <td class="s-label">Add : CGST</td>
            <td class="s-value">${formatINR(sumCgst)}</td>
          </tr>
          <tr>
            <td class="s-label">Add : SGST</td>
            <td class="s-value">${formatINR(sumSgst)}</td>
          </tr>
          <tr>
            <td class="s-label">Add : IGST</td>
            <td class="s-value">${formatINR(sumIgst)}</td>
          </tr>
          ${
            sumVat > 0
              ? `
          <tr>
            <td class="s-label">Add : VAT</td>
            <td class="s-value">${formatINR(sumVat)}</td>
          </tr>`
              : ""
          }
          <tr>
            <td class="s-label">Round Off</td>
            <td class="s-value">${(roundOff >= 0 ? "+" : "") + formatINR(roundOff)}</td>
          </tr>
          <tr class="grand-total">
            <td>Grand Total (Rs.)</td>
            <td style="text-align:right;">${formatINR(roundedTotal)}</td>
          </tr>
        </table>

        <div class="sign-block">
          <div class="for-company">For ${esc(co.name || "")}</div>
          <div class="sign-area">
            ${signatureUrl ? `<img src="${signatureUrl}" alt="Signature"/>` : ""}
          </div>
          <div class="sign-line">Authorised Signatory</div>
          <div class="sign-meta">
            Name : ____________________<br/>
            Designation : ______________
          </div>
        </div>
      </div>
    </div>

  </div><!-- /frame -->

  <!-- ===== FOOTER ===== -->
  <div class="footer-notes">
    <div class="rev-charges">WHETHER REVERSE CHARGES IS APPLICABLE (YES / NO)</div>
    <div class="footer-software">
      Software By : CtrlBooks
      ${CTRLBOOKS_LOGO ? `&nbsp;·&nbsp;<img src="${CTRLBOOKS_LOGO}" style="height:10px;vertical-align:middle;"/>` : ""}
      &nbsp;·&nbsp;www.ctrlbooks.com
    </div>
  </div>
</div>

</body>
</html>`;
};

