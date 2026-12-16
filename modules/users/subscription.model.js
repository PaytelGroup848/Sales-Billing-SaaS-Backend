const mongoose = require("mongoose");

const subscriptionSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    planName: { type: String, required: true },
    amountPaid: { type: Number, required: true },
    maxUsers: { type: Number, required: true },
    paymentId: { type: String, required: true }, 
    orderId: { type: String, required: true }, 
    status: {
      type: String,
      enum: ["success", "failed", "pending"],
      default: "pending",
    },
    startDate: { type: Date, default: Date.now },
    endDate: { type: Date, required: true },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Subscription", subscriptionSchema);
