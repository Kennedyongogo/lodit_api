const { User, Role } = require("../models");

exports.listUsers = async (_req, res, next) => {
  try {
    const users = await User.findAll({
      attributes: { exclude: ["password_hash"] },
      include: [{ model: Role, as: "roles", through: { attributes: [] } }],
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
      include: [{ model: Role, as: "roles", through: { attributes: [] } }],
    });
    res.json({ success: true, data: user });
  } catch (error) {
    next(error);
  }
};

exports.assignRoles = async (req, res, next) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: "User not found" });
    const roleCodes = req.body.role_codes || [];
    const roles = await Role.findAll({ where: { code: roleCodes } });
    await user.setRoles(roles);
    return res.json({ success: true, message: "Roles updated" });
  } catch (error) {
    return next(error);
  }
};
