const express = require("express");
const { registerAdminNoticer, loginAdminNoticer, verifyNoticerLoginOtp, getAllAdminNoticer, deleteAdminNoticer } = require("../controllers/admin.noticer.controller");
const adminMiddleware = require('../middlewares/admin.auth.middleware.js');
const { loginLimiter, resetRequestLimiter, resetVerifyLimiter } = require("../middlewares/security.js");
const { makePasswordResetHandlers } = require("../utils/passwordReset.js");
const AdminNoticer = require("../models/admin.noticer.model.js");

const noticerPasswordReset = makePasswordResetHandlers("noticer", AdminNoticer);

const router = express.Router();

// Route for registering an admin noticer
router.post("/register", adminMiddleware.authAdmin, registerAdminNoticer);

// Route for logging in an admin noticer
router.post("/login", loginLimiter, loginAdminNoticer);
router.post("/login/verify-otp", loginLimiter, verifyNoticerLoginOtp);
router.post("/forgot-password", resetRequestLimiter, noticerPasswordReset.forgotPassword);
router.post("/reset-password", resetVerifyLimiter, noticerPasswordReset.resetPassword);

// Route for getting all admin noticers
router.get("/all", adminMiddleware.authAdmin, getAllAdminNoticer);

// Route for deleting an admin noticer
router.delete("/:id", adminMiddleware.authAdmin, deleteAdminNoticer);

module.exports = router;
