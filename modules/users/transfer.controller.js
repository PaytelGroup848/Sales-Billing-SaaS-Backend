const mongoose = require('mongoose');
const User = require('./user.model');
const Client = require('../clients/client.model');
const Bill = require('../bills/bill.model');

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* Source user ke clients ki searchable, paginated list (infinite scroll ke liye) */
const getTransferClients = async (req, res) => {
  try {
    const { fromUserId } = req.params;
    const { search = '', page = 1, limit = 20 } = req.query;

    if (!mongoose.Types.ObjectId.isValid(fromUserId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid user ID',
      });
    }

    const pageNum = Math.max(parseInt(page, 10) || 1, 1);
    const limitNum = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 500);

    const filter = { createdBy: fromUserId };

    const trimmedSearch = String(search).trim();
    if (trimmedSearch) {
      const regex = { $regex: escapeRegex(trimmedSearch), $options: 'i' };
      filter.$or = [
        { companyName: regex },
        { representativeName: regex },
        { email: regex },
        { phone: regex },
        { gstNumber: regex },
      ];
    }

    const total = await Client.countDocuments(filter);

    const clients = await Client.find(filter)
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum)
      .lean();

    const clientIds = clients.map((c) => c._id);

    const billStats = await Bill.aggregate([
      { $match: { client: { $in: clientIds } } },
      {
        $group: {
          _id: '$client',
          count: { $sum: 1 },
          amount: { $sum: '$amount' },
        },
      },
    ]);

    const statMap = {};
    billStats.forEach((stat) => {
      statMap[stat._id.toString()] = stat;
    });

    const items = clients.map((client) => {
      const stat = statMap[client._id.toString()];
      return {
        _id: client._id,
        companyName: client.companyName,
        representativeName: client.representativeName,
        email: client.email,
        phone: client.phone,
        gstNumber: client.gstNumber,
        billCount: stat?.count || 0,
        totalAmount: stat?.amount || 0,
      };
    });

    return res.status(200).json({
      success: true,
      clients: items,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum),
      hasMore: pageNum * limitNum < total,
    });
  } catch (error) {
    console.error('Error getting transfer clients:', error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

const getTransferPreview = async (req, res) => {
  try {
    const { fromUserId } = req.params;
    const { clientId } = req.query;

    if (!mongoose.Types.ObjectId.isValid(fromUserId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid user ID',
      });
    }

    const fromUser = await User.findById(fromUserId);
    if (!fromUser) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    /* Single client ka preview - us client ki saari activity (bills) ke saath */
    if (clientId) {
      if (!mongoose.Types.ObjectId.isValid(clientId)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid client ID',
        });
      }

      const client = await Client.findOne({
        _id: clientId,
        createdBy: fromUserId,
      }).lean();

      if (!client) {
        return res.status(404).json({
          success: false,
          message: 'Client not found for this user',
        });
      }

      const bills = await Bill.find({ client: clientId }).select('amount');
      const billCount = bills.length;
      const totalAmount = bills.reduce(
        (sum, bill) => sum + (bill.amount || 0),
        0,
      );

      return res.status(200).json({
        success: true,
        mode: 'single',
        clientCount: 1,
        billCount,
        totalAmount,
        client: {
          _id: client._id,
          companyName: client.companyName,
          representativeName: client.representativeName,
          email: client.email,
          phone: client.phone,
          gstNumber: client.gstNumber,
        },
        fromUser: {
          _id: fromUser._id,
          name: fromUser.name,
          email: fromUser.email,
          role: fromUser.role,
        },
      });
    }

    const clientCount = await Client.countDocuments({ createdBy: fromUserId });
    const bills = await Bill.find({ createdBy: fromUserId }).select('amount');
    const billCount = bills.length;
    const totalAmount = bills.reduce((sum, bill) => sum + (bill.amount || 0), 0);

    return res.status(200).json({
      success: true,
      mode: 'all',
      clientCount,
      billCount,
      totalAmount,
      fromUser: {
        _id: fromUser._id,
        name: fromUser.name,
        email: fromUser.email,
        role: fromUser.role,
      },
    });
  } catch (error) {
    console.error('Error getting transfer preview:', error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

const transferUserData = async (req, res) => {
  let session;
  try {
    const { fromUserId } = req.params;
    const { toUserId, clientId } = req.body;

    if (!mongoose.Types.ObjectId.isValid(fromUserId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid from user ID',
      });
    }
    if (!mongoose.Types.ObjectId.isValid(toUserId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid target user ID',
      });
    }

    if (fromUserId === toUserId) {
      return res.status(400).json({
        success: false,
        message: 'Cannot transfer data to the same user',
      });
    }

    if (!toUserId) {
      return res.status(400).json({
        success: false,
        message: 'Target user is required',
      });
    }

    const fromUser = await User.findById(fromUserId);
    if (!fromUser) {
      return res.status(404).json({
        success: false,
        message: 'Source user not found',
      });
    }

    const toUser = await User.findById(toUserId);
    if (!toUser) {
      return res.status(404).json({
        success: false,
        message: 'Target user not found',
      });
    }

    if (!toUser.isActive) {
      return res.status(400).json({
        success: false,
        message: 'Target user must be active',
      });
    }

    /* ---------- Single client transfer ---------- */
    if (clientId) {
      if (!mongoose.Types.ObjectId.isValid(clientId)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid client ID',
        });
      }

      const client = await Client.findOne({
        _id: clientId,
        createdBy: fromUserId,
      });

      if (!client) {
        return res.status(404).json({
          success: false,
          message: 'Client not found for this user',
        });
      }

      session = await mongoose.startSession();
      session.startTransaction();

      const clientResult = await Client.updateOne(
        { _id: clientId },
        { $set: { createdBy: toUserId } },
        { session },
      );

      const billResult = await Bill.updateMany(
        { client: clientId },
        { $set: { createdBy: toUserId } },
        { session },
      );

      await session.commitTransaction();
      session.endSession();

      return res.status(200).json({
        success: true,
        mode: 'single',
        transferredClients: clientResult.modifiedCount,
        transferredBills: billResult.modifiedCount,
        message: 'Client data transferred successfully',
      });
    }

    /* ---------- Full transfer (all data + deactivate) ---------- */
    session = await mongoose.startSession();
    session.startTransaction();

    const clientResult = await Client.updateMany(
      { createdBy: fromUserId },
      { $set: { createdBy: toUserId } },
      { session }
    );

    const billCreatedResult = await Bill.updateMany(
      { createdBy: fromUserId },
      { $set: { createdBy: toUserId } },
      { session }
    );

    const billApprovedResult = await Bill.updateMany(
      { approvedBy: fromUserId },
      { $set: { approvedBy: toUserId } },
      { session }
    );

    const billRejectedResult = await Bill.updateMany(
      { rejectedBy: fromUserId },
      { $set: { rejectedBy: toUserId } },
      { session }
    );

    const transferredClients = clientResult.modifiedCount;
    const transferredBills =
      billCreatedResult.modifiedCount +
      billApprovedResult.modifiedCount +
      billRejectedResult.modifiedCount;

    await User.updateOne(
      { _id: fromUserId },
      { $set: { isActive: false } },
      { session }
    );

    await session.commitTransaction();
    session.endSession();

    return res.status(200).json({
      success: true,
      mode: 'all',
      transferredClients,
      transferredBills,
      message: 'Data transferred and user deactivated successfully',
    });
  } catch (error) {
    if (session) {
      try {
        await session.abortTransaction();
      } catch (abortErr) {
        console.error('Error aborting transaction:', abortErr);
      }
      session.endSession();
    }
    console.error('Error transferring user data:', error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

module.exports = {
  getTransferClients,
  getTransferPreview,
  transferUserData,
};
