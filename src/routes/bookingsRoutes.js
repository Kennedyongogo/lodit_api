const express = require("express");
const { authenticateUser, authorizeRoles } = require("../middleware/auth");
const { cacheGet } = require("../middleware/cache");
const { createBooking, listBookings, updateBookingStatus } = require("../controllers/bookingsController");

const router = express.Router();
router.get("/", authenticateUser, cacheGet(30), listBookings);
router.post("/", authenticateUser, authorizeRoles(["admin", "customer"]), createBooking);
router.patch("/:id/status", authenticateUser, authorizeRoles(["admin", "driver"]), updateBookingStatus);

module.exports = router;
