const mongoose = require("mongoose");

// A pending second-factor login: created after a correct password, consumed
// when the emailed one-time code is entered. Only hashes are stored.
const loginOtpSchema = new mongoose.Schema(
    {
        challenge_hash: { type: String, required: true, unique: true },
        code_hash: { type: String, required: true },
        account_type: { type: String, required: true, enum: ["admin", "noticer"] },
        account_id: { type: mongoose.Schema.Types.ObjectId, required: true },
        attempts: { type: Number, default: 0 },
        // MongoDB removes the document automatically once this time passes.
        expires_at: { type: Date, required: true, index: { expires: 0 } },
    },
    { timestamps: true },
);

loginOtpSchema.index({ account_type: 1, account_id: 1 });

module.exports = mongoose.model("LoginOtp", loginOtpSchema);
