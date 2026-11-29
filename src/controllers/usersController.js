const { User, DriverProfile, Transporter } = require("../models");

const VALID_ROLES = ["admin", "customer", "driver"];

exports.listUsers = async (_req, res, next) => {
  try {
    const users = await User.findAll({
      attributes: { exclude: ["password_hash"] },
      order: [["created_at", "DESC"]],
    });
    res.json({ success: true, data: users });
  } catch (error) {
    next(error);
  }
};

exports.getMe = async (req, res, next) => {
  try {
    const user = await User.findByPk(req.userId, {
      attributes: { exclude: ["password_hash"] },
      include: [
        {
          model: DriverProfile,
          as: "driver_profile",
          include: [{ model: Transporter, as: "transporter" }],
        },
      ],
    });
    res.json({ success: true, data: user });
  } catch (error) {
    next(error);
  }
};

exports.updateUserRole = async (req, res, next) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    const role = req.body.role;
    if (!VALID_ROLES.includes(role)) {
      return res.status(400).json({
        success: false,
        message: "role must be one of: admin, customer, driver",
      });
    }

    await user.update({ role });
    return res.json({
      success: true,
      message: "Role updated",
      data: { id: user.id, role: user.role },
    });
  } catch (error) {
    return next(error);
  }
};
