const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const Request = require("../models/request.model.js");

// Only these fields may be changed by a researcher through an update link.
// Everything else (approval_status, approval_budget, reviewer, pdf urls, ...)
// is admin/system controlled and is silently ignored.
const ALLOWED_FIELDS = {
    teacher: {
        project_director: ["name_en", "mobile", "email"],
        designation: true,
        department: true,
        faculty: true,
        project_title: true,
        research_location: true,
        associate_investigator: true,
        project_details: ["approx_pages", "approx_words"],
        total_budget: true,
    },
    student: {
        project_director: ["name_en", "mobile", "email"],
        department: true,
        faculty: true,
        session: true,
        roll_no: true,
        cgpa_honours: true,
        supervisor: ["name", "designation", "department", "faculty"],
        project_title: true,
        project_details: ["approx_pages", "approx_words"],
        total_budget: true,
    },
};

const isPrimitive = (v) =>
    typeof v === "string" || typeof v === "number" || typeof v === "boolean";

const isNumberLike = (v) =>
    typeof v === "number" ? Number.isFinite(v) : typeof v === "string";

/**
 * Copies only whitelisted, primitive values from `updates` onto `proposal`.
 * Nested objects are merged field-by-field, never replaced wholesale.
 */
const applyAllowedUpdates = (proposal, updates, proposalType) => {
    const allowed = ALLOWED_FIELDS[proposalType];
    if (!allowed || !updates || typeof updates !== "object" || Array.isArray(updates)) {
        return;
    }
    for (const [key, rule] of Object.entries(allowed)) {
        if (!Object.prototype.hasOwnProperty.call(updates, key)) continue;
        const value = updates[key];

        if (Array.isArray(rule)) {
            if (!value || typeof value !== "object" || Array.isArray(value)) continue;
            for (const sub of rule) {
                if (!Object.prototype.hasOwnProperty.call(value, sub)) continue;
                const subValue = value[sub];
                if (subValue === undefined || subValue === null || subValue === "") continue;
                if (!isPrimitive(subValue)) continue;
                if (key === "project_details" && !isNumberLike(subValue)) continue;
                proposal.set(`${key}.${sub}`, subValue);
            }
        } else {
            if (value === undefined || value === null || value === "") continue;
            if (!isPrimitive(value)) continue;
            if (typeof value === "number" && !Number.isFinite(value)) continue;
            proposal.set(key, value);
        }
    }
};

const cleanupUploadedFiles = (req) => {
    if (!req.files) return;
    const files = Array.isArray(req.files) ? req.files : Object.values(req.files).flat();
    files.forEach((file) => {
        if (file && file.path) {
            fs.unlink(file.path, (err) => {
                if (err) console.error(`Failed to delete file: ${file.path}`, err);
            });
        }
    });
};

/**
 * Deletes a previously stored proposal PDF, but only if it really lives in
 * uploads/proposal. Prevents a stored path from pointing anywhere else.
 */
const PROPOSAL_DIR = path.resolve(process.cwd(), "uploads", "proposal");
const safeDeleteOldProposalFile = (storedPath) => {
    if (!storedPath || typeof storedPath !== "string") return;
    const resolved = path.resolve(process.cwd(), storedPath);
    if (!resolved.startsWith(PROPOSAL_DIR + path.sep)) {
        console.error(`Refusing to delete file outside proposal dir: ${storedPath}`);
        return;
    }
    fs.unlink(resolved, (err) => {
        if (err && err.code !== "ENOENT") {
            console.error(`Failed to delete old file: ${storedPath}`, err);
        }
    });
};

/**
 * Resolves and validates the update request behind an update token.
 * The proposal to update is taken from the Request record in the database,
 * never from the request body.
 * Returns { request } or { status, body } describing the error.
 */
const resolveUpdateRequest = async (req, expectedType) => {
    const tokenData = req.updateData || {};
    const requestId = tokenData.request_id;
    if (!requestId || !mongoose.Types.ObjectId.isValid(String(requestId))) {
        return { status: 400, body: { success: false, message: "Request ID is required to update a proposal" } };
    }

    const request = await Request.findById(String(requestId));
    if (!request) {
        return { status: 404, body: { success: false, error: "Request not found. Update operation cancelled." } };
    }

    if (request.valid_until && new Date() > new Date(request.valid_until)) {
        return { status: 400, body: { success: false, message: "Request has expired!", expired: true } };
    }

    if (request.proposal_type !== expectedType) {
        return { status: 403, body: { success: false, message: "Token doesn't match proposal or request" } };
    }

    const requestProposalId = String(request.proposal_id);

    // If the token or body carry a proposal id, they must match the request.
    if (tokenData.proposal_id && String(tokenData.proposal_id) !== requestProposalId) {
        return { status: 403, body: { success: false, message: "Token doesn't match proposal or request" } };
    }
    if (req.body.proposal_id && String(req.body.proposal_id) !== requestProposalId) {
        return { status: 403, body: { success: false, message: "Token doesn't match proposal or request" } };
    }

    return { request, proposalId: requestProposalId };
};

const parseUpdates = (raw) => {
    if (!raw) return {};
    if (typeof raw !== "string") return null;
    try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
    } catch {
        return null;
    }
};

module.exports = {
    applyAllowedUpdates,
    cleanupUploadedFiles,
    safeDeleteOldProposalFile,
    resolveUpdateRequest,
    parseUpdates,
};

/**
 * Shared, hardened implementation of the researcher "update proposal" flow.
 */
const handleProposalUpdate = async (req, res, Model, proposalType) => {
    try {
        const resolved = await resolveUpdateRequest(req, proposalType);
        if (!resolved.request) {
            cleanupUploadedFiles(req);
            return res.status(resolved.status).json(resolved.body);
        }
        const { request, proposalId } = resolved;

        const updates = parseUpdates(req.body.updates);
        if (updates === null) {
            cleanupUploadedFiles(req);
            return res.status(400).json({ success: false, message: "Invalid updates payload" });
        }

        const proposal = await Model.findById(proposalId);
        if (!proposal) {
            cleanupUploadedFiles(req);
            return res.status(404).json({ success: false, error: "Proposal not found" });
        }

        applyAllowedUpdates(proposal, updates, proposalType);

        // Replace PDFs only with files that were just uploaded by multer.
        const oldFiles = [];
        const newPartA = req.files?.partA?.[0]?.path;
        const newPartB = req.files?.partB?.[0]?.path;
        if (newPartA) {
            oldFiles.push(proposal.pdf_url_part_A);
            proposal.pdf_url_part_A = newPartA;
        }
        if (newPartB) {
            oldFiles.push(proposal.pdf_url_part_B);
            proposal.pdf_url_part_B = newPartB;
        }

        const updatedProposal = await proposal.save();

        // Only remove the old PDFs after the new ones are safely saved.
        oldFiles.forEach(safeDeleteOldProposalFile);

        request.status = "updated";
        request.submitted_at = new Date();
        request.update_notes =
            typeof updates.update_notes === "string" && updates.update_notes.trim()
                ? updates.update_notes.slice(0, 5000)
                : "Proposal updated successfully";
        await request.save();

        return res.status(200).json({
            success: true,
            message: "Proposal updated successfully",
            updatedProposal,
            requestUpdated: true,
        });
    } catch (error) {
        console.error("Error updating proposal:", error);
        cleanupUploadedFiles(req);
        return res.status(500).json({ success: false, error: "Internal Server Error" });
    }
};

// Fields that are safe to show on the public "previous proposals" page.
const PUBLIC_PROPOSAL_FIELDS =
    "_id project_title project_director.name_en faculty department fiscal_year createdAt status approval_budget";

module.exports.handleProposalUpdate = handleProposalUpdate;
module.exports.PUBLIC_PROPOSAL_FIELDS = PUBLIC_PROPOSAL_FIELDS;
