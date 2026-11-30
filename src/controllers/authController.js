const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { User, DriverProfile } = require("../models");
const config = require("../config/config");

function serializeUser(user, driverProfile = null) {
  const verificationStatus = driverProfile?.verification_status || null;
  return {
    id: user.id,
    email: user.email,
    full_name: user.full_name,
    phone: user.phone,
    role: user.role,
    profile_image_url: user.profile_image_url || null,
    has_driver_profile: Boolean(driverProfile),
    driver_onboarding_complete: Boolean(driverProfile && driverProfile.license_number),
    verification_status: verificationStatus,
    driver_verified: verificationStatus === "verified",
  };
}

exports.register = async (req, res, next) => {
  try {
    const { email, password, full_name, phone, role: requestedRole } = req.body;
    if (!email || !password || !full_name || !phone) {
      return res.status(400).json({
        success: false,
        message: "full_name, email, password and phone are required",
      });
    }

    const role = requestedRole === "driver" ? "driver" : "customer";

    const existing = await User.findOne({ where: { email: String(email).trim().toLowerCase() } });
    if (existing) return res.status(409).json({ success: false, message: "Email already exists" });

    const password_hash = await bcrypt.hash(password, 10);
    const user = await User.create({
      email: String(email).trim().toLowerCase(),
      password_hash,
      full_name: String(full_name).trim(),
      phone: String(phone).trim(),
      role,
      account_status: "active",
      is_active: true,
    });

    return res.status(201).json({
      success: true,
      message:
        role === "driver"
          ? "Driver account created. Sign in to complete your profile and vehicle setup."
          : "Customer account created. You can log in now.",
      data: serializeUser(user),
    });
  } catch (error) {
    return next(error);
  }
};

exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, message: "email and password are required" });
    }

    const user = await User.findOne({
      where: { email: String(email).trim().toLowerCase() },
      include: [{ model: DriverProfile, as: "driver_profile" }],
    });
    if (!user) return res.status(401).json({ success: false, message: "Invalid credentials" });

    const ok = await bcrypt.compare(password || "", user.password_hash);
    if (!ok) return res.status(401).json({ success: false, message: "Invalid credentials" });

    if (!user.is_active || user.account_status === "suspended" || user.account_status === "closed") {
      return res.status(401).json({ success: false, message: "Account is not active" });
    }

    const token = jwt.sign({ id: user.id, type: "user" }, config.jwtSecret, { expiresIn: "7d" });
    await user.update({ last_login: new Date(), last_login_ip: req.ip });

    return res.json({
      success: true,
      token,
      user: serializeUser(user, user.driver_profile),
    });
  } catch (error) {
    return next(error);
  }
};
