const mongoose = require("mongoose");

const companySchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },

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

    isDefault: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Company", companySchema);
