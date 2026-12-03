const express = require("express");
const { authenticateUser, authorizeRoles } = require("../middleware/auth");
const { updateMyLocation, getMapPresence, searchPlaces } = require("../controllers/mapController");

const router = express.Router();

router.get("/search", searchPlaces);
router.get("/presence", authenticateUser, authorizeRoles(["admin", "customer", "driver"]), getMapPresence);
router.patch("/me/location", authenticateUser, authorizeRoles(["admin", "customer", "driver"]), updateMyLocation);

module.exports = router;
