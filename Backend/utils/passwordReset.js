const crypto = require("crypto");
const LoginOtp = require("../models/login.otp.model.js");
const { sha256 } = require("./loginOtp.js");
const {
    sendPasswordResetCodeMail,
    sendPasswordChangedMail,
} = require("../config/emailConfig.js");

/*
 * Password reset with an emailed code:
 *   1. POST .../forgot-password { email }
 *      -> always the same answer, whether the account exists or not, so the
 *         form cannot be used to find out which emails have accounts.
 *         If it exists, a 6-digit code is emailed.
 *   2. POST .../reset-password { email, otp, newPassword }
 *      -> checks the code (5 tries, 10 minutes, one use) and sets the new
 *         password. Every existing session of that account is signed out.
 */

const RESET_TTL_MINUTES = 10;
const RESET_MAX_ATTEMPTS = 5;
const RESET_RESEND_COOLDOWN_SECONDS = 60;
const PASSWORD_MIN_LENGTH = 10;
// bcrypt only uses the first 72 bytes of a password.
const PASSWORD_MAX_BYTES = 72;

const GENERIC_REQUEST_MESSAGE =
    "If this email belongs to an account, a reset code has been sent to it. The code expires in 10 minutes.";
const INVALID_CODE_MESSAGE = "Invalid or expired code. Please request a new one.";

class ResetError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}

const normaliseEmail = (email) =>
    typeof email === "string" ? email.trim().toLowerCase() : "";

const isEmailLike = (email) => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

/** Returns an error message, or null when the password is acceptable. */
const checkPasswordStrength = (password) => {
    if (typeof password !== "string") return "Enter a new password.";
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

// The code is hashed with a random per-request salt.
const hashCode = (salt, code) => sha256(`${salt}:${code}`);

/**
 * True when a JWT was issued before the account's last password change,
 * i.e. the session must not be accepted any more.
 */
const issuedBeforePasswordChange = (decoded, user) => {
    if (!user || !user.password_changed_at || typeof decoded.iat !== "number") return false;
    return decoded.iat < Math.floor(new Date(user.password_changed_at).getTime() / 1000);
};

const createResetCode = async (accountType, account, requestInfo) => {
    const filter = { account_type: accountType, account_id: account._id, purpose: "reset" };

    // Quietly ignore repeated requests: the code already sent stays valid.
    const recent = await LoginOtp.findOne(filter).sort({ createdAt: -1 }).lean();
    if (recent && Date.now() - new Date(recent.createdAt).getTime() < RESET_RESEND_COOLDOWN_SECONDS * 1000) {
        return;
    }

    // Only the newest code is valid.
    await LoginOtp.deleteMany(filter);

    const salt = crypto.randomBytes(32).toString("hex");
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
    const doc = await LoginOtp.create({
        challenge_hash: salt,
        code_hash: hashCode(salt, code),
        account_type: accountType,
        account_id: account._id,
        purpose: "reset",
        expires_at: new Date(Date.now() + RESET_TTL_MINUTES * 60 * 1000),
    });

    try {
        await sendPasswordResetCodeMail(account.email, account.name, code, RESET_TTL_MINUTES, requestInfo);
    } catch (err) {
        await LoginOtp.deleteOne({ _id: doc._id });
        throw err;
    }
};

const checkResetCode = async (accountType, account, code) => {
    const doc = await LoginOtp.findOne({
        account_type: accountType,
        account_id: account._id,
        purpose: "reset",
    });
    if (!doc || doc.expires_at.getTime() < Date.now()) {
        if (doc) await LoginOtp.deleteOne({ _id: doc._id });
        throw new ResetError(INVALID_CODE_MESSAGE);
    }

    const expected = Buffer.from(doc.code_hash, "hex");
    const actual = Buffer.from(hashCode(doc.challenge_hash, code), "hex");
    if (!crypto.timingSafeEqual(expected, actual)) {
        // Atomic increment so parallel guesses cannot exceed the limit.
        const updated = await LoginOtp.findOneAndUpdate(
            { _id: doc._id },
            { $inc: { attempts: 1 } },
            { new: true },
        );
        const left = RESET_MAX_ATTEMPTS - (updated ? updated.attempts : RESET_MAX_ATTEMPTS);
        if (left <= 0) {
            await LoginOtp.deleteOne({ _id: doc._id });
            throw new ResetError("Too many wrong codes. Please request a new code.");
        }
        throw new ResetError(`Incorrect code. ${left} attempt${left === 1 ? "" : "s"} left.`);
    }
    return doc;
};

/**
 * Builds the two route handlers for one kind of account.
 * @param {"admin"|"noticer"} accountType
 * @param {import("mongoose").Model} Model  Admin or AdminNoticer
 */
const makePasswordResetHandlers = (accountType, Model) => {
    const forgotPassword = async (req, res) => {
        const email = normaliseEmail(req.body?.email);
        if (!isEmailLike(email)) {
            return res.status(400).json({ success: false, message: "Enter a valid email address." });
        }

        // Answer at once and do the work in the background, so the response
        // (and how long it takes) is the same whether the account exists.
        res.status(200).json({
            success: true,
            message: GENERIC_REQUEST_MESSAGE,
            expiresInSeconds: RESET_TTL_MINUTES * 60,
            resendAfterSeconds: RESET_RESEND_COOLDOWN_SECONDS,
        });

        try {
            const account = await Model.findOne({ email });
            if (account) await createResetCode(accountType, account, { ip: req.ip });
        } catch (err) {
            console.error(`Password reset request (${accountType}) failed:`, err.message);
        }
    };

    const resetPassword = async (req, res) => {
        try {
            const email = normaliseEmail(req.body?.email);
            const code = typeof req.body?.otp === "string" ? req.body.otp.trim() : "";
            const { newPassword } = req.body || {};

            if (!isEmailLike(email)) {
                throw new ResetError("Enter a valid email address.");
            }
            if (!/^\d{6}$/.test(code)) {
                throw new ResetError("Enter the 6-digit code from your email.");
            }
            const weak = checkPasswordStrength(newPassword);
            if (weak) throw new ResetError(weak);

            const account = await Model.findOne({ email }).select("+password");
            if (!account) throw new ResetError(INVALID_CODE_MESSAGE);

            const doc = await checkResetCode(accountType, account, code);

            if (await account.comparePassword(newPassword)) {
                throw new ResetError("The new password must be different from the current one.");
            }

            // One-time use: only the request that actually deletes the code
            // may change the password.
            const consumed = await LoginOtp.findOneAndDelete({
                _id: doc._id,
                attempts: { $lt: RESET_MAX_ATTEMPTS },
            });
            if (!consumed) throw new ResetError(INVALID_CODE_MESSAGE);

            account.password = newPassword; // hashed by the model's pre-save hook
            account.password_changed_at = new Date();
            account.resetPasswordToken = undefined;
            account.resetPasswordExpires = undefined;
            await account.save();

            // Drop any other pending codes (login or reset) for this account.
            await LoginOtp.deleteMany({ account_type: accountType, account_id: account._id });

            sendPasswordChangedMail(account.email, account.name, { ip: req.ip }).catch((err) =>
                console.error("Failed to send password changed email:", err.message),
            );

            return res.status(200).json({
                success: true,
                message: "Your password has been changed. Please log in with the new password.",
            });
        } catch (error) {
            if (error instanceof ResetError) {
                return res.status(error.status).json({ success: false, message: error.message });
            }
            console.error(`Password reset (${accountType}) failed:`, error);
            return res.status(500).json({ success: false, message: "An error occurred while resetting the password" });
        }
    };

    return { forgotPassword, resetPassword };
};

module.exports = {
    makePasswordResetHandlers,
    issuedBeforePasswordChange,
    checkPasswordStrength,
    RESET_TTL_MINUTES,
    RESET_MAX_ATTEMPTS,
    PASSWORD_MIN_LENGTH,
};
