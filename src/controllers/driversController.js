const {
  User,
  DriverProfile,
  Transporter,
  TransporterMember,
  Vehicle,
  VehicleType,
  VehicleCostProfile,
  sequelize,
} = require("../models");

async function loadDriverBundle(userId) {
  return User.findByPk(userId, {
    attributes: { exclude: ["password_hash"] },
    include: [
      {
        model: DriverProfile,
        as: "driver_profile",
        include: [{ model: Transporter, as: "transporter" }],
      },
      {
        model: Transporter,
        as: "owned_transporters",
        include: [
          {
            model: Vehicle,
            as: "vehicles",
            include: [
              { model: VehicleType, as: "vehicle_type" },
              { model: VehicleCostProfile, as: "cost_profile" },
            ],
          },
        ],
      },
    ],
  });
}

/** After login: become a driver with license details. */
exports.onboardDriver = async (req, res, next) => {
  const transaction = await sequelize.transaction();
  try {
    const {
      license_number,
      license_class,
      license_expiry_date,
      id_number,
      years_experience,
      emergency_contact_name,
      emergency_contact_phone,
      create_individual_transporter = true,
      transporter_legal_name,
    } = req.body;

    if (!license_number) {
      await transaction.rollback();
      return res.status(400).json({ success: false, message: "license_number is required" });
    }

    const existingProfile = await DriverProfile.findOne({
      where: { user_id: req.userId },
      transaction,
    });
    if (existingProfile) {
      await transaction.rollback();
      return res.status(409).json({ success: false, message: "Driver profile already exists" });
    }

    const licenseTaken = await DriverProfile.findOne({
      where: { license_number: String(license_number).trim() },
      transaction,
    });
    if (licenseTaken) {
      await transaction.rollback();
      return res.status(409).json({ success: false, message: "license_number already in use" });
    }

    const user = await User.findByPk(req.userId, { transaction });
    if (!user) {
      await transaction.rollback();
      return res.status(404).json({ success: false, message: "User not found" });
    }

    if (user.role === "admin") {
      await transaction.rollback();
      return res.status(400).json({ success: false, message: "Admin accounts cannot become drivers" });
    }

    let transporter = null;
    if (create_individual_transporter) {
      transporter = await Transporter.create(
        {
          type: "individual",
          legal_name: transporter_legal_name || user.full_name,
          display_name: user.full_name,
          owner_user_id: user.id,
          support_phone: user.phone,
          support_email: user.email,
          verification_status: "pending",
          is_active: true,
        },
        { transaction }
      );

      await TransporterMember.create(
        {
          transporter_id: transporter.id,
          user_id: user.id,
          member_role: "owner",
          is_active: true,
        },
        { transaction }
      );
    }

    const profile = await DriverProfile.create(
      {
        user_id: user.id,
        transporter_id: transporter ? transporter.id : null,
        license_number: String(license_number).trim(),
        license_class: license_class || null,
        license_expiry_date: license_expiry_date || null,
        id_number: id_number || null,
        years_experience: years_experience || null,
        emergency_contact_name: emergency_contact_name || null,
        emergency_contact_phone: emergency_contact_phone || null,
        verification_status: "pending",
        is_active: true,
      },
      { transaction }
    );

    await user.update({ role: "driver" }, { transaction });

    await transaction.commit();

    const bundle = await loadDriverBundle(user.id);
    return res.status(201).json({
      success: true,
      message: "Driver onboarding started. Add vehicles next, then await verification.",
      data: {
        user: bundle,
        driver_profile: profile,
        transporter,
      },
    });
  } catch (error) {
    await transaction.rollback();
    return next(error);
  }
};

exports.getMyDriverProfile = async (req, res, next) => {
  try {
    const bundle = await loadDriverBundle(req.userId);
    if (!bundle?.driver_profile) {
      return res.status(404).json({
        success: false,
        message: "Driver profile not found. Complete onboarding first.",
        code: "DRIVER_ONBOARDING_REQUIRED",
      });
    }
    return res.json({ success: true, data: bundle });
  } catch (error) {
    return next(error);
  }
};

exports.updateMyDriverProfile = async (req, res, next) => {
  try {
    const profile = await DriverProfile.findOne({ where: { user_id: req.userId } });
    if (!profile) {
      return res.status(404).json({ success: false, message: "Driver profile not found" });
    }

    const allowed = [
      "license_class",
      "license_expiry_date",
      "id_number",
      "years_experience",
      "emergency_contact_name",
      "emergency_contact_phone",
    ];
    const updates = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    }

    if (req.body.license_number && req.body.license_number !== profile.license_number) {
      const taken = await DriverProfile.findOne({
        where: { license_number: String(req.body.license_number).trim() },
      });
      if (taken) {
        return res.status(409).json({ success: false, message: "license_number already in use" });
      }
      updates.license_number = String(req.body.license_number).trim();
      updates.verification_status = "pending";
    }

    await profile.update(updates);
    const bundle = await loadDriverBundle(req.userId);
    return res.json({ success: true, data: bundle });
  } catch (error) {
    return next(error);
  }
};
