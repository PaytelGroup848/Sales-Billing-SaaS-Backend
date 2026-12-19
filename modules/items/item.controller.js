const itemService = require("./item.service");
const { successResponse, errorResponse } = require("../../utils/apiResponse");
const {
  parseSpreadsheet,
  buildTemplateWorkbook,
  sendWorkbook,
} = require("../../utils/bulkUpload");

const getItems = async (req, res) => {
  try {
    const result = await itemService.getItems(req.query, req.user);
    return successResponse(res, result);
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const getItemById = async (req, res) => {
  try {
    // Service me hi tenant check lagega
    const item = await itemService.getItemById(req.params.id, req.user);
    return successResponse(res, item);
  } catch (error) {
    return errorResponse(res, error.message, 404);
  }
};

const createItem = async (req, res) => {
  try {
    const item = await itemService.createItem(req.body, req.user);
    return successResponse(res, item, "Item created successfully", 201);
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const updateItem = async (req, res) => {
  try {
    const item = await itemService.updateItem(
      req.params.id,
      req.body,
      req.user,
    );
    return successResponse(res, item, "Item updated successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const deleteItem = async (req, res) => {
  try {
    const result = await itemService.deleteItem(req.params.id, req.user); 
    return successResponse(res, result, "Item deleted successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const getItemHistory = async (req, res) => {
  try {
    const history = await itemService.getItemHistory(req.params.id, req.user); 
    return successResponse(res, history);
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const getItemFields = async (req, res) => {
  try {
    const fields = await itemService.getItemFields(req.user); 
    return successResponse(res, fields);
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const createItemField = async (req, res) => {
  try {
    const field = await itemService.createItemField(req.body, req.user); 
    return successResponse(res, field, "Field created successfully", 201);
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const updateItemField = async (req, res) => {
  try {
    const field = await itemService.updateItemField(
      req.params.id,
      req.body,
      req.user,
    ); 
    return successResponse(res, field, "Field updated successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const deleteItemField = async (req, res) => {
  try {
    const result = await itemService.deleteItemField(req.params.id, req.user); 
    return successResponse(res, result, "Field deleted successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const bulkUploadItems = async (req, res) => {
  try {
    if (!req.file) {
      return errorResponse(res, "Please upload an Excel or CSV file");
    }
    const rows = parseSpreadsheet(req.file.buffer);
    if (!rows.length) {
      return errorResponse(res, "No rows found in the uploaded file");
    }
    const result = await itemService.bulkCreateItems(rows, req.user);
    const message = `${result.createdCount} item(s) uploaded${
      result.skippedCount ? `, ${result.skippedCount} skipped` : ""
    }`;
    return successResponse(res, result, message, 201);
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const downloadItemTemplate = async (req, res) => {
  try {
    const workbook = buildTemplateWorkbook(
      itemService.ITEM_BULK_HEADERS,
      itemService.ITEM_BULK_SAMPLE,
      "Items",
    );
    return sendWorkbook(res, workbook, "Items_Bulk_Upload_Template.xlsx");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

module.exports = {
  getItems,
  getItemById,
  createItem,
  updateItem,
  deleteItem,
  getItemHistory,
  getItemFields,
  createItemField,
  updateItemField,
  deleteItemField,
  bulkUploadItems,
  downloadItemTemplate,
};
