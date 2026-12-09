const mongoose = require("mongoose");

// Frozen company + bank details captured at bill creation time. Keeps old
// invoices linked to the exact company/bank used, even if the defaults are
// changed or the company/bank is later edited or deleted.
const snapshotCompanySchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company" },
    name: String,
    logo: String,
    signature: String,
    address: String,
    gstin: String,
    cin: String,
    pan: String,
    mobile: String,
    email: String,
    website: String,
    state: String,
    stateCode: String,
    msmeNumber: String,
    termsAndConditions: String,
  },
  { _id: false },
);

const snapshotBankSchema = new mongoose.Schema(
  {
    bankId: { type: mongoose.Schema.Types.ObjectId, ref: "Bank" },
    bankName: String,
    under: String,
    accountHolderName: String,
    accountNumber: String,
    ifscCode: String,
    swiftCode: String,
    branchName: String,
  },
  { _id: false },
);

// A single line item on the bill. Values are snapshotted so later edits to the
// master Item never change an existing invoice. `item` keeps the master link so
// bill-line edits can optionally sync back to the master Item.
const billItemSchema = new mongoose.Schema(
  {
    item: { type: mongoose.Schema.Types.ObjectId, ref: "Item" },
    itemName: { type: String, required: true, trim: true },
    hsnCode: { type: String, default: "" },
    units: { type: String, default: "" },
    quantity: { type: Number, default: 1, min: 0 },
    rate: { type: Number, default: 0, min: 0 },
    amount: { type: Number, default: 0, min: 0 },
    taxRate: { type: Number, default: 0, min: 0 },
    typeOfSupply: { type: String, default: "Goods" },
    // Custom field values (e.g. IMEI) copied from the selected/created item.
    customFields: [
      {
        key: String,
        label: String,
        value: String,
      },
    ],
  },
  { _id: false },
);

const billSchema = new mongoose.Schema(
  {
    billNumber: {
      type: String,
      unique: true,
      required: true,
    },
    // Proforma Invoice number. Superadmin-created bills are approved right away
    // but still keep a separate Proforma number so both the Proforma Invoice and
    // the Tax Invoice can be downloaded for the same bill.
    proformaNumber: {
      type: String,
      default: "",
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
    // Legacy service selector (kept optional so older bills still load).
    service: {
      type: String,
      enum: ["ERP_ON_CLOUD", "RMS", "CTRLBOOKS", "FAIRWOOD"],
      required: false,
    },
    // Line items. Replaces the old service + specifications model.
    items: { type: [billItemSchema], default: [] },
    // GST type applied on the bill (auto-picked from company vs party GST/state,
    // but user-editable): "igst" | "cgst_sgst" | "vat" | "none".
    gstType: {
      type: String,
      enum: ["igst", "cgst_sgst", "vat", "none"],
      default: "igst",
    },
    // Legacy specifications array (kept for backward compatibility).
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
    // Renewal date is optional.
    renewalDate: {
      type: Date,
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
    // Snapshot of the company + bank selected when the bill was created.
    companySnapshot: { type: snapshotCompanySchema, default: null },
    bankSnapshot: { type: snapshotBankSchema, default: null },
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
