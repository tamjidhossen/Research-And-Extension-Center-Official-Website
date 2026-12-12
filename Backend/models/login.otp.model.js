const mongoose = require("mongoose");

// An emailed one-time code: either a pending second-factor login (created
// after a correct password) or a password reset request. Only hashes are
// stored, and MongoDB deletes expired codes on its own.
const loginOtpSchema = new mongoose.Schema(
    {
        challenge_hash: { type: String, required: true, unique: true },
        code_hash: { type: String, required: true },
        account_type: { type: String, required: true, enum: ["admin", "noticer"] },
        account_id: { type: mongoose.Schema.Types.ObjectId, required: true },
        // Older documents have no purpose; they are login codes.
        purpose: { type: String, enum: ["login", "reset"], default: "login" },
        attempts: { type: Number, default: 0 },
        // MongoDB removes the document automatically once this time passes.
        expires_at: { type: Date, required: true, index: { expires: 0 } },
    },
    { timestamps: true },
);

loginOtpSchema.index({ account_type: 1, account_id: 1 });

module.exports = mongoose.model("LoginOtp", loginOtpSchema);
