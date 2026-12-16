const express = require("express");
const router = express.Router();
const paymentController = require("./payment.controller");
const { auth } = require("../../middleware/auth.middleware");
const { authorize } = require("../../middleware/role.middleware");
const { ROLES } = require("../../constants/roles");

router.use(auth);
router.use(authorize(ROLES.SUPERADMIN));

router.post("/create-order", paymentController.createOrder);
router.post("/verify", paymentController.verifyPayment);

module.exports = router;
