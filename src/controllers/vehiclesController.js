const {
  Vehicle,
  VehicleType,
  VehicleDocument,
  VehicleAvailability,
  VehicleCostProfile,
  Transporter,
  DriverProfile,
  TransporterMember,
} = require("../models");

const DEFAULT_VEHICLE_TYPES = [
  { code: "pickup", name: "Pickup", min_payload_kg: 500, max_payload_kg: 1500 },
  { code: "van", name: "Van", min_payload_kg: 800, max_payload_kg: 2500 },
  { code: "light_truck", name: "Light truck", min_payload_kg: 2000, max_payload_kg: 5000 },
  { code: "lorry", name: "Lorry", min_payload_kg: 5000, max_payload_kg: 15000 },
  { code: "trailer", name: "Trailer / semi", min_payload_kg: 15000, max_payload_kg: 40000 },
];

async function resolveTransporterIdForUser(userId, requestedTransporterId) {
  if (requestedTransporterId) {
    const membership = await TransporterMember.findOne({
      where: { transporter_id: requestedTransporterId, user_id: userId, is_active: true },
    });
    const owned = await Transporter.findOne({
      where: { id: requestedTransporterId, owner_user_id: userId },
    });
    if (membership || owned) return requestedTransporterId;
    return null;
  }

  const owned = await Transporter.findOne({ where: { owner_user_id: userId, is_active: true } });
  if (owned) return owned.id;

  const profile = await DriverProfile.findOne({ where: { user_id: userId } });
  if (profile?.transporter_id) return profile.transporter_id;

  const membership = await TransporterMember.findOne({ where: { user_id: userId, is_active: true } });
  return membership ? membership.transporter_id : null;
}

exports.listVehicleTypes = async (_req, res, next) => {
  try {
    let rows = await VehicleType.findAll({
      where: { is_active: true },
      order: [["name", "ASC"]],
    });

    if (!rows.length) {
      await VehicleType.bulkCreate(
        DEFAULT_VEHICLE_TYPES.map((row) => ({ ...row, is_active: true })),
        { ignoreDuplicates: true }
      );
      rows = await VehicleType.findAll({
        where: { is_active: true },
        order: [["name", "ASC"]],
      });
    }

    return res.json({ success: true, data: rows });
  } catch (error) {
    return next(error);
  }
};

exports.upsertVehicleCostProfile = async (req, res, next) => {
  try {
    const vehicle = await Vehicle.findByPk(req.params.id);
    if (!vehicle) return res.status(404).json({ success: false, message: "Vehicle not found" });

    const allowedTransporterId = await resolveTransporterIdForUser(req.userId, vehicle.transporter_id);
    const isAdmin = req.user?.role === "admin";
    if (!isAdmin && !allowedTransporterId) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const payload = {
      fuel_consumption_km_per_liter: req.body.fuel_consumption_km_per_liter ?? null,
      driver_cost_per_trip: req.body.driver_cost_per_trip ?? null,
      maintenance_cost_per_km: req.body.maintenance_cost_per_km ?? null,
      tyre_cost_per_km: req.body.tyre_cost_per_km ?? null,
      depreciation_cost_per_km: req.body.depreciation_cost_per_km ?? null,
      target_margin_pct: req.body.target_margin_pct ?? null,
      min_trip_charge: req.body.min_trip_charge ?? null,
    };

    const existing = await VehicleCostProfile.findOne({ where: { vehicle_id: vehicle.id } });
    let profile;
    if (existing) {
      await existing.update(payload);
      profile = existing;
    } else {
      profile = await VehicleCostProfile.create({ vehicle_id: vehicle.id, ...payload });
    }

    return res.json({ success: true, data: profile });
  } catch (error) {
    return next(error);
  }
};

exports.createVehicle = async (req, res, next) => {
  try {
    const {
      vehicle_type_id,
      registration_number,
      make,
      model,
      year,
      color,
      fuel_type,
      payload_kg,
      cargo_volume_m3,
      fuel_consumption_km_per_liter,
      transporter_id,
    } = req.body;

    if (!vehicle_type_id || !registration_number) {
      return res.status(400).json({
        success: false,
        message: "vehicle_type_id and registration_number are required",
      });
    }

    const resolvedTransporterId = await resolveTransporterIdForUser(req.userId, transporter_id);
    if (!resolvedTransporterId) {
      return res.status(400).json({
        success: false,
        message: "No transporter linked. Complete driver onboarding first.",
        code: "TRANSPORTER_REQUIRED",
      });
    }

    const vehicleType = await VehicleType.findByPk(vehicle_type_id);
    if (!vehicleType) {
      return res.status(400).json({ success: false, message: "Invalid vehicle_type_id" });
    }

    const vehicle = await Vehicle.create({
      transporter_id: resolvedTransporterId,
      vehicle_type_id,
      registration_number: String(registration_number).trim().toUpperCase(),
      make: make || null,
      model: model || null,
      year: year || null,
      color: color || null,
      fuel_type: fuel_type || "diesel",
      payload_kg: payload_kg || null,
      cargo_volume_m3: cargo_volume_m3 || null,
      fuel_consumption_km_per_liter: fuel_consumption_km_per_liter || null,
      verification_status: "pending",
      is_active: true,
    });

    res.status(201).json({ success: true, data: vehicle });
  } catch (error) {
    next(error);
  }
};

exports.listVehicles = async (req, res, next) => {
  try {
    const where = {};
    if (req.query.mine === "true") {
      const transporterId = await resolveTransporterIdForUser(req.userId);
      if (!transporterId) return res.json({ success: true, data: [] });
      where.transporter_id = transporterId;
    }

    const rows = await Vehicle.findAll({
      where,
      include: [
        { model: VehicleType, as: "vehicle_type" },
        { model: Transporter, as: "transporter" },
        { model: VehicleDocument, as: "documents" },
        { model: VehicleAvailability, as: "availability_slots" },
      ],
      order: [["created_at", "DESC"]],
    });
    res.json({ success: true, data: rows });
  } catch (error) {
    next(error);
  }
};

exports.addVehicleDocument = async (req, res, next) => {
  try {
    const vehicle = await Vehicle.findByPk(req.params.id);
    if (!vehicle) return res.status(404).json({ success: false, message: "Vehicle not found" });

    const allowedTransporterId = await resolveTransporterIdForUser(req.userId, vehicle.transporter_id);
    const isAdmin = req.user.role === "admin";
    if (!isAdmin && !allowedTransporterId) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const doc = await VehicleDocument.create({ ...req.body, vehicle_id: vehicle.id });
    res.status(201).json({ success: true, data: doc });
  } catch (error) {
    next(error);
  }
};
