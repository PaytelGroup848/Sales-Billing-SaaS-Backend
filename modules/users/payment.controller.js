const Razorpay = require("razorpay");
const crypto = require("crypto");
const User = require("./user.model");
const Subscription = require("./subscription.model");
const {
  PLANS,
  PLAN_DURATION_DAYS,
  EXTRA_USER_PRICE,
} = require("../../constants/plans");
const { buildUserPayload } = require("../auth/auth.service");
const { successResponse, errorResponse } = require("../../utils/apiResponse");

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

// Resolve the order amount (in INR) & config from the request body.
// type = "plan" (default) buys/upgrades a plan, "extra_users" buys extra seats.
const resolvePurchase = ({ type, planName, quantity }) => {
  if (type === "extra_users") {
    const qty = Number(quantity);

    if (!Number.isInteger(qty) || qty < 1) {
      throw new Error("Please select a valid number of extra users");
    }

    return {
      isExtraUsers: true,
      amount: qty * EXTRA_USER_PRICE,
      quantity: qty,
      planName: "Extra Users",
      maxUsers: qty,
    };
  }

  if (!planName || !PLANS[planName]) {
    throw new Error("Invalid plan selected");
  }

  return {
    isExtraUsers: false,
    amount: PLANS[planName].amount,
    quantity: 0,
    planName,
    maxUsers: PLANS[planName].maxUsers,
  };
};

// POST /api/payment/create-order
const createOrder = async (req, res) => {
  try {
    const purchase = resolvePurchase(req.body);

    const order = await razorpay.orders.create({
      amount: Math.round(purchase.amount * 100), // paise
      currency: "INR",
      receipt: `receipt_${Date.now()}`,
      notes: {
        planName: purchase.planName,
        type: purchase.isExtraUsers ? "extra_users" : "plan",
        quantity: String(purchase.quantity || ""),
      },
    });

    return successResponse(
      res,
      {
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        keyId: process.env.RAZORPAY_KEY_ID,
        planName: purchase.planName,
        type: purchase.isExtraUsers ? "extra_users" : "plan",
      },
      "Order created successfully",
    );
  } catch (error) {
    const status = /Invalid plan|valid number/.test(error.message) ? 400 : 500;
    return errorResponse(res, error.message, status);
  }
};

// POST /api/payment/verify
const verifyPayment = async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } =
      req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return errorResponse(res, "Missing payment verification details", 400);
    }

    let purchase;
    try {
      purchase = resolvePurchase(req.body);
    } catch (error) {
      return errorResponse(res, error.message, 400);
    }

    const tenantId = req.user.tenantId || req.user._id;

    // Verify the Razorpay signature using HMAC SHA256.
    const expectedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");

    if (expectedSignature !== razorpay_signature) {
      await Subscription.create({
        tenantId,
        planName: purchase.planName,
        amountPaid: purchase.amount,
        maxUsers: purchase.maxUsers,
        paymentId: razorpay_payment_id,
        orderId: razorpay_order_id,
        status: "failed",
        startDate: new Date(),
        endDate: new Date(),
      });
      return errorResponse(
        res,
        "Payment verification failed. Invalid signature.",
        400,
      );
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return errorResponse(res, "User not found", 404);
    }

    const startDate = new Date();
    const endDate = new Date(
      startDate.getTime() + PLAN_DURATION_DAYS * 24 * 60 * 60 * 1000,
    );

    if (purchase.isExtraUsers) {
      // Add seats on top of the current plan.
      user.extraUsers = (user.extraUsers || 0) + purchase.quantity;
    } else {
      // Activate / change the plan on the owner account.
      user.plan = purchase.planName;
      user.maxUsers = purchase.maxUsers;
      user.planExpiresAt = endDate;
    }
    await user.save();

    await Subscription.create({
      tenantId: user.tenantId || user._id,
      planName: purchase.planName,
      amountPaid: purchase.amount,
      maxUsers: purchase.maxUsers,
      paymentId: razorpay_payment_id,
      orderId: razorpay_order_id,
      status: "success",
      startDate,
      endDate,
    });

    return successResponse(
      res,
      { user: buildUserPayload(user) },
      purchase.isExtraUsers
        ? "Extra users added successfully."
        : "Payment verified successfully. Plan activated.",
    );
  } catch (error) {
    return errorResponse(res, error.message, 500);
  }
};

module.exports = { createOrder, verifyPayment };
