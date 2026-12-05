const express = require("express");
const { authenticateUser, authorizeRoles } = require("../middleware/auth");
const {
  onboardDriver,
  getMyDriverProfile,
  getSetupBootstrap,
  updateMyDriverProfile,
  listDrivers,
  getDriverById,
  updateDriverVerification,
} = require("../controllers/driversController");
const { getDriverMyStats } = require("../controllers/portalStatsController");

const router = express.Router();

router.post("/onboard", authenticateUser, onboardDriver);
/* No HTTP cache: verification status must reflect admin activation immediately. */
router.get("/me", authenticateUser, getMyDriverProfile);
router.get(
  "/setup-bootstrap",
  authenticateUser,
  authorizeRoles(["driver", "admin"]),
  getSetupBootstrap
);
router.get(
  "/me/stats",
  authenticateUser,
  authorizeRoles(["driver", "admin"]),
  getDriverMyStats
);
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
