const LoginOtp = require("../models/login.otp.model.js");
const { sendPasswordChangedMail } = require("../config/emailConfig.js");

/*
 * Change password from inside the admin / notice manager panel.
 * Only for a logged-in user, who must also enter the current password.
 *   POST .../change-password { currentPassword, newPassword }
 * Every other session of the account is signed out; the caller gets a new
 * token so it stays logged in. There is no public "forgot password" route.
 */

const PASSWORD_MIN_LENGTH = 10;
// bcrypt only uses the first 72 bytes of a password.
const PASSWORD_MAX_BYTES = 72;

/** Returns an error message, or null when the password is acceptable. */
const checkPasswordStrength = (password) => {
    if (typeof password !== "string" || !password) return "Enter a new password.";
    if (password.length < PASSWORD_MIN_LENGTH) {
        return `The new password must be at least ${PASSWORD_MIN_LENGTH} characters long.`;
    }
    if (Buffer.byteLength(password, "utf8") > PASSWORD_MAX_BYTES) {
        return "The new password is too long (maximum 72 characters).";
    }
    if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
        return "The new password must contain both letters and numbers.";
    }
    if (password.trim() !== password) {
        return "The new password cannot start or end with a space.";
    }
    return null;
};

/**
 * True when a JWT was issued before the account's last password change,
 * i.e. the session must not be accepted any more.
 */
const issuedBeforePasswordChange = (decoded, user) => {
    if (!user || !user.password_changed_at || typeof decoded.iat !== "number") return false;
    return decoded.iat < Math.floor(new Date(user.password_changed_at).getTime() / 1000);
};

/**
 * Route handler; must run after the auth middleware that sets req.user.
 * @param {"admin"|"noticer"} accountType
 * @param {import("mongoose").Model} Model  Admin or AdminNoticer
 */
const makeChangePasswordHandler = (accountType, Model) => async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body || {};
        if (typeof currentPassword !== "string" || !currentPassword) {
            return res.status(400).json({ success: false, message: "Enter your current password." });
        }
        const weak = checkPasswordStrength(newPassword);
        if (weak) return res.status(400).json({ success: false, message: weak });

        const account = await Model.findById(req.user._id).select("+password");
        if (!account) {
            return res.status(400).json({ success: false, message: "Account not found." });
        }
        // 400, not 401: a wrong current password must not log the user out.
        if (!(await account.comparePassword(currentPassword))) {
            return res.status(400).json({ success: false, message: "The current password is incorrect." });
        }
        if (currentPassword === newPassword || (await account.comparePassword(newPassword))) {
            return res.status(400).json({
                success: false,
                message: "The new password must be different from the current one.",
            });
        }

        account.password = newPassword; // hashed by the model's pre-save hook
        account.password_changed_at = new Date();
        account.resetPasswordToken = undefined;
        account.resetPasswordExpires = undefined;
        await account.save();

        // Pending login codes for the old password are no longer valid.
        await LoginOtp.deleteMany({ account_type: accountType, account_id: account._id });

        sendPasswordChangedMail(account.email, account.name, { ip: req.ip }).catch((err) =>
            console.error("Failed to send password changed email:", err.message),
        );

        return res.status(200).json({
            success: true,
            message: "Password changed. Other devices have been signed out.",
            token: account.generateAuthToken(),
        });
    } catch (error) {
        console.error(`Change password (${accountType}) failed:`, error);
        return res.status(500).json({ success: false, message: "An error occurred while changing the password" });
    }
};

module.exports = {
    makeChangePasswordHandler,
    issuedBeforePasswordChange,
    checkPasswordStrength,
    PASSWORD_MIN_LENGTH,
};
