const express = require("express");
const router = express.Router();
const companyController = require("./company.controller");
const { upload } = require("./upload.middleware");
const { auth } = require("../../middleware/auth.middleware");
const { authorize } = require("../../middleware/role.middleware");
const { ROLES } = require("../../constants/roles");

router.use(auth);

// Default company (invoice forms + PDF fallback)
router.get("/", companyController.getCompany);

// Companies (multiple, one marked default)
router.get("/companies", companyController.getCompanies);
router.post(
  "/companies",
  authorize(ROLES.SUPERADMIN),
  companyController.createCompany,
);
router.put(
  "/companies/:id",
  authorize(ROLES.SUPERADMIN),
  companyController.updateCompany,
);
router.delete(
  "/companies/:id",
  authorize(ROLES.SUPERADMIN),
  companyController.deleteCompany,
);

// Logo / signature uploads
router.post(
  "/upload",
  authorize(ROLES.SUPERADMIN),
  upload.single("file"),
  companyController.uploadAsset,
);

// Bank accounts (per company -> ?companyId= or body.companyId)
router.get("/banks", companyController.getBanks);
router.post("/banks", authorize(ROLES.SUPERADMIN), companyController.createBank);
router.put(
  "/banks/:id",
  authorize(ROLES.SUPERADMIN),
  companyController.updateBank,
);
router.delete(
  "/banks/:id",
  authorize(ROLES.SUPERADMIN),
  companyController.deleteBank,
);

module.exports = router;
