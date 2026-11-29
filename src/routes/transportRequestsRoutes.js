const express = require("express");
const { authenticateUser, authorizeRoles } = require("../middleware/auth");
const { cacheGet } = require("../middleware/cache");
const {
  createTransportRequest,
  listTransportRequests,
  addCargoItem,
  estimateCargo,
} = require("../controllers/transportRequestsController");

const router = express.Router();
router.get("/", authenticateUser, cacheGet(30), listTransportRequests);
router.post("/", authenticateUser, authorizeRoles(["admin", "customer"]), createTransportRequest);
router.post("/:id/cargo-items", authenticateUser, authorizeRoles(["admin", "customer"]), addCargoItem);
router.post("/cargo-items/:cargoItemId/estimate", authenticateUser, estimateCargo);

module.exports = router;
