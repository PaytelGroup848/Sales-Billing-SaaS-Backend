const mongoose = require("mongoose");

const UNDER_OPTIONS = ["Bank Accounts", "Bank OD A/c", "Bank OCC A/C"];

const bankSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      index: true,
    },
    bankName: {
      type: String,
      required: true,
      trim: true,
    },
    under: {
      type: String,
      enum: UNDER_OPTIONS,
      required: true,
    },
    accountHolderName: {
      type: String,
      required: true,
      trim: true,
    },
    accountNumber: {
      type: String,
      required: true,
      trim: true,
    },
    ifscCode: {
      type: String,
      required: true,
      trim: true,
    },
    swiftCode: {
      type: String,
      default: "",
      trim: true,
    },
    branchName: {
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

module.exports = mongoose.model("Bank", bankSchema);
module.exports.UNDER_OPTIONS = UNDER_OPTIONS;
