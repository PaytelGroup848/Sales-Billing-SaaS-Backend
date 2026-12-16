require("dotenv").config();
require("express-async-errors");
const express = require("express");
const cors = require("cors");
const path = require("path");
const connectDB = require("./config/db");
const { errorHandler } = require("./middleware/error.middleware");
const User = require("./modules/users/user.model");
const { ROLES } = require("./constants/roles");

const authRoutes = require("./modules/auth/auth.routes");
const userRoutes = require("./modules/users/user.routes");
const clientRoutes = require("./modules/clients/client.routes");
const billRoutes = require("./modules/bills/bill.routes");
const pdfRoutes = require("./modules/pdf/pdf.routes");
const renewalRoutes = require("./modules/bills/bill.renewal.routes");
const { startRenewalReminderJob } = require("./jobs/renewalReminderJob");
const app = express();

connectDB();

app.use(
  cors({
    origin: [
      // "http://localhost:5174",
      "https://billings.ctrlbooks.com",
      "http://localhost:5173",
      "http://localhost:3000",
    ],
    credentials: true,
  }),
);

app.use(express.json());

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/users", require("./modules/users/transfer.routes"));
app.use("/api/payment", require("./modules/users/payment.routes"));
app.use("/api/clients", clientRoutes);
app.use("/api/bills", billRoutes);
app.use("/api/pdf", pdfRoutes);
app.use("/api/renewals", renewalRoutes);
app.use("/api/lost", require("./modules/lost/lost.routes"));
app.use("/api/company", require("./modules/company/company.routes"));
app.use("/api/items", require("./modules/items/item.routes"));
app.use("/api/hsn", require("./modules/items/hsn.routes"));

// Uploaded company assets (logo, signature)
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

app.use(errorHandler);

const createDefaultSuperAdmin = async () => {
  try {
    const existingSuperAdmin = await User.findOne({ role: ROLES.SUPERADMIN });
    if (existingSuperAdmin) {
      const superAdmin = new User({
        name: "Super Admin",
        email: "billings@ctrlbooks.com",
        password: "Ctrlbooks@123",
        role: ROLES.SUPERADMIN,
      });
      await superAdmin.save();
      console.log(
        "Default superadmin created: Himanshu@gmail.com / Himanshu@123",
      );
    }
  } catch (error) {
    console.error("Error creating default superadmin:", error.message);
  }
};

const PORT = process.env.PORT || 3000;

app.listen(PORT, async () => {
  console.log(`Server running on port ${PORT}`);
  // createDefaultSuperAdmin();
  startRenewalReminderJob();
  console.log(" Renewal reminder job started");
});
