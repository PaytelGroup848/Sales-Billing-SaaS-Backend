const User = require("./user.model");
const { ROLES } = require("../../constants/roles");

const createUser = async (userData, currentUser) => {
  if (
    userData.role === ROLES.SUPERADMIN &&
    currentUser.role !== ROLES.MASTER_ADMIN
  ) {
    throw new Error("Only Master Admin can create Superadmins");
  }

  const existingUser = await User.findOne({ email: userData.email });
  if (existingUser) throw new Error("User with this email already exists");

  if (
    userData.role === ROLES.SUPERADMIN &&
    currentUser.role === ROLES.MASTER_ADMIN
  ) {
    userData.tenantId = null;
  }

  if (currentUser.role === ROLES.SUPERADMIN) {
    const owner = await User.findById(currentUser.tenantId || currentUser._id);

    if (!owner) {
      throw new Error("Owner account not found");
    }

    // Team members must belong to the owner's tenant, otherwise they get saved
    // with tenantId = null and never show up in the tenant's user list.
    userData.tenantId = currentUser.tenantId || currentUser._id;

    const currentUserCount = await User.countDocuments({
      tenantId: currentUser.tenantId || currentUser._id,
      isActive: true,
    });

    if (currentUserCount >= (owner.maxUsers || 0) + (owner.extraUsers || 0)) {
      throw new Error("Plan limit reached. Please upgrade.");
    }
  }

  const user = new User(userData);
  await user.save();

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

  // Accurate active member count for the whole tenant (ignores search/role filters).
  // Used by the frontend to enforce the plan's user limit.
  const memberCount = await User.countDocuments(
    currentUser.role !== ROLES.MASTER_ADMIN
      ? { tenantId: currentUser.tenantId || currentUser.id, isActive: true }
      : { isActive: true },
  );

  const users = await User.find(filter)
    .sort({ createdAt: -1 })
    .limit(limit * 1)
    .skip((page - 1) * limit);

  return {
    users,
    total,
    memberCount,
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
