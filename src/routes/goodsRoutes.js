const express = require("express");
const { authenticateUser } = require("../middleware/auth");
const { listGoods } = require("../controllers/goodsController");

const router = express.Router();
router.get("/", authenticateUser, listGoods);

module.exports = router;
