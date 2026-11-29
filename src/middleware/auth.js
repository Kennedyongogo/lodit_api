const jwt = require("jsonwebtoken");
const { User, Role } = require("../models");
const config = require("../config/config");

async function loadUserWithRoles(userId) {
  return User.findByPk(userId, {
    attributes: { exclude: ["password_hash"] },
    include: [{ model: Role, as: "roles", through: { attributes: [] } }],
  });
}

exports.authenticateUser = async (req, res, next) => {
  const authHeader = req.header("Authorization");
  const token = authHeader && authHeader.split(" ")[1];
  if (!token) return res.status(401).json({ success: false, message: "Access denied" });

  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    if (decoded.type !== "user") return res.status(401).json({ success: false, message: "Invalid token type" });

    const user = await loadUserWithRoles(decoded.id);
    if (!user || !user.is_active || user.account_status !== "active") {
      return res.status(401).json({ success: false, message: "Invalid or inactive account" });
    }

    req.userId = user.id;
    req.user = user;
    req.userType = "user";
    return next();
  } catch (_error) {
    return res.status(401).json({ success: false, message: "Invalid token" });
  }
};

exports.authenticateToken = exports.authenticateUser;
exports.authenticateAdmin = exports.authenticateUser;

exports.authorizeRoles = (roleCodes = []) => {
  return (req, res, next) => {
    if (!req.user) return res.status(403).json({ success: false, message: "Access denied" });
    const userRoleCodes = (req.user.roles || []).map((role) => role.code);
    const allowed = roleCodes.some((code) => userRoleCodes.includes(code));
    if (!allowed) return res.status(403).json({ success: false, message: "Access denied" });
    return next();
  };
};

exports.requireAdmin = exports.authorizeRoles(["admin"]);
exports.requireAdminOrHigher = exports.requireAdmin;

exports.optionalAuth = async (req, _res, next) => {
  const authHeader = req.header("Authorization");
  const token = authHeader && authHeader.split(" ")[1];
  if (!token) return next();
  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    if (decoded.type === "user") {
      const user = await loadUserWithRoles(decoded.id);
      if (user && user.is_active) {
        req.userId = user.id;
        req.user = user;
        req.userType = "user";
      }
    }
  } catch (_error) {
    // no-op
  }
  return next();
};
