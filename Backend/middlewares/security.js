const rateLimit = require("express-rate-limit");

/**
 * Removes any object key that starts with "$" (MongoDB operators such as
 * $ne, $gt, $regex, $where) from user input, so request data can never be
 * turned into a query operator (NoSQL injection).
 */
const stripOperators = (value, depth = 0) => {
    if (depth > 20 || value === null || typeof value !== "object") return value;
    if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) {
            value[i] = stripOperators(value[i], depth + 1);
        }
        return value;
    }
    for (const key of Object.keys(value)) {
        if (key.startsWith("$") || key === "__proto__" || key === "constructor" || key === "prototype") {
            delete value[key];
        } else {
            value[key] = stripOperators(value[key], depth + 1);
        }
    }
    return value;
};

const sanitizeInput = (req, res, next) => {
    if (req.body) stripOperators(req.body);
    if (req.query) stripOperators(req.query);
    if (req.params) stripOperators(req.params);
    next();
};

const limitMessage = (message) => ({ success: false, message });

// Brute-force protection for logins: 10 failed attempts per 15 minutes per IP.
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: limitMessage("Too many login attempts. Please try again after 15 minutes."),
});

// Password reset: requesting a code always "succeeds" (so it cannot reveal
// which emails exist), so every request counts.
const resetRequestLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: limitMessage("Too many password reset requests. Please try again after 15 minutes."),
});

// Entering the reset code: wrong codes count, a successful reset does not.
const resetVerifyLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: limitMessage("Too many attempts. Please try again after 15 minutes."),
});

// Public submissions / uploads (generous, campus networks share IPs).
const submitLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 60,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: limitMessage("Too many requests. Please try again later."),
});

// Token-based public endpoints (review / update links).
const tokenLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 200,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: limitMessage("Too many requests. Please try again later."),
});

// Overall safety net for the whole API.
const globalLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 1200,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: limitMessage("Too many requests. Please slow down."),
});

module.exports = {
    sanitizeInput,
    stripOperators,
    loginLimiter,
    resetRequestLimiter,
    resetVerifyLimiter,
    submitLimiter,
    tokenLimiter,
    globalLimiter,
};
