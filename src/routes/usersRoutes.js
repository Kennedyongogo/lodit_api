const express = require("express");
const { authenticateUser, authorizeRoles } = require("../middleware/auth");
const { listUsers, getMe, assignRoles } = require("../controllers/usersController");

const router = express.Router();
router.get("/me", authenticateUser, getMe);
router.get("/", authenticateUser, authorizeRoles(["admin"]), listUsers);
router.patch("/:id/roles", authenticateUser, authorizeRoles(["admin"]), assignRoles);

module.exports = router;
