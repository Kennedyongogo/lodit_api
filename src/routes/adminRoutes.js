const express = require("express");
const { authenticateUser, authorizeRoles } = require("../middleware/auth");
const { getOperationsOverview } = require("../controllers/adminOperationsController");
const {
  getCommission,
  updateCommission,
  getRevenueFlow,
  getFinanceOverview,
} = require("../controllers/adminFinanceController");

const router = express.Router();
const adminOnly = [authenticateUser, authorizeRoles(["admin"])];

// Admin-only general operations map + analytics overview.
router.get("/operations-overview", ...adminOnly, getOperationsOverview);

// Finance: commission split + revenue flow monitor
router.get("/finance/overview", ...adminOnly, getFinanceOverview);
router.get("/finance/commission", ...adminOnly, getCommission);
router.put("/finance/commission", ...adminOnly, updateCommission);
router.get("/finance/revenue-flow", ...adminOnly, getRevenueFlow);

module.exports = router;
