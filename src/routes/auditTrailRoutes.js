const express = require("express");
const router = express.Router();
const { listAuditTrails, getAuditTrailById } = require("../controllers/auditTrailController");
const { authenticateUser, authorizeRoles, ADMIN_PORTAL_API_ROLES } = require("../middleware/auth");
const { errorHandler } = require("../middleware/errorHandler");

router.get("/", authenticateUser, authorizeRoles(ADMIN_PORTAL_API_ROLES), listAuditTrails);
router.get("/:id", authenticateUser, authorizeRoles(ADMIN_PORTAL_API_ROLES), getAuditTrailById);

router.use(errorHandler);

module.exports = router;
