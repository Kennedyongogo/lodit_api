const express = require("express");
const { authenticateUser, authorizeRoles } = require("../middleware/auth");
const { cacheGet } = require("../middleware/cache");
const { uploadVehicleFile } = require("../middleware/upload");
const {
  createVehicle,
  updateVehicle,
  listVehicles,
  listVehicleTypes,
  upsertVehicleCostProfile,
  uploadVehicleImage,
  deleteVehicleImage,
  addVehicleDocument,
} = require("../controllers/vehiclesController");

const router = express.Router();
router.get("/types", authenticateUser, cacheGet(120), listVehicleTypes);
router.get("/", authenticateUser, cacheGet(45), listVehicles);
router.post("/", authenticateUser, authorizeRoles(["admin", "driver"]), createVehicle);
router.patch("/:id", authenticateUser, authorizeRoles(["admin", "driver"]), updateVehicle);
router.put(
  "/:id/cost-profile",
  authenticateUser,
  authorizeRoles(["admin", "driver"]),
  upsertVehicleCostProfile
);
router.post(
  "/:id/image",
  authenticateUser,
  authorizeRoles(["admin", "driver"]),
  uploadVehicleFile.single("image"),
  uploadVehicleImage
);
router.delete(
  "/:id/image",
  authenticateUser,
  authorizeRoles(["admin", "driver"]),
  deleteVehicleImage
);
router.post(
  "/:id/documents",
  authenticateUser,
  authorizeRoles(["admin", "driver"]),
  uploadVehicleFile.single("document"),
  addVehicleDocument
);

module.exports = router;
