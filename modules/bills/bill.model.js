const mongoose = require("mongoose");

const billSchema = new mongoose.Schema(
  {
    billNumber: {
      type: String,
      unique: true,
      required: true,
    },
    client: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Client",
      required: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    service: {
      type: String,
      enum: ["ERP_ON_CLOUD", "CTRLBOOKS", "FAIRWOOD"],
      required: true,
    },
    specifications: [
      {
        key: String,
        value: String,
      },
    ],
    billingDate: {
      type: Date,
      required: true,
    },
    renewalDate: {
      type: Date,
      required: true,
    },
    amount: {
      type: Number,
      required: true,
    },
    remark: {
      type: String,
      default: "",
    },
    accountantRemark: {
      type: String,
      default: "",
    },
    status: {
      type: String,
      enum: ["draft", "pending_approval", "approved", "correction"],
      default: "draft",
    },
    reminderSent: {
      type: [String],
      default: []
    },
    renewalAlertsStopped: {
      type: Boolean,
      default: false
    },
    renewalAlertsStoppedAt: {
      type: Date
    },
    clientRenewed: {
      type: Boolean,
      default: false
    },
    clientRenewedAt: {
      type: Date
    },
    renewed: {
      type: Boolean,
      default: false
    },
    renewedAt: {
      type: Date
    },
    parentBill: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Bill"
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    approvedAt: {
      type: Date,
    },
    correctionBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    correctionAt: {
      type: Date,
    },
    correctionReason: {
      type: String,
    },
    emailSentAt: {
      type: Date,
    },
    proformaSentAt: {
      type: Date,
    },

    proformaSentBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    isLost: { type: Boolean, default: false },
    lostReason: { type: String, default: '' },
    lostMarkedAt: { type: Date },
    lostMarkedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  {
    timestamps: true,
  },
);

billSchema.index({
  renewalDate: 1,
  status: 1,
  createdBy: 1,
});

module.exports = mongoose.model("Bill", billSchema);
