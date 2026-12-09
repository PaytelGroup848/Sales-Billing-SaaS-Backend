const mongoose = require("mongoose");

// Global custom-field definitions for the Item module (e.g. "IMEI", "Serial No.").
// Defined once by a user; every new item then shows these fields for a value.
const itemFieldSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true },
);

itemFieldSchema.index({ key: 1 }, { unique: true });

module.exports = mongoose.model("ItemField", itemFieldSchema);
