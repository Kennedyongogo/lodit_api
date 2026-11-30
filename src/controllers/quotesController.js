const { Quote, TransportRequest, Vehicle, Transporter, FuelPrice } = require("../models");
const { assertDriverVerified } = require("../services/driverVerification");

function createQuoteNumber() {
  return `LQ-${Date.now()}`;
}

exports.createQuote = async (req, res, next) => {
  try {
    if (req.user?.role === "driver") {
      await assertDriverVerified(req.userId);
    }

    const totalAmount = Number(req.body.total_amount || 0);
    const row = await Quote.create({
      ...req.body,
      quote_number: req.body.quote_number || createQuoteNumber(),
      total_amount: totalAmount,
    });
    await TransportRequest.update({ status: "quoted" }, { where: { id: row.transport_request_id } });
    res.status(201).json({ success: true, data: row });
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
        code: error.code,
        verification_status: error.verification_status,
      });
    }
    next(error);
  }
};

exports.listQuotes = async (_req, res, next) => {
  try {
    const rows = await Quote.findAll({
      include: [
        { model: TransportRequest, as: "transport_request" },
        { model: Vehicle, as: "vehicle" },
        { model: Transporter, as: "transporter" },
        { model: FuelPrice, as: "fuel_price" },
      ],
      order: [["created_at", "DESC"]],
    });
    res.json({ success: true, data: rows });
  } catch (error) {
    next(error);
  }
};

exports.acceptQuote = async (req, res, next) => {
  try {
    const row = await Quote.findByPk(req.params.id);
    if (!row) return res.status(404).json({ success: false, message: "Quote not found" });
    await row.update({ status: "accepted" });
    res.json({ success: true, data: row });
  } catch (error) {
    next(error);
  }
};
