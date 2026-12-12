const {
    handleProposalUpdate,
    PUBLIC_PROPOSAL_FIELDS,
} = require("../utils/proposalUpdate.js");
const { TeacherProposal } = require("../models/teacher.proposal.model.js");
const ProposalDocument = require("../models/proposal.document.model.js");
const Request = require("../models/request.model.js");
const fs = require("fs");
const queueController = require("../controllers/request.queue.controller.js");

const removeUploadedFiles = (req) => {
    if (!req.files) return;
    Object.values(req.files)
        .flat()
        .forEach((file) => {
            if (file && file.path && fs.existsSync(file.path)) {
                try {
                    fs.unlinkSync(file.path);
                } catch (e) {
                    console.error(`Failed to delete file: ${file.path}`, e);
                }
            }
        });
};

const submitProposal = async (req, res, next) => {
    try {
        const firstDocument = await ProposalDocument.findOne();
        if (
            !firstDocument ||
            firstDocument.fiscal_year === "None" ||
            firstDocument.registrationOpen === false
        ) {
            removeUploadedFiles(req);
            return res
                .status(400)
                .json({
                    success: false,
                    message: "Application process not started",
                });
        }
        const {
            project_director,
            designation,
            department,
            faculty,
            project_title,
            research_location,
            associate_investigator,
            project_details,
            total_budget,
        } = req.body;
        let projectDirector;
        let projectDetails;
        try {
            projectDirector = JSON.parse(project_director);
            projectDetails = JSON.parse(project_details);
        } catch {
            projectDirector = null;
        }
        if (
            !projectDirector || typeof projectDirector !== "object" ||
            !projectDetails || typeof projectDetails !== "object"
        ) {
            removeUploadedFiles(req);
            return res.status(400).json({
                success: false,
                message: "Project director and project details are required.",
            });
        }

        const proposal = new TeacherProposal({
            proposal_number: 0,
            proposal_type: "teacher",
            fiscal_year: firstDocument.fiscal_year,
            project_director: projectDirector,
            associate_investigator,
            designation,
            department,
            faculty,
            project_title: project_title,
            research_location,
            project_details: projectDetails,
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
            message: "Teacher proposal submitted successfully",
            proposal,
        });
    } catch (error) {
        console.error("Error submitting teacher proposal:", error);
        removeUploadedFiles(req);
        if (error.name === "ValidationError" || error.name === "CastError") {
            return res.status(400).json({
                success: false,
                message: "Some required fields are missing or invalid.",
            });
        }
        res.status(500).json({
            success: false,
            message: "An error occurred while submitting the proposal",
        });
    }
};

const updateProposal = (req, res) =>
    handleProposalUpdate(req, res, TeacherProposal, "teacher");

const getApprovedProposals = async (req, res) => {
    try {
        const teacherProposals = await TeacherProposal.find({
            approval_status: 3,
        }).select(PUBLIC_PROPOSAL_FIELDS).lean();
        res.status(200).json({
            message: "All approved proposals !",
            StudentProposal: req.student_proposals,
            TeacherProposal: teacherProposals,
        });
    } catch (error) {
        console.error("Error fetching proposals:", error);
        res.status(500).json({ error: "Internal Server Error" });
    }
};

module.exports = { submitProposal, updateProposal, getApprovedProposals };
