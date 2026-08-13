import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Define Types for Report Data
interface ReportParameter {
  name: string;
  result: string;
  unit: string;
  referenceRange: string;
  status: 'Normal' | 'High' | 'Low';
}

interface ReportData {
  filename: string;
  testName: string;
  category: string;
  patientName: string;
  patientAge: number;
  patientGender: string;
  bookingId: string;
  collectionDate: string;
  reportDate: string;
  parameters: ReportParameter[];
  clinicalImpression: string;
  isAbnormal: boolean;
}

// 5 Reports Data Set
const reportsToGenerate: ReportData[] = [
  {
    filename: 'cbc_report_abnormal.pdf',
    testName: 'Complete Blood Count (CBC)',
    category: 'Hematology',
    patientName: 'John Doe',
    patientAge: 40,
    patientGender: 'Male',
    bookingId: 'BK-CBC-9901',
    collectionDate: '2026-08-12 08:30 AM',
    reportDate: '2026-08-13 10:15 AM',
    isAbnormal: true,
    parameters: [
      { name: 'White Blood Cell (WBC)', result: '14.8', unit: 'x10^3 / uL', referenceRange: '4.5 - 11.0', status: 'High' },
      { name: 'Red Blood Cell (RBC)', result: '3.10', unit: 'x10^6 / uL', referenceRange: '4.30 - 5.90', status: 'Low' },
      { name: 'Hemoglobin (Hgb)', result: '9.2', unit: 'g/dL', referenceRange: '13.5 - 17.5', status: 'Low' },
      { name: 'Hematocrit (Hct)', result: '28.5', unit: '%', referenceRange: '41.0 - 50.0', status: 'Low' },
      { name: 'Mean Cell Volume (MCV)', result: '72.0', unit: 'fL', referenceRange: '80.0 - 100.0', status: 'Low' },
      { name: 'Platelets (PLT)', result: '135', unit: 'x10^3 / uL', referenceRange: '150 - 450', status: 'Low' },
      { name: 'Neutrophils', result: '82.5', unit: '%', referenceRange: '40.0 - 70.0', status: 'High' },
      { name: 'Lymphocytes', result: '11.0', unit: '%', referenceRange: '20.0 - 40.0', status: 'Low' }
    ],
    clinicalImpression: '1. Moderate microcytic anemia, highly indicative of iron deficiency. Clinical correlation and serum iron studies are recommended.\n2. Leukocytosis with neutrophilic predominance, suggesting acute bacterial infection or systemic inflammatory process.'
  },
  {
    filename: 'lft_report_normal.pdf',
    testName: 'Liver Function Test (LFT)',
    category: 'Biochemistry',
    patientName: 'Jane Smith',
    patientAge: 34,
    patientGender: 'Female',
    bookingId: 'BK-LFT-9902',
    collectionDate: '2026-08-12 09:00 AM',
    reportDate: '2026-08-13 11:00 AM',
    isAbnormal: false,
    parameters: [
      { name: 'Alanine Aminotransferase (ALT)', result: '22', unit: 'U/L', referenceRange: '7 - 56', status: 'Normal' },
      { name: 'Aspartate Aminotransferase (AST)', result: '25', unit: 'U/L', referenceRange: '10 - 40', status: 'Normal' },
      { name: 'Alkaline Phosphatase (ALP)', result: '72', unit: 'U/L', referenceRange: '44 - 147', status: 'Normal' },
      { name: 'Total Bilirubin', result: '0.6', unit: 'mg/dL', referenceRange: '0.2 - 1.2', status: 'Normal' },
      { name: 'Direct Bilirubin', result: '0.2', unit: 'mg/dL', referenceRange: '0.0 - 0.3', status: 'Normal' },
      { name: 'Indirect Bilirubin', result: '0.4', unit: 'mg/dL', referenceRange: '0.1 - 0.8', status: 'Normal' },
      { name: 'Albumin', result: '4.2', unit: 'g/dL', referenceRange: '3.4 - 5.4', status: 'Normal' },
      { name: 'Total Protein', result: '7.1', unit: 'g/dL', referenceRange: '6.0 - 8.3', status: 'Normal' }
    ],
    clinicalImpression: 'All parameters tested are within normal limits. There is no biochemical evidence of hepatocellular injury or biliary tract obstruction at present.'
  },
  {
    filename: 'lipid_profile_report_abnormal.pdf',
    testName: 'Lipid Profile',
    category: 'Biochemistry',
    patientName: 'Bob Brown',
    patientAge: 52,
    patientGender: 'Male',
    bookingId: 'BK-LPD-9903',
    collectionDate: '2026-08-11 08:00 AM',
    reportDate: '2026-08-12 09:30 AM',
    isAbnormal: true,
    parameters: [
      { name: 'Total Cholesterol', result: '268', unit: 'mg/dL', referenceRange: '< 200', status: 'High' },
      { name: 'Triglycerides', result: '295', unit: 'mg/dL', referenceRange: '< 150', status: 'High' },
      { name: 'HDL Cholesterol', result: '31', unit: 'mg/dL', referenceRange: '> 40', status: 'Low' },
      { name: 'LDL Cholesterol', result: '178', unit: 'mg/dL', referenceRange: '< 100', status: 'High' },
      { name: 'VLDL Cholesterol', result: '59', unit: 'mg/dL', referenceRange: '5 - 40', status: 'High' },
      { name: 'Chol / HDL Ratio', result: '8.6', unit: 'ratio', referenceRange: '< 5.0', status: 'High' }
    ],
    clinicalImpression: 'Mixed dyslipidemia characterized by hypercholesterolemia, significant hypertriglyceridemia, and low HDL-C levels. This profile represents an elevated risk for atherosclerotic cardiovascular disease (ASCVD). Dietary modifications and clinical evaluation for lipid-lowering therapy are advised.'
  },
  {
    filename: 'fasting_blood_sugar_report_abnormal.pdf',
    testName: 'Fasting Blood Sugar (FBS)',
    category: 'Biochemistry',
    patientName: 'John Doe',
    patientAge: 40,
    patientGender: 'Male',
    bookingId: 'BK-FBS-9904',
    collectionDate: '2026-08-12 08:30 AM',
    reportDate: '2026-08-13 10:15 AM',
    isAbnormal: true,
    parameters: [
      { name: 'Fasting Plasma Glucose', result: '168', unit: 'mg/dL', referenceRange: '70 - 99', status: 'High' }
    ],
    clinicalImpression: 'Fasting plasma glucose value is above the diagnostic threshold for diabetes mellitus (>= 126 mg/dL). Confirmative testing with an HbA1c test and clinical evaluation for glycemic control is strongly recommended.'
  },
  {
    filename: 'thyroid_panel_report_normal.pdf',
    testName: 'Thyroid Panel (T3, T4, TSH)',
    category: 'Immunology',
    patientName: 'Jane Smith',
    patientAge: 34,
    patientGender: 'Female',
    bookingId: 'BK-THY-9905',
    collectionDate: '2026-08-11 09:00 AM',
    reportDate: '2026-08-12 11:00 AM',
    isAbnormal: false,
    parameters: [
      { name: 'Thyroid Stimulating Hormone (TSH)', result: '2.14', unit: 'uIU/mL', referenceRange: '0.40 - 4.50', status: 'Normal' },
      { name: 'Free Thyroxine (FT4)', result: '1.25', unit: 'ng/dL', referenceRange: '0.80 - 1.80', status: 'Normal' },
      { name: 'Free Triiodothyronine (FT3)', result: '3.10', unit: 'pg/mL', referenceRange: '2.30 - 4.20', status: 'Normal' }
    ],
    clinicalImpression: 'TSH and thyroid hormone levels are within normal reference ranges, indicating a euthyroid metabolic state. No clinical evidence of thyroid dysfunction.'
  }
];

// Helper to draw a single PDF report
function generatePDF(report: ReportData, outputPath: string) {
  const doc = new PDFDocument({ margin: 40, size: 'A4' });
  const stream = fs.createWriteStream(outputPath);
  doc.pipe(stream);

  // Colors
  const PRIMARY_COLOR = '#1e293b'; // Slate-800
  const SECONDARY_COLOR = '#475569'; // Slate-600
  const BORDER_COLOR = '#e2e8f0'; // Slate-200
  const RED_COLOR = '#b91c1c'; // Dark Red for High/Low
  const GREEN_COLOR = '#15803d'; // Green for Normal

  // --- HEADER SECTION ---
  // Draw deep dark banner background
  doc.rect(0, 0, doc.page.width, 100).fill(PRIMARY_COLOR);

  // Accent bar
  doc.rect(0, 100, doc.page.width, 6).fill('#0ea5e9'); // Light blue accent

  // Header Title
  doc.fillColor('#ffffff')
     .font('Helvetica-Bold')
     .fontSize(22)
     .text('LABLINK AI', 40, 25);
  doc.font('Helvetica')
     .fontSize(10)
     .text('INTELLIGENT DIAGNOSTIC PLATFORM', 40, 52);

  // Header Metadata (Right Aligned)
  doc.fillColor('#e2e8f0')
     .font('Helvetica-Bold')
     .fontSize(10)
     .text('LabLink AI Diagnostics Inc.', 380, 25, { align: 'right', width: 175 })
     .font('Helvetica')
     .fontSize(8)
     .text('123 Medical Innovation Boulevard\nSuite 500, Health Science City\nPhone: +1 (555) 019-9111\nsupport@lablink-ai.com', 380, 40, { align: 'right', width: 175 });

  // Reset text color to default dark
  doc.fillColor(PRIMARY_COLOR);

  // --- PATIENT & REPORT METADATA BOX ---
  // Rounded box for patient metadata
  doc.roundedRect(40, 125, 515, 80, 4)
     .lineWidth(1)
     .strokeColor(BORDER_COLOR)
     .stroke();

  // Column 1 (Left)
  doc.font('Helvetica-Bold').fontSize(9).text('Patient Name:', 55, 140)
     .font('Helvetica').text(report.patientName, 130, 140)
     
     .font('Helvetica-Bold').text('Age / Gender:', 55, 158)
     .font('Helvetica').text(`${report.patientAge} Years / ${report.patientGender}`, 130, 158)
     
     .font('Helvetica-Bold').text('Referring Doc:', 55, 176)
     .font('Helvetica').text('Self-Referral (Dr. G. House)', 130, 176);

  // Column 2 (Right)
  doc.font('Helvetica-Bold').text('Booking ID:', 320, 140)
     .font('Helvetica').text(report.bookingId, 410, 140)
     
     .font('Helvetica-Bold').text('Collection Date:', 320, 158)
     .font('Helvetica').text(report.collectionDate, 410, 158)
     
     .font('Helvetica-Bold').text('Report Date:', 320, 176)
     .font('Helvetica').text(report.reportDate, 410, 176);

  // --- REPORT TITLE ---
  doc.fillColor(PRIMARY_COLOR)
     .font('Helvetica-Bold')
     .fontSize(14)
     .text(report.testName.toUpperCase(), 40, 230);
  
  doc.font('Helvetica-Bold')
     .fontSize(9)
     .fillColor(SECONDARY_COLOR)
     .text(`Department: ${report.category}`, 40, 248);

  // --- RESULTS TABLE ---
  const tableY = 270;
  
  // Table Header Background
  doc.rect(40, tableY, 515, 20).fill('#f1f5f9');
  
  // Table Headers Text
  doc.fillColor(PRIMARY_COLOR)
     .font('Helvetica-Bold')
     .fontSize(9)
     .text('Test Parameter', 55, tableY + 6)
     .text('Result', 250, tableY + 6, { width: 60, align: 'right' })
     .text('Unit', 330, tableY + 6, { width: 60, align: 'center' })
     .text('Reference Interval', 400, tableY + 6, { width: 100, align: 'center' })
     .text('Flag', 510, tableY + 6, { width: 40, align: 'center' });

  // Table Data Rows
  let currentY = tableY + 20;

  report.parameters.forEach((param, index) => {
    // Alternating Row BG
    if (index % 2 === 1) {
      doc.rect(40, currentY, 515, 22).fill('#f8fafc');
    }

    // Highlight row if High/Low
    const abnormal = param.status !== 'Normal';
    if (abnormal) {
      doc.rect(40, currentY, 515, 22).fill('#fee2e2'); // Subtle red background
    }

    // Text details
    doc.fillColor(PRIMARY_COLOR)
       .font('Helvetica')
       .fontSize(9)
       .text(param.name, 55, currentY + 6);
       
    // Result (Bold red if abnormal, regular black if normal)
    if (abnormal) {
      doc.fillColor(RED_COLOR).font('Helvetica-Bold');
    } else {
      doc.fillColor(PRIMARY_COLOR).font('Helvetica');
    }
    doc.text(param.result, 250, currentY + 6, { width: 60, align: 'right' });

    // Unit
    doc.fillColor(PRIMARY_COLOR)
       .font('Helvetica')
       .text(param.unit, 330, currentY + 6, { width: 60, align: 'center' });

    // Reference Range
    doc.text(param.referenceRange, 400, currentY + 6, { width: 100, align: 'center' });

    // Status Flag
    if (abnormal) {
      doc.fillColor(RED_COLOR).font('Helvetica-Bold').text(param.status.toUpperCase(), 510, currentY + 6, { width: 40, align: 'center' });
    } else {
      doc.fillColor(GREEN_COLOR).font('Helvetica-Bold').text('NORMAL', 510, currentY + 6, { width: 40, align: 'center' });
    }

    // Draw bottom cell border
    doc.moveTo(40, currentY + 22)
       .lineTo(555, currentY + 22)
       .strokeColor(BORDER_COLOR)
       .lineWidth(0.5)
       .stroke();

    currentY += 22;
  });

  // --- CLINICAL IMPRESSION BOX ---
  currentY += 20;
  
  const boxHeight = 75;
  doc.fillColor(PRIMARY_COLOR)
     .font('Helvetica-Bold')
     .fontSize(10)
     .text('CLINICAL IMPRESSION & REMARKS:', 40, currentY);

  currentY += 15;

  // Impression Box Border
  doc.roundedRect(40, currentY, 515, boxHeight, 4)
     .lineWidth(1)
     .strokeColor(report.isAbnormal ? '#fca5a5' : BORDER_COLOR)
     .stroke();

  if (report.isAbnormal) {
    doc.rect(40, currentY, 8, boxHeight).fill(RED_COLOR); // Red sidebar accent for abnormal
  } else {
    doc.rect(40, currentY, 8, boxHeight).fill(GREEN_COLOR); // Green sidebar accent for normal
  }

  doc.fillColor('#1e293b')
     .font('Helvetica')
     .fontSize(8.5)
     .text(report.clinicalImpression, 55, currentY + 10, { width: 490, lineGap: 3 });

  // --- PATHOLOGIST SIGNATURE ---
  currentY += boxHeight + 25;

  doc.moveTo(400, currentY + 30)
     .lineTo(530, currentY + 30)
     .strokeColor(SECONDARY_COLOR)
     .lineWidth(1)
     .stroke();

  // Signature script font mock
  doc.fillColor('#0f172a')
     .font('Times-BoldItalic')
     .fontSize(13)
     .text('Dr. G. House', 420, currentY + 12);

  doc.fillColor(PRIMARY_COLOR)
     .font('Helvetica-Bold')
     .fontSize(9)
     .text('Dr. Gregory House, MD', 400, currentY + 35)
     .font('Helvetica')
     .fontSize(8)
     .text('Chief Pathologist, LabLink AI', 400, currentY + 47);

  // --- DISCLAIMER AND FOOTER ---
  const footerY = 750;
  
  // Divider
  doc.moveTo(40, footerY - 10)
     .lineTo(555, footerY - 10)
     .strokeColor(BORDER_COLOR)
     .lineWidth(0.5)
     .stroke();

  // Disclaimer Text
  const disclaimerText = 'Medical Disclaimer: This report is generated by LabLink AI Diagnostics. It is intended for informational and educational purposes only and should not be construed as definitive medical advice. Please consult with a qualified physician or healthcare provider to discuss these results and formulate a clinical treatment plan.';
  
  doc.fillColor(SECONDARY_COLOR)
     .font('Helvetica-Oblique')
     .fontSize(7)
     .text(disclaimerText, 40, footerY, { width: 430, align: 'justify', lineGap: 1 });

  // Page numbering
  doc.font('Helvetica')
     .fontSize(8)
     .text('Page 1 of 1', 490, footerY + 10, { width: 65, align: 'right' });

  doc.end();
}

// MAIN FUNCTION TO EXECUTE REPORT GENERATION
async function run() {
  const reportsDir = path.join(__dirname, '../../../reports');
  
  // Ensure reports directory exists
  if (!fs.existsSync(reportsDir)) {
    fs.mkdirSync(reportsDir, { recursive: true });
    console.log(`Created directory: ${reportsDir}`);
  }

  console.log(`Starting generation of ${reportsToGenerate.length} lab reports...`);

  reportsToGenerate.forEach((report) => {
    const fileOutPath = path.join(reportsDir, report.filename);
    generatePDF(report, fileOutPath);
    console.log(`✅ Successfully generated report: ${report.filename} -> ${fileOutPath}`);
  });

  console.log('All reports generated successfully! 🌱');
}

run().catch((err) => {
  console.error('Error running report generation script:', err);
  process.exit(1);
});
