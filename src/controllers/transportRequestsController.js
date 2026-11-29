const { TransportRequest, CargoItem, CargoEstimate, CargoImage, Route, Quote } = require("../models");
const { estimateCargoWithPython } = require("../services/cargoEstimatorService");

function createRequestNumber() {
  return `LR-${Date.now()}`;
}

exports.createTransportRequest = async (req, res, next) => {
  try {
    const row = await TransportRequest.create({
      ...req.body,
      customer_id: req.userId,
      request_number: req.body.request_number || createRequestNumber(),
    });
    res.status(201).json({ success: true, data: row });
  } catch (error) {
    next(error);
  }
};

exports.listTransportRequests = async (req, res, next) => {
  try {
    const where = req.query.mine === "true" ? { customer_id: req.userId } : {};
    const rows = await TransportRequest.findAll({
      where,
      include: [
        {
          model: CargoItem,
          as: "cargo_items",
          include: [
            { model: CargoImage, as: "images" },
            { model: CargoEstimate, as: "estimates" },
          ],
        },
        { model: Route, as: "routes" },
        { model: Quote, as: "quotes" },
      ],
      order: [["created_at", "DESC"]],
    });
    res.json({ success: true, data: rows });
  } catch (error) {
    next(error);
  }
};

exports.addCargoItem = async (req, res, next) => {
  try {
    const requestRow = await TransportRequest.findByPk(req.params.id);
    if (!requestRow) return res.status(404).json({ success: false, message: "Transport request not found" });
    const item = await CargoItem.create({ ...req.body, transport_request_id: requestRow.id });
    res.status(201).json({ success: true, data: item });
  } catch (error) {
    next(error);
  }
};

exports.estimateCargo = async (req, res, next) => {
  try {
    const cargoItem = await CargoItem.findByPk(req.params.cargoItemId);
    if (!cargoItem) return res.status(404).json({ success: false, message: "Cargo item not found" });
    const result = await estimateCargoWithPython({
      item_name: cargoItem.item_name || req.body.item_name || "cargo",
      quantity: cargoItem.quantity || req.body.quantity || 1,
    });

    const estimate = await CargoEstimate.create({
      cargo_item_id: cargoItem.id,
      ...result,
      source: "ai",
    });
    res.status(201).json({ success: true, data: estimate });
  } catch (error) {
    next(error);
  }
};
