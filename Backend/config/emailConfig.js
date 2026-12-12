const nodemailer = require("nodemailer");
require("dotenv").config();
const fs = require('fs')
const path = require("path");

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.EMAIL_USERNAME, // Your Gmail address
    pass: process.env.EMAIL_PASSWORD, // Your Gmail app password
  },
});

const createResponsiveEmailTemplate = (content) => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Email Template</title>
  <style>
    @media screen and (max-width: 600px) {
      .email-container {
        width: 100% !important;
        margin: auto !important;
      }
      .content-padding {
        padding: 15px !important;
      }
      .table-responsive {
        overflow-x: auto !important;
      }
      .mobile-text {
        font-size: 14px !important;
      }
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #f5f5f5;">
  <div class="email-container" style="max-width: 600px; margin: 20px auto; background-color: #ffffff; border-radius: 10px; overflow: hidden; box-shadow: 0 4px 8px rgba(0, 0, 0, 0.1);">
    ${content}
  </div>
</body>
</html>
`;

const dhakaTime = () =>
  new Date().toLocaleString("en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" });

/**
 * Emails the 6-digit code that lets an admin / notice manager set a new
 * password. Nothing changes until the code is entered on the website.
 */
const sendPasswordResetCodeMail = async (to, name, code, minutes, requestInfo = {}) => {
  const when = dhakaTime();
  const emailContent = `
      <div style="background-color: #065f46; color: white; padding: 40px 30px; text-align: center;">
        <h1 style="font-size: 28px; font-weight: bold; margin: 0;">Password Reset Code</h1>
        <p style="font-size: 18px; margin-top: 10px;">Research And Extension Center, JKKNIU</p>
      </div>

      <div style="padding: 30px; background-color: #fafefd; color: #065f46; font-family: Arial, sans-serif;">
        <p style="font-size: 16px; line-height: 1.6;">Dear <strong>${escapeHtml(name || "User")}</strong>,</p>
        <p style="font-size: 16px; line-height: 1.6;">Someone asked to reset the password of your account. Enter this code on the reset page to choose a new password. It expires in <strong>${minutes} minutes</strong> and can be used once.</p>

        <div style="text-align: center; margin: 30px 0;">
          <span style="display: inline-block; font-size: 34px; letter-spacing: 10px; font-weight: bold; background-color: #f0f9f6; border: 2px dashed #065f46; border-radius: 8px; padding: 15px 25px; font-family: 'Courier New', monospace;">${code}</span>
        </div>

        <p style="font-size: 14px; line-height: 1.6; color: #555;">
          Requested: ${escapeHtml(when)} (Dhaka time)${requestInfo.ip ? `<br>From IP address: ${escapeHtml(requestInfo.ip)}` : ""}
        </p>
        <p style="font-size: 14px; line-height: 1.6; color: #b91c1c;">
          <strong>If you did not ask for this, ignore this email.</strong> Your password stays the same. Never share this code with anyone.
        </p>
      </div>

      <div style="background-color: #065f46; padding: 25px; text-align: center; font-size: 14px; color: white;">
        <p style="margin: 0;">Research And Extension Center<br/>Jatiya Kabi Kazi Nazrul Islam University</p>
      </div>
    `;

  return transporter.sendMail({
    from: `"Research And Extension Center" <${process.env.EMAIL_USERNAME}>`,
    to,
    subject: `${code} is your password reset code`,
    text: `Dear ${name || "User"},\n\nYour password reset code is: ${code}\n\nIt expires in ${minutes} minutes and can be used once.\nRequested: ${when} (Dhaka time)${requestInfo.ip ? `\nFrom IP address: ${requestInfo.ip}` : ""}\n\nIf you did not ask for this, ignore this email; your password stays the same. Never share this code.\n\nResearch And Extension Center, JKKNIU`,
    html: createResponsiveEmailTemplate(emailContent),
  });
};

/** Tells the account owner that their password was just changed. */
const sendPasswordChangedMail = async (to, name, requestInfo = {}) => {
  const when = dhakaTime();
  const emailContent = `
      <div style="background-color: #065f46; color: white; padding: 40px 30px; text-align: center;">
        <h1 style="font-size: 28px; font-weight: bold; margin: 0;">Your Password Was Changed</h1>
        <p style="font-size: 18px; margin-top: 10px;">Research And Extension Center, JKKNIU</p>
      </div>

      <div style="padding: 30px; background-color: #fafefd; color: #065f46; font-family: Arial, sans-serif;">
        <p style="font-size: 16px; line-height: 1.6;">Dear <strong>${escapeHtml(name || "User")}</strong>,</p>
        <p style="font-size: 16px; line-height: 1.6;">The password of your account was changed using an email reset code. All devices that were logged in have been signed out.</p>
        <p style="font-size: 14px; line-height: 1.6; color: #555;">
          Changed: ${escapeHtml(when)} (Dhaka time)${requestInfo.ip ? `<br>From IP address: ${escapeHtml(requestInfo.ip)}` : ""}
        </p>
        <p style="font-size: 14px; line-height: 1.6; color: #b91c1c;">
          <strong>If this was not you, someone can read your email.</strong> Secure your email account and contact the system administrator immediately.
        </p>
      </div>

      <div style="background-color: #065f46; padding: 25px; text-align: center; font-size: 14px; color: white;">
        <p style="margin: 0;">Research And Extension Center<br/>Jatiya Kabi Kazi Nazrul Islam University</p>
      </div>
    `;

  return transporter.sendMail({
    from: `"Research And Extension Center" <${process.env.EMAIL_USERNAME}>`,
    to,
    subject: "Your password was changed",
    text: `Dear ${name || "User"},\n\nThe password of your account was changed using an email reset code. All devices that were logged in have been signed out.\nChanged: ${when} (Dhaka time)${requestInfo.ip ? `\nFrom IP address: ${requestInfo.ip}` : ""}\n\nIf this was not you, secure your email account and contact the system administrator immediately.\n\nResearch And Extension Center, JKKNIU`,
    html: createResponsiveEmailTemplate(emailContent),
  });
};

const sendMailToReviewer = async (to, name, token, expiresIn = 45, project_title, project_description = '') => {
  try {
    // Construct the review link
    const reviewLink = `${process.env.FRONTEND_URL}/review?token=${token}`;

    // Convert expiresIn to a more readable format if it's a number
    const expirationText = typeof expiresIn === "number" ? `${expiresIn} Days` : expiresIn;

    // Project details section - only shown if project_title exists
    const projectDetailsSection = project_title ? `
      <div style="margin: 20px 0; padding: 15px; background-color: #f0f9f6; border-radius: 5px; border-left: 4px solid #065f46;">
        <h3 style="margin-top: 0; color: #065f46; font-size: 18px;">Project Details:</h3>
        <p style="margin-bottom: 5px;"><strong>Title:</strong> ${project_title}</p>
        ${project_description ? `<p style="margin-top: 10px;"><strong>Description:</strong> ${project_description}</p>` : ''}
      </div>
    ` : '';

    const emailContent = `
      <div style="background-color: #065f46; color: white; padding: 40px 30px; text-align: center;">
        <h1 style="font-size: 28px; font-weight: bold; margin: 0;">Research Proposal Review Request</h1>
        <p style="font-size: 18px; margin-top: 10px;">Jatiya Kabi Kazi Nazrul Islam University</p>
      </div>
      
      <div style="padding: 30px; background-color: #fafefd; color: #065f46; font-family: Arial, sans-serif;">
        <p style="font-size: 16px; line-height: 1.6;">Dear <strong>${name}</strong>,</p>
        <p style="font-size: 16px; line-height: 1.6;">You have been selected as an esteemed reviewer for a research proposal submitted to
        the Research and Extension Center, JKKNIU.</p>
        
        ${projectDetailsSection}

        <p style="font-size: 16px; line-height: 1.6;">Please click the button below to evaluate it:</p>

        <div style="text-align: center; margin: 30px 0;">
          <a href="${reviewLink}" style="background-color: #056e51; color: white; padding: 15px 25px; text-decoration: none; font-size: 18px; border-radius: 5px; display: inline-block; font-weight: bold;">
            Review Proposal
          </a>
        </div>

        <p style="font-size: 16px; line-height: 1.6;">Please note: The review link will expire in ${expirationText}.</p>

        <p style="font-size: 16px; line-height: 1.6;">If you have any questions or require further assistance, please don't hesitate to contact us.</p>
      </div>

      <div style="background-color: #065f46; padding: 25px; text-align: center; font-size: 14px; color: white;">
        <p style="margin: 0;">For any inquiries, please contact us at:</p>
        <p style="margin: 10px 0;">
          <a href="mailto:researchcenter@jkkniu.edu.bd" style="color: #fafefd; text-decoration: none;">researchcenter@jkkniu.edu.bd</a><br>
          Director<br>
          Mobile : +8801738113686
        </p>
        <p style="margin: 0;">Best regards,<br/>
        <strong>Research And Extension Center</strong><br/>
        <span style="font-size: 14px;">Jatiya Kabi Kazi Nazrul Islam University</span></p>
      </div>
    `;

    const htmlContent = createResponsiveEmailTemplate(emailContent);

    const mailOptions = {
      from: `"Research And Extension Center" <${process.env.EMAIL_USERNAME}>`,
      to,
      subject: `Research Proposal Review Request: ${project_title || ''}`,
      text: `Dear ${name},\n\nYou have been selected as an esteemed reviewer for a research proposal submitted to the Research and Extension Center, JKKNIU.\n\n${project_title ? `Project Title: ${project_title}\n\n` : ''}${project_description ? `Project Description: ${project_description}\n\n` : ''}Please click the link below to evaluate it:\n${reviewLink}\n\nThis link will expire in ${expirationText}.`,
      html: htmlContent,
    };

    const info = await transporter.sendMail(mailOptions);
    return info;
  } catch (error) {
    console.error("Error sending reviewer email:", error);
    throw error;
  }
};



const sendMailInvoiceToReviewer = async (reviewerEmail, filePath, uploadUrl) => {
  try {
    // Convert relative path to absolute path
    const absoluteFilePath = path.resolve(__dirname, filePath);

    // Check if file exists before attaching
    if (!fs.existsSync(absoluteFilePath)) {
      console.error("Invoice file not found:", absoluteFilePath);
      return;
    }

    const emailContent = `
      <div style="background-color: #065f46; color: white; padding: 40px 30px; text-align: center;">
        <h1 style="font-size: 28px; font-weight: bold; margin: 0;">Invoice for Review Work</h1>
        <p style="font-size: 18px; margin-top: 10px;">Jatiya Kabi Kazi Nazrul Islam University</p>
      </div>

      <div style="padding: 30px; background-color: #fafefd; color: #065f46; font-family: Arial, sans-serif;">
        <p style="font-size: 16px; line-height: 1.6;">Dear Reviewer,</p>
        <p style="font-size: 16px; line-height: 1.6;">We appreciate your contribution to reviewing the research proposal. Please find attached the invoice for your review work.</p>

        <p style="font-size: 16px; font-weight: bold; color: #065f46;">📎 Attachment Included:</p>
        <ul style="background-color: #ffffff; padding: 15px; border-radius: 5px; box-shadow: 0 2px 5px rgba(0, 0, 0, 0.1);">
          <li style="font-size: 16px; color: #065f46;">Invoice File: <strong>invoice.pdf</strong></li>
        </ul>

        <p style="font-size: 16px; line-height: 1.6; margin-top: 20px;">After signing, please upload the invoice using the secure link below:</p>

        <div style="text-align: center; margin-top: 20px;">
          <a href="${uploadUrl}" target="_blank" style="background-color: #056e51; color: white; padding: 15px 25px; text-decoration: none; font-size: 18px; border-radius: 5px; display: inline-block; font-weight: bold;">
            Upload Signed Invoice
          </a>
        </div>
      </div>

      <div style="background-color: #065f46; padding: 25px; text-align: center; font-size: 14px; color: white;">
        <p style="margin: 0;">For any inquiries, please contact us at:</p>
        <p style="margin: 10px 0;">
          <a href="mailto:researchcenter@jkkniu.edu.bd" style="color: #fafefd; text-decoration: none;">researchcenter@jkkniu.edu.bd</a><br>
          Director<br>
          Mobile : +8801738113686
        </p>
        <p style="margin: 0;">Best regards,<br/>
        <strong>Research Proposal System</strong><br/>
        <span style="font-size: 14px;">Jatiya Kabi Kazi Nazrul Islam University</span></p>
      </div>
    `;

    const mailOptions = {
      from: process.env.MAIL_USER,
      to: reviewerEmail,
      subject: "Invoice for Review Work",
      text: `Dear Reviewer,\n\nWe appreciate your contribution to reviewing the research proposal. The invoice is attached to this email.\n\nAfter signing, please upload it using the secure link:\n${uploadUrl}\n\nBest regards,\nResearch Proposal System`,
      html: emailContent,
      attachments: [
        {
          filename: "invoice.pdf",
          path: absoluteFilePath, // ✅ Absolute path used here
          contentType: "application/pdf"
        }
      ]
    };

    await transporter.sendMail(mailOptions);
  } catch (error) {
    console.error("Error sending invoice email:", error);
  }
};

const sendUpdateRequestEmail = async (to, proposalTitle, message, updateLink, expiryDays, evaluationSheetUrls = []) => {
  try {
    // Format message text with proper HTML line breaks
    const formattedMessage = message
      .replace(/\n\d+\.\s/g, '</p><p style="margin-bottom: 8px;"><strong>•</strong> ') // Convert numbered list to bullet points
      .replace(/\n/g, '<br>'); // Convert remaining line breaks to <br> tags

    // Create HTML for evaluation sheets list - without reviewer numbering
    let evaluationSheetsHtml = '';
    if (evaluationSheetUrls && evaluationSheetUrls.length > 0) {
      evaluationSheetsHtml = `
        <div style="margin: 20px 0; padding: 15px; background-color: #f8f9fa; border-radius: 5px;">
          <h3 style="margin-top: 0; color: #065f46;">Evaluation Sheets:</h3>
          <ul style="list-style-type: none; padding-left: 10px;">
            ${evaluationSheetUrls.map((sheet) =>
        `<li style="margin-bottom: 12px;">
                <a href="${process.env.BACKEND_URL || 'http://localhost:5000'}/${sheet.url}" 
                   style="color: #065f46; text-decoration: none; display: inline-block; 
                   border: 1px solid #065f46; padding: 8px 15px; border-radius: 4px;">
                   <span style="vertical-align: middle;">📄</span> 
                   <span style="vertical-align: middle; margin-left: 5px;">View Evaluation Sheet</span>
                </a>
              </li>`
      ).join('')}
          </ul>
        </div>
      `;
    }

    // Rest of the email content with properly formatted message
    const emailContent = `
      <div style="background-color: #065f46; color: white; padding: 40px 30px; text-align: center;">
        <h1 style="font-size: 28px; font-weight: bold; margin: 0;">Research Proposal Update Request</h1>
        <p style="font-size: 18px; margin-top: 10px;">Jatiya Kabi Kazi Nazrul Islam University</p>
      </div>
      
      <div style="padding: 30px; background-color: #fafefd; color: #065f46; font-family: Arial, sans-serif;">
        <p style="font-size: 16px; line-height: 1.6;">Dear Researcher,</p>
        
        <p style="font-size: 16px; line-height: 1.6;">
          The Research and Extension Center has requested updates to your proposal: <strong>${proposalTitle}</strong>
        </p>
        
        <div style="font-size: 16px; line-height: 1.6; border-left: 4px solid #065f46; padding: 15px; margin: 20px 0; background-color: #f0f9f6;">
          <p style="margin-top: 0;">${formattedMessage}</p>
        </div>
        
        ${evaluationSheetsHtml}
        
        <p style="font-size: 16px; line-height: 1.6;">
          Please click the button below to view details and submit your updates:
        </p>

        <div style="text-align: center; margin: 30px 0;">
          <a href="${updateLink}" style="background-color: #065f46; color: white; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">
            Submit Updates
          </a>
        </div>
        
        <p style="font-size: 14px; line-height: 1.6;">
          This link will expire in <strong>${expiryDays} days</strong>. Please submit your updates before then.
        </p>
        
        <p style="font-size: 14px; line-height: 1.6; margin-top: 30px; color: #555;">
          If you have any questions, please contact us at:
          <a href="mailto:researchcenter@jkkniu.edu.bd" style="color: #065f46; text-decoration: none;">researchcenter@jkkniu.edu.bd</a><br>
          Director<br>
          Mobile : +8801738113686
        </p>
        
        <p style="margin: 0;">Best regards,<br/>
        <strong>Research And Extension Center</strong><br/>
        <span style="font-size: 14px;">Jatiya Kabi Kazi Nazrul Islam University</span></p>
      </div>
    `;

    const htmlContent = createResponsiveEmailTemplate(emailContent);

    // Create attachments array with unique filenames
    const attachments = evaluationSheetUrls
      .filter(sheet => sheet.url)
      .map((sheet, index) => ({
        filename: `evaluation_sheet_${index + 1}.pdf`, // Add unique numbering
        path: path.resolve(__dirname, '..', sheet.url)
      }));

    const mailOptions = {
      from: `"Research And Extension Center" <${process.env.EMAIL_USERNAME}>`,
      to,
      subject: "Research Proposal Update Request",
      text: `Dear Researcher,\n\nThe Research and Extension Center has requested updates to your proposal: "${proposalTitle}"\n\n${message}\n\nPlease visit this link to submit your updates: ${updateLink}\n\nThis link will expire in ${expiryDays} days.\n\nBest regards,\nResearch And Extension Center\nJatiya Kabi Kazi Nazrul Islam University`,
      html: htmlContent,
      ...(attachments.length > 0 && { attachments })
    };

    const info = await transporter.sendMail(mailOptions);
    return info;
  } catch (error) {
    console.error("Error sending update request email:", error);
    throw error;
  }
};

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/**
 * Send a one-time login code (second step after a correct password).
 */
const sendLoginOtpMail = async (to, name, code, minutes, requestInfo = {}) => {
  const when = new Date().toLocaleString("en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" });
  const emailContent = `
      <div style="background-color: #065f46; color: white; padding: 40px 30px; text-align: center;">
        <h1 style="font-size: 28px; font-weight: bold; margin: 0;">Your Login Code</h1>
        <p style="font-size: 18px; margin-top: 10px;">Research And Extension Center, JKKNIU</p>
      </div>

      <div style="padding: 30px; background-color: #fafefd; color: #065f46; font-family: Arial, sans-serif;">
        <p style="font-size: 16px; line-height: 1.6;">Dear <strong>${escapeHtml(name || "User")}</strong>,</p>
        <p style="font-size: 16px; line-height: 1.6;">Use this code to finish signing in. It expires in <strong>${minutes} minutes</strong> and can be used once.</p>

        <div style="text-align: center; margin: 30px 0;">
          <span style="display: inline-block; font-size: 34px; letter-spacing: 10px; font-weight: bold; background-color: #f0f9f6; border: 2px dashed #065f46; border-radius: 8px; padding: 15px 25px; font-family: 'Courier New', monospace;">${code}</span>
        </div>

        <p style="font-size: 14px; line-height: 1.6; color: #555;">
          Requested: ${escapeHtml(when)} (Dhaka time)${requestInfo.ip ? `<br>From IP address: ${escapeHtml(requestInfo.ip)}` : ""}
        </p>
        <p style="font-size: 14px; line-height: 1.6; color: #b91c1c;">
          <strong>If you did not try to sign in, someone knows your password.</strong> Do not share this code; ask the system administrator to change your password immediately.
        </p>
      </div>

      <div style="background-color: #065f46; padding: 25px; text-align: center; font-size: 14px; color: white;">
        <p style="margin: 0;">Research And Extension Center<br/>Jatiya Kabi Kazi Nazrul Islam University</p>
      </div>
    `;

  const mailOptions = {
    from: `"Research And Extension Center" <${process.env.EMAIL_USERNAME}>`,
    to,
    subject: `${code} is your login code`,
    text: `Dear ${name || "User"},\n\nYour login code is: ${code}\n\nIt expires in ${minutes} minutes and can be used once.\nRequested: ${when} (Dhaka time)${requestInfo.ip ? `\nFrom IP address: ${requestInfo.ip}` : ""}\n\nIf you did not try to sign in, someone knows your password. Do not share this code and ask the administrator to change your password.\n\nResearch And Extension Center, JKKNIU`,
    html: createResponsiveEmailTemplate(emailContent),
  };

  return transporter.sendMail(mailOptions);
};

module.exports = {
  sendLoginOtpMail,
  sendPasswordResetCodeMail,
  sendPasswordChangedMail,
  sendMailToReviewer,
  sendMailInvoiceToReviewer,
  sendUpdateRequestEmail
};
