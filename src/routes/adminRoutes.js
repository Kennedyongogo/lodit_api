const express = require("express");
const { authenticateUser, authorizeRoles } = require("../middleware/auth");
const { getOperationsOverview } = require("../controllers/adminOperationsController");

const router = express.Router();

// Admin-only general operations map + analytics overview.
router.get("/operations-overview", authenticateUser, authorizeRoles(["admin"]), getOperationsOverview);

module.exports = router;
