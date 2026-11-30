const { Booking, Quote, Payment, Delivery, TrackingEvent } = require("../models");
const { assertDriverVerified } = require("../services/driverVerification");

function createBookingNumber() {
  return `LB-${Date.now()}`;
}

exports.createBooking = async (req, res, next) => {
  try {
    const quote = await Quote.findByPk(req.body.quote_id);
    if (!quote) return res.status(404).json({ success: false, message: "Quote not found" });
    const booking = await Booking.create({
      ...req.body,
      booking_number: req.body.booking_number || createBookingNumber(),
      customer_id: req.body.customer_id || req.userId,
      transporter_id: req.body.transporter_id || quote.transporter_id,
      vehicle_id: req.body.vehicle_id || quote.vehicle_id,
      total_amount: req.body.total_amount || quote.total_amount,
    });
    await quote.update({ status: "accepted" });
    res.status(201).json({ success: true, data: booking });
  } catch (error) {
    next(error);
  }
};

exports.listBookings = async (_req, res, next) => {
  try {
    const rows = await Booking.findAll({
      include: [
        { model: Quote, as: "quote" },
        { model: Payment, as: "payments" },
        { model: Delivery, as: "deliveries" },
        { model: TrackingEvent, as: "tracking_events" },
      ],
      order: [["created_at", "DESC"]],
    });
    res.json({ success: true, data: rows });
  } catch (error) {
    next(error);
  }
};

exports.updateBookingStatus = async (req, res, next) => {
  try {
    if (req.user?.role === "driver") {
      await assertDriverVerified(req.userId);
    }

    const row = await Booking.findByPk(req.params.id);
    if (!row) return res.status(404).json({ success: false, message: "Booking not found" });
    await row.update({ status: req.body.status });
    res.json({ success: true, data: row });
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
