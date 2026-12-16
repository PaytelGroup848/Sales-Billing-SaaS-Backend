const pdfService = require("./pdf.service");
const { errorResponse, successResponse } = require("../../utils/apiResponse");

const downloadPdf = async (req, res) => {
  try {
    const docType = req.query.type;
    // 👇 copyType read karo download ke waqt bhi
    const copyType = req.query.copyType || "Original";
    // Optional template override (?template=modern). Falls back to the bill's saved template.
    const templateOverride = req.query.template;

    const { pdfBuffer, bill } = await pdfService.downloadPdf(
      req.params.billId,
      docType,
      copyType, // 👈 Service ko pass karo
      templateOverride,
    );

    const buffer = Buffer.isBuffer(pdfBuffer)
      ? pdfBuffer
      : Buffer.from(pdfBuffer);

    const fileName =
      docType === "proforma"
        ? bill.proformaNumber || bill.billNumber
        : bill.billNumber;

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${fileName}-${copyType}.pdf"`,
    );
    res.setHeader("Content-Length", buffer.length);
    res.end(buffer);
  } catch (error) {
    console.error(" PDF error:", error);
    return errorResponse(res, error.message);
  }
};

const downloadAndSendPdf = async (req, res) => {
  try {
    const { billId } = req.params;
    const { email } = req.body;

    let result;

    if (email) {
      result = await pdfService.sendPdfToEmail(billId, email);
    } else {
      result = await pdfService.downloadAndSendPdf(billId);
    }

    return successResponse(res, "Invoice PDF sent successfully", {
      billNumber: result.bill.billNumber,
      clientEmail: result.bill.client?.email || email,
      emailId: result.emailResult?.messageId,
      pdfSize: `${(result.pdfBuffer.length / 1024).toFixed(2)} KB`,
    });
  } catch (error) {
    console.error(" Error sending PDF:", error);
    return errorResponse(res, error.message);
  }
};

const sendPdfToEmail = async (req, res) => {
  try {
    const { billId } = req.params;
    const { email } = req.body;

    if (!email) {
      return errorResponse(res, "Email is required");
    }

    const result = await pdfService.sendPdfToEmail(billId, email);

    return successResponse(res, "Invoice PDF sent successfully", {
      billNumber: result.bill.billNumber,
      sentTo: email,
      emailId: result.emailResult?.messageId,
      pdfSize: `${(result.pdfBuffer.length / 1024).toFixed(2)} KB`,
    });
  } catch (error) {
    console.error(" Error sending PDF:", error);
    return errorResponse(res, error.message);
  }
};

const getInvoiceHtml = async (req, res) => {
  try {
    const docType = req.query.type;

    const copyType = req.query.copyType || "Original";
    const templateOverride = req.query.template;

    const { html } = await pdfService.getInvoiceHtml(
      req.params.billId,
      docType,
      copyType,
      templateOverride,
    );

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(html);
  } catch (error) {
    console.error("HTML error:", error);
    return errorResponse(res, error.message);
  }
};

const getPublicInvoiceHtml = async (req, res) => {
  try {
    const { shareId } = req.params;
    const docType = req.query.type || "tax";
    const copyType = req.query.copyType || "Original";
    const templateOverride = req.query.template;

    const { html } = await pdfService.getPublicInvoiceHtml(
      shareId,
      docType,
      copyType,
      templateOverride,
    );

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(html);
  } catch (error) {
    console.error("Public HTML error:", error);
    return errorResponse(res, error.message);
  }
};

const downloadPublicPdf = async (req, res) => {
  try {
    const { shareId } = req.params;
    const docType = req.query.type || "tax";
    const copyType = req.query.copyType || "Original";
    const templateOverride = req.query.template;

    const { pdfBuffer, bill } = await pdfService.getPublicPdfBuffer(
      shareId,
      docType,
      copyType,
      templateOverride,
    );

    const fileName =
      docType === "proforma"
        ? bill.proformaNumber || bill.billNumber
        : bill.billNumber;

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${fileName}-${copyType}.pdf"`,
    );
    res.setHeader("Content-Length", pdfBuffer.length);
    res.end(pdfBuffer);
  } catch (error) {
    console.error("Public PDF error:", error);
    return errorResponse(res, error.message);
  }
};
module.exports = {
  downloadPdf,
  downloadAndSendPdf,
  sendPdfToEmail,
  getInvoiceHtml,
  getPublicInvoiceHtml,
  downloadPublicPdf,
};
