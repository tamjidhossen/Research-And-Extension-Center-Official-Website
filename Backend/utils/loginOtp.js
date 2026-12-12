const crypto = require("crypto");
const LoginOtp = require("../models/login.otp.model.js");
const { sendLoginOtpMail } = require("../config/emailConfig.js");

const OTP_TTL_MINUTES = 5;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_COOLDOWN_SECONDS = 60;

/** Email OTP is on when LOGIN_OTP_ENABLED=true in the environment. */
const isLoginOtpEnabled = () => String(process.env.LOGIN_OTP_ENABLED || "").toLowerCase() === "true";

const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");
// The code is hashed together with the (secret, random) challenge id, so a
// leaked database row cannot be brute-forced offline without the challenge.
const hashCode = (challengeId, code) => sha256(`${challengeId}:${code}`);

const maskEmail = (email) => {
    const [user, domain] = String(email).split("@");
    if (!domain) return "your email";
    const shown = user.length <= 2 ? user[0] : user.slice(0, 2);
    return `${shown}${"*".repeat(Math.max(user.length - shown.length, 3))}@${domain}`;
};

class OtpError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}

/**
 * Creates a login challenge for an account whose password was just verified,
 * emails the code and returns the challenge id for the client.
 */
const startLoginChallenge = async (accountType, account, requestInfo = {}) => {
    const recent = await LoginOtp.findOne({ account_type: accountType, account_id: account._id, purpose: { $ne: "reset" } })
        .sort({ createdAt: -1 })
        .lean();
    if (recent && Date.now() - new Date(recent.createdAt).getTime() < OTP_RESEND_COOLDOWN_SECONDS * 1000) {
        const wait = Math.ceil((OTP_RESEND_COOLDOWN_SECONDS * 1000 - (Date.now() - new Date(recent.createdAt).getTime())) / 1000);
        throw new OtpError(`Please wait ${wait} seconds before requesting a new code.`, 429);
    }

    // Only the newest code is valid.
    await LoginOtp.deleteMany({ account_type: accountType, account_id: account._id, purpose: { $ne: "reset" } });

    const challengeId = crypto.randomBytes(32).toString("hex");
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");

    const doc = await LoginOtp.create({
        challenge_hash: sha256(challengeId),
        code_hash: hashCode(challengeId, code),
        account_type: accountType,
        account_id: account._id,
        purpose: "login",
        expires_at: new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000),
    });

    try {
        await sendLoginOtpMail(account.email, account.name, code, OTP_TTL_MINUTES, requestInfo);
    } catch (err) {
        await LoginOtp.deleteOne({ _id: doc._id });
        console.error("Failed to send login OTP email:", err.message);
        throw new OtpError("Could not send the login code email. Please try again later or contact the administrator.", 503);
    }

    return {
        challengeId,
        maskedEmail: maskEmail(account.email),
        expiresInSeconds: OTP_TTL_MINUTES * 60,
        resendAfterSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    };
};

/**
 * Checks a code against a challenge. Returns the account id on success.
 * Wrong codes count towards a per-challenge limit; the challenge is deleted
 * after success, expiry or too many attempts.
 */
const verifyLoginChallenge = async (accountType, challengeId, code) => {
    if (typeof challengeId !== "string" || !/^[0-9a-f]{64}$/.test(challengeId)) {
        throw new OtpError("Invalid or expired code. Please log in again.");
    }
    if (typeof code !== "string" || !/^\d{6}$/.test(code.trim())) {
        throw new OtpError("Enter the 6-digit code from your email.");
    }

    const doc = await LoginOtp.findOne({
        challenge_hash: sha256(challengeId),
        account_type: accountType,
        purpose: { $ne: "reset" },
    });
    if (!doc || doc.expires_at.getTime() < Date.now()) {
        if (doc) await LoginOtp.deleteOne({ _id: doc._id });
        throw new OtpError("Invalid or expired code. Please log in again.");
    }

    const expected = Buffer.from(doc.code_hash, "hex");
    const actual = Buffer.from(hashCode(challengeId, code.trim()), "hex");
    if (!crypto.timingSafeEqual(expected, actual)) {
        // Atomic increment so parallel guesses cannot exceed the limit.
        const updated = await LoginOtp.findOneAndUpdate(
            { _id: doc._id },
            { $inc: { attempts: 1 } },
            { new: true },
        );
        const left = OTP_MAX_ATTEMPTS - (updated ? updated.attempts : OTP_MAX_ATTEMPTS);
        if (left <= 0) {
            await LoginOtp.deleteOne({ _id: doc._id });
            throw new OtpError("Too many wrong codes. Please log in again.");
        }
        throw new OtpError(`Incorrect code. ${left} attempt${left === 1 ? "" : "s"} left.`);
    }

    // One-time use: only the request that actually deletes it may log in.
    const consumed = await LoginOtp.findOneAndDelete({ _id: doc._id, attempts: { $lt: OTP_MAX_ATTEMPTS } });
    if (!consumed) {
        throw new OtpError("Invalid or expired code. Please log in again.");
    }
    return consumed.account_id;
};

module.exports = {
    sha256,
    maskEmail,
    isLoginOtpEnabled,
    startLoginChallenge,
    verifyLoginChallenge,
    OtpError,
    OTP_TTL_MINUTES,
    OTP_MAX_ATTEMPTS,
};
