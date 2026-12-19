const mongoose = require("mongoose");
const Bill = require("./bill.model");
const Client = require("../clients/client.model");
const User = require("../users/user.model");
const Item = require("../items/item.model");
const ItemHistory = require("../items/itemHistory.model");
const { ROLES } = require("../../constants/roles");
const { generatePdf } = require("../../utils/pdfGenerator");
const { sendBillEmail } = require("../../utils/email");
const companyService = require("../company/company.service");
const crypto = require("crypto");

const GST_TYPES = ["igst", "cgst_sgst", "vat", "none"];

// Allowed invoice templates. Must stay in sync with the bill schema enum and
// the frontend constants. Old bills without a template fall back to "tally".
const BILL_TEMPLATES = ["tally", "modern", "classic", "minimal"];
const DEFAULT_BILL_TEMPLATE = "tally";

// Returns a valid template name, otherwise the default ("tally").
const sanitizeTemplate = (value) =>
  BILL_TEMPLATES.includes(value) ? value : DEFAULT_BILL_TEMPLATE;

const toNumber = (value) => {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
};

// Normalize the incoming bill line items, recompute each line amount and drop
// empty rows.
const normalizeItems = (items) =>
  (Array.isArray(items) ? items : [])
    .map((line) => {
      const quantity = toNumber(line?.quantity);
      const rate = toNumber(line?.rate);

      return {
        item: line?.item || line?.itemId || undefined,
        itemName: String(line?.itemName || "").trim(),
        hsnCode: String(line?.hsnCode || "").trim(),
        units: String(line?.units || "").trim(),
        quantity,
        rate,
        amount: Number((quantity * rate).toFixed(2)),
        taxRate: toNumber(line?.taxRate),
        typeOfSupply: line?.typeOfSupply || "Goods",
        customFields: (Array.isArray(line?.customFields)
          ? line.customFields
          : []
        )
          .map((field) => ({
            key: String(field?.key || "").trim(),
            label: String(field?.label || "").trim(),
            value: String(field?.value ?? "").trim(),
          }))
          .filter((field) => field.key && field.label),
      };
    })
    .filter((line) => line.itemName);

// Generate the invoice PDF. Prefer the frozen snapshot captured when the bill
// was created; fall back to the current default company + bank for legacy bills.
const buildInvoicePdf = async (bill) => {
  let company = bill.companySnapshot?.name ? bill.companySnapshot : null;
  let bank = bill.bankSnapshot?.bankName ? bill.bankSnapshot : null;

  if (!company) {
    company = await companyService.getDefaultCompany();
  }
  if (!bank) {
    bank = await companyService.getDefaultBank(company?._id);
  }

  return generatePdf(bill, bill.client, company || {}, bank || {}, {
    template: bill.template || "tally",
  });
};

const INVOICE_PREFIX = "PFTPL";
const INVOICE_START_NUMBER = 450;
const PROFORMA_PREFIX = "CLOUDE";
const PROFORMA_START_NUMBER = 281;

const getFinancialYear = (date = new Date()) => {
  const year = date.getFullYear();
  const month = date.getMonth(); // 0 = January
  const startYear = month >= 3 ? year : year - 1;
  return `${String(startYear).slice(-2)}-${String(startYear + 1).slice(-2)}`;
};

const parseNumberFormat = (value) => {
  const raw = String(value ?? "").trim();
  const match = raw.match(/^(.*?)(\d+)$/);
  if (!match) return null;
  const [, prefix, digits] = match;
  return { prefix, pad: digits.length, start: parseInt(digits, 10) };
};

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Next counter for a prefix, skipping numbers already used by existing bills
// that share the same prefix (so numbers never repeat). Scans the given fields
// so a series kept in more than one column stays unique.
const resolveNextCounter = async (prefix, start, fields = ["billNumber"]) => {
  const regex = `^${escapeRegExp(prefix)}`;
  const bills = await Bill.find({
    $or: fields.map((field) => ({ [field]: { $regex: regex } })),
  }).select(fields.join(" "));

  let maxExisting = 0;
  for (const b of bills) {
    for (const field of fields) {
      const value = b[field];
      if (typeof value !== "string" || !value.startsWith(prefix)) continue;
      const num = parseInt(value.slice(prefix.length), 10);
      if (!Number.isNaN(num) && num > maxExisting) {
        maxExisting = num;
      }
    }
  }
  return Math.max(start, maxExisting + 1);
};

// Build the next invoice number from a company-configured format, falling back
// to the default { prefix, pad, start } pattern when the format is unusable.
const buildInvoiceNumber = async (format, fallback, fields) => {
  const parsed = parseNumberFormat(format) || fallback;
  const next = await resolveNextCounter(parsed.prefix, parsed.start, fields);
  return `${parsed.prefix}${String(next).padStart(parsed.pad, "0")}`;
};

// Tax Invoice series. Default format: PFTPL/26-27/0450
const generateTaxInvoiceNumber = (startFormat) =>
  buildInvoiceNumber(
    startFormat,
    {
      prefix: `${INVOICE_PREFIX}/${getFinancialYear()}/`,
      pad: 4,
      start: INVOICE_START_NUMBER,
    },
    ["billNumber"],
  );

// Proforma Invoice series (draft bills). Default format: CLOUDE-26-0281
const generateProformaNumber = (startFormat) =>
  buildInvoiceNumber(
    startFormat,
    {
      prefix: `${PROFORMA_PREFIX}-${getFinancialYear().split("-")[0]}-`,
      pad: 4,
      start: PROFORMA_START_NUMBER,
    },
    ["billNumber", "proformaNumber"],
  );

const isProformaBillNumber = (billNumber) =>
  typeof billNumber === "string" &&
  billNumber.toUpperCase().startsWith(`${PROFORMA_PREFIX}-`);

const syncMasterItems = async (
  items,
  user,
  reason = "Bill created",
  referenceId = null,
) => {
  await Promise.all(
    items
      .filter((line) => line.item && line.typeOfSupply !== "Services")
      .map(async (line) => {
        const master = await Item.findById(line.item);
        if (!master) return;

        const billedQty = toNumber(line.quantity);
        const newQty = Math.max(0, toNumber(master.quantity) - billedQty);
        const newValue = Number((newQty * toNumber(master.rate)).toFixed(2));

        const changes = [];

        if (toNumber(master.quantity) !== newQty) {
          changes.push({
            field: "quantity",
            label: "Quantity",
            from: master.quantity,
            to: newQty,
          });
        }
        if (toNumber(master.value) !== newValue) {
          changes.push({
            field: "value",
            label: "Value",
            from: master.value,
            to: newValue,
          });
        }

        if (!changes.length) return;

        master.quantity = newQty;
        master.value = newValue;
        await master.save();

        await ItemHistory.create({
          item: master._id,
          tenantId: user.tenantId || user.id,
          action: "updated",
          changes,
          reason,
          referenceId,
          performedBy: user.id,
          performedByName: user.name || "",
          performedByRole: user.role || "",
        });
      }),
  );
};
const createBill = async (billData, user) => {
  const userId = user.id;


  const wantsProforma = billData.isProforma === true;

  const isAutoApproved =
    !wantsProforma &&
    (user.role === ROLES.SUPERADMIN || user.approvalRequired === false);

  const client = await Client.findById(billData.clientId);
  if (!client) {
    throw new Error("Client not found");
  }

  const items = normalizeItems(billData.items);
  const gstType = GST_TYPES.includes(billData.gstType)
    ? billData.gstType
    : "igst";
  const amount =
    items.length > 0
      ? Number(items.reduce((sum, line) => sum + line.amount, 0).toFixed(2))
      : toNumber(billData.amount);

  const company = billData.companyId
    ? await companyService.getCompanyById(billData.companyId)
    : await companyService.getDefaultCompany();
  const bank = billData.bankId
    ? await companyService.getBankById(billData.bankId)
    : await companyService.getDefaultBank(company?._id);

  const billNumber = isAutoApproved
    ? await generateTaxInvoiceNumber(company?.invoiceStartNumber)
    : await generateProformaNumber(company?.proformaStartNumber);
  const proformaNumber = isAutoApproved
    ? await generateProformaNumber(company?.proformaStartNumber)
    : "";

  const companySnapshot = company
    ? {
        companyId: company._id,
        name: company.name,
        logo: company.logo,
        signature: company.signature,
        address: company.address,
        gstin: company.gstin,
        cin: company.cin,
        pan: company.pan,
        mobile: company.mobile,
        email: company.email,
        website: company.website,
        state: company.state,
        stateCode: company.stateCode,
        msmeNumber: company.msmeNumber,
        termsAndConditions: company.termsAndConditions,
      }
    : null;

  const bankSnapshot = bank
    ? {
        bankId: bank._id,
        bankName: bank.bankName,
        under: bank.under,
        accountHolderName: bank.accountHolderName,
        accountNumber: bank.accountNumber,
        ifscCode: bank.ifscCode,
        swiftCode: bank.swiftCode,
        branchName: bank.branchName,
      }
    : null;

  const bill = new Bill({
    tenantId: user.tenantId || user.id,
    billNumber,
    proformaNumber,
    client: billData.clientId,
    createdBy: userId,
    items,
    gstType,
    billingDate: billData.billingDate
      ? new Date(billData.billingDate)
      : new Date(),
    renewalDate: billData.renewalDate
      ? new Date(billData.renewalDate)
      : undefined,
    amount,
    remark: billData.remark || "",
    status: isAutoApproved ? "approved" : "draft",
    isProforma: wantsProforma,
    parentBill: billData.parentBillId || undefined,
    approvedBy: isAutoApproved ? userId : undefined,
    approvedAt: isAutoApproved ? new Date() : undefined,
    companySnapshot,
    bankSnapshot,
    template: sanitizeTemplate(billData.template),
    consignee: billData.consignee || {},
    dispatchDetails: billData.dispatchDetails || {},
    orderDetails: billData.orderDetails || {},
  });

  await bill.save();

  await syncMasterItems(
    items,
    user,
    `Invoice ${bill.billNumber} created`,
    bill._id,
  );

  if (billData.parentBillId) {
    await Bill.findByIdAndUpdate(
      billData.parentBillId,
      {
        $set: {
          renewed: true,
          renewedAt: new Date(),
        },
      },
      { new: true },
    );
  }

  const populated = await bill.populate(
    "client createdBy approvedBy correctionBy",
  );
  // Always expose a usable template on the response object.
  if (!populated.template) populated.template = DEFAULT_BILL_TEMPLATE;
  return populated;
};

const computeBillTotals = (bill) => {
  const items = Array.isArray(bill.items) ? bill.items : [];
  const baseAmount =
    items.length > 0
      ? items.reduce((s, l) => s + Number(l.amount || 0), 0)
      : Number(bill.amount || 0);

  const gstType = bill.gstType || "igst";
  const sellerStateCode = String(bill.companySnapshot?.stateCode || "").trim();
  const clientStateCode = String(bill.client?.stateCode || "").trim();
  const clientCountry = String(bill.client?.country || "").trim();

  let effectiveType = gstType;
  if (!["igst", "cgst_sgst", "vat", "none"].includes(gstType)) {
    if (!clientCountry) effectiveType = "igst";
    else if (!clientStateCode) effectiveType = "none";
    else if (clientStateCode === sellerStateCode) effectiveType = "cgst_sgst";
    else effectiveType = "igst";
  }

  const groupMap = {};
  items.forEach((line) => {
    const r =
      line.taxRate !== undefined && line.taxRate !== null
        ? Number(line.taxRate)
        : 18;
    groupMap[r] = (groupMap[r] || 0) + Number(line.amount || 0);
  });

  if (!items.length) {
    groupMap[18] = baseAmount;
  }

  const groups = Object.keys(groupMap)
    .map(Number)
    .sort((a, b) => a - b)
    .map((rate) => {
      const taxable = groupMap[rate];
      const tax = effectiveType === "none" ? 0 : (taxable * rate) / 100;
      return {
        rate,
        taxable: Number(taxable.toFixed(2)),
        tax: Number(tax.toFixed(2)),
      };
    });

  const gstAmount = Number(groups.reduce((s, g) => s + g.tax, 0).toFixed(2));
  const cgstAmount =
    effectiveType === "cgst_sgst" ? Number((gstAmount / 2).toFixed(2)) : 0;
  const sgstAmount =
    effectiveType === "cgst_sgst"
      ? Number((gstAmount - cgstAmount).toFixed(2))
      : 0;
  const igstAmount = effectiveType === "igst" ? gstAmount : 0;
  const vatAmount = effectiveType === "vat" ? gstAmount : 0;

  const totalAmount = Number((baseAmount + gstAmount).toFixed(2));
  const roundedTotal = Math.round(totalAmount);

  return {
    taxType: effectiveType,
    taxableAmount: Number(baseAmount.toFixed(2)),
    gstAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    vatAmount,
    totalAmount,
    roundedTotal,
    roundOff: Number((roundedTotal - totalAmount).toFixed(2)),
    groups,
  };
};

const getBills = async (query, user) => {
  const {
    page = 1,
    limit = 10,
    search,
    status,
    service,
    startDate,
    endDate,
    renewalStartDate,
    renewalEndDate,
    renewalFilter,
    billingDateFilter,
    billingStartDate,
    billingEndDate,
    salesPerson,
    client,
    excludeStatus,
    isProforma,
    isPaid,
  } = query;
  const filter = {};

  if (user.role !== ROLES.MASTER_ADMIN) {
    filter.tenantId = user.tenantId || user.id;
  }

  if (client) {
    filter.client = client;
  }

  if (user.role === ROLES.SALES) {
    filter.createdBy = user.id;
  } else if (salesPerson) {
    filter.createdBy = salesPerson;
  } else if (user.role === ROLES.ACCOUNTANT) {
    filter.status = { $in: ["pending_approval", "approved", "correction"] };
  }

  if (search) {
    const clientIds = await Client.find({
      tenantId: filter.tenantId,
      $or: [
        { companyName: { $regex: search, $options: "i" } },
        { representativeName: { $regex: search, $options: "i" } },
      ],
    }).distinct("_id");

    const itemIds = await Item.find({
      tenantId: filter.tenantId,
      $or: [
        { itemName: { $regex: search, $options: "i" } },
        { hsnCode: { $regex: search, $options: "i" } },
        { units: { $regex: search, $options: "i" } },
        { godown: { $regex: search, $options: "i" } },
        { "customFields.value": { $regex: search, $options: "i" } },
      ],
    }).distinct("_id");

    filter.$or = [
      { billNumber: { $regex: search, $options: "i" } },
      { client: { $in: clientIds } },
      { "specifications.value": { $regex: search, $options: "i" } },

      { "items.item": { $in: itemIds } },
      { "items.itemName": { $regex: search, $options: "i" } },
      { "items.hsnCode": { $regex: search, $options: "i" } },
      { "items.customFields.value": { $regex: search, $options: "i" } },
    ];
  }

  if (status) {
    filter.status = status;
  } else if (excludeStatus) {
    filter.status = { $ne: excludeStatus };
  }


  if (isProforma === "true" || isProforma === true) {
    const proformaOr = [{ isProforma: true }, { status: "draft" }];
    if (filter.$or) {
      filter.$and = [
        ...(filter.$and || []),
        { $or: filter.$or },
        { $or: proformaOr },
      ];
      delete filter.$or;
    } else {
      filter.$or = proformaOr;
    }
  }

  if (isPaid === "true" || isPaid === true) {
    filter.isPaid = true;
  }

  if (service) {
    filter.service = service;
  }

  if (startDate || endDate) {
    filter.billingDate = {};
    if (startDate) filter.billingDate.$gte = new Date(startDate);
    if (endDate) filter.billingDate.$lte = new Date(endDate);
  }

  if (billingStartDate || billingEndDate) {
    filter.billingDate = filter.billingDate || {};
    if (billingStartDate) filter.billingDate.$gte = new Date(billingStartDate);
    if (billingEndDate) filter.billingDate.$lte = new Date(billingEndDate);
  } else if (billingDateFilter) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    if (billingDateFilter === "today") {
      filter.billingDate = { $gte: today, $lt: tomorrow };
    } else if (billingDateFilter === "this_week") {
      const weekStart = new Date(today);
      weekStart.setDate(weekStart.getDate() - weekStart.getDay());
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekEnd.getDate() + 7);
      filter.billingDate = { $gte: weekStart, $lt: weekEnd };
    } else if (billingDateFilter === "this_month") {
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      filter.billingDate = { $gte: monthStart, $lt: monthEnd };
    }
  }

  if (renewalStartDate || renewalEndDate) {
    filter.renewalDate = {};
    if (renewalStartDate) filter.renewalDate.$gte = new Date(renewalStartDate);
    if (renewalEndDate) filter.renewalDate.$lte = new Date(renewalEndDate);
  } else if (renewalFilter) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    if (renewalFilter === "today") {
      filter.renewalDate = { $gte: today, $lt: tomorrow };
    } else if (renewalFilter === "this_week") {
      const weekStart = new Date(today);
      weekStart.setDate(weekStart.getDate() - weekStart.getDay());
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekEnd.getDate() + 7);
      filter.renewalDate = { $gte: weekStart, $lt: weekEnd };
    } else if (renewalFilter === "this_month") {
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      filter.renewalDate = { $gte: monthStart, $lt: monthEnd };
    }
  }

  const total = await Bill.countDocuments(filter);
  const bills = await Bill.find(filter)
    .populate("client")
    .populate("createdBy", "name email")
    .populate("approvedBy", "name email")
    .populate("correctionBy", "name email")
    .sort({ createdAt: -1 })
    .limit(limit * 1)
    .skip((page - 1) * limit);

  const salesPersons = await User.find({ role: ROLES.SALES }, "name email");

  const allClientBillCounts = await Bill.aggregate([
    { $group: { _id: "$client", count: { $sum: 1 } } },
    { $match: { count: { $gte: 2 } } },
  ]);
  const clientsWithMultipleBills = allClientBillCounts.map((c) =>
    c._id.toString(),
  );

  const billsWithTotals = bills.map((b) => {
    const plain = b.toObject();
    plain.totals = computeBillTotals(plain);
    // Old bills may not have a template persisted.
    plain.template = plain.template || DEFAULT_BILL_TEMPLATE;
    return plain;
  });

  return {
    bills: billsWithTotals,
    total,
    page: parseInt(page),
    totalPages: Math.ceil(total / limit),
    salesPersons,
    clientsWithMultipleBills,
  };
};

const getBillStats = async (user) => {
  const roleFilter = {};

  if (user.role !== ROLES.MASTER_ADMIN) {
    roleFilter.tenantId = user.tenantId || user.id;
  }

  if (user.role === ROLES.SALES) {
    roleFilter.createdBy = user.id;
  } else if (user.role === ROLES.ACCOUNTANT) {
    roleFilter.status = { $in: ["pending_approval", "approved", "correction"] };
  }

  const [total, draft, pending_approval, approved, correction] =
    await Promise.all([
      Bill.countDocuments(roleFilter),
      Bill.countDocuments({ ...roleFilter, status: "draft" }),
      Bill.countDocuments({ ...roleFilter, status: "pending_approval" }),
      Bill.countDocuments({ ...roleFilter, status: "approved" }),
      Bill.countDocuments({ ...roleFilter, status: "correction" }),
    ]);

  // Aggregation ($match) does NOT auto-cast strings to ObjectId like
  // countDocuments/find do, so tenantId/createdBy must be cast manually here or
  // every revenue aggregate silently returns 0.
  const aggregateRoleFilter = {};
  if (user.role !== ROLES.MASTER_ADMIN) {
    aggregateRoleFilter.tenantId = new mongoose.Types.ObjectId(
      user.tenantId || user.id,
    );
  }
  if (user.role === ROLES.SALES) {
    aggregateRoleFilter.createdBy = new mongoose.Types.ObjectId(user.id);
  } else if (user.role === ROLES.ACCOUNTANT) {
    aggregateRoleFilter.status = {
      $in: ["pending_approval", "approved", "correction"],
    };
  }

  // Revenue stats (approved bills only) so the dashboard can fetch everything
  // from a single /bills/stats call.
  const revenueFilter = { ...aggregateRoleFilter, status: "approved" };

  const now = new Date();
  const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const thisMonthEnd = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    0,
    23,
    59,
    59,
  );
  const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonthEnd = new Date(
    now.getFullYear(),
    now.getMonth(),
    0,
    23,
    59,
    59,
  );

  const [overallRes, thisMonthRes, prevMonthRes, thisMonthCount, prevMonthCount] =
    await Promise.all([
      Bill.aggregate([
        { $match: revenueFilter },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
      Bill.aggregate([
        {
          $match: {
            ...revenueFilter,
            billingDate: { $gte: thisMonthStart, $lte: thisMonthEnd },
          },
        },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
      Bill.aggregate([
        {
          $match: {
            ...revenueFilter,
            billingDate: { $gte: prevMonthStart, $lte: prevMonthEnd },
          },
        },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
      Bill.countDocuments({
        ...revenueFilter,
        billingDate: { $gte: thisMonthStart, $lte: thisMonthEnd },
      }),
      Bill.countDocuments({
        ...revenueFilter,
        billingDate: { $gte: prevMonthStart, $lte: prevMonthEnd },
      }),
    ]);

  const overallTotal = overallRes.length > 0 ? overallRes[0].total : 0;
  const thisMonthTotal = thisMonthRes.length > 0 ? thisMonthRes[0].total : 0;
  const prevMonthTotal = prevMonthRes.length > 0 ? prevMonthRes[0].total : 0;

  let growthPercentage = 0;
  if (prevMonthTotal > 0) {
    growthPercentage =
      ((thisMonthTotal - prevMonthTotal) / prevMonthTotal) * 100;
  }

  const revenue = {
    overall: {
      total: overallTotal,
      formatted: `₹${overallTotal.toLocaleString("en-IN")}`,
    },
    thisMonth: {
      total: thisMonthTotal,
      formatted: `₹${thisMonthTotal.toLocaleString("en-IN")}`,
      count: thisMonthCount,
      month: now.toLocaleString("default", { month: "long" }),
    },
    previousMonth: {
      total: prevMonthTotal,
      formatted: `₹${prevMonthTotal.toLocaleString("en-IN")}`,
      count: prevMonthCount,
      month: new Date(now.getFullYear(), now.getMonth() - 1).toLocaleString(
        "default",
        { month: "long" },
      ),
    },
    growth: {
      percentage: growthPercentage.toFixed(2),
      isPositive: growthPercentage >= 0,
      label: growthPercentage >= 0 ? "↑ Growth" : "↓ Decline",
    },
  };

  return { total, draft, pending_approval, approved, correction, revenue };
};

const getBillById = async (id, user) => {
  const bill = await Bill.findById(id)
    .populate("client")
    .populate("createdBy", "name email")
    .populate("approvedBy", "name email")
    .populate("correctionBy", "name email");

  if (!bill) throw new Error("Bill not found");

  if (
    user.role !== ROLES.MASTER_ADMIN &&
    bill.tenantId.toString() !== (user.tenantId || user.id).toString()
  ) {
    throw new Error("Not authorized to view this bill");
  }

  const plain = bill.toObject();
  plain.totals = computeBillTotals(plain);
  // Old bills may not have a template persisted.
  plain.template = plain.template || DEFAULT_BILL_TEMPLATE;
  return plain;
};

const restoreMasterItems = async (
  items,
  user,
  reason = "Bill deleted",
  referenceId = null,
) => {
  await Promise.all(
    items
      .filter((line) => line.item && line.typeOfSupply !== "Services")
      .map(async (line) => {
        const master = await Item.findById(line.item);
        if (!master) return;

        const qtyToRestore = toNumber(line.quantity);
        const newQty = toNumber(master.quantity) + qtyToRestore;
        const newValue = Number((newQty * toNumber(master.rate)).toFixed(2));

        const changes = [
          {
            field: "quantity",
            label: "Quantity",
            from: master.quantity,
            to: newQty,
          },
          { field: "value", label: "Value", from: master.value, to: newValue },
        ];

        master.quantity = newQty;
        master.value = newValue;
        await master.save();

        await ItemHistory.create({
          item: master._id,
          tenantId: user.tenantId || user.id,
          action: "updated",
          changes,
          reason,
          referenceId,
          performedBy: user.id,
          performedByName: user.name || "",
          performedByRole: user.role || "",
        });
      }),
  );
};
const updateBill = async (id, updateData, user) => {
  const bill = await Bill.findById(id);
  if (!bill) {
    throw new Error("Bill not found");
  }

  if (user.role === ROLES.SALES) {
    if (bill.createdBy.toString() !== user.id) {
      throw new Error("Not authorized to update this bill");
    }
    if (!["draft", "correction"].includes(bill.status)) {
      throw new Error("Can only update bills in draft or correction status");
    }
  }

  const oldItems = bill.items ? JSON.parse(JSON.stringify(bill.items)) : [];

  // Validate the template if the caller is trying to change it (BUG 3).
  const data = { ...updateData };
  if (data.template !== undefined) {
    if (!BILL_TEMPLATES.includes(data.template)) {
      throw new Error(
        `Invalid invoice template "${data.template}". Allowed values: ${BILL_TEMPLATES.join(", ")}.`,
      );
    }
  }

  const updatedBill = await Bill.findByIdAndUpdate(id, data, {
    new: true,
  });

  if (!updatedBill) {
    throw new Error("Failed to update bill");
  }

  if (Array.isArray(data.items)) {
    if (oldItems.length > 0) {
      await restoreMasterItems(
        oldItems,
        user,
        `Invoice ${bill.billNumber} edited (restored old)`,
        bill._id,
      );
    }
    if (updatedBill.items.length > 0) {
      await syncMasterItems(
        updatedBill.items,
        user,
        `Invoice ${bill.billNumber} edited (deducted new)`,
        bill._id,
      );
    }
  }

  const populated = await updatedBill.populate(
    "client createdBy approvedBy correctionBy",
  );
  // Ensure old bills (missing template) always expose a usable value.
  if (!populated.template) populated.template = DEFAULT_BILL_TEMPLATE;
  return populated;
};

const deleteBill = async (id, user) => {
  const bill = await Bill.findById(id);
  if (!bill) {
    throw new Error("Bill not found");
  }

  if (user.role === ROLES.SALES) {
    if (bill.createdBy.toString() !== user.id) {
      throw new Error("Not authorized to delete this bill");
    }
    if (bill.status !== "draft") {
      throw new Error("Can only delete draft bills");
    }
  }

  if (bill.items && bill.items.length > 0) {
    await restoreMasterItems(
      bill.items,
      user,
      `Invoice ${bill.billNumber} deleted`,
      bill._id,
    );
  }

  await Bill.findByIdAndDelete(id);

  return { message: "Bill deleted successfully" };
};

const updateRemark = async (id, data, user) => {
  const bill = await Bill.findById(id);
  if (!bill) {
    throw new Error("Bill not found");
  }

  const canEditSalesRemark = [ROLES.SALES, ROLES.SUPERADMIN].includes(
    user.role,
  );
  const canEditAccountantRemark = [ROLES.ACCOUNTANT, ROLES.SUPERADMIN].includes(
    user.role,
  );

  if (data.remark !== undefined && canEditSalesRemark) {
    bill.remark = String(data.remark).trim();
  }

  if (data.accountantRemark !== undefined && canEditAccountantRemark) {
    bill.accountantRemark = String(data.accountantRemark).trim();
  }

  await bill.save();
  return bill.populate("client createdBy approvedBy correctionBy");
};

const submitBill = async (id, userId) => {
  const bill = await Bill.findById(id);
  if (!bill) {
    throw new Error("Bill not found");
  }

  if (bill.createdBy.toString() !== userId) {
    throw new Error("Not authorized to submit this bill");
  }

  if (!["draft", "correction"].includes(bill.status)) {
    throw new Error("Only draft or correction bills can be submitted");
  }

  // Draft (Proforma) se pending approval me jaate hi Tax Invoice series assign karo
  if (isProformaBillNumber(bill.billNumber)) {
    const company = await companyService.getDefaultCompany();
    bill.billNumber = await generateTaxInvoiceNumber(
      company?.invoiceStartNumber,
    );
  }

  bill.status = "pending_approval";
  await bill.save();
  return bill.populate("client createdBy approvedBy correctionBy");
};

const approveBill = async (id, userId, billNumber, remark) => {
  const bill = await Bill.findById(id);

  if (!bill) {
    throw new Error("Bill not found");
  }

  if (bill.status !== "pending_approval") {
    throw new Error("Only pending approval bills can be approved");
  }

  if (remark !== undefined && remark !== null) {
    bill.accountantRemark = String(remark).trim();
  }

  const requestedNumber =
    typeof billNumber === "string" ? billNumber.trim() : "";

  const isCustomNumber =
    requestedNumber !== "" &&
    requestedNumber !== bill.billNumber &&
    !isProformaBillNumber(requestedNumber);

  if (isCustomNumber) {
    const exists = await Bill.findOne({
      billNumber: requestedNumber,
      _id: { $ne: id },
    });

    if (exists) {
      throw new Error("Invoice number already exists");
    }

    bill.billNumber = requestedNumber;
  } else if (isProformaBillNumber(bill.billNumber) || !bill.billNumber) {
    const company = await companyService.getDefaultCompany();
    bill.billNumber = await generateTaxInvoiceNumber(
      company?.invoiceStartNumber,
    );
  }

  bill.status = "approved";
  bill.approvedBy = userId;
  bill.approvedAt = new Date();

  await bill.save();

  return bill.populate("client createdBy approvedBy correctionBy");
};


const markAsPaid = async (id, userId) => {
  const bill = await Bill.findById(id);

  if (!bill) {
    throw new Error("Bill not found");
  }

  if (bill.isPaid) {
    throw new Error("This invoice is already marked as paid");
  }

  if (bill.status !== "draft") {
    throw new Error("Only proforma (draft) invoices can be marked as paid");
  }


  if (isProformaBillNumber(bill.billNumber) || !bill.billNumber) {
    const company = await companyService.getDefaultCompany();
    bill.billNumber = await generateTaxInvoiceNumber(
      company?.invoiceStartNumber,
    );
  }

  bill.isProforma = true;
  bill.isPaid = true;
  bill.paidAt = new Date();
  bill.status = "approved";
  bill.approvedBy = userId;
  bill.approvedAt = new Date();

  await bill.save();
  return bill.populate("client createdBy approvedBy correctionBy");
};

const sendForCorrection = async (id, userId, reason) => {
  const bill = await Bill.findById(id);
  if (!bill) {
    throw new Error("Bill not found");
  }

  if (bill.status !== "pending_approval") {
    throw new Error("Only pending approval bills can be sent for correction");
  }

  bill.status = "correction";
  bill.correctionBy = userId;
  bill.correctionAt = new Date();
  bill.correctionReason = reason;
  await bill.save();
  return bill.populate("client createdBy approvedBy correctionBy");
};

const sendBillEmailToClient = async (id, userId) => {
  const bill = await Bill.findById(id).populate("client");

  if (!bill) {
    throw new Error("Bill not found");
  }

  if (!bill.client?.email) {
    throw new Error("Client email not found");
  }

  if (bill.status === "draft") {
    if (bill.proformaSentAt) {
      throw new Error("Proforma Invoice has already been sent.");
    }

    const pdfBuffer = await buildInvoicePdf(bill);

    await sendBillEmail(bill, bill.client.email, pdfBuffer);

    bill.proformaSentAt = new Date();
    bill.proformaSentBy = userId;

    await bill.save();

    return {
      message: "Proforma Invoice sent successfully.",
    };
  }

  if (bill.status === "approved") {
    if (bill.emailSentAt) {
      throw new Error("Invoice has already been sent.");
    }

    const pdfBuffer = await buildInvoicePdf(bill);

    await sendBillEmail(bill, bill.client.email, pdfBuffer);

    bill.emailSentAt = new Date();

    await bill.save();

    return {
      message: "Invoice sent successfully.",
    };
  }

  throw new Error("Only Draft or Approved invoices can be sent.");
};

const generateShareLink = async (billId, copyType = "Original", template) => {
  const bill = await Bill.findById(billId);
  if (!bill) throw new Error("Bill not found");

  if (!bill.shareId) {
    bill.shareId = crypto.randomBytes(6).toString("hex");
    bill.shareExpiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000); // 365 days
    await bill.save();
  }

  const docType = bill.status === "draft" ? "proforma" : "tax";

  // Template override wins; otherwise use the bill's saved template.
  // Always include it explicitly in the URL (even "tally") for clarity.
  const templateName = sanitizeTemplate(template || bill.template);

  const backendUrl =
    process.env.BACKEND_URL || "https://billings.ctrlbooks.com";

  const shareUrl = `${backendUrl}/api/pdf/share/${bill.shareId}/download?type=${docType}&copyType=${copyType}&template=${templateName}`;

  return shareUrl;
};

module.exports = {
  createBill,
  getBills,
  getBillStats,
  getBillById,
  updateBill,
  updateRemark,
  deleteBill,
  submitBill,
  approveBill,
  markAsPaid,
  sendForCorrection,
  sendBillEmailToClient,
  generateShareLink,
};
