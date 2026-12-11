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

// ---------- Helpers ----------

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

const CTRLBOOKS_LOGO = fileToDataUri("/public/ctrlbooksLogo.png");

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

// ---------- Number to Words ----------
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

// ---------- HTML Generation ----------
const generateHTML = (bill, client, company = {}, bank = {}, options = {}) => {
  const toPlain = (doc) => {
    if (!doc) return doc;
    try {
      return JSON.parse(JSON.stringify(doc));
    } catch {
      return doc;
    }
  };

  bill = toPlain(bill);
  client = toPlain(client);
  company = toPlain(company);
  bank = toPlain(bank);

  const co = company || {};
  const cl = client || {};
  const bankInfo = bank || {};

  const logoUrl = fileToDataUri(co.logo);
  const signatureUrl = fileToDataUri(co.signature);
  const jurisdiction = has(co.state) ? String(co.state).toUpperCase() : "";

  const isProforma = options.docType
    ? options.docType === "proforma"
    : bill.status === "draft";
  const isPaid = !isProforma && bill.status === "approved";

  const invoiceNumber = isProforma
    ? bill.proformaNumber || bill.billNumber || ""
    : bill.billNumber;

  const useItems = Array.isArray(bill.items) && bill.items.length > 0;
  const serviceName = SERVICE_NAMES[bill.service] || bill.service || "Service";
  const legacySpecs = Array.isArray(bill.specifications)
    ? bill.specifications
    : [];
  const legacyQty =
    legacySpecs.find((s) => String(s.key).toLowerCase() === "quantity")
      ?.value || "1";
  const legacyAmount = parseFloat(bill.amount) || 0;

  const lineItems = useItems
    ? bill.items.map((line) => ({
        ...line,
        amount:
          line.amount ??
          Number(
            (Number(line.quantity || 0) * Number(line.rate || 0)).toFixed(2),
          ),
      }))
    : [
        {
          itemName: serviceName,
          hsnCode: SERVICE_HSN[bill.service] || "",
          units: "No.",
          quantity: Number(legacyQty) || 1,
          rate: legacyAmount,
          amount: legacyAmount,
          taxRate: GST_RATE,
          customFields: legacySpecs
            .filter(
              (s) =>
                ![
                  "quantity",
                  "amount",
                  "billing date",
                  "renewal date",
                  "billingdate",
                  "renewaldate",
                ].includes(String(s.key).toLowerCase().replace(/\s/g, "")),
            )
            .map((s) => ({ key: s.key, label: s.key, value: s.value })),
        },
      ];

  const linesSum = lineItems.reduce(
    (sum, l) => sum + (Number(l.amount) || 0),
    0,
  );
  const baseAmount = parseFloat(bill.amount) || round2(linesSum);

  const gstType =
    useItems && bill.gstType ? bill.gstType : getTaxType(cl, co.stateCode);

  const rateOf = (line) => {
    const n = Number(line.taxRate);
    return has(line.taxRate) && !isNaN(n) && n >= 0 ? n : GST_RATE;
  };

  // ---- Group tax by rate ----
  const groupMap = {};
  lineItems.forEach((line) => {
    const r = rateOf(line);
    groupMap[r] = (groupMap[r] || 0) + (Number(line.amount) || 0);
  });

  const taxGroups = Object.keys(groupMap)
    .map(Number)
    .sort((a, b) => a - b)
    .map((rate) => {
      const taxable = groupMap[rate];
      const tax = gstType === "none" ? 0 : round2((taxable * rate) / 100);
      const cgst = gstType === "cgst_sgst" ? round2(tax / 2) : 0;
      const sgst = gstType === "cgst_sgst" ? round2(tax - cgst) : 0;
      return { rate, taxable, tax, cgst, sgst, half: rate / 2 };
    });

  const gstAmount = round2(taxGroups.reduce((s, g) => s + g.tax, 0));
  const totalAmount = round2(baseAmount + gstAmount);
  const totalQty = lineItems.reduce(
    (sum, line) => sum + (Number(line.quantity) || 0),
    0,
  );
  const stateSuffix = has(co.state) ? ` (${esc(co.state)})` : "";
  const fillerCount = Math.max(1, 3 - lineItems.length);

  // ---- Items table rows ----
  const itemRowsHTML = lineItems
    .map((line, index) => {
      const rate = rateOf(line);
      const amount = Number(line.amount) || 0;
      const qty = Number(line.quantity) || 0;
      const unit = has(line.units) ? esc(line.units) : "No.";
      const customRows = (
        Array.isArray(line.customFields) ? line.customFields : []
      )
        .filter((field) => has(field.value))
        .map(
          (field) =>
            `<div style="font-size:10px;color:#555;">${has(field.label) ? esc(field.label) + ": " : ""}${esc(field.value)}</div>`,
        )
        .join("");

      return `
      <tr>
        <td style="border-left:1px solid #aaa;border-right:1px solid #aaa;padding:5px 6px;text-align:center;font-size:11px;">${index + 1}</td>
        <td style="border-right:1px solid #aaa;padding:5px 6px;">
          <div style="font-weight:700;font-size:11px;">${esc(line.itemName || line.name || line.item?.name || "")}</div>
          ${has(line.hsnCode) ? `<div style="font-size:10px;color:#555;">HSN: ${esc(line.hsnCode)}</div>` : ""}
          ${customRows}
        </td>
        <td style="border-right:1px solid #aaa;padding:5px 6px;text-align:center;font-size:11px;">${gstType === "none" ? "-" : rate + "%"}</td>
        <td style="border-right:1px solid #aaa;padding:5px 6px;text-align:center;font-size:11px;">${qty} ${unit}</td>
        <td style="border-right:1px solid #aaa;padding:5px 6px;text-align:right;font-size:11px;">${formatINR(line.rate)}</td>
        <td style="border-right:1px solid #aaa;padding:5px 6px;text-align:center;font-size:11px;">${unit}</td>
        <td style="border-right:1px solid #aaa;padding:5px 6px;text-align:right;font-weight:700;font-size:11px;">${formatINR(amount)}</td>
      </tr>`;
    })
    .join("");

  // ---- Tax rows ----
  const makeTaxRow = (label, rate, amount) => `
      <tr>
        <td style="border-left:1px solid #aaa;border-right:1px solid #aaa;border-top:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;border-top:1px solid #aaa;padding:5px 6px;text-align:right;font-size:10.5px;color:#333;">${label}</td>
        <td style="border-right:1px solid #aaa;border-top:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;border-top:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;border-top:1px solid #aaa;padding:5px 6px;text-align:center;font-size:10.5px;">${rate}</td>
        <td style="border-right:1px solid #aaa;border-top:1px solid #aaa;padding:5px 6px;text-align:center;font-size:10.5px;">%</td>
        <td style="border-right:1px solid #aaa;border-top:1px solid #aaa;padding:5px 6px;text-align:right;font-size:10.5px;">${formatINR(amount)}</td>
      </tr>`;

  let taxRowsHTML = "";
  taxGroups.forEach((g) => {
    if (gstType === "igst") {
      taxRowsHTML += makeTaxRow(
        `IGST Output-${g.rate}%${stateSuffix}`,
        g.rate,
        g.tax,
      );
    } else if (gstType === "cgst_sgst") {
      taxRowsHTML +=
        makeTaxRow(`CGST Output-${g.half}%${stateSuffix}`, g.half, g.cgst) +
        makeTaxRow(`SGST Output-${g.half}%${stateSuffix}`, g.half, g.sgst);
    } else if (gstType === "vat") {
      taxRowsHTML += makeTaxRow(
        `VAT Output-${g.rate}%${stateSuffix}`,
        g.rate,
        g.tax,
      );
    }
  });

  // ---- GST / Tax breakup table ----
  const sumCgst = round2(taxGroups.reduce((s, g) => s + g.cgst, 0));
  const sumSgst = round2(taxGroups.reduce((s, g) => s + g.sgst, 0));
  const taxName = gstType === "vat" ? "VAT" : "IGST";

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
    // gstType === "none"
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

  // ---- Amount breakup rows ----
  // Removed per user request

  const roundedTotal = Math.round(totalAmount);
  const roundDiff = round2(roundedTotal - totalAmount);
  const roundOffRowHTML =
    Math.abs(roundDiff) > 0.001
      ? `
      <tr>
        <td style="border-left:1px solid #aaa;border-right:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;padding:3px 6px;text-align:right;font-size:10.5px;color:#333;">Round Off</td>
        <td style="border-right:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;"></td>
        <td style="border-right:1px solid #aaa;padding:3px 6px;text-align:right;font-size:10.5px;">${(roundDiff >= 0 ? "+" : "") + formatINR(roundDiff)}</td>
      </tr>`
      : "";

  // ---- Company block ----
  const companyStateLine = stateLine(co.state, co.stateCode);
  const companyBlockHTML = `
      ${has(co.name) ? `<div class="company-name-top">${esc(co.name)}</div>` : ""}
      ${has(co.address) ? `<div>${esc(co.address)}</div>` : ""}
      ${has(co.gstin) ? `<div>GSTIN: <strong>${esc(co.gstin)}</strong></div>` : ""}
      ${companyStateLine ? `<div>${companyStateLine}</div>` : ""}
      ${has(co.cin) ? `<div>CIN: ${esc(co.cin)}</div>` : ""}
      ${has(co.pan) ? `<div>PAN: ${esc(co.pan)}</div>` : ""}
      ${has(co.mobile) ? `<div>Mobile: ${esc(co.mobile)}</div>` : ""}
      ${has(co.email) ? `<div>Email: ${esc(co.email)}</div>` : ""}
      ${has(co.website) ? `<div>Website: ${esc(co.website)}</div>` : ""}
      ${has(co.msmeNumber) ? `<div>MSME: ${esc(co.msmeNumber)}</div>` : ""}`;

  // ---- Invoice meta ----
  const billingDateStr = fmtDate(bill.billingDate);
  const renewalDateStr = fmtDate(bill.renewalDate);

  const metaBlocks = [];
  if (has(invoiceNumber))
    metaBlocks.push(
      `<div style="margin-bottom:6px;"><div class="label-sm">Invoice No.</div><div class="value-md">${esc(invoiceNumber)}</div></div>`,
    );
  if (billingDateStr)
    metaBlocks.push(
      `<div style="margin-bottom:6px;"><div class="label-sm">Billing Date</div><div class="value-md">${billingDateStr}</div></div>`,
    );
  if (renewalDateStr)
    metaBlocks.push(
      `<div style="margin-bottom:6px;"><div class="label-sm">Renewal Date</div><div class="value-md">${renewalDateStr}</div></div>`,
    );
  metaBlocks.push(
    `<div><div class="label-sm">Items</div><div class="value-md">${lineItems.length}</div></div>`,
  );

  // ---- Bill To / Ship To / Dispatch / Order (2 x 2 grid) ----
  const clientStateLine = stateLine(cl.state, cl.stateCode);
  const buyerName = has(cl.companyName)
    ? cl.companyName
    : has(cl.representativeName)
      ? cl.representativeName
      : "";

  const consignee = bill.consignee || {};
  const dispatchDetails = bill.dispatchDetails || {};
  const orderDetails = bill.orderDetails || {};

  const hasConsignee = Object.values(consignee).some((val) => has(val));
  const hasDispatch = Object.values(dispatchDetails).some((val) => has(val));
  const hasOrder = Object.values(orderDetails).some((val) => has(val));

  const partyBoxes = [];

  // BILL TO
  partyBoxes.push(`
    <div class="party-box">
      <div class="section-head">BILL TO</div>
      ${has(buyerName) ? `<div class="buyer-name">${esc(buyerName)}</div>` : ""}
      ${has(cl.representativeName) && has(cl.companyName) ? `<div>Representative: <strong>${esc(cl.representativeName)}</strong></div>` : ""}
      ${has(cl.address) ? `<div>${esc(cl.address)}</div>` : ""}
      ${has(cl.gstNumber) ? `<div>GSTIN: <strong>${esc(cl.gstNumber)}</strong></div>` : ""}
      ${has(cl.phone) ? `<div>Phone: <strong>${esc(cl.phone)}</strong></div>` : ""}
      ${has(cl.email) ? `<div>Email: <strong>${esc(cl.email)}</strong></div>` : ""}
      ${clientStateLine ? `<div>${clientStateLine}</div>` : ""}
      ${has(cl.country) ? `<div>Country: <strong>${esc(cl.country)}</strong></div>` : ""}
    </div>`);

  // SHIP TO
  if (hasConsignee) {
    const shipStateLine = [
      has(consignee.state) ? `State: ${esc(consignee.state)}` : "",
      has(consignee.postalCode)
        ? `Postal Code: ${esc(consignee.postalCode)}`
        : "",
    ]
      .filter(Boolean)
      .join(" | ");

    partyBoxes.push(`
    <div class="party-box">
      <div class="section-head">SHIP TO</div>
      ${has(consignee.name) ? `<div class="buyer-name">${esc(consignee.name)}</div>` : ""}
      ${has(consignee.gstin) ? `<div>GSTIN/UIN: <strong>${esc(consignee.gstin)}</strong></div>` : ""}
      ${has(consignee.address) ? `<div>Address: ${esc(consignee.address)}</div>` : ""}
      ${has(consignee.country) ? `<div>Country: ${esc(consignee.country)}</div>` : ""}
      ${shipStateLine ? `<div>${shipStateLine}</div>` : ""}
    </div>`);
  }

  // DISPATCH DETAILS
  if (hasDispatch) {
    partyBoxes.push(`
    <div class="party-box">
      <div class="section-head">DISPATCH DETAILS</div>
      ${has(dispatchDetails.from) ? `<div>Dispatch From: <strong>${esc(dispatchDetails.from)}</strong></div>` : ""}
      ${has(dispatchDetails.through) ? `<div>Dispatch Through: <strong>${esc(dispatchDetails.through)}</strong></div>` : ""}
      ${has(dispatchDetails.documentNo) ? `<div>Dispatch Document No: <strong>${esc(dispatchDetails.documentNo)}</strong></div>` : ""}
      ${has(dispatchDetails.date) ? `<div>Dispatch Date: <strong>${fmtDate(dispatchDetails.date)}</strong></div>` : ""}
      ${has(dispatchDetails.vehicleNo) ? `<div>Vehicle No: <strong>${esc(dispatchDetails.vehicleNo)}</strong></div>` : ""}
    </div>`);
  }

  // ORDER DETAILS
  if (hasOrder) {
    partyBoxes.push(`
    <div class="party-box">
      <div class="section-head">ORDER DETAILS</div>
      ${has(orderDetails.orderNo) ? `<div>Order No: <strong>${esc(orderDetails.orderNo)}</strong></div>` : ""}
      ${has(orderDetails.orderDate) ? `<div>Order Date: <strong>${fmtDate(orderDetails.orderDate)}</strong></div>` : ""}
      ${has(orderDetails.termsOfDelivery) ? `<div>Terms of Delivery: <strong>${esc(orderDetails.termsOfDelivery)}</strong></div>` : ""}
    </div>`);
  }

  const partyGridHTML = `<div class="party-grid">${partyBoxes.join("")}</div>`;

  // ---- Bank details ----
  const bankRows = [
    ["Account Holder", bankInfo.accountHolderName],
    ["Account No.", bankInfo.accountNumber],
    ["Bank Name", bankInfo.bankName],
    ["Branch", bankInfo.branchName],
    ["IFSC Code", bankInfo.ifscCode],
    ["SWIFT Code", bankInfo.swiftCode],
  ].filter(([, value]) => has(value));

  const hasBank = bankRows.length > 0;
  const hasSignature = !!signatureUrl;

  const bankBoxHTML = hasBank
    ? `
    <div style="flex:1;border:1px solid #aaa;padding:10px 14px;">
      <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#64748b;letter-spacing:0.4px;margin-bottom:6px;">Company's Bank Details</div>
      ${bankRows
        .map(
          ([label, value]) => `
      <div style="display:flex;gap:8px;font-size:10.5px;line-height:1.7;">
        <span style="color:#64748b;font-size:10px;min-width:100px;">${label}</span>
        <span style="font-weight:600;color:#1e293b;">: ${esc(value)}</span>
      </div>`,
        )
        .join("")}
    </div>`
    : "";

  const signatureBoxHTML = hasSignature
    ? `
    <div style="${hasBank ? "width:200px;" : "width:200px;margin-left:auto;"}border:1px solid #aaa;padding:10px 14px;display:flex;flex-direction:column;justify-content:space-between;text-align:center;">
      ${has(co.name) ? `<div style="font-size:10px;color:#334155;font-weight:700;">For ${esc(co.name)}</div>` : "<div></div>"}
      <div style="padding:6px 0;"><img src="${signatureUrl}" alt="Authorised Signature" style="max-height:50px;max-width:100%;object-fit:contain;" /></div>
      <div style="font-size:10px;color:#334155;border-top:1px solid #aaa;padding-top:3px;">Authorised Signatory</div>
    </div>`
    : "";

  const bankSignatureRowHTML =
    hasBank || hasSignature
      ? `
  <div style="margin-top:8px;display:flex;gap:10px;align-items:stretch;page-break-inside:avoid;">
    ${bankBoxHTML}
    ${signatureBoxHTML}
  </div>`
      : "";

  // ---- Terms & Footer ----
  const termsText = String(co.termsAndConditions || "").trim();
  const hasTerms = has(termsText);

  const footerParts = [];
  if (jurisdiction)
    footerParts.push(
      `<strong>SUBJECT TO ${esc(jurisdiction)} JURISDICTION</strong>`,
    );

  const termsSubtitleParts = [
    `Invoice No: <strong>${esc(bill.billNumber)}</strong>`,
    has(co.name) ? esc(co.name) : "",
    has(co.website) ? esc(co.website) : "",
  ].filter(Boolean);

  // ---------- FINAL HTML ----------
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

    /* ===== PAGE WRAPPER ===== */
    .page {
      width: 210mm;
      padding: 5mm 14mm 0 14mm;
      position: relative;
      z-index: 1;
    }

    /* Layout table: footer space */
    .layout { width: 100%; border-collapse: collapse; }
    .layout > tbody > tr > td, .layout > tfoot > tr > td { padding: 0; vertical-align: top; }
    .footer-space { height: 17mm; }
    tr { page-break-inside: avoid; }

    .doc-footer {
      position: fixed; left: 14mm; right: 14mm; bottom: 5mm;
      padding-top: 8px; border-top: 1px solid #e2e8f0; background: #fff;
      z-index: 5; font-size: 9.5px; color: #94a3b8; text-align: center; line-height: 1.5;
    }

    .invoice-header { position: relative; padding-bottom: 4px; margin-bottom: 6px; min-height: 52px; }
    .company-logo { position: absolute; top: 0; left: 0; max-width: 130px; max-height: 50px; width: auto; height: auto; object-fit: contain; }
    .invoice-title { text-align: center; font-size: 15px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; color: #1e293b; line-height: 52px; }

    /* Top info grid */
    .top-grid { display:grid; grid-template-columns: 1fr 1fr; gap:0; border:1px solid #ccc; margin-bottom:0; }
    .top-grid .cell { padding:8px 10px; font-size:10.5px; line-height:1.55; }
    .top-grid .cell.border-right { border-right:1px solid #ccc; }
    .top-grid .cell.border-bottom { border-bottom:1px solid #ccc; }
    .company-name-top { font-size:13px; font-weight:700; color:#1e293b; margin-bottom:3px; }
    .label-sm { font-size:9.5px; font-weight:700; color:#64748b; text-transform:uppercase; letter-spacing:0.3px; }
    .value-md { font-size:11.5px; font-weight:700; color:#1e293b; }

    /* Bill To / Ship To / Dispatch / Order : 2 x 2 grid of separate boxes */
    .party-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
      margin-top: 6px;
    }
    .party-box {
      border: 1px solid #aaa;
      padding: 8px 12px;
      font-size: 10.5px;
      line-height: 1.5;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .party-box .section-head { margin-bottom: 3px; }
    .section-head { font-size:9px; font-weight:700; text-transform:uppercase; color:#64748b; letter-spacing:0.4px; margin-bottom:4px; }
    .buyer-name { font-size:13px; font-weight:700; color:#1e293b; }

    /* GST breakup table: Taxable Value | CGST | SGST/UTGST | Total Tax Amount */
    table.gst-summary { width:100%; border-collapse:collapse; margin-top:8px; page-break-inside:avoid; break-inside:avoid; }
    table.gst-summary th { border:1px solid #aaa; background:#f1f5f9; padding:5px 8px; font-size:9px; font-weight:700; text-transform:uppercase; color:#475569; text-align:center; vertical-align:middle; }
    table.gst-summary td { border:1px solid #aaa; padding:5px 8px; font-size:10.5px; color:#1e293b; text-align:right; }
    table.gst-summary td.c { text-align:center; }
    table.gst-summary tr.gst-total td { background:#ebebeb; font-weight:700; }
    .tax-words { border:1px solid #aaa; border-top:none; padding:5px 8px; font-size:10.5px; background:#f1f5f9; page-break-inside:avoid; break-inside:avoid; }

    .terms-title { font-size:12px; font-weight:700; color:#1e293b; text-transform:uppercase; letter-spacing:0.5px; margin-bottom:2px; padding-bottom:4px; margin-top:7px; border-bottom:1px solid #D5D5D5; }
    .terms-subtitle { font-size:10px; color:#64748b; margin-bottom:8px; }
  </style>
</head>
<body>

<div class="page">

  ${
    isPaid
      ? `
  <div style="position: absolute; top: 35mm; left: 168mm; transform: translate(-50%, -50%); z-index: 10; pointer-events: none; border: 5px solid #4CAF50; border-radius: 12px; padding: 8px 18px; text-align: center; opacity: 0.60;">
    <div style="font-size:18px;font-weight:900;color:#4CAF50;letter-spacing:2px;line-height:1;">PAID</div>
    <div style="font-size:8px;font-weight:700;color:#4CAF50;letter-spacing:1px;">APPROVED</div>
  </div>`
      : ""
  }

  <table class="layout">
    <tbody>
      <tr>
        <td>

  <div class="invoice-header">
    ${logoUrl ? `<img class="company-logo" src="${logoUrl}" alt="${esc(co.name || "Logo")}" />` : ""}
    <div class="invoice-title">${isProforma ? "Proforma Invoice" : "Tax Invoice"}</div>
  </div>

  <!-- Top grid: Company info + Invoice details -->
  <div class="top-grid">
    <div class="cell border-right border-bottom">${companyBlockHTML}</div>
    <div class="cell border-bottom">${metaBlocks.join("")}</div>
  </div>

  <!-- Bill To | Ship To / Dispatch Details | Order Details -->
  ${partyGridHTML}

  <!-- Items Table -->
  <table style="width:100%;border-collapse:collapse;margin-top:8px;font-size:11px;">
    <thead>
      <tr style="background:#F1F5F9;">
        <th style="border:1px solid #aaa;padding:5px 6px;text-align:center;width:5%;font-size:10px;">Sl<br>No.</th>
        <th style="border:1px solid #aaa;padding:5px 6px;text-align:center;width:34%;font-size:10px;">Description</th>
        <th style="border:1px solid #aaa;padding:5px 6px;text-align:center;width:8%;font-size:10px;">${gstType === "vat" ? "VAT" : "GST"}<br>Rate</th>
        <th style="border:1px solid #aaa;padding:5px 6px;text-align:center;width:11%;font-size:10px;">Quantity</th>
        <th style="border:1px solid #aaa;padding:5px 6px;text-align:right;width:13%;font-size:10px;">Rate</th>
        <th style="border:1px solid #aaa;padding:5px 6px;text-align:center;width:7%;font-size:10px;">per</th>
        <th style="border:1px solid #aaa;padding:5px 6px;text-align:right;width:14%;font-size:10px;">Amount</th>
      </tr>
    </thead>
    <tbody>
      ${itemRowsHTML}
      ${Array(fillerCount)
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
      ${taxRowsHTML}
      ${roundOffRowHTML}
      <!-- Total row -->
      <tr style="background:#F1F5F9;border-top:2px solid #aaa;">
        <td style="border:1px solid #aaa;padding:6px;"></td>
        <td style="border:1px solid #aaa;padding:6px;font-weight:700;font-size:11px;">Total</td>
        <td style="border:1px solid #aaa;"></td>
        <td style="border:1px solid #aaa;padding:6px;text-align:center;font-weight:700;font-size:11px;">${totalQty} ${has(lineItems[0]?.units) ? esc(lineItems[0].units) : "No."}</td>
        <td style="border:1px solid #aaa;"></td>
        <td style="border:1px solid #aaa;"></td>
        <td style="border:1px solid #aaa;padding:6px;text-align:right;font-weight:700;font-size:12px;">₹ ${formatINR(roundedTotal)}</td>
      </tr>
    </tbody>
  </table>

  <!-- Amount in Words -->
  <div style="border:1px solid #aaa;border-top:none;display:flex;justify-content:space-between;padding:5px 8px;font-size:10.5px;background:#F1F5F9;">
    <span><strong>Amount Chargeable (in words):</strong> &nbsp; ${amountInWords(roundedTotal)}</span>
    <span style="color:#555;font-style:italic;">E. &amp; O.E.</span>
  </div>

  <!-- GST Breakup: Taxable Value | CGST | SGST/UTGST | Total Tax Amount -->
  ${taxBreakupTableHTML}

  <!-- Bank Details (left) + Signature (right) -->
  ${bankSignatureRowHTML}

  ${
    hasTerms
      ? `
  <div style="page-break-inside:avoid;">
    <div class="terms-title">Terms &amp; Conditions</div>
    <div class="terms-subtitle">${termsSubtitleParts.join(" &nbsp;|&nbsp; ")}</div>
    <div style="font-size:10px;color:#334155;line-height:1.5;white-space:pre-wrap;">${esc(termsText)}</div>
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

<!-- Footer: fixed at bottom of every page -->
<div class="doc-footer">
  ${footerParts.length ? `<div>${footerParts.join(" &nbsp;|&nbsp; ")}</div>` : ""}
  <div style="margin-top:5px;display:flex;align-items:center;justify-content:center;gap:5px;">
    <span>This invoice is generated by</span>
    ${CTRLBOOKS_LOGO ? `<img src="${CTRLBOOKS_LOGO}" alt="CtrlBooks" style="height:14px;width:auto;object-fit:contain;" />` : ""}
    <a href="https://www.ctrlbooks.com" style="color:#475569;font-weight:700;text-decoration:none;">www.ctrlbooks.com</a>
    <span>software</span>
  </div>
</div>

</body>
</html>`;
};

// ---------- Main export ----------
const generatePdf = async (
  bill,
  client,
  company = {},
  bank = {},
  options = {},
) => {
  console.log(`Generating PDF for bill: ${bill.billNumber}`);
  let browser = null;

  try {
    browser = await puppeteer.launch({
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
      ],
      timeout: 30000,
      protocolTimeout: 120000,
    });

    browser.on("disconnected", () =>
      console.error("Puppeteer browser disconnected unexpectedly"),
    );

    const page = await browser.newPage();
    await page.setViewport({ width: 1200, height: 1600, deviceScaleFactor: 1 });

    const html = generateHTML(bill, client, company, bank, options);
    console.log("Setting HTML content...");

    await page.setContent(html, {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });

    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(
        Array.from(document.images).map((img) => img.decode().catch(() => {})),
      );
    });

    console.log("HTML rendered successfully. Generating PDF...");

    const pdfBuffer = await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: false,
      landscape: false,
    });

    if (!pdfBuffer || pdfBuffer.length === 0)
      throw new Error("Generated PDF is empty");
    console.log(
      `PDF generated successfully. Size: ${(pdfBuffer.length / 1024).toFixed(2)} KB`,
    );

    if (process.env.NODE_ENV !== "production") {
      try {
        const debugName = `${options.docType ? `${options.docType}-` : ""}${bill.billNumber}.pdf`;
        const debugPath = path.join(__dirname, "debug", debugName);
        fs.mkdirSync(path.dirname(debugPath), { recursive: true });
        fs.writeFileSync(debugPath, pdfBuffer);
        console.log(`Debug PDF saved: ${debugPath}`);
      } catch (debugErr) {
        console.warn("Could not save debug PDF:", debugErr.message);
      }
    }

    return Buffer.from(pdfBuffer);
  } catch (error) {
    console.error("PDF Generation Failed:", error);
    throw new Error(`Failed to generate PDF: ${error.message}`);
  } finally {
    if (browser) {
      try {
        await browser.close();
        console.log("Puppeteer browser closed");
      } catch (closeError) {
        console.error("Error closing Puppeteer browser:", closeError.message);
      }
    }
  }
};

module.exports = { generatePdf, generateHTML };
