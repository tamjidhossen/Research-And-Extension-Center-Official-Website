const path = require("path");

/**
 * Returns a filesystem/URL safe version of the original file name without its
 * extension (letters/numbers in any language, dot, dash, underscore).
 */
const safeBaseName = (originalname, maxLength = 80) => {
    const base = path.basename(String(originalname || "file"), path.extname(String(originalname || "")));
    const cleaned = base
        .normalize("NFC")
        .replace(/[^\p{L}\p{N}._-]+/gu, "_")
        .replace(/^[._-]+/, "")
        .slice(0, maxLength);
    return cleaned || "file";
};

/**
 * Picks the extension to store a file with. The original extension is kept
 * only if it is in the allowed list for that file; otherwise `fallback` is used.
 * This guarantees an uploaded file can never be stored as .html/.js/.svg etc.
 */
const safeExtension = (originalname, allowed, fallback) => {
    const ext = path.extname(String(originalname || "")).toLowerCase();
    return allowed.includes(ext) ? ext : fallback;
};

module.exports = { safeBaseName, safeExtension };
