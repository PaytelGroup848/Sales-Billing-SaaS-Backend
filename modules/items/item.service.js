const Item = require("./item.model");
const ItemField = require("./itemField.model");
const ItemHistory = require("./itemHistory.model");
const { ROLES } = require("../../constants/roles");

const FIELD_LABELS = {
  itemName: "Item Name",
  quantity: "Quantity",
  rate: "Rate",
  value: "Value",
  hsnCode: "HSN Code",
  units: "Units",
  godown: "Godown",
  taxType: "Tax Type",
  taxRate: "Tax Rate",
  typeOfSupply: "Type Of Supply",
};

const TRACKED_FIELDS = Object.keys(FIELD_LABELS);

const normalizeCustomFields = (list) => {
  if (!Array.isArray(list)) return [];
  return list
    .map((field) => ({
      key: String(field?.key || "").trim(),
      label: String(field?.label || "").trim(),
      value: String(field?.value ?? "").trim(),
    }))
    .filter((field) => field.key && field.label);
};

const toNumber = (value) => {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
};

const computeValue = (quantity, rate) =>
  Number((toNumber(quantity) * toNumber(rate)).toFixed(2));

const buildItemPayload = (data = {}) => {
  const quantity = toNumber(data.quantity);
  const rate = toNumber(data.rate);

  return {
    itemName: (data.itemName || "").trim(),
    quantity,
    rate,
    value: computeValue(quantity, rate),
    hsnCode: (data.hsnCode || "").trim(),
    units: (data.units || "").trim(),
    godown: (data.godown || "").trim(),
    taxType: data.taxType === "VAT" ? "VAT" : "GST",
    taxRate: toNumber(data.taxRate),
    typeOfSupply: data.typeOfSupply || "Goods",
    customFields: normalizeCustomFields(data.customFields),
  };
};

/* Purane value ko naye se compare karne ke liye normalize */
const normalizeForDiff = (field, value) => {
  if (["quantity", "rate", "value", "taxRate"].includes(field)) {
    return toNumber(value);
  }
  if (value === null || value === undefined) return "";
  return String(value).trim();
};

/* Do item payloads me kaunse fields badle — field-level diff */
const buildFieldChanges = (before, after) => {
  const changes = [];

  TRACKED_FIELDS.forEach((field) => {
    const from = normalizeForDiff(field, before[field]);
    const to = normalizeForDiff(field, after[field]);

    if (from !== to) {
      changes.push({
        field,
        label: FIELD_LABELS[field],
        from,
        to,
      });
    }
  });

  /* Global custom fields (e.g. IMEI) ka value-level diff */
  const beforeCustom = normalizeCustomFields(before.customFields).reduce(
    (acc, field) => ({ ...acc, [field.key]: field }),
    {},
  );

  normalizeCustomFields(after.customFields).forEach((field) => {
    const from = beforeCustom[field.key]?.value ?? "";
    if (from !== field.value) {
      changes.push({
        field: `custom:${field.key}`,
        label: field.label,
        from,
        to: field.value,
      });
    }
  });

  return changes;
};

const getItems = async (query, user) => {
  const { page = 1, limit = 10, search } = query;

  const filter = {};

  if (user.role !== ROLES.MASTER_ADMIN) {
    filter.tenantId = user.tenantId || user.id;
  }

  /* Sales sirf apne create kiye items dekhta hai; baaki sab (superadmin, accountant) sab dekhte hain */
  if (user.role === ROLES.SALES) {
    filter.createdBy = user.id;
  }

  if (search) {
    filter.$or = [
      { itemName: { $regex: search, $options: "i" } },
      { hsnCode: { $regex: search, $options: "i" } },
      { godown: { $regex: search, $options: "i" } },
      { units: { $regex: search, $options: "i" } },
    ];
  }

  const [total, items] = await Promise.all([
    Item.countDocuments(filter),
    Item.find(filter)
      .populate("createdBy", "name email role")
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit),
  ]);

  return {
    items,
    total,
    page: parseInt(page),
    totalPages: Math.ceil(total / limit),
  };
};

const getItemById = async (id) => {
  const item = await Item.findById(id).populate("createdBy", "name email role");
  if (!item) {
    throw new Error("Item not found");
  }
  return item;
};

const createItem = async (data, user) => {
  const payload = buildItemPayload(data);

  if (!payload.itemName) {
    throw new Error("Item name is required");
  }

  const item = await Item.create({
    ...payload,
    createdBy: user.id,
    tenantId: user.tenantId || user.id,
  });

  /* Create hone par history entry */
  await ItemHistory.create({
    item: item._id,
    action: "created",
    changes: [],
    performedBy: user.id,
    performedByName: user.name || "",
    performedByRole: user.role || "",
    tenantId: user.tenantId || user.id,
  });

  return item;
};

const updateItem = async (id, data, user) => {
  const item = await Item.findById(id);
  if (!item) {
    throw new Error("Item not found");
  }

  /* Sales sirf apne items edit kar sakta hai */
  if (user.role === ROLES.SALES && item.createdBy.toString() !== user.id) {
    throw new Error("Not authorized to update this item");
  }

  const before = item.toObject();
  const payload = buildItemPayload({ ...before, ...data });

  if (!payload.itemName) {
    throw new Error("Item name is required");
  }

  const changes = buildFieldChanges(before, payload);

  Object.assign(item, payload);
  await item.save();

  /* Sirf tab history entry banao jab kuch actually badla ho */
  if (changes.length) {
    await ItemHistory.create({
      item: item._id,
      action: "updated",
      changes,
      performedBy: user.id,
      performedByName: user.name || "",
      performedByRole: user.role || "",
    });
  }

  return item;
};

const deleteItem = async (id) => {
  const item = await Item.findById(id);
  if (!item) {
    throw new Error("Item not found");
  }

  await Item.findByIdAndDelete(id);
  /* Item ke saath uski poori history bhi hata do */
  await ItemHistory.deleteMany({ item: id });

  return { message: "Item deleted successfully" };
};

/* Puri hierarchy: latest-first timeline */
const getItemHistory = async (itemId) => {
  const history = await ItemHistory.find({ item: itemId }).sort({
    createdAt: -1,
  });
  return history;
};

/* ----------------- Global item custom fields (e.g. IMEI) ----------------- */

const slugifyKey = (value) =>
  String(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

const getItemFields = async (user) => {
  const filter = {};
  if (user.role !== ROLES.MASTER_ADMIN) {
    filter.tenantId = user.tenantId || user.id;
  }
  return ItemField.find(filter).sort({ order: 1, createdAt: 1 });
};

const createItemField = async (data, user) => {
  const label = String(data?.label || "").trim();

  if (!label) {
    throw new Error("Field name is required");
  }

  const key = slugifyKey(data?.key || label);
  if (!key) {
    throw new Error("Invalid field name");
  }

  const exists = await ItemField.findOne({
    key,
    tenantId: user.tenantId || user.id,
  });
  if (exists) {
    throw new Error("Field already exists");
  }

  const count = await ItemField.countDocuments({
    tenantId: user.tenantId || user.id,
  });
  return ItemField.create({
    key,
    label,
    order: count,
    tenantId: user.tenantId || user.id,
  });
};

const updateItemField = async (id, data) => {
  const field = await ItemField.findById(id);
  if (!field) {
    throw new Error("Field not found");
  }

  if (data?.label !== undefined) {
    const label = String(data.label).trim();
    if (!label) {
      throw new Error("Field name is required");
    }
    field.label = label;
  }

  if (data?.order !== undefined) {
    field.order = toNumber(data.order);
  }

  await field.save();
  return field;
};

const deleteItemField = async (id) => {
  const field = await ItemField.findById(id);
  if (!field) {
    throw new Error("Field not found");
  }

  await ItemField.findByIdAndDelete(id);
  /* Us field ki values sabhi items se hata do */
  await Item.updateMany({}, { $pull: { customFields: { key: field.key } } });

  return { message: "Field deleted successfully" };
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
};
