const mongoose = require("mongoose");

const itemFieldSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    key: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true },
);

itemFieldSchema.index({ key: 1 }, { unique: true });

module.exports = mongoose.model("ItemField", itemFieldSchema);
