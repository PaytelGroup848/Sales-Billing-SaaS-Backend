const companyService = require("./company.service");
const { successResponse, errorResponse } = require("../../utils/apiResponse");

/* ------------------------------ Companies ------------------------------ */

// Default company (used by invoice forms + PDF fallback).
const getCompany = async (req, res) => {
  try {
    const company = await companyService.getDefaultCompany();
    return successResponse(res, company);
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const getCompanies = async (req, res) => {
  try {
    const companies = await companyService.getCompanies();
    return successResponse(res, companies);
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const createCompany = async (req, res) => {
  try {
    const company = await companyService.createCompany(req.body);
    return successResponse(res, company, "Company added successfully", 201);
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const updateCompany = async (req, res) => {
  try {
    const company = await companyService.updateCompany(req.params.id, req.body);
    return successResponse(res, company, "Company updated successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const deleteCompany = async (req, res) => {
  try {
    const result = await companyService.deleteCompany(req.params.id);
    return successResponse(res, result, "Company deleted successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

/* -------------------------------- Uploads ------------------------------ */

const uploadAsset = async (req, res) => {
  try {
    if (!req.file) {
      return errorResponse(res, "No file uploaded");
    }
    const relativePath = `/uploads/company/${req.file.filename}`;
    return successResponse(res, { path: relativePath }, "File uploaded successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

/* -------------------------------- Banks -------------------------------- */

const getBanks = async (req, res) => {
  try {
    const banks = await companyService.getBanks(req.query.companyId);
    return successResponse(res, banks);
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const createBank = async (req, res) => {
  try {
    const bank = await companyService.createBank(req.body.companyId, req.body);
    return successResponse(res, bank, "Bank added successfully", 201);
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const updateBank = async (req, res) => {
  try {
    const bank = await companyService.updateBank(req.params.id, req.body);
    return successResponse(res, bank, "Bank updated successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const deleteBank = async (req, res) => {
  try {
    const result = await companyService.deleteBank(req.params.id);
    return successResponse(res, result, "Bank deleted successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

module.exports = {
  getCompany,
  getCompanies,
  createCompany,
  updateCompany,
  deleteCompany,
  uploadAsset,
  getBanks,
  createBank,
  updateBank,
  deleteBank,
};
