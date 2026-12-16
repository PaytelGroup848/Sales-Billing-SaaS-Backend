const Bill = require("../bills/bill.model");
const { generatePdf } = require("../../utils/pdfGenerator");
const { sendBillEmail } = require("./email.service");
const companyService = require("../company/company.service");
const { generateHTML } = require("../../utils/pdfGenerator");


const buildInvoicePdf = async (bill, docType, copyType, templateOverride) => {
  let company = bill.companySnapshot?.name ? bill.companySnapshot : null;
  let bank = bill.bankSnapshot?.bankName ? bill.bankSnapshot : null;

  if (!company) {
    company = await companyService.getDefaultCompany();
  }
  if (!bank) {
    bank = await companyService.getDefaultBank(company?._id);
  }

  return generatePdf(bill, bill.client, company || {}, bank || {}, {
    docType,
    copyType,
    // Override wins; otherwise fall back to the bill's saved template (old bills -> "tally").
    template: templateOverride || bill.template || "tally",
  });
};

const downloadPdf = async (
  billId,
  docType,
  copyType = "Original",
  templateOverride,
) => {
  const bill = await Bill.findById(billId).populate("client");
  if (!bill) throw new Error("Bill not found");
  if (!bill.client) throw new Error("Client not found for this bill");

  const pdfBuffer = await buildInvoicePdf(
    bill,
    docType,
    copyType,
    templateOverride,
  );

  return { pdfBuffer: Buffer.from(pdfBuffer), bill, docType };
};

// NEW: Download and send PDF via email
const downloadAndSendPdf = async (billId) => {
  const bill = await Bill.findById(billId).populate("client");
  if (!bill) throw new Error("Bill not found");
  if (!bill.client) throw new Error("Client not found for this bill");
  if (!bill.client.email) throw new Error("Client email is required");

  // Generate PDF
  console.log(`Generating PDF for bill: ${bill.billNumber}`);
  const pdfBuffer = await buildInvoicePdf(bill);

  if (!pdfBuffer || pdfBuffer.length === 0) {
    throw new Error("PDF generation failed");
  }

  // Send email with PDF attachment
  console.log(` Sending invoice ${bill.billNumber} to ${bill.client.email}`);
  const emailResult = await sendBillEmail(bill, bill.client.email, pdfBuffer);

  return {
    pdfBuffer: Buffer.from(pdfBuffer),
    bill,
    emailResult,
  };
};

// NEW: Send PDF to a specific email
const sendPdfToEmail = async (billId, email) => {
  const bill = await Bill.findById(billId).populate("client");
  if (!bill) throw new Error("Bill not found");
  if (!bill.client) throw new Error("Client not found for this bill");

  // Generate PDF
  console.log(`Generating PDF for bill: ${bill.billNumber}`);
  const pdfBuffer = await buildInvoicePdf(bill);

  if (!pdfBuffer || pdfBuffer.length === 0) {
    throw new Error("PDF generation failed");
  }

  // Send email with PDF attachment to specified email
  console.log(`Sending invoice ${bill.billNumber} to ${email}`);
  const emailResult = await sendBillEmail(bill, email, pdfBuffer);

  return {
    pdfBuffer: Buffer.from(pdfBuffer),
    bill,
    emailResult,
  };
};


const getInvoiceHtml = async (
  billId,
  docType,
  copyType,
  templateOverride,
) => {
  const bill = await Bill.findById(billId).populate("client");
  if (!bill) throw new Error("Bill not found");
  if (!bill.client) throw new Error("Client not found for this bill");

  let company = bill.companySnapshot?.name ? bill.companySnapshot : null;
  let bank = bill.bankSnapshot?.bankName ? bill.bankSnapshot : null;
  if (!company) company = await companyService.getDefaultCompany();
  if (!bank) bank = await companyService.getDefaultBank(company?._id);

  const html = generateHTML(bill, bill.client, company || {}, bank || {}, {
    docType,
    copyType,
    template: templateOverride || bill.template || "tally",
  });

  return { html, bill };
};

const getPublicPdfBuffer = async (
  shareId,
  docType,
  copyType,
  templateOverride,
) => {
  const bill = await Bill.findOne({ shareId }).populate("client");
  if (!bill) throw new Error("Invalid share link");

  if (bill.shareExpiresAt && new Date() > bill.shareExpiresAt) {
    throw new Error("Share link expired");
  }

  let company = bill.companySnapshot?.name ? bill.companySnapshot : null;
  let bank = bill.bankSnapshot?.bankName ? bill.bankSnapshot : null;
  if (!company) company = await companyService.getDefaultCompany();
  if (!bank) bank = await companyService.getDefaultBank(company?._id);

  const pdfBuffer = await generatePdf(
    bill,
    bill.client,
    company || {},
    bank || {},
    {
      docType,
      copyType,
      template: templateOverride || bill.template || "tally",
    },
  );

  return { pdfBuffer, bill };
};

const getPublicInvoiceHtml = async (
  shareId,
  docType,
  copyType,
  templateOverride,
) => {
  const bill = await Bill.findOne({ shareId }).populate("client");
  if (!bill) throw new Error("Invalid share link");

  if (bill.shareExpiresAt && new Date() > bill.shareExpiresAt) {
    throw new Error("Share link expired");
  }

  let company = bill.companySnapshot?.name ? bill.companySnapshot : null;
  let bank = bill.bankSnapshot?.bankName ? bill.bankSnapshot : null;
  if (!company) company = await companyService.getDefaultCompany();
  if (!bank) bank = await companyService.getDefaultBank(company?._id);

  const html = generateHTML(bill, bill.client, company || {}, bank || {}, {
    docType,
    copyType,
    template: templateOverride || bill.template || "tally",
  });
  return { html, bill };
};

module.exports = {
  downloadPdf,
  downloadAndSendPdf,
  sendPdfToEmail,
  getInvoiceHtml,
  getPublicInvoiceHtml,
  getPublicPdfBuffer,
};
