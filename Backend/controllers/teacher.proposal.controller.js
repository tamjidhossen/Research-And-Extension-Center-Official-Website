const {
    handleProposalUpdate,
    PUBLIC_PROPOSAL_FIELDS,
} = require("../utils/proposalUpdate.js");
const { TeacherProposal } = require("../models/teacher.proposal.model.js");
const ProposalDocument = require("../models/proposal.document.model.js");
const Request = require("../models/request.model.js");
const fs = require("fs");
const queueController = require("../controllers/request.queue.controller.js");

const submitProposal = async (req, res, next) => {
    try {
        const firstDocument = await ProposalDocument.findOne();
        if (!firstDocument || firstDocument.fiscal_year === "None") {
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
                .status(201)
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
        const proposal = new TeacherProposal({
            proposal_number: 0,
            proposal_type: "teacher",
            fiscal_year: firstDocument.fiscal_year,
            project_director: JSON.parse(project_director),
            associate_investigator,
            designation,
            department,
            faculty,
            project_title: project_title,
            research_location,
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
            message: "Teacher proposal submitted successfully",
            proposal,
        });
    } catch (error) {
        console.error("Error submitting teacher proposal:", error);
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
        res.status(500).json({ error: error.message });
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
