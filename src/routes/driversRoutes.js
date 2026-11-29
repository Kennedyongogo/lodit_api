const express = require("express");
const { authenticateUser } = require("../middleware/auth");
const { cacheGet } = require("../middleware/cache");
const {
  onboardDriver,
  getMyDriverProfile,
  updateMyDriverProfile,
} = require("../controllers/driversController");

const router = express.Router();

router.post("/onboard", authenticateUser, onboardDriver);
router.get("/me", authenticateUser, cacheGet(20), getMyDriverProfile);
router.patch("/me", authenticateUser, updateMyDriverProfile);

module.exports = router;
