const clientService = require("./client.service");
const { successResponse, errorResponse } = require("../../utils/apiResponse");
const clientModel = require("./client.model");
const Bill = require("../bills/bill.model");
const User = require("../users/user.model");
const { ROLES } = require("../../constants/roles");
const {
  parseSpreadsheet,
  buildTemplateWorkbook,
  sendWorkbook,
} = require("../../utils/bulkUpload");

const createClient = async (req, res) => {
  try {
    const client = await clientService.createClient(req.body, req.user);
    return successResponse(res, client, "Client created successfully", 201);
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const getClients = async (req, res) => {
  try {
    const result = await clientService.getClients(req.query, req.user);
    return successResponse(res, result);
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const checkClientDuplicate = async (req, res) => {
  try {
    const { phone, email, gstNumber, excludeId } = req.query;
    const duplicates = await clientService.findDuplicateFields(
      { phone, email, gstNumber },
      excludeId || null,
      req.user,
    );
    return successResponse(res, { duplicates });
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const getClientById = async (req, res) => {
  try {
    const client = await clientService.getClientById(req.params.id, req.user);
    return successResponse(res, client);
  } catch (error) {
    return errorResponse(res, error.message, 404);
  }
};

const updateClient = async (req, res) => {
  try {
    const client = await clientService.updateClient(
      req.params.id,
      req.body,
      req.user,
    );
    return successResponse(res, client, "Client updated successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const deleteClient = async (req, res) => {
  try {
    // 👈 req.user pass kiya
    const result = await clientService.deleteClient(req.params.id, req.user);
    return successResponse(res, result, "Client deleted successfully");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const getClientsWithoutBills = async (req, res) => {
  try {
    const tenantId = req.user.tenantId || req.user.id;
    const isMaster = req.user.role === ROLES.MASTER_ADMIN;

    const clientFilter = { isActive: { $ne: false } };
    if (!isMaster) clientFilter.tenantId = tenantId;

    const allClients = await clientModel
      .find(clientFilter)
      .populate("createdBy", "name email")
      .lean();

    const billFilter = {};
    if (!isMaster) billFilter.tenantId = tenantId;

    const clientsWithBillsData = await Bill.distinct("client", billFilter);

    const clientIdsWithBills = new Set(
      clientsWithBillsData.filter(Boolean).map((id) => id.toString()),
    );

    const clientsWithoutBills = allClients.filter(
      (client) => !clientIdsWithBills.has(client._id.toString()),
    );

    const totalClients = allClients.length;
    const clientsWithBills = totalClients - clientsWithoutBills.length;

    const percentageWithoutBills =
      totalClients > 0
        ? ((clientsWithoutBills.length / totalClients) * 100).toFixed(2)
        : "0.00";

    // Team members count for the tenant (used by the dashboard).
    const teamMembers = await User.countDocuments(
      isMaster ? {} : { tenantId },
    );

    return res.json({
      success: true,
      data: {
        clients: clientsWithoutBills,
        summary: {
          totalClients,
          clientsWithBills,
          clientsWithoutBills: clientsWithoutBills.length,
          percentageWithoutBills,
          teamMembers,
        },
      },
    });
  } catch (error) {
    console.error("Error getting clients without bills:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

const getClientBillStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const tenantId = req.user.tenantId || req.user.id;
    const isMaster = req.user.role === ROLES.MASTER_ADMIN;

    const clientFilter = { _id: id };
    if (!isMaster) clientFilter.tenantId = tenantId;

    const client = await clientModel
      .findOne(clientFilter)
      .populate("createdBy", "name email");

    if (!client) {
      return res.status(404).json({
        success: false,
        message: "Client not found",
      });
    }

    const billFilter = { client: id };
    if (!isMaster) billFilter.tenantId = tenantId;

    const bills = await Bill.find(billFilter).sort({
      createdAt: -1,
    });

    const totalAmount = bills.reduce(
      (sum, bill) => sum + (Number(bill.amount) || 0),
      0,
    );

    return res.json({
      success: true,
      data: {
        client,
        bills,
        hasBills: bills.length > 0,
        totalBills: bills.length,
        totalAmount,
      },
    });
  } catch (error) {
    console.error("Error getting client bill status:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

const bulkUploadClients = async (req, res) => {
  try {
    if (!req.file) {
      return errorResponse(res, "Please upload an Excel or CSV file");
    }
    const rows = parseSpreadsheet(req.file.buffer);
    if (!rows.length) {
      return errorResponse(res, "No rows found in the uploaded file");
    }
    const result = await clientService.bulkCreateClients(rows, req.user);
    const message = `${result.createdCount} party(s) uploaded${
      result.skippedCount ? `, ${result.skippedCount} skipped` : ""
    }`;
    return successResponse(res, result, message, 201);
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

const downloadClientTemplate = async (req, res) => {
  try {
    const workbook = buildTemplateWorkbook(
      clientService.CLIENT_BULK_HEADERS,
      clientService.CLIENT_BULK_SAMPLE,
      "Parties",
    );
    return sendWorkbook(res, workbook, "Parties_Bulk_Upload_Template.xlsx");
  } catch (error) {
    return errorResponse(res, error.message);
  }
};

module.exports = {
  createClient,
  getClients,
  getClientById,
  updateClient,
  deleteClient,
  getClientsWithoutBills,
  getClientBillStatus,
  checkClientDuplicate,
  bulkUploadClients,
  downloadClientTemplate,
};
