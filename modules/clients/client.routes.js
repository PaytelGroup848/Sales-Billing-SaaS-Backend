const express = require("express");
const router = express.Router();
const clientController = require("./client.controller");
const { auth } = require("../../middleware/auth.middleware");
const { authorize } = require("../../middleware/role.middleware");
const { ROLES } = require("../../constants/roles");
const { uploadSpreadsheet } = require("../../utils/bulkUpload");

router.use(auth);

router.get("/without-bills", clientController.getClientsWithoutBills);

/* Bulk upload + template — `/:id` se pehle hona zaruri hai */
router.get(
  "/bulk-template",
  authorize(ROLES.SUPERADMIN, ROLES.SALES),
  clientController.downloadClientTemplate,
);
router.post(
  "/bulk-upload",
  authorize(ROLES.SUPERADMIN, ROLES.SALES),
  uploadSpreadsheet.single("file"),
  clientController.bulkUploadClients,
);

/* Phone / Email / GST duplicate check - `/:id` se pehle hona zaruri hai */
router.get("/check-duplicate", clientController.checkClientDuplicate);

router.get(
  "/:id/bill-status",

  authorize(ROLES.SUPERADMIN, ROLES.ACCOUNTANT, ROLES.SALES),
  clientController.getClientBillStatus,
);

router.post(
  "/",
  authorize(ROLES.SUPERADMIN, ROLES.SALES),
  clientController.createClient,
);
router.get("/", clientController.getClients);
router.get("/:id", clientController.getClientById);
router.put("/:id", clientController.updateClient);
router.delete(
  "/:id",
  authorize(ROLES.SUPERADMIN),
  clientController.deleteClient,
);

module.exports = router;
