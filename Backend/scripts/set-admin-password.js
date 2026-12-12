// Sets a new password for an admin or notice-manager account and clears any
// pending password-reset token. Run inside the backend container:
//
//   docker compose exec -it rec_backend node scripts/set-admin-password.js admin someone@example.com
//   docker compose exec -it rec_backend node scripts/set-admin-password.js noticer someone@example.com
//
// The new password is read from the NEW_PASSWORD environment variable if set,
// otherwise it is asked for interactively (not echoed, not saved in history).
require("dotenv").config();
const readline = require("readline");
const mongoose = require("mongoose");
const Admin = require("../models/admin.model.js");
const AdminNoticer = require("../models/admin.noticer.model.js");

const askHidden = (question) =>
    new Promise((resolve) => {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
        rl.stdoutMuted = true;
        rl._writeToOutput = (s) => {
            if (!rl.stdoutMuted || s.includes(question)) rl.output.write(s);
        };
        rl.question(question, (answer) => {
            rl.close();
            process.stdout.write("\n");
            resolve(answer);
        });
    });

(async () => {
    const [kind, email] = process.argv.slice(2);
    const Model = kind === "admin" ? Admin : kind === "noticer" ? AdminNoticer : null;
    if (!Model || !email) {
        console.error("Usage: node scripts/set-admin-password.js <admin|noticer> <email>");
        process.exit(1);
    }

    let password = process.env.NEW_PASSWORD;
    if (!password) {
        password = await askHidden("New password: ");
        const again = await askHidden("Repeat password: ");
        if (password !== again) {
            console.error("Passwords do not match.");
            process.exit(1);
        }
    }
    if (typeof password !== "string" || password.length < 12) {
        console.error("Password must be at least 12 characters.");
        process.exit(1);
    }

    await mongoose.connect(process.env.DB_URI);
    const user = await Model.findOne({ email: String(email) });
    if (!user) {
        console.error(`No ${kind} account with email ${email}`);
        await mongoose.disconnect();
        process.exit(1);
    }

    user.password = password; // hashed by the model's pre-save hook
    if (user.schema.path("resetPasswordToken")) {
        user.resetPasswordToken = undefined;
        user.resetPasswordExpires = undefined;
    }
    // Signs out every session that was opened with the old password.
    if (user.schema.path("password_changed_at")) {
        user.password_changed_at = new Date();
    }
    await user.save();
    console.log(`Password updated for ${kind} ${user.email}`);
    await mongoose.disconnect();
})().catch(async (err) => {
    console.error("Failed:", err.message);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
});
