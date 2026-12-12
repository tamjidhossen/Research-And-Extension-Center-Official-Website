const dotenv = require('dotenv')
dotenv.config()
const path = require('path')
const express = require('express')
const app = express()
const cors = require('cors')
const helmet = require('helmet')
const connectToDb = require('./db/db.js')
const { sanitizeInput, globalLimiter } = require('./middlewares/security.js')
connectToDb();

// The app runs behind one reverse proxy (nginx). This makes req.ip the real
// client IP (needed for rate limiting) without trusting spoofed headers.
app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS || 1))
app.disable('x-powered-by')

app.use(helmet({
    // The API only serves JSON and uploaded files; the SPA is served by nginx.
    contentSecurityPolicy: false,
    // Allow the frontend to show uploaded images/PDFs.
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    crossOriginEmbedderPolicy: false,
    frameguard: false,
}))

// CORS: only allow the configured frontend origin(s).
// CORS_ORIGINS can be a comma separated list; falls back to FRONTEND_URL /
// FRONTEND_BASE_URL from .env.
const normalizeOrigin = (o) => String(o || '').trim().replace(/\/+$/, '')
const allowedOrigins = new Set(
    [process.env.CORS_ORIGINS, process.env.FRONTEND_URL, process.env.FRONTEND_BASE_URL]
        .filter(Boolean)
        .flatMap((v) => v.split(','))
        .map(normalizeOrigin)
        .filter(Boolean)
        .map((o) => { try { return new URL(o).origin } catch { return null } })
        .filter(Boolean)
)
if (process.env.NODE_ENV !== 'production') {
    ['http://localhost:5173', 'http://localhost:3000', 'http://127.0.0.1:5173'].forEach((o) => allowedOrigins.add(o))
}
app.use(cors({
    origin: (origin, cb) => {
        // Same-origin requests, curl, server-to-server: no Origin header.
        if (!origin) return cb(null, true)
        return cb(null, allowedOrigins.has(normalizeOrigin(origin)))
    },
}))

app.use(express.json({ limit: '1mb' }))
app.use(express.urlencoded({ extended: true, limit: '1mb' }))
app.use(sanitizeInput)
app.use('/v1/api/', globalLimiter)

// Uploaded files: only serve known document/image types, never HTML/JS/SVG.
// ('' = file without extension, served as a download, which is harmless.)
const SERVABLE_EXTENSIONS = new Set(['', '.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.jfif', '.png'])
app.use('/uploads', (req, res, next) => {
    let ext = ''
    try {
        ext = path.extname(decodeURIComponent(req.path)).toLowerCase()
    } catch {
        return res.status(400).end()
    }
    if (!SERVABLE_EXTENSIONS.has(ext)) {
        return res.status(404).end()
    }
    next()
}, express.static('uploads', {
    dotfiles: 'deny',
    index: false,
    redirect: false,
    setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff')
    },
}));

const proposalRoutes = require('./routes/research_proposal.routes.js')
const adminRoutes = require('./routes/admin.routes.js')
const adminNoticerRoutes = require('./routes/admin.noticer.routes.js')
const reviewerRoutes = require('./routes/reviewer.routes.js')
const noticeRoutes = require('./routes/notice.routes.js')
const updateRequestRoutes = require('./routes/update.request.routes.js')

app.use('/v1/api/research-proposal/', proposalRoutes);
app.use('/v1/api/admin/', adminRoutes);
app.use('/v1/api/admin/noticer', adminNoticerRoutes);
app.use('/v1/api/reviewer/', reviewerRoutes);
app.use('/v1/api/notice/', noticeRoutes);
app.use('/v1/api/update-request/', updateRequestRoutes);

// Central error handler: multer/upload errors and anything unexpected.
// Never leak stack traces or internal messages to clients.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
    if (req.files) {
        const fs = require('fs')
        const files = Array.isArray(req.files) ? req.files : Object.values(req.files).flat()
        files.forEach((f) => f && f.path && fs.unlink(f.path, () => { }))
    } else if (req.file && req.file.path) {
        require('fs').unlink(req.file.path, () => { })
    }
    const isUploadError = err && (err.name === 'MulterError' || /allowed|file type|Invalid field/i.test(err.message || ''))
    if (isUploadError) {
        return res.status(400).json({ success: false, message: err.message })
    }
    if (err && err.type === 'entity.too.large') {
        return res.status(413).json({ success: false, message: 'Request too large' })
    }
    if (err && err.type === 'entity.parse.failed') {
        return res.status(400).json({ success: false, message: 'Invalid JSON' })
    }
    console.error('Unhandled error:', err)
    return res.status(500).json({ success: false, message: 'Internal Server Error' })
})

module.exports = app;
