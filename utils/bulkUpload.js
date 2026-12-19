const multer = require("multer");
const xlsx = require("xlsx");

/* In-memory upload for spreadsheet files (Excel + CSV). */
const uploadSpreadsheet = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const name = String(file.originalname || "").toLowerCase();
    if (/\.(xlsx|xls|csv)$/.test(name)) {
      cb(null, true);
    } else {
      cb(new Error("Only Excel (.xlsx, .xls) or CSV (.csv) files are allowed"));
    }
  },
});

/* Read the first sheet of an uploaded Excel/CSV buffer into plain row objects. */
const parseSpreadsheet = (buffer) => {
  const workbook = xlsx.read(buffer, { type: "buffer", cellDates: true });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return [];
  const sheet = workbook.Sheets[sheetName];
  return xlsx.utils.sheet_to_json(sheet, { defval: "" });
};

/*
 * Case-insensitive, trimmed header lookup. Tries each candidate key in order
 * and returns the first non-empty value, so column naming stays forgiving.
 */
const pickValue = (row, keys) => {
  const normalized = {};
  Object.keys(row || {}).forEach((key) => {
    normalized[String(key).trim().toLowerCase()] = row[key];
  });

  for (const key of keys) {
    const value = normalized[String(key).trim().toLowerCase()];
    if (value !== undefined && value !== null && String(value).trim() !== "") {
      return value;
    }
  }
  return "";
};

const toNumber = (value) => {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const num = Number(String(value ?? "").replace(/,/g, "").trim());
  return Number.isFinite(num) ? num : 0;
};

/* Build an .xlsx workbook with the given headers + optional sample rows. */
const buildTemplateWorkbook = (headers, sampleRows = [], sheetName = "Sheet1") => {
  const rows =
    sampleRows.length > 0
      ? sampleRows
      : [headers.reduce((acc, header) => ({ ...acc, [header]: "" }), {})];

  const worksheet = xlsx.utils.json_to_sheet(rows, { header: headers });
  worksheet["!cols"] = headers.map((header) => ({
    wch: Math.max(15, String(header).length + 4),
  }));

  const workbook = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(workbook, worksheet, sheetName);
  return workbook;
};

/* Stream a workbook to the response as a downloadable .xlsx file. */
const sendWorkbook = (res, workbook, filename) => {
  const buffer = xlsx.write(workbook, { type: "buffer", bookType: "xlsx" });
  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(buffer);
};

module.exports = {
  uploadSpreadsheet,
  parseSpreadsheet,
  pickValue,
  toNumber,
  buildTemplateWorkbook,
  sendWorkbook,
};
