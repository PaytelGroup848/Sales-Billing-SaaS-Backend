const User = require("./user.model");
const { ROLES } = require("../../constants/roles");

const createUser = async (userData, currentUser) => {
  // Master admin can create Superadmins, but nobody else can
  if (
    userData.role === ROLES.SUPERADMIN &&
    currentUser.role !== ROLES.MASTER_ADMIN
  ) {
    throw new Error("Only Master Admin can create Superadmins");
  }

  const existingUser = await User.findOne({ email: userData.email });
  if (existingUser) throw new Error("User with this email already exists");

  // Superadmins cannot be created randomly via API if not master admin
  if (
    userData.role === ROLES.SUPERADMIN &&
    currentUser.role === ROLES.MASTER_ADMIN
  ) {
    userData.tenantId = null; // Ye khud ek tenant hoga
  }

  // Agar superadmin apni team bana raha hai, toh tenantId usika hoga
  if (currentUser.role === ROLES.SUPERADMIN) {
    userData.tenantId = currentUser.tenantId || currentUser.id;
  }

  const user = new User(userData);
  await user.save();

  // Agar naya Super Admin bana hai, toh uska tenantId uske khud ke ID par set kardo
  if (user.role === ROLES.SUPERADMIN && !user.tenantId) {
    user.tenantId = user._id;
    await user.save();
  }

  return user;
};

const getUsers = async (query, currentUser) => {
  const { page = 1, limit = 10, search, role } = query;
  const filter = {};

  if (currentUser.role !== ROLES.MASTER_ADMIN) {
    filter.tenantId = currentUser.tenantId || currentUser.id;
  }

  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
    ];
  }

  if (role) filter.role = role;

  const total = await User.countDocuments(filter);
  const users = await User.find(filter)
    .sort({ createdAt: -1 })
    .limit(limit * 1)
    .skip((page - 1) * limit);

  return {
    users,
    total,
    page: parseInt(page),
    totalPages: Math.ceil(total / limit),
  };
};

const updateUser = async (id, updateData, currentUser) => {

  const query = { _id: id };
  if (currentUser.role !== ROLES.MASTER_ADMIN) {
    query.tenantId = currentUser.tenantId || currentUser.id;
  }

  const user = await User.findOne(query);
  if (!user) {
    throw new Error("User not found or unauthorized to update");
  }

  const updatedUser = await User.findByIdAndUpdate(id, updateData, {
    new: true,
  });
  return updatedUser;
};

const changeUserPassword = async (id, newPassword, currentUser) => {

  const query = { _id: id };
  if (currentUser.role !== ROLES.MASTER_ADMIN) {
    query.tenantId = currentUser.tenantId || currentUser.id;
  }

  const user = await User.findOne(query);
  if (!user) {
    throw new Error("User not found or unauthorized");
  }

  if (!newPassword || newPassword.trim().length < 6) {
    throw new Error("Password must be at least 6 characters long");
  }

  user.password = newPassword.trim();
  await user.save();

  return user;
};

const deleteUser = async (id, currentUser) => {
  if (id === currentUser.id) {
    throw new Error("Cannot delete yourself");
  }


  const query = { _id: id };
  if (currentUser.role !== ROLES.MASTER_ADMIN) {
    query.tenantId = currentUser.tenantId || currentUser.id;
  }

  const user = await User.findOne(query);
  if (!user) {
    throw new Error("User not found or unauthorized to delete");
  }

  await User.findByIdAndDelete(id);
  return { message: "User deleted successfully" };
};

const toggleUserStatus = async (id, currentUser) => {

  const query = { _id: id };
  if (currentUser.role !== ROLES.MASTER_ADMIN) {
    query.tenantId = currentUser.tenantId || currentUser.id;
  }

  const user = await User.findOne(query);
  if (!user) {
    throw new Error("User not found or unauthorized");
  }

  user.isActive = !user.isActive;
  await user.save();
  return user;
};

module.exports = {
  createUser,
  getUsers,
  updateUser,
  changeUserPassword,
  deleteUser,
  toggleUserStatus,
};
