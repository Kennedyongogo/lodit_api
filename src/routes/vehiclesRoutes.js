const express = require("express");
const { authenticateUser, authorizeRoles } = require("../middleware/auth");
const { cacheGet } = require("../middleware/cache");
const {
  createVehicle,
  listVehicles,
  listVehicleTypes,
  upsertVehicleCostProfile,
  addVehicleDocument,
} = require("../controllers/vehiclesController");

const router = express.Router();
router.get("/types", authenticateUser, cacheGet(120), listVehicleTypes);
router.get("/", authenticateUser, cacheGet(45), listVehicles);
router.post("/", authenticateUser, authorizeRoles(["admin", "driver"]), createVehicle);
router.put(
  "/:id/cost-profile",
  authenticateUser,
  authorizeRoles(["admin", "driver"]),
  upsertVehicleCostProfile
);
router.post("/:id/documents", authenticateUser, authorizeRoles(["admin", "driver"]), addVehicleDocument);

module.exports = router;
