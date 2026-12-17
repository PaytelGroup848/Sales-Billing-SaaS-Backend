const User = require("../users/user.model");
const jwt = require("jsonwebtoken");
const { canUserLogin } = require("../users/user.schedule.controller");
const axios = require("axios");
const crypto = require("crypto");
const { ROLES } = require("../../constants/roles");

const buildUserPayload = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  role: user.role,
  tenantId: user.tenantId || user._id,
  plan: user.plan,
  maxUsers: user.maxUsers,
  extraUsers: user.extraUsers || 0,
  planExpiresAt: user.planExpiresAt || null,
});

const generateToken = (user) =>
  jwt.sign(
    {
      id: user._id,
      email: user.email,
      role: user.role,
      tenantId: user.tenantId || user._id,
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" },
  );

const login = async (email, password) => {
  const user = await User.findOne({ email });
  if (!user) {
    throw new Error("Invalid credentials");
  }

  if (!user.isActive) {
    throw new Error("Your account has been deactivated. Please contact admin.");
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    throw new Error("Invalid credentials");
  }

  if (user.role !== ROLES.SUPERADMIN) {
    const loginCheck = await canUserLogin(user._id);

    if (!loginCheck.allowed) {
      const error = new Error(loginCheck.reason);
      error.code = loginCheck.code;
      error.statusCode = 403;
      throw error;
    }
  }

  return {
    token: generateToken(user),
    user: buildUserPayload(user),
  };
};

const signup = async (userData) => {
  const { name, email, phone, password } = userData;

  if (!name || !email || !password) {
    throw new Error("Name, email and password are required");
  }

  const existingUser = await User.findOne({ email });
  if (existingUser) throw new Error("User with this email already exists");

  const user = new User({
    name,
    email,
    phone,
    password,
    role: ROLES.SUPERADMIN,
    plan: "None",
  });

  await user.save();

  // Owner's tenant is their own account.
  user.tenantId = user._id;
  await user.save();

  return {
    token: generateToken(user),
    user: buildUserPayload(user),
    message: "Signup successful! Please choose a plan.",
  };
};

const forgotPassword = async (email) => {
  const user = await User.findOne({ email });

  if (!user) {
    throw new Error("User not found with this email");
  }

  const resetToken = crypto.randomBytes(20).toString("hex");

  user.resetPasswordToken = resetToken;
  user.resetPasswordExpires = Date.now() + 10 * 60 * 1000;

  await user.save();

  const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5173";

  const resetLink = `${frontendUrl}/reset-password/${resetToken}`;

  const emailData = {
    sender: {
      name: process.env.FROM_NAME || "CtrlBooks",
      email: process.env.FROM_EMAIL || "support@cloudedata.com",
    },

    to: [{ email: user.email }],

    subject: "Reset Your Password | CtrlBooks",

    htmlContent: `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Reset Your Password - CtrlBooks</title>
</head>

<body style="
  margin: 0;
  padding: 0;
  background-color: #f1f5f9;
  font-family: Arial, Helvetica, sans-serif;
">

  <table width="100%" cellpadding="0" cellspacing="0"
    style="background-color: #f1f5f9; padding: 35px 15px;">

    <tr>
      <td align="center">

        <table width="100%" cellpadding="0" cellspacing="0"
          style="
            max-width: 560px;
            background-color: #ffffff;
            border-radius: 18px;
            overflow: hidden;
            border: 1px solid #e2e8f0;
          ">

          <!-- Brand Header -->
          <tr>
            <td align="center" style="padding: 30px 25px 20px;">

              <h1 style="
                margin: 0;
                font-size: 30px;
                font-weight: 800;
                letter-spacing: -1px;
              ">
                <span style="color: #16a34a;">Ctrl</span><span style="color: #2563eb;">Books</span>
              </h1>

              <p style="
                margin: 7px 0 0;
                color: #64748b;
                font-size: 12px;
                letter-spacing: 0.5px;
              ">
                Simple. Powerful. Multi-User.
              </p>

              <div style="
                width: 48px;
                height: 4px;
                background-color: #22c55e;
                border-radius: 10px;
                margin: 18px auto 0;
              "></div>

            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding: 15px 35px 30px;">

          

              <h2 style="
                margin: 0 0 12px;
                color: #0f172a;
                font-size: 25px;
                text-align: center;
                font-weight: 700;
              ">
                Forgot Your Password?
              </h2>

              <p style="
                margin: 0 0 25px;
                color: #64748b;
                font-size: 14px;
                line-height: 1.8;
                text-align: center;
              ">
                We received a request to reset the password
                associated with your CtrlBooks account.
                Click the button below to create a new password.
              </p>

              <!-- Reset Button -->
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center">

                    <a href="${resetLink}"
                      style="
                        display: inline-block;
                        padding: 15px 35px;
                        background-color: #4f46e5;
                        color: #ffffff;
                        font-size: 15px;
                        font-weight: 700;
                        text-decoration: none;
                        border-radius: 11px;
                        box-shadow: 0 5px 15px rgba(79,70,229,0.20);
                      ">
                      Reset My Password
                    </a>

                  </td>
                </tr>
              </table>

              <!-- Expiry Notice -->
              <table width="100%" cellpadding="0" cellspacing="0"
                style="
                  margin-top: 28px;
                  background-color: #fffbeb;
                  border: 1px solid #fde68a;
                  border-radius: 10px;
                ">
                <tr>
                  <td style="padding: 14px 16px;">

                    <p style="
                      margin: 0;
                      color: #92400e;
                      font-size: 13px;
                      line-height: 1.7;
                    ">
                      <strong>Important:</strong> This password reset
                      link will expire in <strong>10 minutes</strong>
                      for your account's security.
                    </p>

                  </td>
                </tr>
              </table>

              <!-- Fallback Link -->
              <p style="
                margin: 28px 0 10px;
                color: #475569;
                font-size: 13px;
                line-height: 1.6;
              ">
                If the button above doesn't work, copy and paste
                the following link into your browser:
              </p>

              <div style="
                padding: 12px;
                background-color: #f8fafc;
                border: 1px solid #e2e8f0;
                border-radius: 8px;
                word-break: break-all;
              ">
                <a href="${resetLink}"
                  style="
                    color: #4f46e5;
                    font-size: 12px;
                    line-height: 1.6;
                    text-decoration: none;
                  ">
                  ${resetLink}
                </a>
              </div>

              <!-- Security Notice -->
              <p style="
                margin: 25px 0 0;
                color: #64748b;
                font-size: 13px;
                line-height: 1.8;
                text-align: center;
              ">
                If you didn't request a password reset,
                you can safely ignore this email.
                Your existing password will remain unchanged.
              </p>

            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td align="center"
              style="
                padding: 23px 20px;
                background-color: #f8fafc;
                border-top: 1px solid #e2e8f0;
              ">

              <p style="
                margin: 0 0 7px;
                color: #334155;
                font-size: 13px;
                font-weight: 700;
              ">
                CtrlBooks
              </p>

              <p style="
                margin: 0;
                color: #94a3b8;
                font-size: 11px;
                line-height: 1.7;
              ">
                Smart Billing & Invoicing Solution
                <br>
                This is an automated email. Please do not reply.
              </p>

              <p style="
                margin: 12px 0 0;
                color: #94a3b8;
                font-size: 11px;
              ">
                © ${new Date().getFullYear()} CtrlBooks. All rights reserved.
              </p>

            </td>
          </tr>

        </table>

      </td>
    </tr>

  </table>

</body>
</html>
    `,
  };

  try {
    await axios.post("https://api.brevo.com/v3/smtp/email", emailData, {
      headers: {
        "api-key": process.env.BREVO_API_KEY,
        "Content-Type": "application/json",
      },
    });
  } catch (brevoError) {
    console.error(
      "Brevo API Error:",
      brevoError.response?.data || brevoError.message,
    );

    throw new Error(
      `Email send failed: ${
        brevoError.response?.data?.message || brevoError.message
      }`,
    );
  }

  return {
    message: "Password reset link sent to your email",
  };
};

const resetPassword = async (token, newPassword) => {
  if (!newPassword || newPassword.trim().length < 6) {
    throw new Error("Password must be at least 6 characters long");
  }

  const user = await User.findOne({
    resetPasswordToken: token,
    resetPasswordExpires: { $gt: Date.now() },
  });

  if (!user) throw new Error("Invalid or expired reset token");

  user.password = newPassword.trim();
  user.resetPasswordToken = undefined;
  user.resetPasswordExpires = undefined;
  await user.save();

  return { message: "Password reset successfully" };
};

const getMe = async (userId) => {
  const user = await User.findById(userId);
  if (!user) {
    throw new Error("User not found");
  }
  return user;
};

module.exports = {
  login,
  getMe,
  signup,
  forgotPassword,
  resetPassword,
  buildUserPayload,
};
