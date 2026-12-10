const mongoose = require("mongoose");

const itemSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    itemName: { type: String, required: true, trim: true },
    quantity: { type: Number, required: true, default: 0, min: 0 },
    rate: { type: Number, required: true, default: 0, min: 0 },
    value: { type: Number, default: 0, min: 0 },
    hsnCode: { type: String, default: "", trim: true },
    units: { type: String, default: "", trim: true },
    godown: { type: String, default: "", trim: true },
    taxType: { type: String, enum: ["GST", "VAT"], default: "GST" },
    taxRate: { type: Number, default: 0, min: 0 },
    typeOfSupply: {
      type: String,
      enum: ["Goods", "Services", "Capital Goods"],
      default: "Goods",
    },

    customFields: [
      {
        key: { type: String, required: true },
        label: { type: String, required: true },
        value: { type: String, default: "" },
      },
    ],
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Item", itemSchema);
