const { Dispute, Booking, Delivery } = require("../models");
const { notifyUser } = require("../services/notificationService");
const { round2 } = require("../services/policy");

const KINDS = ["damage", "loss", "late", "delivery_issue", "other"];
const STATUSES = ["open", "under_review", "approved", "rejected", "resolved"];
const INSURED_KINDS = ["damage", "loss"];

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

// POST /api/disputes  (customer)
exports.createDispute = async (req, res, next) => {
  try {
    const { booking_id, kind = "other", description = "", claimed_amount = null } = req.body;
    if (!KINDS.includes(kind)) throw httpError(400, "Choose a valid issue type");
    if (String(description).trim().length < 10) {
      throw httpError(400, "Describe what happened (at least 10 characters)");
    }

    const booking = await Booking.findByPk(booking_id);
    if (!booking) throw httpError(404, "Booking not found");
    if (booking.customer_id !== req.userId) throw httpError(403, "Access denied");

    const delivery = await Delivery.findOne({
      where: { booking_id: booking.id },
      order: [["created_at", "DESC"]],
    });

    const row = await Dispute.create({
      booking_id: booking.id,
      delivery_id: delivery?.id || null,
      customer_id: req.userId,
      kind,
      description: String(description).trim().slice(0, 2000),
      claimed_amount: claimed_amount != null ? round2(claimed_amount) : null,
      status: "open",
    });

    await notifyUser(req.userId, {
      type: "dispute_opened",
      title: "Issue received",
      body: `We received your report for ${booking.booking_number}. Our team will review it.`,
      metadata: { dispute_id: row.id, booking_id: booking.id },
    });
    res.status(201).json({ success: true, data: row });
  } catch (error) {
    next(error);
  }
};

// GET /api/disputes  (customers see their own, admins see all)
exports.listDisputes = async (req, res, next) => {
  try {
    const where = req.user.role === "admin" ? {} : { customer_id: req.userId };
    const rows = await Dispute.findAll({
      where,
      include: [{ model: Booking, as: "booking", attributes: ["booking_number", "insurance_selected", "insured_value"] }],
      order: [["created_at", "DESC"]],
      limit: 100,
    });
    res.json({ success: true, data: rows });
  } catch (error) {
    next(error);
  }
};

// PATCH /api/disputes/:id  (admin)
exports.updateDispute = async (req, res, next) => {
  try {
    const row = await Dispute.findByPk(req.params.id, {
      include: [{ model: Booking, as: "booking" }],
    });
    if (!row) throw httpError(404, "Dispute not found");

    const { status, approved_amount = null, resolution_notes = null } = req.body;
    if (status && !STATUSES.includes(status)) throw httpError(400, "Invalid status");
    const nextStatus = status || row.status;

    let approved = null;
    if (approved_amount != null && approved_amount !== "") {
      approved = round2(approved_amount);
      if (approved < 0) throw httpError(400, "Approved amount cannot be negative");
    }

    if (nextStatus === "approved" || (approved != null && approved > 0)) {
      if (INSURED_KINDS.includes(row.kind)) {
        if (!row.booking?.insurance_selected) {
          throw httpError(409, "Cargo insurance was not bought for this booking, so no payout is possible");
        }
        const cap = Number(row.booking.insured_value || 0);
        if (approved != null && approved > cap) {
          throw httpError(400, `Approved amount cannot exceed the insured value (KES ${cap.toLocaleString()})`);
        }
      }
    }

    await row.update({
      status: nextStatus,
      approved_amount: approved != null ? approved : row.approved_amount,
      resolution_notes: resolution_notes != null ? String(resolution_notes).slice(0, 2000) : row.resolution_notes,
      resolved_by: ["approved", "rejected", "resolved"].includes(nextStatus) ? req.userId : row.resolved_by,
      resolved_at: ["approved", "rejected", "resolved"].includes(nextStatus) ? new Date() : row.resolved_at,
    });

    await notifyUser(row.customer_id, {
      type: "dispute_updated",
      title: "Update on your report",
      body: `Your report for ${row.booking?.booking_number || "your booking"} is now ${nextStatus.replace("_", " ")}.`,
      metadata: { dispute_id: row.id },
      sms: nextStatus === "approved" || nextStatus === "rejected",
    });
    res.json({ success: true, data: row });
  } catch (error) {
    next(error);
  }
};
