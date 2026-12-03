const express = require("express");
const { authenticateUser, authorizeRoles } = require("../middleware/auth");
const {
  getDriverJobs,
  acceptJobOffer,
  declineJobOffer,
  getJobRoute,
  getCustomerActiveJobs,
} = require("../controllers/jobsController");

const router = express.Router();
const driverOnly = [authenticateUser, authorizeRoles(["driver"])];
const customerOnly = [authenticateUser, authorizeRoles(["customer"])];

router.get("/driver", ...driverOnly, getDriverJobs);
router.get("/offers/:id/route", ...driverOnly, getJobRoute);
router.post("/offers/:id/accept", ...driverOnly, acceptJobOffer);
router.post("/offers/:id/decline", ...driverOnly, declineJobOffer);
router.get("/customer/active", ...customerOnly, getCustomerActiveJobs);

module.exports = router;
