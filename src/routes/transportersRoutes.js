const express = require("express");
const { authenticateUser, authorizeRoles } = require("../middleware/auth");
const {
  createTransporter,
  listTransporters,
  addMember,
} = require("../controllers/transportersController");

const router = express.Router();
router.get("/", authenticateUser, listTransporters);
router.post("/", authenticateUser, authorizeRoles(["admin", "transporter_owner"]), createTransporter);
router.post("/:id/members", authenticateUser, authorizeRoles(["admin", "transporter_owner"]), addMember);

module.exports = router;
