const mongoose = require("mongoose");

const changeSchema = new mongoose.Schema(
  {
    field: { type: String, required: true },
    label: { type: String, required: true },
    from: { type: mongoose.Schema.Types.Mixed, default: null },
    to: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { _id: false },
);

const itemHistorySchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    item: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Item",
      required: true,
      index: true,
    },
    action: { type: String, enum: ["created", "updated"], required: true },
    changes: { type: [changeSchema], default: [] },
    reason: { type: String, default: "" },
    referenceId: { type: mongoose.Schema.Types.ObjectId },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    performedByName: { type: String, default: "" },
    performedByRole: { type: String, default: "" },
  },
  { timestamps: true },
);

module.exports = mongoose.model("ItemHistory", itemHistorySchema);
