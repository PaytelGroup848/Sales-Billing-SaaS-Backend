const mongoose = require('mongoose');
const Client = require('./client.model');
const User = require('../users/user.model');
const Bill = require('../bills/bill.model');
const { ROLES } = require('../../constants/roles');

const createClient = async (clientData, userId) => {
  const duplicates = await findDuplicateFields(clientData);
  if (duplicates.length) {
    throw new Error(duplicateMessage(duplicates));
  }

  const client = new Client({
    ...clientData,
    createdBy: userId,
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

/**
 * Diye gaye phone/email/gstNumber me se kaun kaun already DB me hai.
 * `excludeId` edit ke case me khud ko ignore karne ke liye.
 */
const findDuplicateFields = async (data = {}, excludeId = null) => {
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

/* aggregate() $match mongoose casting nahi karta, isliye ObjectId manually cast karo */
const castForAggregate = (filter) => {
  if (filter.createdBy && mongoose.Types.ObjectId.isValid(filter.createdBy)) {
    return {
      ...filter,
      createdBy: new mongoose.Types.ObjectId(filter.createdBy),
    };
  }
  return filter;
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

  /* Base scope: ye card summary aur table dono ke liye common hai.
     Inline (bill modal) se sirf party name ke base par banayi gayi parties
     bhi yahan dikhni chahiye, isliye koi email/field restriction nahi. */
  const baseFilter = {};

  /* allClients=true par sabhi clients sabko dikhte hain (bill create ke waqt) */
  const includeAllClients = String(allClients) === "true";

  if (!includeAllClients) {
    if (user.role === ROLES.SALES) {
      baseFilter.createdBy = user.id;
    } else if (salesPerson) {
      baseFilter.createdBy = salesPerson;
    }
  }

  const filter = { ...baseFilter };

  /* Party card filter: "To Collect" | "To Pay" */
  if (balanceType) {
    filter.openingBalanceType = balanceType;
  }

  /* Party type filter: "Customer" | "Supplier"
     Purane records me partyType missing ho sakta hai — unhe Customer mana jaye */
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

  const [total, clients, salesPersons, summaryRows] = await Promise.all([
    Client.countDocuments(filter),
    Client.find(filter)
      .populate("createdBy", "name email")
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit),
    User.find({ role: ROLES.SALES }, "name email"),
    Client.aggregate([
      { $match: castForAggregate(baseFilter) },
      {
        $group: {
          _id: "$openingBalanceType",
          count: { $sum: 1 },
          amount: { $sum: "$openingBalance" },
        },
      },
    ]),
  ]);

  /* Cards ke liye totals: search/type filter se independent */
  const summary = {
    all: { count: 0, amount: 0 },
    toCollect: { count: 0, amount: 0 },
    toPay: { count: 0, amount: 0 },
  };

  summaryRows.forEach((row) => {
    const count = row.count || 0;
    const amount = row.amount || 0;

    summary.all.count += count;
    summary.all.amount += amount;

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

const getClientById = async (id) => {
  const client = await Client.findById(id).populate('createdBy', 'name email');
  if (!client) {
    throw new Error('Client not found');
  }
  return client;
};

const updateClient = async (id, updateData, user) => {
  const client = await Client.findById(id);
  if (!client) {
    throw new Error('Client not found');
  }

  if (user.role === ROLES.SALES && client.createdBy.toString() !== user.id) {
    throw new Error('Not authorized to update this client');
  }

  const duplicates = await findDuplicateFields(updateData, id);
  if (duplicates.length) {
    throw new Error(duplicateMessage(duplicates));
  }

  const updatedClient = await Client.findByIdAndUpdate(id, updateData, {
    new: true,
    runValidators: true,
  }).populate('createdBy', 'name email');
  return updatedClient;
};

const deleteClient = async (id) => {
  const client = await Client.findById(id);
  if (!client) {
    throw new Error('Client not found');
  }

  await Client.findByIdAndDelete(id);
  return { message: 'Client deleted successfully' };
};

module.exports = { createClient, getClients, getClientById, updateClient, deleteClient, findDuplicateFields, DUPLICATE_FIELDS };
