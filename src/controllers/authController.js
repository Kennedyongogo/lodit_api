const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { User, Role } = require("../models");
const config = require("../config/config");

exports.register = async (req, res, next) => {
  try {
    const { email, password, full_name, phone } = req.body;
    if (!email || !password || !full_name) {
      return res.status(400).json({ success: false, message: "email, password, full_name are required" });
    }
    const existing = await User.findOne({ where: { email } });
    if (existing) return res.status(409).json({ success: false, message: "Email already exists" });

    const password_hash = await bcrypt.hash(password, 10);
    const user = await User.create({
      email,
      password_hash,
      full_name,
      phone: phone || null,
      account_status: "active",
      is_active: true,
    });

    const customerRole = await Role.findOne({ where: { code: "customer" } });
    if (customerRole) await user.addRole(customerRole);

    return res.status(201).json({ success: true, data: { id: user.id, email: user.email, full_name: user.full_name } });
  } catch (error) {
    return next(error);
  }
};

exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({
      where: { email },
      include: [{ model: Role, as: "roles", through: { attributes: [] } }],
    });
    if (!user) return res.status(401).json({ success: false, message: "Invalid credentials" });

    const ok = await bcrypt.compare(password || "", user.password_hash);
    if (!ok) return res.status(401).json({ success: false, message: "Invalid credentials" });

    const token = jwt.sign({ id: user.id, type: "user" }, config.jwtSecret, { expiresIn: "7d" });
    await user.update({ last_login: new Date(), last_login_ip: req.ip });

    return res.json({
      success: true,
      token,
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        roles: (user.roles || []).map((role) => role.code),
      },
    });
  } catch (error) {
    return next(error);
  }
};
