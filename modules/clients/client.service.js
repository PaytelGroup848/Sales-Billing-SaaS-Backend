const mongoose = require("mongoose");
const Client = require("./client.model");
const User = require("../users/user.model");
const Bill = require("../bills/bill.model");
const { ROLES } = require("../../constants/roles");
const { pickValue } = require("../../utils/bulkUpload");

/* Column order used for the downloadable Excel/CSV template + header matching */
const CLIENT_BULK_HEADERS = [
  "Party Name",
  "Company Name",
  "Party Type",
  "Phone",
  "Email",
  "GST Number",
  "Address",
  "Country",
  "State",
  "State Code",
  "Sales Representative Name",
  "Opening Balance",
  "Opening Balance Type",
];

const CLIENT_BULK_SAMPLE = [
  {
    "Party Name": "John Doe",
    "Company Name": "Acme Pvt Ltd",
    "Party Type": "Customer",
    Phone: "9876543210",
    Email: "john@acme.com",
    "GST Number": "07ABCDE1234F1Z5",
    Address: "New Delhi",
    Country: "India",
    State: "Delhi",
    "State Code": "07",
    "Sales Representative Name": "Rahul Sharma",
    "Opening Balance": 0,
    "Opening Balance Type": "To Collect",
  },
];

const toNumber = (value) => {
  const num = Number(String(value ?? "").replace(/,/g, "").trim());
  return Number.isFinite(num) ? num : 0;
};

const normalizeClientRow = (row) => {
  const partyType =
    String(pickValue(row, ["Party Type", "partyType"]) || "")
      .trim()
      .toLowerCase() === "supplier"
      ? "Supplier"
      : "Customer";

  const balanceType =
    String(
      pickValue(row, ["Opening Balance Type", "openingBalanceType", "Balance Type"]) ||
        "",
    )
      .trim()
      .toLowerCase() === "to collect"
      ? "To Collect"
      : "To Pay";

  return {
    representativeName: String(
      pickValue(row, ["Party Name", "representativeName", "Name"]) || "",
    ).trim(),
    companyName: String(
      pickValue(row, ["Company Name", "companyName", "Company"]) || "",
    ).trim(),
    partyType,
    phone: String(pickValue(row, ["Phone", "phone", "Phone Number"]) || "").trim(),
    email: String(pickValue(row, ["Email", "email"]) || "").trim(),
    gstNumber: String(
      pickValue(row, ["GST Number", "gstNumber", "GST"]) || "",
    ).trim(),
    address: String(pickValue(row, ["Address", "address"]) || "").trim(),
    country: String(pickValue(row, ["Country", "country"]) || "").trim(),
    state: String(pickValue(row, ["State", "state"]) || "").trim(),
    stateCode: String(pickValue(row, ["State Code", "stateCode"]) || "").trim(),
    salesRepName: String(
      pickValue(row, [
        "Sales Representative Name",
        "Sales Rep",
        "salesRepName",
      ]) || "",
    ).trim(),
    openingBalance: toNumber(pickValue(row, ["Opening Balance", "openingBalance"])),
    openingBalanceType: balanceType,
  };
};

/* Bulk create parties from parsed spreadsheet rows. Collects per-row errors. */
const bulkCreateClients = async (rows, user) => {
  const created = [];
  const errors = [];

  for (let index = 0; index < rows.length; index += 1) {
    const rowNumber = index + 2; /* header is row 1 */
    try {
      const data = normalizeClientRow(rows[index]);
      if (!data.representativeName) {
        errors.push({ row: rowNumber, message: "Party Name is required" });
        continue;
      }
      const client = await createClient(data, user);
      created.push(client);
    } catch (error) {
      errors.push({ row: rowNumber, message: error.message });
    }
  }

  return {
    total: rows.length,
    createdCount: created.length,
    skippedCount: errors.length,
    errors,
  };
};

const createClient = async (clientData, user) => {
  const duplicates = await findDuplicateFields(clientData, null, user);
  if (duplicates.length) {
    throw new Error(duplicateMessage(duplicates));
  }

  const client = new Client({
    ...clientData,
    createdBy: user.id,
    tenantId: user.tenantId || user.id,
  });
  await client.save();
  return client;
};

const DUPLICATE_FIELDS = {
  phone: "Phone number",
  email: "Email",
  gstNumber: "GST number",
};

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const normalizeValue = (field, value) => {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return "";
  if (field === "email") return trimmed.toLowerCase();
  if (field === "gstNumber") return trimmed.toUpperCase();
  return trimmed;
};

const duplicateMessage = (fields) =>
  `${fields.map((field) => DUPLICATE_FIELDS[field]).join(", ")} already exists`;

const findDuplicateFields = async (
  data = {},
  excludeId = null,
  user = null,
) => {
  const conditions = Object.keys(DUPLICATE_FIELDS)
    .map((field) => ({
      field,
      value: normalizeValue(field, data[field]),
    }))
    .filter(({ value }) => value);

  if (!conditions.length) return [];

  const query = {
    $or: conditions.map(({ field, value }) => ({
      [field]: { $regex: `^${escapeRegex(value)}$`, $options: "i" },
    })),
  };

  if (user && user.role !== ROLES.MASTER_ADMIN) {
    query.tenantId = user.tenantId || user.id;
  }

  if (excludeId) {
    query._id = { $ne: excludeId };
  }

  const matches = await Client.find(query)
    .select("phone email gstNumber")
    .lean();

  return conditions
    .filter(({ field, value }) =>
      matches.some((match) => normalizeValue(field, match[field]) === value),
    )
    .map(({ field }) => field);
};

const castForAggregate = (filter) => {
  const newFilter = { ...filter };
  if (
    newFilter.createdBy &&
    mongoose.Types.ObjectId.isValid(newFilter.createdBy)
  ) {
    newFilter.createdBy = new mongoose.Types.ObjectId(newFilter.createdBy);
  }

  if (
    newFilter.tenantId &&
    mongoose.Types.ObjectId.isValid(newFilter.tenantId)
  ) {
    newFilter.tenantId = new mongoose.Types.ObjectId(newFilter.tenantId);
  }
  return newFilter;
};

const getClients = async (query, user) => {
  const {
    page = 1,
    limit = 10,
    search,
    salesPerson,
    allClients,
    balanceType,
    partyType,
  } = query;

  const baseFilter = {};

  if (user.role !== ROLES.MASTER_ADMIN) {
    baseFilter.tenantId = user.tenantId || user.id;
  }

  const includeAllClients = String(allClients) === "true";

  if (!includeAllClients) {
    if (user.role === ROLES.SALES) {
      baseFilter.createdBy = user.id;
    } else if (salesPerson) {
      baseFilter.createdBy = salesPerson;
    }
  }

  const filter = { ...baseFilter };

  // 👇 Table Filter: Sirf tab >0 lagao jab balanceType ho
  if (balanceType) {
    filter.openingBalanceType = balanceType;
    filter.openingBalance = { $gt: 0 };
  }

  if (partyType === "Customer") {
    filter.partyType = { $in: ["Customer", null, ""] };
  } else if (partyType === "Supplier") {
    filter.partyType = "Supplier";
  }

  if (search) {
    filter.$or = [
      { companyName: { $regex: search, $options: "i" } },
      { phone: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
      { representativeName: { $regex: search, $options: "i" } },
    ];
  }

  const aggBaseFilter = castForAggregate(baseFilter);

  // 👇 Yahan Hum Dono Aggregations Alag Kar Rahe Hain
  const [total, clients, salesPersons, allSummaryData, balanceSummaryData] =
    await Promise.all([
      Client.countDocuments(filter),
      Client.find(filter)
        .populate("createdBy", "name email")
        .sort({ createdAt: -1 })
        .limit(limit * 1)
        .skip((page - 1) * limit),
      User.find({ role: ROLES.SALES }, "name email"),

      // 1. ALL CARD: Saare clients (no condition)
      Client.aggregate([
        { $match: aggBaseFilter },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            amount: { $sum: "$openingBalance" },
          },
        },
      ]),

      // 2. TO PAY / TO COLLECT CARDS: Sirf >0 balance wale
      Client.aggregate([
        { $match: { ...aggBaseFilter, openingBalance: { $gt: 0 } } },
        {
          $group: {
            _id: "$openingBalanceType",
            count: { $sum: 1 },
            amount: { $sum: "$openingBalance" },
          },
        },
      ]),
    ]);

  // Summary Build Karo
  const summary = {
    all: { count: 0, amount: 0 },
    toCollect: { count: 0, amount: 0 },
    toPay: { count: 0, amount: 0 },
  };

  // All card me saare clients daalo
  if (allSummaryData.length > 0) {
    summary.all = {
      count: allSummaryData[0].count || 0,
      amount: allSummaryData[0].amount || 0,
    };
  }

  // To Pay / To Collect cards
  balanceSummaryData.forEach((row) => {
    const count = row.count || 0;
    const amount = row.amount || 0;
    if (row._id === "To Collect") {
      summary.toCollect = { count, amount };
    } else if (row._id === "To Pay") {
      summary.toPay = { count, amount };
    }
  });

  const clientIds = clients.map((c) => c._id);

  const billCounts = await Bill.aggregate([
    { $match: { client: { $in: clientIds } } },
    { $group: { _id: "$client", count: { $sum: 1 } } },
  ]);

  const billCountMap = {};

  billCounts.forEach((bc) => {
    billCountMap[bc._id.toString()] = bc.count;
  });

  const clientsWithBillCount = clients.map((client) => ({
    ...client.toObject(),
    billCount: billCountMap[client._id.toString()] || 0,
    salesRepName: client.createdBy?.name || client.salesRepName || "N/A",
  }));

  return {
    clients: clientsWithBillCount,
    total,
    page: parseInt(page),
    totalPages: Math.ceil(total / limit),
    salesPersons,
    summary,
  };
};

const getClientById = async (id, user) => {
  const query = { _id: id };

  if (user && user.role !== ROLES.MASTER_ADMIN) {
    query.tenantId = user.tenantId || user.id;
  }

  const client = await Client.findOne(query).populate(
    "createdBy",
    "name email",
  );
  if (!client) {
    throw new Error("Client not found or unauthorized");
  }
  return client;
};

const updateClient = async (id, updateData, user) => {
  const query = { _id: id };
  if (user.role !== ROLES.MASTER_ADMIN) {
    query.tenantId = user.tenantId || user.id;
  }

  const client = await Client.findOne(query);
  if (!client) {
    throw new Error("Client not found or unauthorized");
  }

  if (user.role === ROLES.SALES && client.createdBy.toString() !== user.id) {
    throw new Error("Not authorized to update this client");
  }

  const duplicates = await findDuplicateFields(updateData, id, user);
  if (duplicates.length) {
    throw new Error(duplicateMessage(duplicates));
  }

  const updatedClient = await Client.findByIdAndUpdate(id, updateData, {
    new: true,
    runValidators: true,
  }).populate("createdBy", "name email");
  return updatedClient;
};

const deleteClient = async (id, user) => {
  const query = { _id: id };
  if (user && user.role !== ROLES.MASTER_ADMIN) {
    query.tenantId = user.tenantId || user.id;
  }

  const client = await Client.findOne(query);
  if (!client) {
    throw new Error("Client not found or unauthorized");
  }

  await Client.findByIdAndDelete(id);
  return { message: "Client deleted successfully" };
};

module.exports = {
  createClient,
  getClients,
  getClientById,
  updateClient,
  deleteClient,
  findDuplicateFields,
  DUPLICATE_FIELDS,
  bulkCreateClients,
  CLIENT_BULK_HEADERS,
  CLIENT_BULK_SAMPLE,
};
