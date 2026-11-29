const express = require("express");
const { authenticateUser } = require("../middleware/auth");
const { listMyNotifications, markAsRead } = require("../controllers/notificationsController");

const router = express.Router();
router.get("/", authenticateUser, listMyNotifications);
router.patch("/:id/read", authenticateUser, markAsRead);

module.exports = router;
