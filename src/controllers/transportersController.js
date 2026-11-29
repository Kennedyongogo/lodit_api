const { Transporter, TransporterMember, User } = require("../models");

exports.createTransporter = async (req, res, next) => {
  try {
    const payload = { ...req.body, owner_user_id: req.body.owner_user_id || req.userId };
    const transporter = await Transporter.create(payload);
    res.status(201).json({ success: true, data: transporter });
  } catch (error) {
    next(error);
  }
};

exports.listTransporters = async (_req, res, next) => {
  try {
    const rows = await Transporter.findAll({
      include: [
        { model: User, as: "owner", attributes: ["id", "full_name", "email"] },
        { model: TransporterMember, as: "members" },
      ],
      order: [["created_at", "DESC"]],
    });
    res.json({ success: true, data: rows });
  } catch (error) {
    next(error);
  }
};

exports.addMember = async (req, res, next) => {
  try {
    const transporter = await Transporter.findByPk(req.params.id);
    if (!transporter) return res.status(404).json({ success: false, message: "Transporter not found" });
    const member = await TransporterMember.create({
      transporter_id: transporter.id,
      user_id: req.body.user_id,
      role: req.body.role || "manager",
    });
    res.status(201).json({ success: true, data: member });
  } catch (error) {
    next(error);
  }
};
