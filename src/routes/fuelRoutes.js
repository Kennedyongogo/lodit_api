const express = require("express");
const { authenticateUser, authorizeRoles } = require("../middleware/auth");
const { syncLatestFuelPrices, listFuelPrices } = require("../controllers/fuelController");

const router = express.Router();
router.get("/", authenticateUser, listFuelPrices);
router.post("/sync", authenticateUser, authorizeRoles(["admin"]), syncLatestFuelPrices);

module.exports = router;
