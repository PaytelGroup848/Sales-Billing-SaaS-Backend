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
  MODERN — colorful gradient header, rounded cards, modern typography,
  clean spacing. Uses soft indigo / violet accents.
*/
module.exports = (data) => {
  const {
    bill,
    co,
    cl,
    bankInfo,
    logoUrl,
    signatureUrl,
    jurisdiction,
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
            `<div style="font-size:9px;color:#64748b;margin-top:2px;">${has(field.label) ? esc(field.label) + ": " : ""}${esc(field.value)}</div>`,
        )
        .join("");

      return `
      <tr>
        <td class="c">${index + 1}</td>
        <td>
          <div style="font-weight:600;font-size:10px;color:#0f172a;">${esc(line.itemName || "")}</div>
          ${has(line.hsnCode) ? `<div style="font-size:9px;color:#94a3b8;margin-top:1px;">HSN ${esc(line.hsnCode)}</div>` : ""}
          ${customRows}
        </td>
        <td class="c">${gstType === "none" ? "—" : `<span class="pill">${rate}%</span>`}</td>
        <td class="c">${qty} ${unit}</td>
        <td class="r">${formatINR(line.rate)}</td>
        <td class="c">${unit}</td>
        <td class="r strong">${formatINR(amount)}</td>
      </tr>`;
    })
    .join("");

  const fillerRowsHTML = Array(fillerCount)
    .fill(
      `<tr class="filler"><td colspan="7"></td></tr>`,
    )
    .join("");

  /* ---- Tax rows ---- */
  let taxRowsHTML = "";
  taxGroups.forEach((g) => {
    const row = (label, amt) => `
      <tr class="taxrow">
        <td colspan="5"></td>
        <td class="r" style="color:#64748b;font-size:9.5px;">${label}</td>
        <td class="r" style="color:#334155;font-size:9.5px;">${formatINR(amt)}</td>
      </tr>`;
    if (gstType === "igst") taxRowsHTML += row(`IGST ${g.rate}%${stateSuffix}`, g.tax);
    else if (gstType === "cgst_sgst")
      taxRowsHTML +=
        row(`CGST ${g.half}%${stateSuffix}`, g.cgst) + row(`SGST ${g.half}%${stateSuffix}`, g.sgst);
    else if (gstType === "vat") taxRowsHTML += row(`VAT ${g.rate}%${stateSuffix}`, g.tax);
  });

  const roundOffRowHTML =
    Math.abs(roundOff) > 0.001
      ? `
      <tr class="taxrow">
        <td colspan="5"></td>
        <td class="r" style="color:#64748b;font-size:9.5px;">Round Off</td>
        <td class="r" style="color:#334155;font-size:9.5px;">${(roundOff >= 0 ? "+" : "") + formatINR(roundOff)}</td>
      </tr>`
      : "";

  /* ---- GST breakup table ---- */
  let gstHeadHTML = "";
  let gstRowsHTML = "";
  let gstTotalRowHTML = "";

  if (gstType === "cgst_sgst") {
    gstHeadHTML = `
      <tr>
        <th rowspan="2">Taxable Value</th>
        <th colspan="2">CGST</th>
        <th colspan="2">SGST / UTGST</th>
        <th rowspan="2">Total Tax</th>
      </tr>
      <tr><th>Rate</th><th>Amount</th><th>Rate</th><th>Amount</th></tr>`;
    gstRowsHTML = taxGroups
      .map(
        (g) => `
      <tr>
        <td>${formatINR(g.taxable)}</td>
        <td class="c">${g.half}%</td>
        <td>${formatINR(g.cgst)}</td>
        <td class="c">${g.half}%</td>
        <td>${formatINR(g.sgst)}</td>
        <td>${formatINR(g.tax)}</td>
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
        <th rowspan="2">Taxable Value</th>
        <th colspan="2">${taxName}</th>
        <th rowspan="2">Total Tax</th>
      </tr>
      <tr><th>Rate</th><th>Amount</th></tr>`;
    gstRowsHTML = taxGroups
      .map(
        (g) => `
      <tr>
        <td>${formatINR(g.taxable)}</td>
        <td class="c">${g.rate}%</td>
        <td>${formatINR(g.tax)}</td>
        <td>${formatINR(g.tax)}</td>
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

  /* ---- Party cards ---- */
  const partyCards = [];
  partyCards.push(`
    <div class="card party">
      <div class="card-label">BILL TO</div>
      ${has(billTo.name) ? `<div class="party-name">${esc(billTo.name)}</div>` : ""}
      ${has(billTo.representative) ? `<div class="ln">${esc(billTo.representative)}</div>` : ""}
      ${has(billTo.address) ? `<div class="ln">${esc(billTo.address)}</div>` : ""}
      ${has(billTo.gstin) ? `<div class="ln">GSTIN: <b>${esc(billTo.gstin)}</b></div>` : ""}
      ${has(billTo.phone) ? `<div class="ln">Phone: <b>${esc(billTo.phone)}</b></div>` : ""}
      ${has(billTo.email) ? `<div class="ln">Email: <b>${esc(billTo.email)}</b></div>` : ""}
      ${billTo.stateLine ? `<div class="ln">${billTo.stateLine}</div>` : ""}
      ${has(billTo.country) ? `<div class="ln">${esc(billTo.country)}</div>` : ""}
    </div>`);

  if (shipTo) {
    partyCards.push(`
    <div class="card party">
      <div class="card-label">SHIP TO</div>
      ${has(shipTo.name) ? `<div class="party-name">${esc(shipTo.name)}</div>` : ""}
      ${has(shipTo.gstin) ? `<div class="ln">GSTIN/UIN: <b>${esc(shipTo.gstin)}</b></div>` : ""}
      ${has(shipTo.address) ? `<div class="ln">${esc(shipTo.address)}</div>` : ""}
      ${has(shipTo.country) ? `<div class="ln">${esc(shipTo.country)}</div>` : ""}
      ${shipTo.stateLine ? `<div class="ln">${shipTo.stateLine}</div>` : ""}
    </div>`);
  }

  if (dispatch) {
    partyCards.push(`
    <div class="card party">
      <div class="card-label">DISPATCH DETAILS</div>
      ${has(dispatch.from) ? `<div class="ln">From: <b>${esc(dispatch.from)}</b></div>` : ""}
      ${has(dispatch.through) ? `<div class="ln">Through: <b>${esc(dispatch.through)}</b></div>` : ""}
      ${has(dispatch.documentNo) ? `<div class="ln">Doc No: <b>${esc(dispatch.documentNo)}</b></div>` : ""}
      ${has(dispatch.date) ? `<div class="ln">Date: <b>${fmtDate(dispatch.date)}</b></div>` : ""}
      ${has(dispatch.vehicleNo) ? `<div class="ln">Vehicle: <b>${esc(dispatch.vehicleNo)}</b></div>` : ""}
    </div>`);
  }

  if (order) {
    partyCards.push(`
    <div class="card party">
      <div class="card-label">ORDER DETAILS</div>
      ${has(order.orderNo) ? `<div class="ln">Order No: <b>${esc(order.orderNo)}</b></div>` : ""}
      ${has(order.orderDate) ? `<div class="ln">Order Date: <b>${fmtDate(order.orderDate)}</b></div>` : ""}
      ${has(order.termsOfDelivery) ? `<div class="ln">Terms: <b>${esc(order.termsOfDelivery)}</b></div>` : ""}
    </div>`);
  }

  /* ---- Meta chips ---- */
  const metaChips = [];
  if (billingDateStr) metaChips.push(`<div class="chip"><span>Billing Date</span><b>${billingDateStr}</b></div>`);
  if (renewalDateStr) metaChips.push(`<div class="chip"><span>Renewal Date</span><b>${renewalDateStr}</b></div>`);
  metaChips.push(`<div class="chip"><span>Items</span><b>${lineItems.length}</b></div>`);

  /* ---- Bank + signature ---- */
  const bankBoxHTML = hasBank
    ? `
    <div class="card bank">
      <div class="card-label">Payment / Bank Details</div>
      ${bankRows
        .map(
          ([label, value]) =>
            `<div class="bankrow"><span>${label}</span><b>${esc(value)}</b></div>`,
        )
        .join("")}
    </div>`
    : "";

  const signatureBoxHTML = hasSignature
    ? `
    <div class="card sign">
      ${has(co.name) ? `<div class="sign-for">For ${esc(co.name)}</div>` : "<div></div>"}
      <div class="sign-img"><img src="${signatureUrl}" alt="Signature" /></div>
      <div class="sign-line">Authorised Signatory</div>
    </div>`
    : "";

  const bankSignatureRowHTML =
    hasBank || hasSignature
      ? `<div class="bank-sign-row">${bankBoxHTML}${signatureBoxHTML}</div>`
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>Invoice ${esc(bill.billNumber)}</title>
  <style>
    @page { size: A4; margin: 0; }
    * { margin:0; padding:0; box-sizing:border-box;
        font-family: -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; }
    html, body, * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { background:#fff; color:#0f172a; }

    .page { width: 210mm; height: 297mm; padding: 6mm 10mm 0 10mm; position: relative; overflow: hidden; }
    .layout { width: 100%; border-collapse: collapse; }
    .layout > tbody > tr > td, .layout > tfoot > tr > td { padding: 0; vertical-align: top; }
    .footer-space { height: 15mm; }
    tr { page-break-inside: avoid; }

    .doc-footer {
      position: fixed; left: 10mm; right: 10mm; bottom: 4mm;
      padding-top: 6px; border-top: 1px solid #e2e8f0; background: #fff;
      z-index: 5; font-size: 8.5px; color: #94a3b8; text-align: center; line-height: 1.5;
    }

    /* Header banner */
    .banner {
      background: linear-gradient(120deg, #4f46e5 0%, #7c3aed 60%, #a855f7 100%);
      border-radius: 14px; padding: 14px 18px; display: flex; align-items: center;
      justify-content: space-between; color: #fff; margin-bottom: 10px;
    }
    .banner .brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .banner .logo { max-height: 42px; max-width: 120px; object-fit: contain; background: rgba(255,255,255,.92);
      border-radius: 8px; padding: 5px; }
    .banner .brand-name { font-size: 15px; font-weight: 700; letter-spacing: .2px; }
    .banner .brand-sub { font-size: 9px; opacity: .85; margin-top: 2px; }
    .banner .title-block { text-align: right; }
    .banner .title { font-size: 15px; font-weight: 700; letter-spacing: 1.2px; text-transform: uppercase; }
    .banner .inv-no { font-size: 9.5px; opacity: .9; margin-top: 3px; }

    /* Cards */
    .card { border: 1px solid #e2e8f0; border-radius: 12px; background: #fff; padding: 9px 12px; }
    .card-label { font-size: 8px; font-weight: 800; letter-spacing: .6px; text-transform: uppercase;
      color: #7c3aed; margin-bottom: 5px; }

    .top-cards { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px; }
    .company-name { font-size: 12px; font-weight: 700; color: #0f172a; margin-bottom: 3px; }
    .cli { font-size: 9.5px; line-height: 1.5; color: #334155; }
    .chips { display: flex; flex-direction: column; gap: 5px; }
    .chip { display: flex; justify-content: space-between; align-items: baseline;
      background: #f5f3ff; border: 1px solid #ede9fe; border-radius: 8px; padding: 4px 9px; font-size: 9.5px; }
    .chip span { color: #7c3aed; font-weight: 600; text-transform: uppercase; font-size: 8px; letter-spacing: .4px; }
    .chip b { color: #1e293b; }

    .party-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px; }
    .party-name { font-size: 11.5px; font-weight: 700; color: #0f172a; margin-bottom: 2px; }
    .party .ln { font-size: 9.5px; line-height: 1.5; color: #334155; }

    /* Items table */
    table.items { width: 100%; border-collapse: collapse; margin-top: 2px; overflow: hidden;
      border-radius: 10px; border: 1px solid #e2e8f0; }
    table.items thead th {
      background: linear-gradient(120deg, #eef2ff, #f5f3ff);
      color: #4338ca; font-size: 8px; font-weight: 800; text-transform: uppercase; letter-spacing: .4px;
      padding: 7px 6px; text-align: left;
    }
    table.items thead th.c, table.items thead th.r { text-align: center; }
    table.items thead th.r { text-align: right; }
    table.items tbody td { padding: 5px 6px; font-size: 10px; color: #1e293b;
      border-top: 1px solid #f1f5f9; vertical-align: top; }
    table.items td.c { text-align: center; }
    table.items td.r { text-align: right; }
    table.items td.strong { font-weight: 700; }
    table.items tr.filler td { height: 15px; border-top: 1px solid #f8fafc; }
    table.items tr.taxrow td { border-top: 1px dashed #ede9fe; }
    .pill { display: inline-block; background: #eef2ff; color: #4338ca; border-radius: 999px;
      padding: 1px 7px; font-size: 8.5px; font-weight: 700; }

    .total-strip { display: flex; justify-content: space-between; align-items: center;
      background: linear-gradient(120deg, #eef2ff, #f5f3ff); border: 1px solid #e2e8f0;
      border-top: 2px solid #6366f1; border-radius: 0 0 10px 10px; padding: 8px 12px; margin-top: -1px; }
    .total-strip .lbl { font-size: 10px; color: #4338ca; font-weight: 700; text-transform: uppercase; letter-spacing: .4px; }
    .total-strip .amt { font-size: 15px; font-weight: 800; color: #312e81; }

    .words { display: flex; justify-content: space-between; gap: 10px; background: #f8fafc;
      border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 10px 10px;
      padding: 6px 12px; font-size: 9.5px; color: #334155; margin-top: -1px; }

    table.gst { width: 100%; border-collapse: collapse; margin-top: 10px; overflow: hidden;
      border-radius: 10px; border: 1px solid #e2e8f0; page-break-inside: avoid; }
    table.gst th { background: #f5f3ff; color: #6d28d9; padding: 6px; font-size: 8.5px;
      font-weight: 800; text-transform: uppercase; letter-spacing: .3px; text-align: center;
      border-bottom: 1px solid #e2e8f0; }
    table.gst td { padding: 5px 8px; font-size: 9.5px; text-align: right; color: #1e293b;
      border-top: 1px solid #f8fafc; }
    table.gst td.c { text-align: center; }
    table.gst tr.gst-total td { background: #f5f3ff; font-weight: 700; color: #312e81; }
    .tax-words { font-size: 9.5px; color: #334155; margin-top: 6px; background: #f8fafc;
      border: 1px dashed #e2e8f0; border-radius: 8px; padding: 6px 10px; }

    .bank-sign-row { display: flex; gap: 10px; align-items: stretch; margin-top: 10px; page-break-inside: avoid; }
    .card.bank { flex: 1; }
    .card.sign { width: 190px; text-align: center; display: flex; flex-direction: column; justify-content: space-between; }
    .bankrow { display: flex; gap: 8px; font-size: 9.5px; line-height: 1.6; }
    .bankrow span { color: #7c3aed; min-width: 92px; font-size: 9px; }
    .bankrow b { color: #1e293b; font-weight: 600; }
    .sign-for { font-size: 9px; color: #334155; font-weight: 700; }
    .sign-img { padding: 6px 0; }
    .sign-img img { max-height: 42px; max-width: 100%; object-fit: contain; }
    .sign-line { font-size: 9px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 4px; }

    .terms { margin-top: 10px; page-break-inside: avoid; }
    .terms h4 { font-size: 10.5px; font-weight: 800; color: #7c3aed; text-transform: uppercase;
      letter-spacing: .5px; margin-bottom: 3px; }
    .terms .sub { font-size: 9px; color: #94a3b8; margin-bottom: 5px; }
    .terms .body { font-size: 9px; color: #334155; line-height: 1.5; white-space: pre-wrap; }
  </style>
</head>
<body>

<div class="page">
  <table class="layout">
    <tbody>
      <tr>
        <td>

  <div class="banner">
    <div class="brand">
      ${logoUrl ? `<img class="logo" src="${logoUrl}" alt="${esc(co.name || "Logo")}" />` : ""}
      <div>
        ${has(co.name) ? `<div class="brand-name">${esc(co.name)}</div>` : ""}
        ${has(co.gstin) ? `<div class="brand-sub">GSTIN ${esc(co.gstin)}</div>` : ""}
      </div>
    </div>
    <div class="title-block">
      <div class="title">${invoiceTitle}</div>
      ${has(invoiceNumber) ? `<div class="inv-no">${esc(invoiceNumber)}</div>` : ""}
    </div>
  </div>

  <div class="top-cards">
    <div class="card">
      <div class="card-label">From</div>
      ${has(co.name) ? `<div class="company-name">${esc(co.name)}</div>` : ""}
      <div class="cli">
        ${has(co.address) ? `<div>${esc(co.address)}</div>` : ""}
        ${companyStateLine ? `<div>${companyStateLine}</div>` : ""}
        ${has(co.cin) ? `<div>CIN: ${esc(co.cin)}</div>` : ""}
        ${has(co.pan) ? `<div>PAN: ${esc(co.pan)}</div>` : ""}
        ${has(co.mobile) ? `<div>Mobile: ${esc(co.mobile)}</div>` : ""}
        ${has(co.email) ? `<div>Email: ${esc(co.email)}</div>` : ""}
        ${has(co.website) ? `<div>${esc(co.website)}</div>` : ""}
        ${has(co.msmeNumber) ? `<div>MSME: ${esc(co.msmeNumber)}</div>` : ""}
      </div>
    </div>
    <div class="card">
      <div class="card-label">Invoice Details</div>
      <div class="chips">${metaChips.join("")}</div>
    </div>
  </div>

  <div class="party-grid">${partyCards.join("")}</div>

  <table class="items">
    <thead>
      <tr>
        <th style="width:5%;" class="c">#</th>
        <th style="width:34%;">Description</th>
        <th style="width:9%;" class="c">${gstType === "vat" ? "VAT" : "GST"}</th>
        <th style="width:11%;" class="c">Quantity</th>
        <th style="width:13%;" class="r">Rate</th>
        <th style="width:7%;" class="c">Per</th>
        <th style="width:15%;" class="r">Amount</th>
      </tr>
    </thead>
    <tbody>
      ${itemRowsHTML}
      ${fillerRowsHTML}
      ${taxRowsHTML}
      ${roundOffRowHTML}
    </tbody>
  </table>

  <div class="total-strip">
    <span class="lbl">Total (${totalQty} ${esc(totalUnit)})</span>
    <span class="amt">₹ ${formatINR(roundedTotal)}</span>
  </div>

  <div class="words">
    <span><strong>Amount in words:</strong> ${amountInWords(roundedTotal)}</span>
    <span style="font-style:italic;color:#94a3b8;">E. &amp; O.E.</span>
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
    <div class="sub">${termsSubtitleParts.join(" &nbsp;•&nbsp; ")}</div>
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
