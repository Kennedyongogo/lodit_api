const express = require("express");
const { authenticateUser, authorizeRoles } = require("../middleware/auth");
const { updateMyLocation, getMapPresence } = require("../controllers/mapController");

const router = express.Router();

router.get("/presence", authenticateUser, authorizeRoles(["admin", "customer", "driver"]), getMapPresence);
router.patch("/me/location", authenticateUser, authorizeRoles(["admin", "customer", "driver"]), updateMyLocation);

module.exports = router;
