const {
  User,
  Booking,
  Payment,
  Invoice,
  Dispute,
  Review,
  Notification,
} = require("../models");
const { notifyUser } = require("../services/notificationService");

// GET /api/privacy/me/export  - everything we hold about the signed-in user
exports.exportMyData = async (req, res, next) => {
  try {
    const userId = req.userId;
    const [user, bookings, payments, invoices, disputes, reviews, notifications] = await Promise.all([
      User.findByPk(userId, { attributes: { exclude: ["password_hash"] } }),
      Booking.findAll({ where: { customer_id: userId }, order: [["created_at", "DESC"]] }),
      Payment.findAll({
        where: { customer_id: userId },
        attributes: { exclude: ["provider_reference"] },
        order: [["created_at", "DESC"]],
      }),
      Invoice.findAll({ where: { customer_id: userId }, order: [["issued_at", "DESC"]] }),
      Dispute.findAll({ where: { customer_id: userId }, order: [["created_at", "DESC"]] }),
      Review.findAll({ where: { reviewer_user_id: userId }, order: [["created_at", "DESC"]] }),
      Notification.findAll({ where: { user_id: userId }, order: [["created_at", "DESC"]], limit: 200 }),
    ]);

    res.set("Content-Disposition", `attachment; filename="lodit-data-${userId}.json"`);
    res.json({
      success: true,
      exported_at: new Date().toISOString(),
      data: { user, bookings, payments, invoices, disputes, reviews, notifications },
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/privacy/consent
exports.recordConsent = async (req, res, next) => {
  try {
    const user = await User.findByPk(req.userId);
    await user.update({ privacy_consent_at: new Date() });
    res.json({ success: true, data: { privacy_consent_at: user.privacy_consent_at } });
  } catch (error) {
    next(error);
  }
};

// POST /api/privacy/delete-request
// Records the request. An admin completes the deletion within the statutory period.
exports.requestDeletion = async (req, res, next) => {
  try {
    const user = await User.findByPk(req.userId);
    if (!user.deletion_requested_at) {
      await user.update({ deletion_requested_at: new Date() });
    }
    await notifyUser(req.userId, {
      type: "deletion_requested",
      title: "Deletion request received",
      body: "We received your request to delete your account and data. We will confirm once it is complete.",
      sms: true,
    });
    res.status(202).json({
      success: true,
      message: "Your deletion request was received. Records we must keep for tax and dispute purposes are retained as the law requires.",
      data: { deletion_requested_at: user.deletion_requested_at },
    });
  } catch (error) {
    next(error);
  }
};
