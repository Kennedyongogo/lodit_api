const express = require("express");
const { authenticateUser, authorizeRoles } = require("../middleware/auth");
const { createQuote, listQuotes, acceptQuote } = require("../controllers/quotesController");

const router = express.Router();
router.get("/", authenticateUser, listQuotes);
router.post("/", authenticateUser, authorizeRoles(["admin", "transporter_owner", "fleet_manager"]), createQuote);
router.patch("/:id/accept", authenticateUser, authorizeRoles(["admin", "customer"]), acceptQuote);

module.exports = router;
