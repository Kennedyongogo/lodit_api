const express = require("express");
const { authenticateUser } = require("../middleware/auth");
const { cacheGet } = require("../middleware/cache");
const { listMyNotifications, markAsRead } = require("../controllers/notificationsController");

const router = express.Router();
router.get("/", authenticateUser, cacheGet(20), listMyNotifications);
router.patch("/:id/read", authenticateUser, markAsRead);

module.exports = router;
