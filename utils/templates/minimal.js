const {
  has,
  esc,
  fmtDate,
  formatINR,
  amountInWords,
  rateOf,
  CTRLBOOKS_LOGO,
} = require("./sharedHelpers");

/*
  MINIMAL — ultra-clean, lots of whitespace, hairline rules, typography-focused.
  No heavy borders or fills; hierarchy comes from spacing and type weight.
*/
module.exports = (data) => {
  const {
    bill,
    co,
    logoUrl,
    signatureUrl,
    invoiceTitle,
    invoiceNumber,
    lineItems,
    totalQty,
    totalUnit,
    fillerCount,
    gstType,
    taxName,
    stateSuffix,
    baseAmount,
    gstAmount,
    roundedTotal,
    roundOff,
    taxGroups,
    sumCgst,
    sumSgst,
    billTo,
    shipTo,
    dispatch,
    order,
    bankRows,
    hasBank,
    hasSignature,
    billingDateStr,
    renewalDateStr,
    termsText,
    hasTerms,
    termsSubtitleParts,
    footerParts,
    companyStateLine,
  } = data;

  const lbl = (t) => `<div class="lbl">${t}</div>`;

  /* ---- Items rows ---- */
  const itemRowsHTML = lineItems
    .map((line, index) => {
      const rate = rateOf(line);
      const amount = Number(line.amount) || 0;
      const qty = Number(line.quantity) || 0;
      const unit = has(line.units) ? esc(line.units) : "No.";
      const customRows = (Array.isArray(line.customFields) ? line.customFields : [])
        .filter((field) => has(field.value))
        .map(
          (field) =>
            `<div class="sub">${has(field.label) ? esc(field.label) + ": " : ""}${esc(field.value)}</div>`,
        )
        .join("");

      return `
      <tr>
        <td class="c idx">${String(index + 1).padStart(2, "0")}</td>
        <td>
          <div class="iname">${esc(line.itemName || "")}</div>
          ${has(line.hsnCode) ? `<div class="sub">HSN ${esc(line.hsnCode)}</div>` : ""}
          ${customRows}
        </td>
        <td class="c">${gstType === "none" ? "—" : rate + "%"}</td>
        <td class="c">${qty} ${unit}</td>
        <td class="r">${formatINR(line.rate)}</td>
        <td class="r strong">${formatINR(amount)}</td>
      </tr>`;
    })
    .join("");

  const fillerRowsHTML = Array(fillerCount)
    .fill(`<tr class="filler"><td colspan="6"></td></tr>`)
    .join("");

  /* ---- Tax rows ---- */
  let taxRowsHTML = "";
  taxGroups.forEach((g) => {
    const row = (label, amt) => `
      <tr class="taxrow">
        <td colspan="4"></td>
        <td class="r muted">${label}</td>
        <td class="r">${formatINR(amt)}</td>
      </tr>`;
    if (gstType === "igst") taxRowsHTML += row(`IGST ${g.rate}%${stateSuffix}`, g.tax);
    else if (gstType === "cgst_sgst")
      taxRowsHTML += row(`CGST ${g.half}%${stateSuffix}`, g.cgst) + row(`SGST ${g.half}%${stateSuffix}`, g.sgst);
    else if (gstType === "vat") taxRowsHTML += row(`VAT ${g.rate}%${stateSuffix}`, g.tax);
  });

  const roundOffRowHTML =
    Math.abs(roundOff) > 0.001
      ? `
      <tr class="taxrow">
        <td colspan="4"></td>
        <td class="r muted">Round Off</td>
        <td class="r">${(roundOff >= 0 ? "+" : "") + formatINR(roundOff)}</td>
      </tr>`
      : "";

  /* ---- GST breakup (hairline rows) ---- */
  let gstHeadHTML = "";
  let gstRowsHTML = "";
  let gstTotalRowHTML = "";

  if (gstType === "cgst_sgst") {
    gstHeadHTML = `
      <tr>
        <th rowspan="2">Taxable Value</th><th colspan="2">CGST</th>
        <th colspan="2">SGST / UTGST</th><th rowspan="2">Total Tax</th>
      </tr>
      <tr><th>Rate</th><th>Amount</th><th>Rate</th><th>Amount</th></tr>`;
    gstRowsHTML = taxGroups
      .map(
        (g) => `
      <tr>
        <td>${formatINR(g.taxable)}</td><td class="c">${g.half}%</td><td>${formatINR(g.cgst)}</td>
        <td class="c">${g.half}%</td><td>${formatINR(g.sgst)}</td><td>${formatINR(g.tax)}</td>
      </tr>`,
      )
      .join("");
    gstTotalRowHTML = `
      <tr class="gst-total">
        <td>${formatINR(baseAmount)}</td><td></td><td>${formatINR(sumCgst)}</td>
        <td></td><td>${formatINR(sumSgst)}</td><td>${formatINR(gstAmount)}</td>
      </tr>`;
  } else if (gstType === "igst" || gstType === "vat") {
    gstHeadHTML = `
      <tr>
        <th rowspan="2">Taxable Value</th><th colspan="2">${taxName}</th><th rowspan="2">Total Tax</th>
      </tr>
      <tr><th>Rate</th><th>Amount</th></tr>`;
    gstRowsHTML = taxGroups
      .map(
        (g) => `
      <tr>
        <td>${formatINR(g.taxable)}</td><td class="c">${g.rate}%</td>
        <td>${formatINR(g.tax)}</td><td>${formatINR(g.tax)}</td>
      </tr>`,
      )
      .join("");
    gstTotalRowHTML = `
      <tr class="gst-total">
        <td>${formatINR(baseAmount)}</td><td></td>
        <td>${formatINR(gstAmount)}</td><td>${formatINR(gstAmount)}</td>
      </tr>`;
  } else {
    gstHeadHTML = `<tr><th>Taxable Value</th><th>Total Tax</th></tr>`;
    gstRowsHTML = taxGroups
      .map((g) => `<tr><td>${formatINR(g.taxable)}</td><td>${formatINR(0)}</td></tr>`)
      .join("");
    gstTotalRowHTML = `<tr class="gst-total"><td>${formatINR(baseAmount)}</td><td>${formatINR(0)}</td></tr>`;
  }

  /* ---- Party columns ---- */
  const partyCols = [];
  partyCols.push(`
    <div class="pcol">
      ${lbl("Bill To")}
      ${has(billTo.name) ? `<div class="pname">${esc(billTo.name)}</div>` : ""}
      ${has(billTo.representative) ? `<div class="ln">${esc(billTo.representative)}</div>` : ""}
      ${has(billTo.address) ? `<div class="ln">${esc(billTo.address)}</div>` : ""}
      ${has(billTo.gstin) ? `<div class="ln">GSTIN ${esc(billTo.gstin)}</div>` : ""}
      ${has(billTo.phone) ? `<div class="ln">${esc(billTo.phone)}</div>` : ""}
      ${has(billTo.email) ? `<div class="ln">${esc(billTo.email)}</div>` : ""}
      ${billTo.stateLine ? `<div class="ln">${billTo.stateLine}</div>` : ""}
      ${has(billTo.country) ? `<div class="ln">${esc(billTo.country)}</div>` : ""}
    </div>`);

  if (shipTo) {
    partyCols.push(`
    <div class="pcol">
      ${lbl("Ship To")}
      ${has(shipTo.name) ? `<div class="pname">${esc(shipTo.name)}</div>` : ""}
      ${has(shipTo.gstin) ? `<div class="ln">GSTIN/UIN ${esc(shipTo.gstin)}</div>` : ""}
      ${has(shipTo.address) ? `<div class="ln">${esc(shipTo.address)}</div>` : ""}
      ${has(shipTo.country) ? `<div class="ln">${esc(shipTo.country)}</div>` : ""}
      ${shipTo.stateLine ? `<div class="ln">${shipTo.stateLine}</div>` : ""}
    </div>`);
  }

  if (dispatch) {
    partyCols.push(`
    <div class="pcol">
      ${lbl("Dispatch")}
      ${has(dispatch.from) ? `<div class="ln">From — ${esc(dispatch.from)}</div>` : ""}
      ${has(dispatch.through) ? `<div class="ln">Through — ${esc(dispatch.through)}</div>` : ""}
      ${has(dispatch.documentNo) ? `<div class="ln">Doc ${esc(dispatch.documentNo)}</div>` : ""}
      ${has(dispatch.date) ? `<div class="ln">${fmtDate(dispatch.date)}</div>` : ""}
      ${has(dispatch.vehicleNo) ? `<div class="ln">Vehicle ${esc(dispatch.vehicleNo)}</div>` : ""}
    </div>`);
  }

  if (order) {
    partyCols.push(`
    <div class="pcol">
      ${lbl("Order")}
      ${has(order.orderNo) ? `<div class="ln">No. ${esc(order.orderNo)}</div>` : ""}
      ${has(order.orderDate) ? `<div class="ln">${fmtDate(order.orderDate)}</div>` : ""}
      ${has(order.termsOfDelivery) ? `<div class="ln">${esc(order.termsOfDelivery)}</div>` : ""}
    </div>`);
  }

  /* ---- Meta ---- */
  const metaRows = [];
  if (billingDateStr) metaRows.push([`Billing Date`, billingDateStr]);
  if (renewalDateStr) metaRows.push([`Renewal Date`, renewalDateStr]);
  metaRows.push([`Items`, String(lineItems.length)]);

  const metaHTML = metaRows
    .map(([k, v]) => `<div class="mrow"><span>${k}</span><b>${v}</b></div>`)
    .join("");

  /* ---- Bank + signature ---- */
  const bankBoxHTML = hasBank
    ? `
    <div class="bankbox">
      ${lbl("Bank Details")}
      ${bankRows.map(([label, value]) => `<div class="bk"><span>${label}</span><b>${esc(value)}</b></div>`).join("")}
    </div>`
    : "";

  const signatureBoxHTML = hasSignature
    ? `
    <div class="signbox">
      ${has(co.name) ? `<div class="sfor">For ${esc(co.name)}</div>` : "<div></div>"}
      <div class="simg"><img src="${signatureUrl}" alt="Signature" /></div>
      <div class="sline">Authorised Signatory</div>
    </div>`
    : "";

  const bankSignatureRowHTML =
    hasBank || hasSignature
      ? `<div class="bank-row">${bankBoxHTML}${signatureBoxHTML}</div>`
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>Invoice ${esc(bill.billNumber)}</title>
  <style>
    @page { size: A4; margin: 0; }
    * { margin:0; padding:0; box-sizing:border-box;
        font-family: "Helvetica Neue", Helvetica, Arial, sans-serif; }
    html, body, * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { background:#fff; color:#111827; }

    .page { width: 210mm; height: 297mm; padding: 12mm 16mm 0 16mm; position: relative; overflow: hidden; }
    .layout { width: 100%; border-collapse: collapse; }
    .layout > tbody > tr > td, .layout > tfoot > tr > td { padding: 0; vertical-align: top; }
    .footer-space { height: 15mm; }
    tr { page-break-inside: avoid; }

    .doc-footer {
      position: fixed; left: 16mm; right: 16mm; bottom: 5mm;
      padding-top: 6px; border-top: 1px solid #f1f5f9; background: #fff;
      z-index: 5; font-size: 8px; color: #cbd5e1; text-align: center; letter-spacing: .3px;
    }

    /* Header */
    .head { display: flex; align-items: flex-start; justify-content: space-between;
      padding-bottom: 14px; border-bottom: 1px solid #e5e7eb; }
    .head .logo { max-height: 40px; max-width: 110px; object-fit: contain; margin-bottom: 8px; }
    .head .cname { font-size: 14px; font-weight: 600; letter-spacing: .2px; color: #111827; }
    .head .cmeta { font-size: 8.5px; color: #9ca3af; line-height: 1.7; margin-top: 5px; }
    .head .rt { text-align: right; }
    .head .rtitle { font-size: 20px; font-weight: 300; letter-spacing: 4px; text-transform: uppercase; color: #111827; }
    .head .rno { font-size: 9.5px; color: #6b7280; letter-spacing: .5px; margin-top: 6px; }

    .lbl { font-size: 7.5px; font-weight: 700; letter-spacing: 1.4px; text-transform: uppercase;
      color: #9ca3af; margin-bottom: 5px; }

    /* Meta */
    .meta { display: flex; justify-content: flex-end; margin: 16px 0 8px; }
    .mrow { display: flex; gap: 14px; justify-content: space-between; font-size: 9px;
      line-height: 1.9; min-width: 220px; }
    .mrow span { color: #9ca3af; }
    .mrow b { color: #111827; font-weight: 600; }

    /* Party columns */
    .parties { display: grid; grid-template-columns: 1fr 1fr; gap: 16px 28px; margin: 18px 0 22px; }
    .pcol { padding-top: 10px; border-top: 1px solid #e5e7eb; }
    .pname { font-size: 11.5px; font-weight: 600; color: #111827; margin-bottom: 3px; }
    .pcol .ln { font-size: 9px; color: #4b5563; line-height: 1.75; }

    /* Items table: hairline rows only */
    table.items { width: 100%; border-collapse: collapse; margin-top: 4px; }
    table.items th { font-size: 7.5px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase;
      color: #9ca3af; text-align: left; padding: 0 8px 8px; border-bottom: 1px solid #e5e7eb; }
    table.items th.c { text-align: center; }
    table.items th.r { text-align: right; }
    table.items td { padding: 9px 8px; font-size: 10px; color: #111827;
      border-bottom: 1px solid #f3f4f6; vertical-align: top; }
    table.items td.c { text-align: center; }
    table.items td.r { text-align: right; }
    table.items td.idx { color: #cbd5e1; font-variant-numeric: tabular-nums; }
    table.items td.strong { font-weight: 600; }
    table.items .iname { font-weight: 600; }
    table.items .sub { font-size: 8.5px; color: #9ca3af; margin-top: 2px; }
    table.items tr.filler td { height: 22px; }
    table.items tr.taxrow td { border-bottom: 1px solid #f9fafb; padding-top: 4px; padding-bottom: 4px; font-size: 9px; }
    table.items td.muted { color: #9ca3af; }
    table.items tr.total td { border-top: 1.5px solid #111827; border-bottom: none; padding-top: 12px;
      font-size: 13px; font-weight: 600; }

    .words { font-size: 9px; color: #4b5563; margin-top: 12px; padding-top: 10px;
      border-top: 1px solid #f3f4f6; display: flex; justify-content: space-between; }

    table.gst { width: 100%; border-collapse: collapse; margin-top: 20px; page-break-inside: avoid; }
    table.gst th { font-size: 7.5px; font-weight: 700; letter-spacing: .8px; text-transform: uppercase;
      color: #9ca3af; text-align: right; padding: 0 8px 7px; border-bottom: 1px solid #e5e7eb; }
    table.gst th.c { text-align: center; }
    table.gst td { font-size: 9.5px; color: #111827; text-align: right; padding: 7px 8px;
      border-bottom: 1px solid #f3f4f6; }
    table.gst td.c { text-align: center; }
    table.gst tr.gst-total td { border-top: 1px solid #e5e7eb; border-bottom: none;
      font-weight: 600; padding-top: 9px; }
    .tax-words { font-size: 8.5px; color: #9ca3af; margin-top: 8px; }

    .bank-row { display: flex; gap: 40px; align-items: flex-end; margin-top: 28px; page-break-inside: avoid; }
    .bankbox { flex: 1; padding-top: 10px; border-top: 1px solid #e5e7eb; }
    .signbox { width: 190px; text-align: center; padding-top: 10px; border-top: 1px solid #e5e7eb;
      display: flex; flex-direction: column; justify-content: space-between; min-height: 80px; }
    .bk { display: flex; gap: 10px; font-size: 9px; line-height: 1.9; }
    .bk span { color: #9ca3af; min-width: 90px; }
    .bk b { color: #111827; font-weight: 600; }
    .sfor { font-size: 8.5px; color: #6b7280; }
    .simg { padding: 8px 0; }
    .simg img { max-height: 42px; max-width: 100%; object-fit: contain; }
    .sline { font-size: 8.5px; color: #6b7280; }

    .terms { margin-top: 26px; padding-top: 12px; border-top: 1px solid #e5e7eb; page-break-inside: avoid; }
    .terms h4 { font-size: 7.5px; font-weight: 700; letter-spacing: 1.4px; text-transform: uppercase;
      color: #9ca3af; margin-bottom: 6px; }
    .terms .sub { font-size: 8.5px; color: #9ca3af; margin-bottom: 6px; }
    .terms .body { font-size: 9px; color: #4b5563; line-height: 1.65; white-space: pre-wrap; }
  </style>
</head>
<body>

<div class="page">
  <table class="layout">
    <tbody>
      <tr>
        <td>

  <div class="head">
    <div>
      ${logoUrl ? `<img class="logo" src="${logoUrl}" alt="${esc(co.name || "Logo")}" />` : ""}
      ${has(co.name) ? `<div class="cname">${esc(co.name)}</div>` : ""}
      <div class="cmeta">
        ${has(co.address) ? `${esc(co.address)}<br/>` : ""}
        ${companyStateLine ? `${companyStateLine}<br/>` : ""}
        ${has(co.gstin) ? `GSTIN ${esc(co.gstin)}<br/>` : ""}
        ${has(co.cin) ? `CIN ${esc(co.cin)} &nbsp;` : ""}${has(co.pan) ? `PAN ${esc(co.pan)}<br/>` : ""}
        ${has(co.mobile) ? `${esc(co.mobile)} &nbsp;` : ""}${has(co.email) ? `${esc(co.email)} &nbsp;` : ""}${has(co.website) ? `${esc(co.website)}` : ""}
        ${has(co.msmeNumber) ? `<br/>MSME ${esc(co.msmeNumber)}` : ""}
      </div>
    </div>
    <div class="rt">
      <div class="rtitle">${invoiceTitle}</div>
      ${has(invoiceNumber) ? `<div class="rno">${esc(invoiceNumber)}</div>` : ""}
    </div>
  </div>

  <div class="meta">${metaHTML}</div>

  <div class="parties">${partyCols.join("")}</div>

  <table class="items">
    <thead>
      <tr>
        <th style="width:6%;" class="c">#</th>
        <th style="width:40%;">Description</th>
        <th style="width:9%;" class="c">${gstType === "vat" ? "VAT" : "GST"}</th>
        <th style="width:11%;" class="c">Qty</th>
        <th style="width:14%;" class="r">Rate</th>
        <th style="width:15%;" class="r">Amount</th>
      </tr>
    </thead>
    <tbody>
      ${itemRowsHTML}
      ${fillerRowsHTML}
      ${taxRowsHTML}
      ${roundOffRowHTML}
      <tr class="total">
        <td colspan="4"></td>
        <td class="r" style="font-size:9px;color:#9ca3af;font-weight:400;">Total (${totalQty} ${esc(totalUnit)})</td>
        <td class="r">₹ ${formatINR(roundedTotal)}</td>
      </tr>
    </tbody>
  </table>

  <div class="words">
    <span><strong style="color:#111827;">In words:</strong> ${amountInWords(roundedTotal)}</span>
    <span style="color:#cbd5e1;">E. &amp; O.E.</span>
  </div>

  <table class="gst">
    <thead>${gstHeadHTML}</thead>
    <tbody>
      ${gstRowsHTML}
      ${gstTotalRowHTML}
    </tbody>
  </table>
  <div class="tax-words">Tax amount in words: ${amountInWords(gstAmount)}</div>

  ${bankSignatureRowHTML}

  ${
    hasTerms
      ? `
  <div class="terms">
    <h4>Terms &amp; Conditions</h4>
    <div class="sub">${termsSubtitleParts.join(" &nbsp;&nbsp;·&nbsp;&nbsp; ")}</div>
    <div class="body">${esc(termsText)}</div>
  </div>`
      : ""
  }

        </td>
      </tr>
    </tbody>
    <tfoot>
      <tr><td><div class="footer-space"></div></td></tr>
    </tfoot>
  </table>
</div>

<div class="doc-footer">
  ${footerParts.length ? `<div>${footerParts.join(" · ")}</div>` : ""}
  <div style="margin-top:4px;display:flex;align-items:center;justify-content:center;gap:5px;">
    <span>Generated by</span>
    ${CTRLBOOKS_LOGO ? `<img src="${CTRLBOOKS_LOGO}" alt="CtrlBooks" style="height:11px;width:auto;object-fit:contain;" />` : ""}
    <a href="https://www.ctrlbooks.com" style="color:#94a3b8;font-weight:600;text-decoration:none;">www.ctrlbooks.com</a>
  </div>
</div>

</body>
</html>`;
};
