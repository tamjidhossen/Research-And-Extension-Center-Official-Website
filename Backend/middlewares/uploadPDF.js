const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require("crypto");
const { safeExtension } = require('../utils/safeFilename.js');
const uploadDir = 'uploads/proposal';
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, uploadDir);
    },
    filename: function (req, file, cb) {
        const randomStr = crypto.randomBytes(4).toString("hex"); // Generates 8 random characters
        cb(null, `${file.fieldname}-${Date.now()}-${randomStr}${safeExtension(file.originalname, ['.pdf'], '.pdf')}`);
    }
});

const fileFilter = (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
        cb(null, true);
    } else {
        cb(new Error('Only PDF files are allowed!'), false);
    }
};
const upload = multer({
    storage: storage,
    fileFilter: fileFilter,
    limits: { fileSize: 5 * 1024 * 1024, files: 2, fields: 50, fieldSize: 1024 * 1024 }
});
module.exports = upload;