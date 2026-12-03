const { Invoice, Booking } = require("../models");

// GET /api/invoices  (customers see their own, admins see all)
exports.listInvoices = async (req, res, next) => {
  try {
    const where = req.user.role === "admin" ? {} : { customer_id: req.userId };
    const rows = await Invoice.findAll({
      where,
      include: [{ model: Booking, as: "booking", attributes: ["booking_number", "status"] }],
      order: [["issued_at", "DESC"]],
      limit: 100,
    });
    res.json({ success: true, data: rows });
  } catch (error) {
    next(error);
  }
};

// GET /api/invoices/:id
exports.getInvoice = async (req, res, next) => {
  try {
    const row = await Invoice.findByPk(req.params.id, {
      include: [{ model: Booking, as: "booking", attributes: ["booking_number", "status", "currency"] }],
    });
    if (!row) return res.status(404).json({ success: false, message: "Invoice not found" });
    if (req.user.role !== "admin" && row.customer_id !== req.userId) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
    res.json({ success: true, data: row });
  } catch (error) {
    next(error);
  }
};
