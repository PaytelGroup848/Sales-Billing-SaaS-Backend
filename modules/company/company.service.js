const Company = require("./company.model");
const Bank = require("./bank.model");
const { ROLES } = require("../../constants/roles");

const COMPANY_FIELDS = [
  "name",
  "logo",
  "signature",
  "address",
  "gstin",
  "cin",
  "pan",
  "mobile",
  "email",
  "website",
  "state",
  "stateCode",
  "msmeNumber",
  "termsAndConditions",
  "proformaStartNumber",
  "invoiceStartNumber",
];

const BANK_FIELDS = [
  "bankName",
  "under",
  "accountHolderName",
  "accountNumber",
  "ifscCode",
  "swiftCode",
  "branchName",
];

const pick = (source, fields) => {
  const out = {};
  fields.forEach((key) => {
    if (source[key] !== undefined) out[key] = source[key];
  });
  return out;
};

/* ------------------------------ Companies ------------------------------ */

const getCompanies = async (user) => {
  const filter = {};
  if (user.role !== ROLES.MASTER_ADMIN) {
    filter.tenantId = user.tenantId || user.id;
  }
  return Company.find(filter).sort({ createdAt: 1 });
};

const getDefaultCompany = async (user) => {
  const filter = {};
  if (user && user.role !== ROLES.MASTER_ADMIN) {
    filter.tenantId = user.tenantId || user.id;
  }
  return (
    (await Company.findOne({ ...filter, isDefault: true })) ||
    (await Company.findOne(filter).sort({ createdAt: 1 }))
  );
};

const getCompany = getDefaultCompany;

const getCompanyById = async (id) => {
  if (!id) return null;
  return Company.findById(id);
};

const createCompany = async (data, user) => {
  const count = await Company.countDocuments();
  const isDefault = data.isDefault === true || count === 0;

  if (isDefault) {
    await Company.updateMany({}, { isDefault: false });
  }

  const company = await Company.create({
    ...pick(data, COMPANY_FIELDS),
    isDefault,
    tenantId: user.tenantId || user.id,
  });
  return company;
};

const updateCompany = async (id, data, user) => {
  const company = await Company.findById(id);
  if (!company) {
    throw new Error("Company not found");
  }

  if (
    user.role !== ROLES.MASTER_ADMIN &&
    company.tenantId.toString() !== (user.tenantId || user.id).toString()
  ) {
    throw new Error("Not authorized to update this company");
  }

  if (data.isDefault === true) {
    await Company.updateMany({ _id: { $ne: id } }, { isDefault: false });
  }

  Object.assign(company, pick(data, COMPANY_FIELDS));
  if (data.isDefault !== undefined) {
    company.isDefault = data.isDefault === true;
  }
  await company.save();
  return company;
};

const deleteCompany = async (id) => {
  const company = await Company.findById(id);
  if (!company) {
    throw new Error("Company not found");
  }

  const wasDefault = company.isDefault;

  // Remove the company's bank accounts along with it.
  await Bank.deleteMany({ company: id });
  await Company.findByIdAndDelete(id);

  // Promote the next company to default so invoices always have a company.
  if (wasDefault) {
    const next = await Company.findOne().sort({ createdAt: 1 });
    if (next) {
      next.isDefault = true;
      await next.save();
    }
  }

  return { message: "Company deleted successfully" };
};

/* -------------------------------- Banks -------------------------------- */

const getBanks = async (companyId) => {
  if (!companyId) {
    throw new Error("Company is required");
  }
  return Bank.find({ company: companyId }).sort({ createdAt: 1 });
};

const getDefaultBank = async (companyId) => {
  // When no company is provided, fall back to the default company.
  const targetCompanyId = companyId || (await getDefaultCompany())?._id;
  if (!targetCompanyId) return null;

  return (
    (await Bank.findOne({ company: targetCompanyId, isDefault: true })) ||
    (await Bank.findOne({ company: targetCompanyId }).sort({ createdAt: 1 }))
  );
};

const getBankById = async (id) => {
  if (!id) return null;
  return Bank.findById(id);
};

const createBank = async (companyId, data, user) => {
  if (!companyId) {
    throw new Error("Company is required");
  }

  const count = await Bank.countDocuments({ company: companyId });
  const isDefault = data.isDefault === true || count === 0;

  if (isDefault) {
    await Bank.updateMany({ company: companyId }, { isDefault: false });
  }

  const bank = await Bank.create({
    ...pick(data, BANK_FIELDS),
    isDefault,
    company: companyId,
    tenantId: user.tenantId || user.id,
  });
  return bank;
};

const updateBank = async (id, data) => {
  const bank = await Bank.findById(id);
  if (!bank) {
    throw new Error("Bank not found");
  }

  if (data.isDefault === true) {
    await Bank.updateMany(
      { company: bank.company, _id: { $ne: id } },
      { isDefault: false },
    );
  }

  Object.assign(bank, pick(data, BANK_FIELDS));
  if (data.isDefault !== undefined) {
    bank.isDefault = data.isDefault === true;
  }
  await bank.save();
  return bank;
};

const deleteBank = async (id) => {
  const bank = await Bank.findById(id);
  if (!bank) {
    throw new Error("Bank not found");
  }

  const wasDefault = bank.isDefault;
  const companyId = bank.company;
  await Bank.findByIdAndDelete(id);

  if (wasDefault) {
    const next = await Bank.findOne({ company: companyId }).sort({
      createdAt: 1,
    });
    if (next) {
      next.isDefault = true;
      await next.save();
    }
  }

  return { message: "Bank deleted successfully" };
};

module.exports = {
  getCompany,
  getCompanies,
  getDefaultCompany,
  getCompanyById,
  createCompany,
  updateCompany,
  deleteCompany,
  getBanks,
  getDefaultBank,
  getBankById,
  createBank,
  updateBank,
  deleteBank,
};
