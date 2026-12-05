const xlsx = require("xlsx");

const GST_RATE = 18;
const CGST_RATE = GST_RATE / 2; // 9%
const SGST_RATE = GST_RATE / 2; // 9%
const SELLER_STATE_CODE = "07"; // Delhi (seller state)

// Client ke country / stateCode se tax type (pdfGenerator wala same logic)
const getTaxType = (client) => {
  const country = String(client?.country || "").trim();
  const code = String(client?.stateCode || "").trim();
  if (!country) return "igst";
  if (!code) return "none";
  if (code === SELLER_STATE_CODE) return "cgst_sgst";
  return "igst";
};

const COLUMN_WIDTHS = {
  "S.No": 6,
  "Bill Number": 18,
  Client: 25,
  Service: 20,
  "Amount Without GST": 18,
  "CGST (9%)": 12,
  "SGST (9%)": 12,
  "IGST (18%)": 12,
  "Total Amount": 15,
  Status: 18,
  "Created By": 20,
  "Created At": 22,
  "Billing Date": 15,
  "Renewal Date": 15,
  "Approved By": 20,
  "Approved At": 15,
  "Correction Reason": 30,
};

const exportBillsToExcel = (bills) => {
  const taxTypes = new Set();

  // Prepare data for Excel
  const excelData = bills.map((bill, index) => {
    const amount = Number(bill.amount || 0); // ye amount without GST (base amount) hai
    const taxType = getTaxType(bill.client);
    taxTypes.add(taxType);

    const row = {
      "S.No": index + 1,
      "Bill Number": bill.billNumber || "",
      Client: bill.client?.companyName || bill.client?.representativeName || "",
      Service: bill.service?.replace(/_/g, " ") || "",
      "Amount Without GST": amount,
    };

    // GST client ke state/country ke hisaab se CGST+SGST ya IGST
    if (taxType === "cgst_sgst") {
      row["CGST (9%)"] = Math.round((amount * CGST_RATE) / 100);
      row["SGST (9%)"] = Math.round((amount * SGST_RATE) / 100);
    } else if (taxType === "igst") {
      row["IGST (18%)"] = Math.round((amount * GST_RATE) / 100);
    }

    // GST lagta hi nahi (stateCode blank) to total = amount without GST
    row["Total Amount"] = taxType === "none" ? amount : Math.round(amount * 1.18);
    row["Status"] = bill.status?.toUpperCase() || "";
    row["Created By"] = bill.createdBy?.name || "";
    row["Created At"] = bill.createdAt
      ? new Date(bill.createdAt).toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
        })
      : "";
    row["Billing Date"] = bill.billingDate
      ? new Date(bill.billingDate).toLocaleDateString("en-IN")
      : "";
    row["Renewal Date"] = bill.renewalDate
      ? new Date(bill.renewalDate).toLocaleDateString("en-IN")
      : "";
    row["Approved By"] = bill.approvedBy?.name || "";
    row["Approved At"] = bill.approvedAt
      ? new Date(bill.approvedAt).toLocaleDateString("en-IN")
      : "";
    row["Correction Reason"] = bill.correctionReason || "";

    return row;
  });

  // GST columns sirf tab dikhenge jab us data me wo tax type present ho
  const headers = [
    "S.No",
    "Bill Number",
    "Client",
    "Service",
    "Amount Without GST",
  ];

  if (taxTypes.has("cgst_sgst")) {
    headers.push("CGST (9%)", "SGST (9%)");
  }
  if (taxTypes.has("igst")) {
    headers.push("IGST (18%)");
  }

  headers.push(
    "Total Amount",
    "Status",
    "Created By",
    "Created At",
    "Billing Date",
    "Renewal Date",
    "Approved By",
    "Approved At",
    "Correction Reason",
  );

  // Create workbook
  const workbook = xlsx.utils.book_new();
  const worksheet = xlsx.utils.json_to_sheet(excelData, { header: headers });

  // Set column widths
  worksheet["!cols"] = headers.map((header) => ({
    wch: COLUMN_WIDTHS[header] || 15,
  }));

  xlsx.utils.book_append_sheet(workbook, worksheet, "Bills");

  return workbook;
};

module.exports = { exportBillsToExcel };
