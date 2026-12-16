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
  if (!user) throw new Error("User not found with this email");

  // Create a random token and persist it with a 10 minute expiry.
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
    subject: "Password Reset Request",
    htmlContent: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #1e293b;">Reset Your Password</h2>
        <p style="color: #475569;">Click the button below to reset your password. This link is valid for 10 minutes.</p>
        <a href="${resetLink}" style="display:inline-block;margin:16px 0;padding:12px 24px;background:#4f46e5;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Reset Password</a>
        <p style="color: #94a3b8; font-size: 13px;">If the button doesn't work, copy and paste this link into your browser:<br/>${resetLink}</p>
      </div>
    `,
  };

  await axios.post("https://api.brevo.com/v3/smtp/email", emailData, {
    headers: {
      "api-key": process.env.BREVO_API_KEY,
      "Content-Type": "application/json",
    },
  });

  return { message: "Password reset link sent to your email" };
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
