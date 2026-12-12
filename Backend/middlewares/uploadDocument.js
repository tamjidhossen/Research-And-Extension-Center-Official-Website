const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { safeBaseName } = require('../utils/safeFilename.js');


const uploadDir = 'uploads/document';
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const randomStr = crypto.randomBytes(4).toString("hex"); // Generates 8 random characters
        cb(null, `${Date.now()}-${randomStr}-${safeBaseName(file.originalname)}${path.extname(file.originalname).toLowerCase()}`);
    }
});


const fileFilter = (req, file, cb) => {
    const allowedTypes = ['.pdf', '.doc', '.docx'];
    const ext = path.extname(file.originalname).toLowerCase();

    if (allowedTypes.includes(ext)) {
        cb(null, true);
    } else {
        cb(new Error('Only .pdf, .doc, and .docx files are allowed!'), false);
    }
};


const upload = multer({ storage, fileFilter, limits: { fileSize: 20 * 1024 * 1024, files: 11 } });

module.exports = upload;
