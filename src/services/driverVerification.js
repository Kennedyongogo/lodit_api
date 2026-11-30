const { DriverProfile, Transporter, Vehicle, sequelize } = require("../models");

const VERIFICATION_STATUSES = ["pending", "verified", "rejected"];

function isVerifiedStatus(status) {
  return status === "verified";
}

async function getDriverProfileForUser(userId, options = {}) {
  return DriverProfile.findOne({
    where: { user_id: userId },
    ...options,
  });
}

async function assertDriverVerified(userId) {
  const profile = await getDriverProfileForUser(userId);
  if (!profile) {
    const error = new Error("Driver profile not found. Complete onboarding first.");
    error.status = 403;
    error.code = "DRIVER_ONBOARDING_REQUIRED";
    throw error;
  }
  if (!isVerifiedStatus(profile.verification_status)) {
    const error = new Error(
      profile.verification_status === "rejected"
        ? "Driver account was rejected. Contact support or update your setup for review."
        : "Driver account is pending admin verification."
    );
    error.status = 403;
    error.code = "DRIVER_VERIFICATION_REQUIRED";
    error.verification_status = profile.verification_status;
    throw error;
  }
  return profile;
}

async function applyDriverVerificationStatus(profile, verificationStatus, { transaction } = {}) {
  if (!VERIFICATION_STATUSES.includes(verificationStatus)) {
    const error = new Error("verification_status must be pending, verified, or rejected");
    error.status = 400;
    throw error;
  }

  const tx = transaction || (await sequelize.transaction());
  const ownsTx = !transaction;

  try {
    await profile.update({ verification_status: verificationStatus }, { transaction: tx });

    const transporterIds = new Set();
    if (profile.transporter_id) transporterIds.add(profile.transporter_id);

    const owned = await Transporter.findAll({
      where: { owner_user_id: profile.user_id },
      attributes: ["id"],
      transaction: tx,
    });
    owned.forEach((row) => transporterIds.add(row.id));

    if (transporterIds.size) {
      const ids = [...transporterIds];
      await Transporter.update(
        { verification_status: verificationStatus },
        {
          where: { id: ids },
          transaction: tx,
        }
      );
      await Vehicle.update(
        { verification_status: verificationStatus },
        {
          where: { transporter_id: ids },
          transaction: tx,
        }
      );
    }

    if (ownsTx) await tx.commit();
    return profile;
  } catch (error) {
    if (ownsTx) await tx.rollback();
    throw error;
  }
}

module.exports = {
  VERIFICATION_STATUSES,
  isVerifiedStatus,
  getDriverProfileForUser,
  assertDriverVerified,
  applyDriverVerificationStatus,
};
