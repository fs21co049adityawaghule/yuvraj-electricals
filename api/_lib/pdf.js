'use strict';

const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function formatInr(amount) {
  const num = Number(amount || 0);
  return 'Rs. ' + num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function generateSalarySlipPdfBuffer(slip, companyProfile = {}) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 45 });
      const chunks = [];
      doc.on('data', chunk => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const navyDark = '#0A1628';
      const navyMid = '#1E3A5F';
      const electricBlue = '#1565C0';
      const borderGray = '#DCE4EE';
      const lightBg = '#F4F7FB';
      const textDark = '#0D1B2E';
      const textMuted = '#5A6D82';

      const pageWidth = doc.page.width;
      const contentWidth = pageWidth - 90;

      // Top Header Banner
      doc.roundedRect(45, 42, contentWidth, 84, 8).fill(navyDark);

      const logoPath = path.join(process.cwd(), 'IMAGES', 'LOGO', 'Company Logo.png');
      if (fs.existsSync(logoPath)) {
        doc.roundedRect(58, 52, 64, 64, 6).fill('#FFFFFF');
        doc.image(logoPath, 61, 55, { fit: [58, 58], align: 'center', valign: 'center' });
      }

      const companyName = (companyProfile.company_name || 'YUVRAJ ELECTRICALS').toUpperCase();
      const tagline = companyProfile.tagline || 'Electrify your business with our expertise.';
      const contactLine = `Phone: ${companyProfile.phone_primary || '9920124975'} / ${companyProfile.phone_secondary || '7738411135'}  |  Email: ${companyProfile.email || 'yuvrajshelar45@gmail.com'}`;

      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(18).text(companyName, 136, 56);
      doc.fillColor('#9EC5FE').font('Helvetica-Oblique').fontSize(9.5).text(tagline, 136, 78);
      doc.fillColor('#CBD5E1').font('Helvetica').fontSize(8.5).text(contactLine, 136, 97);

      // Title Row
      const monthName = MONTHS[(slip.salary_month || 1) - 1] || String(slip.salary_month);
      const periodLabel = `${monthName} ${slip.salary_year}`;

      doc.fillColor(textDark).font('Helvetica-Bold').fontSize(14).text('SALARY SLIP', 45, 144);
      doc.fillColor(electricBlue).font('Helvetica-Bold').fontSize(11).text(`For ${periodLabel}`, 45, 163);

      doc.fillColor(textMuted).font('Helvetica').fontSize(9)
        .text(`Slip No: ${slip.slip_number}`, 340, 146, { width: 210, align: 'right' })
        .text(`Generated: ${new Date(slip.updated_at || slip.created_at).toLocaleDateString('en-IN')}`, 340, 161, { width: 210, align: 'right' });

      // Employee Details Box
      const empBoxTop = 190;
      doc.roundedRect(45, empBoxTop, contentWidth, 98, 6).fillAndStroke(lightBg, borderGray);

      doc.fillColor(navyMid).font('Helvetica-Bold').fontSize(9.5).text('EMPLOYEE DETAILS', 58, empBoxTop + 12);
      doc.moveTo(58, empBoxTop + 27).lineTo(45 + contentWidth - 13, empBoxTop + 27).strokeColor(borderGray).stroke();

      const col1X = 58;
      const col2X = 310;
      let rowY = empBoxTop + 36;

      const drawPair = (x, y, label, val) => {
        doc.fillColor(textMuted).font('Helvetica').fontSize(8.5).text(label, x, y);
        doc.fillColor(textDark).font('Helvetica-Bold').fontSize(9.5).text(String(val || '—'), x + 95, y);
      };

      drawPair(col1X, rowY, 'Employee Name:', slip.employee_name);
      drawPair(col2X, rowY, 'Employee ID:', slip.employee_code);
      rowY += 18;
      drawPair(col1X, rowY, 'Job Role:', slip.job_role);
      drawPair(col2X, rowY, 'Email Address:', slip.employee_email || '—');
      rowY += 18;
      drawPair(col1X, rowY, 'Salary Period:', periodLabel);
      drawPair(col2X, rowY, 'Working Days / Hrs:', `${slip.total_working_days || 0} days / ${slip.actual_working_hours || 0} hrs`);

      // Salary Breakdown Table
      const tableTop = 310;
      doc.roundedRect(45, tableTop, contentWidth, 26, 4).fill(navyMid);
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(9.5)
        .text('SALARY COMPONENT', 60, tableTop + 8)
        .text('DETAILS / CALCULATION', 250, tableTop + 8)
        .text('AMOUNT (INR)', 440, tableTop + 8, { width: 95, align: 'right' });

      const rows = [
        {
          label: 'Basic Monthly Salary',
          detail: 'Fixed monthly basic pay',
          amount: formatInr(slip.basic_salary),
          isDeduction: false,
        },
        {
          label: 'Travelling Allowance',
          detail: 'Monthly conveyance & travel allowance',
          amount: formatInr(slip.travelling_allowance),
          isDeduction: false,
        },
        {
          label: 'Overtime Payment',
          detail: `${slip.overtime_hours || 0} hrs × ${formatInr(slip.overtime_wages_per_hour)}/hr`,
          amount: formatInr(slip.total_overtime_payment),
          isDeduction: false,
        },
        {
          label: 'Other Allowances',
          detail: 'Additional allowances for period',
          amount: formatInr(slip.other_allowances),
          isDeduction: false,
        },
        {
          label: 'Deductions',
          detail: 'Advances / leaves / other deductions',
          amount: `- ${formatInr(slip.deductions)}`,
          isDeduction: true,
        },
      ];

      let currY = tableTop + 26;
      rows.forEach((r, idx) => {
        const bg = idx % 2 === 0 ? '#FFFFFF' : '#F9FBFD';
        doc.rect(45, currY, contentWidth, 30).fillAndStroke(bg, borderGray);
        doc.fillColor(textDark).font('Helvetica-Bold').fontSize(9.5).text(r.label, 60, currY + 10);
        doc.fillColor(textMuted).font('Helvetica').fontSize(8.5).text(r.detail, 250, currY + 11);
        doc.fillColor(r.isDeduction ? '#C62828' : textDark).font('Helvetica-Bold').fontSize(9.5)
          .text(r.amount, 440, currY + 10, { width: 95, align: 'right' });
        currY += 30;
      });

      // Net Salary Summary Box
      const netTop = currY + 16;
      doc.roundedRect(45, netTop, contentWidth, 52, 6).fill('#EAF2FD').stroke(electricBlue);
      doc.fillColor(navyDark).font('Helvetica-Bold').fontSize(11)
        .text('NET SALARY PAYABLE', 60, netTop + 12);
      doc.fillColor(textMuted).font('Helvetica').fontSize(8.5)
        .text('Formula: Basic + Travelling Allowance + Overtime + Other Allowances - Deductions', 60, netTop + 29);
      doc.fillColor(electricBlue).font('Helvetica-Bold').fontSize(15)
        .text(formatInr(slip.net_salary), 380, netTop + 17, { width: 155, align: 'right' });

      // Footer / Signature block
      const sigTop = netTop + 95;
      doc.moveTo(45, sigTop).lineTo(205, sigTop).strokeColor('#94A3B8').stroke();
      doc.moveTo(375, sigTop).lineTo(545, sigTop).strokeColor('#94A3B8').stroke();

      doc.fillColor(textMuted).font('Helvetica').fontSize(8.5)
        .text('Employee Signature', 45, sigTop + 6, { width: 160, align: 'center' })
        .text('Authorized Signatory (Yuvraj Electricals)', 375, sigTop + 6, { width: 170, align: 'center' });

      doc.fillColor('#94A3B8').font('Helvetica').fontSize(8)
        .text('This is a computer-generated salary slip from Yuvraj Electricals Admin Management System.', 45, 760, {
          width: contentWidth,
          align: 'center',
        });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

module.exports = { generateSalarySlipPdfBuffer };
