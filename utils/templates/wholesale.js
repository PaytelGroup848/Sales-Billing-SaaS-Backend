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
    fillerCount,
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
    hasSignature,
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

  // Party block
  const partyBlock = (title, party) => {
    if (!party) return "";
    return `
      <div class="party-block">
        <div class="party-title">${title}</div>
        ${has(party.name) ? `<div class="party-name">${esc(party.name)}</div>` : ""}
        ${has(party.address) ? `<div class="party-line">${esc(party.address)}</div>` : ""}
        <div class="party-row"><span>State</span><b>: ${esc(party.state || "")}</b></div>
        <div class="party-row"><span>State Code</span><b>: ${esc(party.stateCode || "")}</b></div>
        <div class="party-row"><span>GSTIN No.</span><b>: ${esc(party.gstin || "")}</b></div>
      </div>`;
  };

  // Item rows — Batch No. in its own column, NOT in description
  const itemRowsHTML = lineItems
    .map((line, index) => {
      const rate = rateOf(line);
      const qty = Number(line.quantity) || 0;
      const amount = Number(line.amount) || 0;
      const unit = has(line.units) ? esc(line.units) : "NOS";
      const hsn = has(line.hsnCode) ? esc(line.hsnCode) : "—";

      // Batch field (customFields se)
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

      // Remaining custom fields (batch ko chhod kar) description ke andar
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

  const fillerRowsHTML = Array(fillerCount)
    .fill(`<tr class="filler"><td colspan="15">&nbsp;</td></tr>`)
    .join("");

  const totalRowHTML = `
    <tr class="total-row">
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

  const termsLines = hasTerms
    ? termsText.split("\n").filter(Boolean)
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

    .page {
      width: 210mm;
      height: 297mm;
      padding: 5mm 7mm 0 7mm;
      position: relative;
      overflow: hidden;
    }

    .layout { width: 100%; border-collapse: collapse; }
    .layout > tbody > tr > td, .layout > tfoot > tr > td { padding: 0; vertical-align: top; }
    .footer-space { height: 9mm; }
    tr { page-break-inside: avoid; }

    /* ===== HEADER ===== */
    .header-top {
      text-align: center;
      font-size: 12px;
      font-weight: 700;
      padding-bottom: 2px;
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
      padding: 3px 0 4px 0;
      border-top: 1px solid #000;
      border-bottom: 1px solid #000;
    }
    .header-left { text-align: left; font-size: 8px; line-height: 1.3; }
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
      border-left: 1px solid #000;
      border-right: 1px solid #000;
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

    .meta-table { width: 100%; font-size: 8px; border-collapse: collapse; }
    .meta-table td { padding: 1.5px 2px; vertical-align: top; line-height: 1.4; }
    .meta-table .meta-label { font-weight: 600; color: #333; white-space: nowrap; }
    .meta-table .meta-value { font-weight: 700; }
    .meta-table .meta-sep { color: #333; }

    /* ===== ITEMS TABLE ===== */
    table.items {
      width: 100%;
      border-collapse: collapse;
      font-size: 8px;
    }
    table.items thead th {
      background: #f0f0f0;
      border: 1px solid #000;
      border-top: none;
      padding: 3px 2px;
      font-size: 7.5px;
      font-weight: 700;
      text-align: center;
      line-height: 1.2;
    }
    table.items tbody td {
      border-left: 1px solid #000;
      border-right: 1px solid #000;
      padding: 2px 3px;
      font-size: 8px;
      vertical-align: top;
      line-height: 1.3;
    }
    table.items tbody tr { border-bottom: 1px solid #000; }
    table.items td.c { text-align: center; }
    table.items td.r { text-align: right; }
    .iname { font-weight: 700; font-size: 8px; }
    .sub { font-size: 7px; color: #444; }
    tr.filler td { height: 12px; border-bottom: none; }
    tr.total-row td { font-weight: 700; font-size: 8px; border-top: 2px solid #000; border-bottom: 2px solid #000; padding: 3px 3px; }

    /* ===== BOTTOM SECTION ===== */
    .bottom-grid {
      display: grid;
      grid-template-columns: 55% 45%;
      border-left: 1px solid #000;
      border-right: 1px solid #000;
      border-bottom: 1px solid #000;
    }
    .bottom-left { border-right: 1px solid #000; padding: 4px 6px; }
    .bottom-right { padding: 4px 6px; }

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
      margin-top: 6px;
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
    .for-company { margin-top: 6px; font-size: 8.5px; font-weight: 700; text-align: right; }
    .sign-area {
      margin-top: 2px;
      height: 42px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: flex-end;
    }
    .sign-area img { max-height: 34px; max-width: 120px; }
    .sign-line { border-top: 1px solid #000; width: 140px; text-align: center; font-size: 7.5px; margin-top: 2px; padding-top: 1px; font-weight: 600; }
    .sign-meta { font-size: 7px; line-height: 1.5; margin-top: 3px; }

    /* ===== FOOTER ===== */
    .footer-notes {
      margin-top: 3px;
      font-size: 7px;
      line-height: 1.4;
    }
    .footer-notes .rev-charges { font-weight: 700; }
    .footer-software { font-size: 6.5px; color: #555; margin-top: 2px; }
  </style>
</head>
<body>

<div class="page">
  <table class="layout">
    <tbody>
      <tr>
        <td>

    <!-- ===== TOP HEADER (no line under sub-line) ===== -->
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
          <tr>
            <td class="meta-label">Invoice No</td>
            <td class="meta-sep">:</td>
            <td class="meta-value" style="font-size:12px;">${esc(invoiceNumber || "")}</td>
            <td class="meta-label">Date</td>
            <td class="meta-sep">:</td>
            <td class="meta-value">${esc(billingDateStr || "")}</td>
          </tr>
          <tr>
            <td class="meta-label">Prepare Date &amp; Time</td>
            <td class="meta-sep">:</td>
            <td class="meta-value" colspan="4">${esc(billingDateStr || "")}</td>
          </tr>
          ${
            has(renewalDateStr)
              ? `
          <tr>
            <td class="meta-label">Renewal Date &amp; Time</td>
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
            <td class="meta-value">${esc(co.state || "")}</td>
            <td class="meta-label">Sale Type</td>
            <td class="meta-sep">:</td>
            <td class="meta-value">GST SALE</td>
          </tr>
          <tr>
            <td class="meta-label">E.Way Bill No.</td>
            <td class="meta-sep">:</td>
            <td class="meta-value" colspan="4">${esc(dispatch?.documentNo || "")}</td>
          </tr>
        </table>
      </div>
    </div>

    <!-- ===== ITEMS TABLE ===== -->
    <table class="items">
      <thead>
        <tr>
          <th style="width:4%;">Sr. No.</th>
          <th style="width:22%;text-align:left;">Description of Goods</th>
          <th style="width:7%;">Batch No.</th>
          <th style="width:7%;">HSN Code</th>
          <th style="width:6%;">Quantity</th>
          <th style="width:5%;">Unit</th>
          <th style="width:7%;">Rate</th>
          <th style="width:4%;">Disc %</th>
          <th style="width:8%;">Taxable Value</th>
          <th style="width:5%;">CGST %</th>
          <th style="width:6%;">CGST Amt</th>
          <th style="width:5%;">SGST %</th>
          <th style="width:6%;">SGST Amt</th>
          <th style="width:5%;">IGST %</th>
          <th style="width:6%;">IGST Amt</th>
        </tr>
      </thead>
      <tbody>
        ${itemRowsHTML}
        ${fillerRowsHTML}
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
            ${termsLines.map((line) => `<li>${esc(line.trim())}</li>`).join("")}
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

    <!-- ===== FOOTER ===== -->
    <div class="footer-notes">
      <div class="rev-charges">WHETHER REVERSE CHARGES IS APPLICABLE (YES / NO)</div>
      <div class="footer-software">
        Software By : CtrlBooks
        ${CTRLBOOKS_LOGO ? `&nbsp;·&nbsp;<img src="${CTRLBOOKS_LOGO}" style="height:10px;vertical-align:middle;"/>` : ""}
        &nbsp;·&nbsp;www.ctrlbooks.com
      </div>
    </div>

        </td>
      </tr>
    </tbody>
    <tfoot>
      <tr><td><div class="footer-space"></div></td></tr>
    </tfoot>
  </table>
</div>

</body>
</html>`;
};
