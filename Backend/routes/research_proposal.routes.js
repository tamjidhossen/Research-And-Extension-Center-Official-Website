const express = require('express');
const router = express.Router();
const teacherProposalController = require('../controllers/teacher.proposal.controller.js');
const studentProposalController = require('../controllers/student.proposal.controller.js');
const upload = require('../middlewares/uploadPDF.js');
const { verifyUpdateToken } = require('../middlewares/update.auth.middleware.js');
const { sanitizeInput, submitLimiter } = require('../middlewares/security.js');

const proposalFiles = upload.fields([{ name: 'partA', maxCount: 1 }, { name: 'partB', maxCount: 1 }]);

router.post('/teacher/submit', submitLimiter, proposalFiles, sanitizeInput, teacherProposalController.submitProposal);

// Add middleware to update routes
router.post('/teacher/update',
    submitLimiter,
    proposalFiles,
    sanitizeInput,
    verifyUpdateToken,
    teacherProposalController.updateProposal
);

router.post('/student/submit', submitLimiter, proposalFiles, sanitizeInput, studentProposalController.submitProposal);

router.post('/student/update',
    submitLimiter,
    proposalFiles,
    sanitizeInput,
    verifyUpdateToken,
    studentProposalController.updateProposal
);

router.get('/proposals', studentProposalController.getApprovedProposals, teacherProposalController.getApprovedProposals);

module.exports = router;
