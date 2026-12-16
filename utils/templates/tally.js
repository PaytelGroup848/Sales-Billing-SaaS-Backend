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
            `<div style="font-size:9px;color:#555;">${has(field.label) ? esc(field.label) + ": " : ""}${esc(field.value)}</div>`,
        )
        .join("");

      return `
      <tr>
        <td style="border-left:1px solid #aaa;border-right:1px solid #aaa;padding:3px 6px;text-align:center;font-size:10px;">${index + 1}</td>
        <td style="border-right:1px solid #aaa;padding:3px 6px;">
          <div style="font-weight:700;font-size:10px;">${esc(line.itemName || line.name || line.item?.name || "")}</div>
          ${has(line.hsnCode) ? `<div style="font-size:9px;color:#555;">HSN: ${esc(line.hsnCode)}</div>` : ""}
          ${customRows}
        </td>
        <td style="border-right:1px solid #aaa;padding:3px 6px;text-align:center;font-size:10px;">${gstType === "none" ? "-" : rate + "%"}</td>
        <td style="border-right:1px solid #aaa;padding:3px 6px;text-align:center;font-size:10px;">${qty} ${unit}</td>
        <td style="border-right:1px solid #aaa;padding:3px 6px;text-align:right;font-size:10px;">${formatINR(line.rate)}</td>
        <td style="border-right:1px solid #aaa;padding:3px 6px;text-align:center;font-size:10px;">${unit}</td>
        <td style="border-right:1px solid #aaa;padding:3px 6px;text-align:right;font-weight:700;font-size:10px;">${formatINR(amount)}</td>
      </tr>`;
    })
    .join("");

  /* ---- Tax rows ---- */
  const makeTaxRow = (label, rate, amount) => `
      <tr>
        <td style="border-left:1px solid #aaa;border-right:1px solid #aaa;border-top:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;border-top:1px solid #aaa;padding:3px 6px;text-align:right;font-size:9.5px;color:#333;">${label}</td>
        <td style="border-right:1px solid #aaa;border-top:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;border-top:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;border-top:1px solid #aaa;padding:3px 6px;text-align:center;font-size:9.5px;">${rate}</td>
        <td style="border-right:1px solid #aaa;border-top:1px solid #aaa;padding:3px 6px;text-align:center;font-size:9.5px;">%</td>
        <td style="border-right:1px solid #aaa;border-top:1px solid #aaa;padding:3px 6px;text-align:right;font-size:9.5px;">${formatINR(amount)}</td>
      </tr>`;

  let taxRowsHTML = "";
  taxGroups.forEach((g) => {
    if (gstType === "igst") {
      taxRowsHTML += makeTaxRow(`IGST Output-${g.rate}%${stateSuffix}`, g.rate, g.tax);
    } else if (gstType === "cgst_sgst") {
      taxRowsHTML +=
        makeTaxRow(`CGST Output-${g.half}%${stateSuffix}`, g.half, g.cgst) +
        makeTaxRow(`SGST Output-${g.half}%${stateSuffix}`, g.half, g.sgst);
    } else if (gstType === "vat") {
      taxRowsHTML += makeTaxRow(`VAT Output-${g.rate}%${stateSuffix}`, g.rate, g.tax);
    }
  });

  /* ---- GST breakup table ---- */
  let gstHeadHTML = "";
  let gstRowsHTML = "";
  let gstTotalRowHTML = "";

  if (gstType === "cgst_sgst") {
    gstHeadHTML = `
      <tr>
        <th rowspan="2">Taxable<br/>Value</th>
        <th colspan="2">CGST</th>
        <th colspan="2">SGST/UTGST</th>
        <th rowspan="2">Total<br/>Tax Amount</th>
      </tr>
      <tr>
        <th>Rate</th><th>Amount</th><th>Rate</th><th>Amount</th>
      </tr>`;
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
        <td>Total: ${formatINR(baseAmount)}</td>
        <td></td>
        <td>${formatINR(sumCgst)}</td>
        <td></td>
        <td>${formatINR(sumSgst)}</td>
        <td>${formatINR(gstAmount)}</td>
      </tr>`;
  } else if (gstType === "igst" || gstType === "vat") {
    gstHeadHTML = `
      <tr>
        <th rowspan="2">Taxable<br/>Value</th>
        <th colspan="2">${taxName}</th>
        <th rowspan="2">Total<br/>Tax Amount</th>
      </tr>
      <tr>
        <th>Rate</th><th>Amount</th>
      </tr>`;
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
        <td>Total: ${formatINR(baseAmount)}</td>
        <td></td>
        <td>${formatINR(gstAmount)}</td>
        <td>${formatINR(gstAmount)}</td>
      </tr>`;
  } else {
    gstHeadHTML = `
      <tr>
        <th>Taxable<br/>Value</th>
        <th>Total<br/>Tax Amount</th>
      </tr>`;
    gstRowsHTML = taxGroups
      .map(
        (g) => `
      <tr>
        <td>${formatINR(g.taxable)}</td>
        <td>${formatINR(0)}</td>
      </tr>`,
      )
      .join("");
    gstTotalRowHTML = `
      <tr class="gst-total">
        <td>Total: ${formatINR(baseAmount)}</td>
        <td>${formatINR(0)}</td>
      </tr>`;
  }

  const taxBreakupTableHTML = `
  <table class="gst-summary">
    <thead>${gstHeadHTML}</thead>
    <tbody>
      ${gstRowsHTML}
      ${gstTotalRowHTML}
    </tbody>
  </table>
  <div class="tax-words">
    <strong>Tax Amount (in words):</strong> ${amountInWords(gstAmount)}
  </div>`;

  /* ---- Round off ---- */
  const roundOffRowHTML =
    Math.abs(roundOff) > 0.001
      ? `
      <tr>
        <td style="border-left:1px solid #aaa;border-right:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;padding:3px 6px;text-align:right;font-size:10px;color:#333;">Round Off</td>
        <td style="border-right:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;padding:3px 6px;text-align:right;font-size:10px;">${(roundOff >= 0 ? "+" : "") + formatINR(roundOff)}</td>
      </tr>`
      : "";

  /* ---- Company block ---- */
  const companyBlockHTML = `
      ${has(co.name) ? `<div class="company-name-top">${esc(co.name)}</div>` : ""}
      ${has(co.address) ? `<div>${esc(co.address)}</div>` : ""}
      ${has(co.gstin) ? `<div>GSTIN: <strong>${esc(co.gstin)}</strong></div>` : ""}
      ${data.companyStateLine ? `<div>${data.companyStateLine}</div>` : ""}
      ${has(co.cin) ? `<div>CIN: ${esc(co.cin)}</div>` : ""}
      ${has(co.pan) ? `<div>PAN: ${esc(co.pan)}</div>` : ""}
      ${has(co.mobile) ? `<div>Mobile: ${esc(co.mobile)}</div>` : ""}
      ${has(co.email) ? `<div>Email: ${esc(co.email)}</div>` : ""}
      ${has(co.website) ? `<div>Website: ${esc(co.website)}</div>` : ""}
      ${has(co.msmeNumber) ? `<div>MSME: ${esc(co.msmeNumber)}</div>` : ""}`;

  /* ---- Meta ---- */
  const metaBlocks = [];
  if (has(invoiceNumber))
    metaBlocks.push(
      `<div style="margin-bottom:4px;"><div class="label-sm">Invoice No.</div><div class="value-md">${esc(invoiceNumber)}</div></div>`,
    );
  if (billingDateStr)
    metaBlocks.push(
      `<div style="margin-bottom:4px;"><div class="label-sm">Billing Date</div><div class="value-md">${billingDateStr}</div></div>`,
    );
  if (renewalDateStr)
    metaBlocks.push(
      `<div style="margin-bottom:4px;"><div class="label-sm">Renewal Date</div><div class="value-md">${renewalDateStr}</div></div>`,
    );
  metaBlocks.push(
    `<div><div class="label-sm">Items</div><div class="value-md">${lineItems.length}</div></div>`,
  );

  /* ---- Party boxes ---- */
  const partyBoxes = [];
  partyBoxes.push(`
    <div class="party-box">
      <div class="section-head">BILL TO</div>
      ${has(billTo.name) ? `<div class="buyer-name">${esc(billTo.name)}</div>` : ""}
      ${has(billTo.representative) ? `<div>Representative: <strong>${esc(billTo.representative)}</strong></div>` : ""}
      ${has(billTo.address) ? `<div>${esc(billTo.address)}</div>` : ""}
      ${has(billTo.gstin) ? `<div>GSTIN: <strong>${esc(billTo.gstin)}</strong></div>` : ""}
      ${has(billTo.phone) ? `<div>Phone: <strong>${esc(billTo.phone)}</strong></div>` : ""}
      ${has(billTo.email) ? `<div>Email: <strong>${esc(billTo.email)}</strong></div>` : ""}
      ${billTo.stateLine ? `<div>${billTo.stateLine}</div>` : ""}
      ${has(billTo.country) ? `<div>Country: <strong>${esc(billTo.country)}</strong></div>` : ""}
    </div>`);

  if (shipTo) {
    partyBoxes.push(`
    <div class="party-box">
      <div class="section-head">SHIP TO</div>
      ${has(shipTo.name) ? `<div class="buyer-name">${esc(shipTo.name)}</div>` : ""}
      ${has(shipTo.gstin) ? `<div>GSTIN/UIN: <strong>${esc(shipTo.gstin)}</strong></div>` : ""}
      ${has(shipTo.address) ? `<div>Address: ${esc(shipTo.address)}</div>` : ""}
      ${has(shipTo.country) ? `<div>Country: ${esc(shipTo.country)}</div>` : ""}
      ${shipTo.stateLine ? `<div>${shipTo.stateLine}</div>` : ""}
    </div>`);
  }

  if (dispatch) {
    partyBoxes.push(`
    <div class="party-box">
      <div class="section-head">DISPATCH DETAILS</div>
      ${has(dispatch.from) ? `<div>Dispatch From: <strong>${esc(dispatch.from)}</strong></div>` : ""}
      ${has(dispatch.through) ? `<div>Dispatch Through: <strong>${esc(dispatch.through)}</strong></div>` : ""}
      ${has(dispatch.documentNo) ? `<div>Dispatch Document No: <strong>${esc(dispatch.documentNo)}</strong></div>` : ""}
      ${has(dispatch.date) ? `<div>Dispatch Date: <strong>${fmtDate(dispatch.date)}</strong></div>` : ""}
      ${has(dispatch.vehicleNo) ? `<div>Vehicle No: <strong>${esc(dispatch.vehicleNo)}</strong></div>` : ""}
    </div>`);
  }

  if (order) {
    partyBoxes.push(`
    <div class="party-box">
      <div class="section-head">ORDER DETAILS</div>
      ${has(order.orderNo) ? `<div>Order No: <strong>${esc(order.orderNo)}</strong></div>` : ""}
      ${has(order.orderDate) ? `<div>Order Date: <strong>${fmtDate(order.orderDate)}</strong></div>` : ""}
      ${has(order.termsOfDelivery) ? `<div>Terms of Delivery: <strong>${esc(order.termsOfDelivery)}</strong></div>` : ""}
    </div>`);
  }

  const partyGridHTML = `<div class="party-grid">${partyBoxes.join("")}</div>`;

  /* ---- Bank + signature ---- */
  const bankBoxHTML = hasBank
    ? `
    <div style="flex:1;border:1px solid #aaa;padding:8px 12px;">
      <div style="font-size:9px;font-weight:700;text-transform:uppercase;color:#64748b;letter-spacing:0.4px;margin-bottom:4px;">Company's Bank Details</div>
      ${bankRows
        .map(
          ([label, value]) => `
      <div style="display:flex;gap:8px;font-size:9.5px;line-height:1.5;">
        <span style="color:#64748b;font-size:9px;min-width:90px;">${label}</span>
        <span style="font-weight:600;color:#1e293b;">: ${esc(value)}</span>
      </div>`,
        )
        .join("")}
    </div>`
    : "";

  const signatureBoxHTML = hasSignature
    ? `
    <div style="${hasBank ? "width:180px;" : "width:180px;margin-left:auto;"}border:1px solid #aaa;padding:8px 12px;display:flex;flex-direction:column;justify-content:space-between;text-align:center;">
      ${has(co.name) ? `<div style="font-size:9px;color:#334155;font-weight:700;">For ${esc(co.name)}</div>` : "<div></div>"}
      <div style="padding:4px 0;"><img src="${signatureUrl}" alt="Authorised Signature" style="max-height:40px;max-width:100%;object-fit:contain;" /></div>
      <div style="font-size:9px;color:#334155;border-top:1px solid #aaa;padding-top:2px;">Authorised Signatory</div>
    </div>`
    : "";

  const bankSignatureRowHTML =
    hasBank || hasSignature
      ? `
  <div style="margin-top:6px;display:flex;gap:10px;align-items:stretch;page-break-inside:avoid;">
    ${bankBoxHTML}
    ${signatureBoxHTML}
  </div>`
      : "";

  /* ---- Final HTML ---- */
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>Invoice ${esc(bill.billNumber)}</title>
  <style>
    @page { size: A4; margin: 0; }
    * { margin:0; padding:0; box-sizing:border-box; font-family: Arial, sans-serif; }
    html, body, * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { background:#fff; color:#1e293b; }

    .page { width: 210mm; height: 297mm; padding: 4mm 10mm 0 10mm; position: relative; z-index: 1; overflow: hidden; }
    .layout { width: 100%; border-collapse: collapse; }
    .layout > tbody > tr > td, .layout > tfoot > tr > td { padding: 0; vertical-align: top; }
    .footer-space { height: 15mm; }
    tr { page-break-inside: avoid; }

    .doc-footer {
      position: fixed; left: 10mm; right: 10mm; bottom: 4mm;
      padding-top: 6px; border-top: 1px solid #e2e8f0; background: #fff;
      z-index: 5; font-size: 8.5px; color: #94a3b8; text-align: center; line-height: 1.5;
    }

    .invoice-header { position: relative; padding-bottom: 2px; margin-bottom: 4px; min-height: 45px; }
    .company-logo { position: absolute; top: 0; left: 0; max-width: 120px; max-height: 45px; width: auto; height: auto; object-fit: contain; }
    .invoice-title { text-align: center; font-size: 14px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; color: #1e293b; line-height: 45px; }

    .top-grid { display:grid; grid-template-columns: 1fr 1fr; gap:0; border:1px solid #ccc; margin-bottom:0; }
    .top-grid .cell { padding:6px 8px; font-size:9.5px; line-height:1.4; }
    .top-grid .cell.border-right { border-right:1px solid #ccc; }
    .top-grid .cell.border-bottom { border-bottom:1px solid #ccc; }
    .company-name-top { font-size:12px; font-weight:700; color:#1e293b; margin-bottom:2px; }
    .label-sm { font-size:8.5px; font-weight:700; color:#64748b; text-transform:uppercase; letter-spacing:0.3px; }
    .value-md { font-size:10.5px; font-weight:700; color:#1e293b; }

    .party-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; margin-top: 4px; }
    .party-box { border: 1px solid #aaa; padding: 6px 10px; font-size: 9.5px; line-height: 1.4; break-inside: avoid; page-break-inside: avoid; }
    .party-box .section-head { margin-bottom: 2px; }
    .section-head { font-size:8.5px; font-weight:700; text-transform:uppercase; color:#64748b; letter-spacing:0.4px; margin-bottom:3px; }
    .buyer-name { font-size:12px; font-weight:700; color:#1e293b; }

    table.gst-summary { width:100%; border-collapse:collapse; margin-top:6px; page-break-inside:avoid; break-inside:avoid; }
    table.gst-summary th { border:1px solid #aaa; background:#f1f5f9; padding:4px 6px; font-size:8.5px; font-weight:700; text-transform:uppercase; color:#475569; text-align:center; vertical-align:middle; }
    table.gst-summary td { border:1px solid #aaa; padding:4px 6px; font-size:9.5px; color:#1e293b; text-align:right; }
    table.gst-summary td.c { text-align:center; }
    table.gst-summary tr.gst-total td { background:#ebebeb; font-weight:700; }
    .tax-words { border:1px solid #aaa; border-top:none; padding:4px 6px; font-size:9.5px; background:#f1f5f9; page-break-inside:avoid; break-inside:avoid; }

    .terms-title { font-size:11px; font-weight:700; color:#1e293b; text-transform:uppercase; letter-spacing:0.5px; margin-bottom:2px; padding-bottom:2px; margin-top:5px; border-bottom:1px solid #D5D5D5; }
    .terms-subtitle { font-size:9px; color:#64748b; margin-bottom:4px; }
  </style>
</head>
<body>

<div class="page">

  <table class="layout">
    <tbody>
      <tr>
        <td>

  <div class="invoice-header">
    ${logoUrl ? `<img class="company-logo" src="${logoUrl}" alt="${esc(co.name || "Logo")}" />` : ""}
    <div class="invoice-title">${invoiceTitle}</div>
  </div>

  <div class="top-grid">
    <div class="cell border-right border-bottom">${companyBlockHTML}</div>
    <div class="cell border-bottom">${metaBlocks.join("")}</div>
  </div>

  ${partyGridHTML}

  <table style="width:100%;border-collapse:collapse;margin-top:6px;font-size:10px;">
    <thead>
      <tr style="background:#F1F5F9;">
        <th style="border:1px solid #aaa;padding:4px 5px;text-align:center;width:5%;font-size:9px;">Sl<br>No.</th>
        <th style="border:1px solid #aaa;padding:4px 5px;text-align:center;width:34%;font-size:9px;">Description</th>
        <th style="border:1px solid #aaa;padding:4px 5px;text-align:center;width:8%;font-size:9px;">${gstType === "vat" ? "VAT" : "GST"}<br>Rate</th>
        <th style="border:1px solid #aaa;padding:4px 5px;text-align:center;width:11%;font-size:9px;">Quantity</th>
        <th style="border:1px solid #aaa;padding:4px 5px;text-align:right;width:13%;font-size:9px;">Rate</th>
        <th style="border:1px solid #aaa;padding:4px 5px;text-align:center;width:7%;font-size:9px;">per</th>
        <th style="border:1px solid #aaa;padding:4px 5px;text-align:right;width:14%;font-size:9px;">Amount</th>
      </tr>
    </thead>
    <tbody>
      ${itemRowsHTML}
      ${Array(fillerCount)
        .fill(
          `
        <tr style="height:15px;">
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
      ${taxRowsHTML}
      ${roundOffRowHTML}
      <tr style="background:#F1F5F9;border-top:2px solid #aaa;">
        <td style="border:1px solid #aaa;padding:5px;"></td>
        <td style="border:1px solid #aaa;padding:5px;font-weight:700;font-size:10px;">Total</td>
        <td style="border:1px solid #aaa;"></td>
        <td style="border:1px solid #aaa;padding:5px;text-align:center;font-weight:700;font-size:10px;">${totalQty} ${esc(totalUnit)}</td>
        <td style="border:1px solid #aaa;"></td>
        <td style="border:1px solid #aaa;"></td>
        <td style="border:1px solid #aaa;padding:5px;text-align:right;font-weight:700;font-size:11px;">₹ ${formatINR(roundedTotal)}</td>
      </tr>
    </tbody>
  </table>

  <div style="border:1px solid #aaa;border-top:none;display:flex;justify-content:space-between;padding:4px 6px;font-size:9.5px;background:#F1F5F9;">
    <span><strong>Amount Chargeable (in words):</strong> &nbsp; ${amountInWords(roundedTotal)}</span>
    <span style="color:#555;font-style:italic;">E. &amp; O.E.</span>
  </div>

  ${taxBreakupTableHTML}

  ${bankSignatureRowHTML}

  ${
    hasTerms
      ? `
  <div style="page-break-inside:avoid;">
    <div class="terms-title">Terms &amp; Conditions</div>
    <div class="terms-subtitle">${termsSubtitleParts.join(" &nbsp;|&nbsp; ")}</div>
    <div style="font-size:9px;color:#334155;line-height:1.4;white-space:pre-wrap;">${esc(termsText)}</div>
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
