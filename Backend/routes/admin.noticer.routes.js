const express = require("express");
const { registerAdminNoticer, loginAdminNoticer, verifyNoticerLoginOtp, getAllAdminNoticer, deleteAdminNoticer } = require("../controllers/admin.noticer.controller");
const adminMiddleware = require('../middlewares/admin.auth.middleware.js');
const { loginLimiter, changePasswordLimiter } = require("../middlewares/security.js");
const { makeChangePasswordHandler } = require("../utils/passwordChange.js");
const { authAdminNoticer } = require("../middlewares/admin.noticer.auth.middleware.js");
const AdminNoticer = require("../models/admin.noticer.model.js");

const router = express.Router();

// Route for registering an admin noticer
router.post("/register", adminMiddleware.authAdmin, registerAdminNoticer);

// Route for logging in an admin noticer
router.post("/login", loginLimiter, loginAdminNoticer);
router.post("/login/verify-otp", loginLimiter, verifyNoticerLoginOtp);
router.post(
    "/change-password",
    changePasswordLimiter,
    authAdminNoticer,
    makeChangePasswordHandler("noticer", AdminNoticer),
);

// Route for getting all admin noticers
router.get("/all", adminMiddleware.authAdmin, getAllAdminNoticer);

// Route for deleting an admin noticer
router.delete("/:id", adminMiddleware.authAdmin, deleteAdminNoticer);

module.exports = router;
