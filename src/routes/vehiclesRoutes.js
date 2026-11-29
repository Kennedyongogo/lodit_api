const express = require("express");
const { authenticateUser, authorizeRoles } = require("../middleware/auth");
const { createVehicle, listVehicles, addVehicleDocument } = require("../controllers/vehiclesController");

const router = express.Router();
router.get("/", authenticateUser, listVehicles);
router.post("/", authenticateUser, authorizeRoles(["admin", "transporter_owner", "fleet_manager"]), createVehicle);
router.post("/:id/documents", authenticateUser, authorizeRoles(["admin", "transporter_owner", "fleet_manager"]), addVehicleDocument);

module.exports = router;
