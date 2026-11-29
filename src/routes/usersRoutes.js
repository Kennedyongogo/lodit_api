const express = require("express");
const { authenticateUser, authorizeRoles } = require("../middleware/auth");
const { listUsers, getMe, updateUserRole } = require("../controllers/usersController");
const { cacheGet } = require("../middleware/cache");

const router = express.Router();
router.get("/me", authenticateUser, cacheGet(30), getMe);
router.get("/", authenticateUser, authorizeRoles(["admin"]), cacheGet(30), listUsers);
router.patch("/:id/role", authenticateUser, authorizeRoles(["admin"]), updateUserRole);

module.exports = router;
