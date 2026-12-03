const express = require("express");
const { authenticateUser, authorizeRoles } = require("../middleware/auth");
const { cacheGet } = require("../middleware/cache");
const {
  onboardDriver,
  getMyDriverProfile,
  updateMyDriverProfile,
  listDrivers,
  getDriverById,
  updateDriverVerification,
} = require("../controllers/driversController");
const { getDriverMyStats } = require("../controllers/portalStatsController");

const router = express.Router();

router.post("/onboard", authenticateUser, onboardDriver);
router.get("/me", authenticateUser, cacheGet(20), getMyDriverProfile);
router.get("/me/stats", authenticateUser, authorizeRoles(["driver", "admin"]), getDriverMyStats);
router.patch("/me", authenticateUser, updateMyDriverProfile);

router.get("/", authenticateUser, authorizeRoles(["admin"]), listDrivers);
router.get("/:id", authenticateUser, authorizeRoles(["admin"]), getDriverById);
router.patch(
  "/:id/verification",
  authenticateUser,
  authorizeRoles(["admin"]),
  updateDriverVerification
);

module.exports = router;
