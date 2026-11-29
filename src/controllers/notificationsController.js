const { Notification } = require("../models");

exports.listMyNotifications = async (req, res, next) => {
  try {
    const rows = await Notification.findAll({
      where: { user_id: req.userId },
      order: [["created_at", "DESC"]],
    });
    res.json({ success: true, data: rows });
  } catch (error) {
    next(error);
  }
};

exports.markAsRead = async (req, res, next) => {
  try {
    const row = await Notification.findOne({ where: { id: req.params.id, user_id: req.userId } });
    if (!row) return res.status(404).json({ success: false, message: "Notification not found" });
    await row.update({ read_at: new Date() });
    res.json({ success: true, data: row });
  } catch (error) {
    next(error);
  }
};
