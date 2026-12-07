const mongoose = require("mongoose");

const clientSchema = new mongoose.Schema(
  {
    representativeName: {
      type: String,
      // required: true,
    },
    companyName: {
      type: String,
    },
    partyType: {
      type: String,
      enum: ["Customer", "Supplier"],
      default: "Customer",
    },
    openingBalance: {
      type: Number,
      min: 0,
      default: 0,
    },
    openingBalanceType: {
      type: String,
      enum: ["To Collect", "To Pay"],
      default: "To Pay",
    },
    phone: {
      type: String,
      // required: true,
    },
    address: {
      type: String,
    },
    email: {
      type: String,
      // required: true,
      lowercase: true,
    },
    gstNumber: {
      type: String,
    },
    country: {
      type: String,
    },
    state: {
      type: String,
    },
    stateCode: {
      type: String,
    },
    salesRepName: {
      type: String,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  },
);

module.exports = mongoose.model("Client", clientSchema);
