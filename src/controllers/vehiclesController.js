const { Vehicle, VehicleType, VehicleDocument, VehicleAvailability, Transporter } = require("../models");

exports.createVehicle = async (req, res, next) => {
  try {
    const vehicle = await Vehicle.create(req.body);
    res.status(201).json({ success: true, data: vehicle });
  } catch (error) {
    next(error);
  }
};

exports.listVehicles = async (_req, res, next) => {
  try {
    const rows = await Vehicle.findAll({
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
    const doc = await VehicleDocument.create({ ...req.body, vehicle_id: vehicle.id });
    res.status(201).json({ success: true, data: doc });
  } catch (error) {
    next(error);
  }
};
