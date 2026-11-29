const express = require("express");
const { authenticateUser, authorizeRoles } = require("../middleware/auth");
const { createBooking, listBookings, updateBookingStatus } = require("../controllers/bookingsController");

const router = express.Router();
router.get("/", authenticateUser, listBookings);
router.post("/", authenticateUser, authorizeRoles(["admin", "customer"]), createBooking);
router.patch("/:id/status", authenticateUser, authorizeRoles(["admin", "transporter_owner", "fleet_manager"]), updateBookingStatus);

module.exports = router;
