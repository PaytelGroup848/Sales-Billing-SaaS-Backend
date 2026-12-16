const puppeteer = require("puppeteer");
const fs = require("fs");
const path = require("path");

const {
  has,
  esc,
  fmtDate,
  round2,
  stateLine,
  fileToDataUri,
  SERVICE_HSN,
  SERVICE_NAMES,
  GST_RATE,
  getTaxType,
  groupTaxes,
  CTRLBOOKS_LOGO,
} = require("./templates/sharedHelpers");

const { getTemplateHTML, DEFAULT_TEMPLATE } = require("./templates");

/*
  Normalize a bill + client + company + bank into a single `data` object that
  every invoice template can consume. This keeps all templates rendering the
  SAME values while styling them differently.
*/
const buildTemplateData = (bill, client, company = {}, bank = {}, options = {}) => {
  const toPlain = (doc) => {
    if (!doc) return doc;
    try {
      return JSON.parse(JSON.stringify(doc));
    } catch {
      return doc;
    }
  };

  bill = toPlain(bill) || {};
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

  const copyType = options.copyType || "Original";
  let invoiceTitle = "TAX INVOICE";
  if (isProforma) {
    invoiceTitle = "PROFORMA INVOICE";
  } else if (copyType === "Duplicate") {
    invoiceTitle = "DUPLICATE TAX INVOICE";
  } else if (copyType === "Challan") {
    invoiceTitle = "CHALLAN";
  } else {
    invoiceTitle = "TAX INVOICE";
  }

  const invoiceNumber = isProforma
    ? bill.proformaNumber || bill.billNumber || ""
    : bill.billNumber;

  // ---- Line items (real bill items, or a legacy single "service" row) ----
  const useItems = Array.isArray(bill.items) && bill.items.length > 0;
  const serviceName = SERVICE_NAMES[bill.service] || bill.service || "Service";
  const legacySpecs = Array.isArray(bill.specifications) ? bill.specifications : [];
  const legacyQty =
    legacySpecs.find((s) => String(s.key).toLowerCase() === "quantity")?.value || "1";
  const legacyAmount = parseFloat(bill.amount) || 0;

  const lineItems = useItems
    ? bill.items.map((line) => ({
        ...line,
        amount:
          line.amount ??
          Number((Number(line.quantity || 0) * Number(line.rate || 0)).toFixed(2)),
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

  const linesSum = lineItems.reduce((sum, l) => sum + (Number(l.amount) || 0), 0);
  const baseAmount = parseFloat(bill.amount) || round2(linesSum);

  const gstType = useItems && bill.gstType ? bill.gstType : getTaxType(cl, co.stateCode);

  // ---- Tax grouping ----
  const taxGroups = groupTaxes(lineItems, gstType);

  const gstAmount = round2(taxGroups.reduce((s, g) => s + g.tax, 0));
  const totalAmount = round2(baseAmount + gstAmount);
  const totalQty = lineItems.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);
  const stateSuffix = has(co.state) ? ` (${esc(co.state)})` : "";

  // Dynamic filler rows to push the total row to the bottom (single page).
  const fillerCount = Math.max(1, 4 - lineItems.length);

  const sumCgst = round2(taxGroups.reduce((s, g) => s + g.cgst, 0));
  const sumSgst = round2(taxGroups.reduce((s, g) => s + g.sgst, 0));
  const taxName = gstType === "vat" ? "VAT" : "IGST";

  const roundedTotal = Math.round(totalAmount);
  const roundOff = round2(roundedTotal - totalAmount);

  const totalUnit = has(lineItems[0]?.units) ? lineItems[0].units : "No.";

  // ---- Party details ----
  const buyerName = has(cl.companyName)
    ? cl.companyName
    : has(cl.representativeName)
      ? cl.representativeName
      : "";
  const clientStateLine = stateLine(cl.state, cl.stateCode);

  const billTo = {
    name: buyerName,
    representative:
      has(cl.representativeName) && has(cl.companyName) ? cl.representativeName : "",
    address: cl.address || "",
    gstin: cl.gstNumber || "",
    phone: cl.phone || "",
    email: cl.email || "",
    stateLine: clientStateLine,
    country: cl.country || "",
  };

  const consignee = bill.consignee || {};
  const dispatchDetails = bill.dispatchDetails || {};
  const orderDetails = bill.orderDetails || {};

  const hasConsignee = Object.values(consignee).some((val) => has(val));
  const hasDispatch = Object.values(dispatchDetails).some((val) => has(val));
  const hasOrder = Object.values(orderDetails).some((val) => has(val));

  const shipTo = hasConsignee
    ? {
        name: consignee.name || "",
        gstin: consignee.gstin || "",
        address: consignee.address || "",
        country: consignee.country || "",
        stateLine: [
          has(consignee.state) ? `State: ${esc(consignee.state)}` : "",
          has(consignee.postalCode) ? `Postal Code: ${esc(consignee.postalCode)}` : "",
        ]
          .filter(Boolean)
          .join(" | "),
      }
    : null;

  const dispatch = hasDispatch
    ? {
        from: dispatchDetails.from || "",
        through: dispatchDetails.through || "",
        documentNo: dispatchDetails.documentNo || "",
        date: dispatchDetails.date || "",
        vehicleNo: dispatchDetails.vehicleNo || "",
      }
    : null;

  const order = hasOrder
    ? {
        orderNo: orderDetails.orderNo || "",
        orderDate: orderDetails.orderDate || "",
        termsOfDelivery: orderDetails.termsOfDelivery || "",
      }
    : null;

  // ---- Bank ----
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

  // ---- Terms & footer ----
  const termsText = String(co.termsAndConditions || "").trim();
  const hasTerms = has(termsText);

  const footerParts = [];
  if (jurisdiction)
    footerParts.push(`<strong>SUBJECT TO ${esc(jurisdiction)} JURISDICTION</strong>`);

  const termsSubtitleParts = [
    `Invoice No: <strong>${esc(bill.billNumber)}</strong>`,
    has(co.name) ? esc(co.name) : "",
    has(co.website) ? esc(co.website) : "",
  ].filter(Boolean);

  return {
    // raw
    bill,
    client: cl,
    company: co,
    bank: bankInfo,

    // doc meta
    docType: options.docType || "",
    copyType,
    isProforma,
    isPaid,
    invoiceTitle,
    invoiceNumber,

    // company
    co,
    cl,
    bankInfo,
    logoUrl,
    signatureUrl,
    jurisdiction,
    companyStateLine: stateLine(co.state, co.stateCode),

    // party
    buyerName,
    billTo,
    shipTo,
    dispatch,
    order,

    // items & tax
    lineItems,
    totalQty,
    totalUnit,
    fillerCount,
    gstType,
    taxName,
    stateSuffix,
    baseAmount,
    gstAmount,
    totalAmount,
    roundedTotal,
    roundOff,
    taxGroups,
    sumCgst,
    sumSgst,

    // bank & signature
    bankRows,
    hasBank,
    hasSignature,

    // dates
    billingDateStr: fmtDate(bill.billingDate),
    renewalDateStr: fmtDate(bill.renewalDate),

    // terms & footer
    termsText,
    hasTerms,
    termsSubtitleParts,
    footerParts,
  };
};

// ---------- HTML Generation (template router) ----------
const generateHTML = (bill, client, company = {}, bank = {}, options = {}) => {
  const templateName = options.template || bill?.template || DEFAULT_TEMPLATE;
  const data = buildTemplateData(bill, client, company, bank, options);
  return getTemplateHTML(templateName, data);
};

// ---------- Main export ----------
const generatePdf = async (bill, client, company = {}, bank = {}, options = {}) => {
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
        "--single-process",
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

module.exports = { generatePdf, generateHTML, buildTemplateData };
