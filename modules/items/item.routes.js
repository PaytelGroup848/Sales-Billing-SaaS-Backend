const express = require("express");
const router = express.Router();
const itemController = require("./item.controller");
const { auth } = require("../../middleware/auth.middleware");
const { authorize } = require("../../middleware/role.middleware");
const { ROLES } = require("../../constants/roles");
const { uploadSpreadsheet } = require("../../utils/bulkUpload");

router.use(auth);

/* Bulk upload + template — must be before "/:id" routes */
router.get(
  "/bulk-template",
  authorize(ROLES.SUPERADMIN, ROLES.SALES),
  itemController.downloadItemTemplate,
);
router.post(
  "/bulk-upload",
  authorize(ROLES.SUPERADMIN, ROLES.SALES),
  uploadSpreadsheet.single("file"),
  itemController.bulkUploadItems,
);

/* Global item custom fields (e.g. IMEI) — must be before "/:id" routes */
router.get("/fields", itemController.getItemFields);
router.post(
  "/fields",
  authorize(ROLES.SUPERADMIN, ROLES.SALES),
  itemController.createItemField,
);
router.put(
  "/fields/:id",
  authorize(ROLES.SUPERADMIN, ROLES.SALES),
  itemController.updateItemField,
);
router.delete(
  "/fields/:id",
  authorize(ROLES.SUPERADMIN),
  itemController.deleteItemField,
);

router.get("/:id/history", itemController.getItemHistory);

router.post(
  "/",
  authorize(ROLES.SUPERADMIN, ROLES.SALES),
  itemController.createItem,
);

router.get("/", itemController.getItems);
router.get("/:id", itemController.getItemById);
router.put("/:id", itemController.updateItem);

router.delete(
  "/:id",
  authorize(ROLES.SUPERADMIN),
  itemController.deleteItem,
);

module.exports = router;
