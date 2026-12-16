const express = require("express");
const router = express.Router();
const pdfController = require("./pdf.controller");

// Public share routes MUST be declared before the "/:billId" routes,
// otherwise Express would match "/share" as a billId.
router.get("/share/:shareId", pdfController.getPublicInvoiceHtml);

router.get("/share/:shareId/html", pdfController.getPublicInvoiceHtml);

router.get("/share/:shareId/download", pdfController.downloadPublicPdf);

router.get("/:billId/html", pdfController.getInvoiceHtml);
router.get("/:billId", pdfController.downloadPdf);

// NEW: Download and send PDF via email (to client's email)
router.post("/:billId/send", pdfController.downloadAndSendPdf);

// NEW: Send PDF to custom email
router.post("/:billId/send-to", pdfController.sendPdfToEmail);

module.exports = router;
