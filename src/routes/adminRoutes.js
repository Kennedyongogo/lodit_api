const express = require("express");
const { authenticateUser, authorizeRoles } = require("../middleware/auth");
const { getOperationsOverview } = require("../controllers/adminOperationsController");
const {
  getCommission,
  updateCommission,
  getRevenueFlow,
  getFinanceOverview,
} = require("../controllers/adminFinanceController");
const {
  listOpsDeliveries,
  getOpsDelivery,
  listDeletionRequests,
  updateDeletionRequest,
} = require("../controllers/adminOpsController");

const router = express.Router();
const adminOnly = [authenticateUser, authorizeRoles(["admin"])];

// Admin-only general operations map + analytics overview.
router.get("/operations-overview", ...adminOnly, getOperationsOverview);

// Delivery ops desk + account deletion queue
router.get("/ops/deliveries", ...adminOnly, listOpsDeliveries);
router.get("/ops/deliveries/:bookingId", ...adminOnly, getOpsDelivery);
router.get("/ops/deletion-requests", ...adminOnly, listDeletionRequests);
router.patch("/ops/deletion-requests/:userId", ...adminOnly, updateDeletionRequest);

// Finance: commission split + revenue flow monitor
router.get("/finance/overview", ...adminOnly, getFinanceOverview);
router.get("/finance/commission", ...adminOnly, getCommission);
router.put("/finance/commission", ...adminOnly, updateCommission);
router.get("/finance/revenue-flow", ...adminOnly, getRevenueFlow);

module.exports = router;
