const {
    handleProposalUpdate,
    PUBLIC_PROPOSAL_FIELDS,
} = require("../utils/proposalUpdate.js");
const fs = require("fs");
const { StudentProposal } = require("../models/student.proposal.model.js");
const ProposalDocument = require("../models/proposal.document.model.js");
const Request = require("../models/request.model.js");
const queueController = require("../controllers/request.queue.controller.js");

const submitProposal = async (req, res) => {
    try {
        const firstDocument = await ProposalDocument.findOne();
        if (!firstDocument || firstDocument.registrationOpen === false) {
            if (req.files) {
                Object.values(req.files)
                    .flat()
                    .forEach((file) => {
                        if (file && file.path && fs.existsSync(file.path)) {
                            try {
                                fs.unlinkSync(file.path);
                            } catch (e) {
                                console.error(
                                    `Failed to delete file: ${file.path}`,
                                    e,
                                );
                            }
                        }
                    });
            }
            return res
                .status(400)
                .json({
                    success: false,
                    message: "Application process not started",
                });
        }

        const {
            project_director,
            department,
            faculty,
            session,
            roll_no,
            cgpa_honours,
            supervisor,
            project_title,
            project_details,
            total_budget,
        } = req.body;
        const proposal = new StudentProposal({
            proposal_number: 0,
            proposal_type: "student",
            fiscal_year: firstDocument.fiscal_year,
            project_director: JSON.parse(project_director),
            department,
            faculty,
            session,
            roll_no,
            cgpa_honours,
            supervisor: JSON.parse(supervisor),
            project_title: project_title,
            project_details: JSON.parse(project_details),
            total_budget,
            pdf_url_part_A:
                req.files && req.files["partA"] && req.files["partA"][0]
                    ? req.files["partA"][0].path
                    : null,
            pdf_url_part_B:
                req.files && req.files["partB"] && req.files["partB"][0]
                    ? req.files["partB"][0].path
                    : null,
        });

        await proposal.save();
        res.status(201).json({
            success: true,
            message: "Student proposal submitted successfully",
            proposal,
        });
    } catch (error) {
        console.error("Error submitting student proposal:", error);
        if (req.files) {
            Object.values(req.files)
                .flat()
                .forEach((file) => {
                    if (file && file.path && fs.existsSync(file.path)) {
                        try {
                            fs.unlinkSync(file.path);
                        } catch (e) {
                            console.error(
                                `Failed to delete file: ${file.path}`,
                                e,
                            );
                        }
                    }
                });
        }
        if (
            error instanceof SyntaxError ||
            error.name === "ValidationError" ||
            error.name === "CastError"
        ) {
            return res.status(400).json({
                success: false,
                message: "Some required fields are missing or invalid.",
            });
        }
        res.status(500).json({
            success: false,
            error: "Internal Server Error",
        });
    }
};

const updateProposal = (req, res) =>
    handleProposalUpdate(req, res, StudentProposal, "student");

const getApprovedProposals = async (req, res, next) => {
    try {
        const studentProposals = await StudentProposal.find({
            approval_status: 3,
        }).select(PUBLIC_PROPOSAL_FIELDS).lean();
        req.student_proposals = studentProposals;
        next();
    } catch (error) {
        console.error("Error fetching proposals:", error);
        res.status(500).json({
            success: false,
            error: "Internal Server Error",
        });
    }
};

module.exports = { submitProposal, updateProposal, getApprovedProposals };
