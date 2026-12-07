const mongoose = require("mongoose");

const companySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    // Uploaded file paths (served from /uploads). Managed via the upload API.
    logo: {
      type: String,
      default: "",
    },
    signature: {
      type: String,
      default: "",
    },
    address: {
      type: String,
      required: true,
      trim: true,
    },
    gstin: {
      type: String,
      default: "",
      trim: true,
    },
    cin: {
      type: String,
      default: "",
      trim: true,
    },
    pan: {
      type: String,
      default: "",
      trim: true,
    },
    mobile: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    website: {
      type: String,
      default: "",
      trim: true,
    },
    state: {
      type: String,
      required: true,
      trim: true,
    },
    stateCode: {
      type: String,
      required: true,
      trim: true,
    },
    msmeNumber: {
      type: String,
      default: "",
      trim: true,
    },
    termsAndConditions: {
      type: String,
      default: "",
      maxlength: 800,
    },
    // Starting invoice number for each series. Stored as a free-form string so
    // it can carry a prefix, e.g. "INV-ORG-2026-001". Each new bill increments
    // the trailing number by 1.
    proformaStartNumber: {
      type: String,
      default: "",
      trim: true,
    },
    invoiceStartNumber: {
      type: String,
      default: "",
      trim: true,
    },
    // Marks the company whose details are shown on new invoices by default.
    // Only one company can be the default at a time.
    isDefault: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Company", companySchema);
