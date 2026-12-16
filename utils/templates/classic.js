const {
  has,
  esc,
  fmtDate,
  formatINR,
  amountInWords,
  rateOf,
  CTRLBOOKS_LOGO,
} = require("./sharedHelpers");


module.exports = (data) => {
  const {
    bill,
    co,
    bankInfo,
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
            `<div style="font-size:9px;color:#555;font-style:italic;">${has(field.label) ? esc(field.label) + ": " : ""}${esc(field.value)}</div>`,
        )
        .join("");

      return `
      <tr>
        <td class="c">${index + 1}</td>
        <td>
          <div style="font-weight:700;font-size:10px;">${esc(line.itemName || "")}</div>
          ${has(line.hsnCode) ? `<div style="font-size:9px;color:#555;">HSN: ${esc(line.hsnCode)}</div>` : ""}
          ${customRows}
        </td>
        <td class="c">${gstType === "none" ? "-" : rate + "%"}</td>
        <td class="c">${qty} ${unit}</td>
        <td class="r">${formatINR(line.rate)}</td>
        <td class="c">${unit}</td>
        <td class="r strong">${formatINR(amount)}</td>
      </tr>`;
    })
    .join("");

  const fillerRowsHTML = Array(fillerCount)
    .fill(
      `<tr class="filler"><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>`,
    )
    .join("");

  /* ---- Tax rows ---- */
  const makeTaxRow = (label, rate, amt) => `
      <tr>
        <td></td>
        <td class="r" style="font-size:9.5px;color:#333;">${label}</td>
        <td></td><td></td>
        <td class="c" style="font-size:9.5px;">${rate}</td>
        <td class="c" style="font-size:9.5px;">%</td>
        <td class="r" style="font-size:9.5px;">${formatINR(amt)}</td>
      </tr>`;

  let taxRowsHTML = "";
  taxGroups.forEach((g) => {
    if (gstType === "igst") taxRowsHTML += makeTaxRow(`IGST Output-${g.rate}%${stateSuffix}`, g.rate, g.tax);
    else if (gstType === "cgst_sgst")
      taxRowsHTML +=
        makeTaxRow(`CGST Output-${g.half}%${stateSuffix}`, g.half, g.cgst) +
        makeTaxRow(`SGST Output-${g.half}%${stateSuffix}`, g.half, g.sgst);
    else if (gstType === "vat") taxRowsHTML += makeTaxRow(`VAT Output-${g.rate}%${stateSuffix}`, g.rate, g.tax);
  });

  const roundOffRowHTML =
    Math.abs(roundOff) > 0.001
      ? `
      <tr>
        <td></td>
        <td class="r" style="font-size:9.5px;color:#333;">Round Off</td>
        <td></td><td></td><td></td><td></td>
        <td class="r" style="font-size:9.5px;">${(roundOff >= 0 ? "+" : "") + formatINR(roundOff)}</td>
      </tr>`
      : "";

  /* ---- GST breakup ---- */
  let gstHeadHTML = "";
  let gstRowsHTML = "";
  let gstTotalRowHTML = "";

  if (gstType === "cgst_sgst") {
    gstHeadHTML = `
      <tr>
        <th rowspan="2">Taxable Value</th>
        <th colspan="2">CGST</th>
        <th colspan="2">SGST/UTGST</th>
        <th rowspan="2">Total Tax Amount</th>
      </tr>
      <tr><th>Rate</th><th>Amount</th><th>Rate</th><th>Amount</th></tr>`;
    gstRowsHTML = taxGroups
      .map(
        (g) => `
      <tr>
        <td>${formatINR(g.taxable)}</td>
        <td class="c">${g.half}%</td><td>${formatINR(g.cgst)}</td>
        <td class="c">${g.half}%</td><td>${formatINR(g.sgst)}</td>
        <td>${formatINR(g.tax)}</td>
      </tr>`,
      )
      .join("");
    gstTotalRowHTML = `
      <tr class="gst-total">
        <td>Total: ${formatINR(baseAmount)}</td><td></td><td>${formatINR(sumCgst)}</td>
        <td></td><td>${formatINR(sumSgst)}</td><td>${formatINR(gstAmount)}</td>
      </tr>`;
  } else if (gstType === "igst" || gstType === "vat") {
    gstHeadHTML = `
      <tr>
        <th rowspan="2">Taxable Value</th>
        <th colspan="2">${taxName}</th>
        <th rowspan="2">Total Tax Amount</th>
      </tr>
      <tr><th>Rate</th><th>Amount</th></tr>`;
    gstRowsHTML = taxGroups
      .map(
        (g) => `
      <tr>
        <td>${formatINR(g.taxable)}</td>
        <td class="c">${g.rate}%</td><td>${formatINR(g.tax)}</td>
        <td>${formatINR(g.tax)}</td>
      </tr>`,
      )
      .join("");
    gstTotalRowHTML = `
      <tr class="gst-total">
        <td>Total: ${formatINR(baseAmount)}</td><td></td>
        <td>${formatINR(gstAmount)}</td><td>${formatINR(gstAmount)}</td>
      </tr>`;
  } else {
    gstHeadHTML = `<tr><th>Taxable Value</th><th>Total Tax Amount</th></tr>`;
    gstRowsHTML = taxGroups
      .map((g) => `<tr><td>${formatINR(g.taxable)}</td><td>${formatINR(0)}</td></tr>`)
      .join("");
    gstTotalRowHTML = `<tr class="gst-total"><td>Total: ${formatINR(baseAmount)}</td><td>${formatINR(0)}</td></tr>`;
  }

  /* ---- Meta ---- */
  const metaRows = [];
  if (has(invoiceNumber)) metaRows.push(["Invoice No.", esc(invoiceNumber)]);
  if (billingDateStr) metaRows.push(["Billing Date", billingDateStr]);
  if (renewalDateStr) metaRows.push(["Renewal Date", renewalDateStr]);
  metaRows.push(["No. of Items", String(lineItems.length)]);

  const metaHTML = metaRows
    .map(([k, v]) => `<div class="metarow"><span>${k}</span><b>${v}</b></div>`)
    .join("");

  /* ---- Party boxes ---- */
  const partyBoxes = [];
  partyBoxes.push(`
    <div class="party">
      <div class="phead">BILL TO</div>
      ${has(billTo.name) ? `<div class="pname">${esc(billTo.name)}</div>` : ""}
      ${has(billTo.representative) ? `<div class="ln">Rep.: ${esc(billTo.representative)}</div>` : ""}
      ${has(billTo.address) ? `<div class="ln">${esc(billTo.address)}</div>` : ""}
      ${has(billTo.gstin) ? `<div class="ln">GSTIN: <b>${esc(billTo.gstin)}</b></div>` : ""}
      ${has(billTo.phone) ? `<div class="ln">Phone: ${esc(billTo.phone)}</div>` : ""}
      ${has(billTo.email) ? `<div class="ln">Email: ${esc(billTo.email)}</div>` : ""}
      ${billTo.stateLine ? `<div class="ln">${billTo.stateLine}</div>` : ""}
      ${has(billTo.country) ? `<div class="ln">${esc(billTo.country)}</div>` : ""}
    </div>`);

  if (shipTo) {
    partyBoxes.push(`
    <div class="party">
      <div class="phead">SHIP TO</div>
      ${has(shipTo.name) ? `<div class="pname">${esc(shipTo.name)}</div>` : ""}
      ${has(shipTo.gstin) ? `<div class="ln">GSTIN/UIN: <b>${esc(shipTo.gstin)}</b></div>` : ""}
      ${has(shipTo.address) ? `<div class="ln">${esc(shipTo.address)}</div>` : ""}
      ${has(shipTo.country) ? `<div class="ln">${esc(shipTo.country)}</div>` : ""}
      ${shipTo.stateLine ? `<div class="ln">${shipTo.stateLine}</div>` : ""}
    </div>`);
  }

  if (dispatch) {
    partyBoxes.push(`
    <div class="party">
      <div class="phead">DISPATCH DETAILS</div>
      ${has(dispatch.from) ? `<div class="ln">From: <b>${esc(dispatch.from)}</b></div>` : ""}
      ${has(dispatch.through) ? `<div class="ln">Through: <b>${esc(dispatch.through)}</b></div>` : ""}
      ${has(dispatch.documentNo) ? `<div class="ln">Doc No: <b>${esc(dispatch.documentNo)}</b></div>` : ""}
      ${has(dispatch.date) ? `<div class="ln">Date: <b>${fmtDate(dispatch.date)}</b></div>` : ""}
      ${has(dispatch.vehicleNo) ? `<div class="ln">Vehicle No: <b>${esc(dispatch.vehicleNo)}</b></div>` : ""}
    </div>`);
  }

  if (order) {
    partyBoxes.push(`
    <div class="party">
      <div class="phead">ORDER DETAILS</div>
      ${has(order.orderNo) ? `<div class="ln">Order No: <b>${esc(order.orderNo)}</b></div>` : ""}
      ${has(order.orderDate) ? `<div class="ln">Order Date: <b>${fmtDate(order.orderDate)}</b></div>` : ""}
      ${has(order.termsOfDelivery) ? `<div class="ln">Terms: <b>${esc(order.termsOfDelivery)}</b></div>` : ""}
    </div>`);
  }

  /* ---- Bank + signature ---- */
  const bankBoxHTML = hasBank
    ? `
    <div class="bankbox">
      <div class="phead">Company's Bank Details</div>
      ${bankRows
        .map(([label, value]) => `<div class="bk"><span>${label}</span><b>: ${esc(value)}</b></div>`)
        .join("")}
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
        font-family: Georgia, "Times New Roman", "Songti SC", serif; }
    html, body, * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { background:#fff; color:#111827; }

    .page { width: 210mm; height: 297mm; padding: 5mm 9mm 0 9mm; position: relative; overflow: hidden; }
    .layout { width: 100%; border-collapse: collapse; }
    .layout > tbody > tr > td, .layout > tfoot > tr > td { padding: 0; vertical-align: top; }
    .footer-space { height: 15mm; }
    tr { page-break-inside: avoid; }

    .doc-footer {
      position: fixed; left: 9mm; right: 9mm; bottom: 4mm;
      padding-top: 6px; border-top: 1px solid #cbd5e1; background: #fff;
      z-index: 5; font-size: 8.5px; color: #64748b; text-align: center; line-height: 1.5;
    }

    /* Corporate header: double border */
    .header-frame { border: 2px solid #111827; padding: 2px; margin-bottom: 6px; }
    .header-inner { border: 1px solid #111827; padding: 10px 14px; text-align: center; position: relative; }
    .header-logo { position: absolute; left: 12px; top: 50%; transform: translateY(-50%);
      max-height: 46px; max-width: 110px; object-fit: contain; }
    .company-name { font-size: 18px; font-weight: 700; letter-spacing: 1px; color: #111827; }
    .company-sub { font-size: 9.5px; color: #374151; margin-top: 3px; line-height: 1.5; }

    .doc-title-bar { text-align: center; border: 1px solid #111827; border-top: none;
      padding: 5px; font-size: 13px; font-weight: 700; letter-spacing: 3px; text-transform: uppercase; }

    .meta-wrap { display: grid; grid-template-columns: 1fr 1fr; border: 1px solid #111827; border-top: none; }
    .meta-left { padding: 7px 10px; font-size: 9.5px; line-height: 1.55; border-right: 1px solid #111827; }
    .meta-right { padding: 7px 10px; }
    .metarow { display: flex; justify-content: space-between; font-size: 9.5px; line-height: 1.9; }
    .metarow span { color: #374151; }
    .metarow b { color: #111827; }

    .party-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; margin-top: 4px; }
    .party { border: 1px solid #111827; padding: 6px 10px; font-size: 9.5px; line-height: 1.5; break-inside: avoid; }
    .phead { font-size: 8.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px;
      color: #111827; border-bottom: 1px solid #9ca3af; padding-bottom: 2px; margin-bottom: 3px; }
    .pname { font-size: 12px; font-weight: 700; color: #111827; }
    .ln { color: #374151; }

    table.items { width: 100%; border-collapse: collapse; margin-top: 6px; }
    table.items th { border: 1px solid #111827; background: #e5e7eb; padding: 5px;
      font-size: 8.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .4px; text-align: center; }
    table.items td { border: 1px solid #6b7280; padding: 4px 6px; font-size: 10px; vertical-align: top; }
    table.items td.c { text-align: center; }
    table.items td.r { text-align: right; }
    table.items td.strong { font-weight: 700; }
    table.items tr.filler td { height: 15px; }
    table.items tr.total td { background: #e5e7eb; font-weight: 700; border-color: #111827; }

    .words { border: 1px solid #111827; border-top: none; padding: 5px 8px; font-size: 9.5px;
      font-style: italic; display: flex; justify-content: space-between; }

    table.gst { width: 100%; border-collapse: collapse; margin-top: 8px; page-break-inside: avoid; }
    table.gst th { border: 1px solid #111827; background: #e5e7eb; padding: 5px; font-size: 8.5px;
      font-weight: 700; text-transform: uppercase; text-align: center; }
    table.gst td { border: 1px solid #6b7280; padding: 4px 8px; font-size: 9.5px; text-align: right; }
    table.gst td.c { text-align: center; }
    table.gst tr.gst-total td { background: #e5e7eb; font-weight: 700; }
    .tax-words { border: 1px solid #111827; border-top: none; padding: 5px 8px; font-size: 9.5px; }

    .bank-row { display: flex; gap: 8px; align-items: stretch; margin-top: 8px; page-break-inside: avoid; }
    .bankbox { flex: 1; border: 1px solid #111827; padding: 7px 11px; }
    .signbox { width: 190px; border: 1px solid #111827; padding: 7px 11px; text-align: center;
      display: flex; flex-direction: column; justify-content: space-between; }
    .bk { display: flex; gap: 8px; font-size: 9.5px; line-height: 1.6; }
    .bk span { color: #374151; min-width: 96px; }
    .bk b { color: #111827; }
    .sfor { font-size: 9px; font-weight: 700; color: #374151; }
    .simg { padding: 6px 0; }
    .simg img { max-height: 42px; max-width: 100%; object-fit: contain; }
    .sline { font-size: 9px; color: #374151; border-top: 1px solid #9ca3af; padding-top: 3px; }

    .terms { margin-top: 8px; border: 1px solid #111827; padding: 6px 10px; page-break-inside: avoid; }
    .terms h4 { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .8px;
      margin-bottom: 3px; border-bottom: 1px solid #9ca3af; padding-bottom: 2px; }
    .terms .sub { font-size: 9px; color: #374151; margin-bottom: 5px; font-style: italic; }
    .terms .body { font-size: 9px; color: #1f2937; line-height: 1.5; white-space: pre-wrap; }
  </style>
</head>
<body>

<div class="page">
  <table class="layout">
    <tbody>
      <tr>
        <td>

  <div class="header-frame">
    <div class="header-inner">
      ${logoUrl ? `<img class="header-logo" src="${logoUrl}" alt="${esc(co.name || "Logo")}" />` : ""}
      ${has(co.name) ? `<div class="company-name">${esc(co.name)}</div>` : ""}
      <div class="company-sub">
        ${has(co.address) ? `${esc(co.address)}` : ""}
        ${companyStateLine ? `<br/>${companyStateLine}` : ""}
        ${has(co.gstin) ? `<br/>GSTIN: ${esc(co.gstin)}` : ""}
        ${has(co.cin) ? ` &nbsp;|&nbsp; CIN: ${esc(co.cin)}` : ""}
        ${has(co.pan) ? ` &nbsp;|&nbsp; PAN: ${esc(co.pan)}` : ""}
        ${has(co.mobile) ? `<br/>Ph: ${esc(co.mobile)}` : ""}
        ${has(co.email) ? ` &nbsp;|&nbsp; ${esc(co.email)}` : ""}
        ${has(co.website) ? ` &nbsp;|&nbsp; ${esc(co.website)}` : ""}
        ${has(co.msmeNumber) ? `<br/>MSME: ${esc(co.msmeNumber)}` : ""}
      </div>
    </div>
    <div class="doc-title-bar">${invoiceTitle}</div>
    <div class="meta-wrap">
      <div class="meta-left">
        <div class="phead" style="border:none;margin-bottom:2px;">Seller</div>
        <div class="ln">${has(co.name) ? esc(co.name) : "-"}</div>
        ${has(co.gstin) ? `<div class="ln">GSTIN: ${esc(co.gstin)}</div>` : ""}
      </div>
      <div class="meta-right">${metaHTML}</div>
    </div>
  </div>

  <div class="party-grid">${partyBoxes.join("")}</div>

  <table class="items">
    <thead>
      <tr>
        <th style="width:5%;">Sl No.</th>
        <th style="width:34%;">Description of Goods / Services</th>
        <th style="width:8%;">${gstType === "vat" ? "VAT" : "GST"} Rate</th>
        <th style="width:11%;">Quantity</th>
        <th style="width:13%;">Rate</th>
        <th style="width:7%;">Per</th>
        <th style="width:14%;">Amount</th>
      </tr>
    </thead>
    <tbody>
      ${itemRowsHTML}
      ${fillerRowsHTML}
      ${taxRowsHTML}
      ${roundOffRowHTML}
      <tr class="total">
        <td></td>
        <td>Total</td>
        <td></td>
        <td class="c">${totalQty} ${esc(totalUnit)}</td>
        <td></td>
        <td></td>
        <td class="r">₹ ${formatINR(roundedTotal)}</td>
      </tr>
    </tbody>
  </table>

  <div class="words">
    <span><strong>Amount Chargeable (in words):</strong> ${amountInWords(roundedTotal)}</span>
    <span>E. &amp; O.E.</span>
  </div>

  <table class="gst">
    <thead>${gstHeadHTML}</thead>
    <tbody>
      ${gstRowsHTML}
      ${gstTotalRowHTML}
    </tbody>
  </table>
  <div class="tax-words"><strong>Tax Amount (in words):</strong> ${amountInWords(gstAmount)}</div>

  ${bankSignatureRowHTML}

  ${
    hasTerms
      ? `
  <div class="terms">
    <h4>Terms &amp; Conditions</h4>
    <div class="sub">${termsSubtitleParts.join(" &nbsp;|&nbsp; ")}</div>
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
  ${footerParts.length ? `<div>${footerParts.join(" &nbsp;|&nbsp; ")}</div>` : ""}
  <div style="margin-top:4px;display:flex;align-items:center;justify-content:center;gap:5px;">
    <span>This invoice is generated by</span>
    ${CTRLBOOKS_LOGO ? `<img src="${CTRLBOOKS_LOGO}" alt="CtrlBooks" style="height:12px;width:auto;object-fit:contain;" />` : ""}
    <a href="https://www.ctrlbooks.com" style="color:#475569;font-weight:700;text-decoration:none;">www.ctrlbooks.com</a>
    <span>software</span>
  </div>
</div>

</body>
</html>`;
};
