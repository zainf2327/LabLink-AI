import { Request, Response } from 'express';
import mongoose from 'mongoose';
import asyncHandler from '../utils/asyncHandler.js';
import Booking from '../models/Booking.model.js';
import Report from '../models/Report.model.js';
import { s3Service } from '../services/s3.service.js';
import { pdfExtractService } from '../services/pdfExtract.service.js';
import { aiAssistantService } from '../services/aiAssistant.service.js';
import { logAudit } from '../utils/auditLogger.js';
import { buildReportFilename } from '../utils/reportFilename.js';
import { env } from '../config/env.js';
import logger from '../utils/logger.js';

export const uploadReport = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const { bookingId } = req.body;
  const file = req.file;

  if (!bookingId) {
    res.status(400).json({ success: false, message: 'bookingId is required' });
    return;
  }

  if (!file) {
    res.status(400).json({ success: false, message: 'No file uploaded' });
    return;
  }

  // 1. Fetch Booking and validate existence
  const booking = await Booking.findById(bookingId);
  if (!booking) {
    res.status(404).json({ success: false, message: 'Booking not found' });
    return;
  }

  // 2. Validate unique report constraint (1:1)
  const existingReport = await Report.findOne({ bookingId });
  if (existingReport) {
    res.status(409).json({ success: false, message: 'A report already exists for this booking' });
    return;
  }

  // 3. Check status is exactly 'in_lab'
  if (booking.status !== 'in_lab') {
    res.status(409).json({
      success: false,
      message: `Cannot upload report: booking status must be 'in_lab', but is currently '${booking.status}'`,
    });
    return;
  }

  const fileKey = `reports/${bookingId}.pdf`;
  let s3Url = '';

  try {
    // 4. Upload file to S3
    s3Url = await s3Service.uploadFile(file.buffer, fileKey, file.mimetype);
  } catch (err: any) {
    logger.error('S3 Upload Failed:', err);
    res.status(500).json({ success: false, message: 'Failed to upload report to file storage' });
    return;
  }

  let textContent = '';
  try {
    // 5. Extract text from PDF
    textContent = await pdfExtractService.extractText(file.buffer);
  } catch (err: any) {
    logger.error('PDF Text Extraction Failed:', err);
    // Cleanup S3 upload to avoid orphan files
    try {
      await s3Service.deleteFile(fileKey);
    } catch (cleanupErr) {
      logger.error('Failed to cleanup S3 object after parsing error:', cleanupErr);
    }

    res.status(400).json({
      success: false,
      message: 'Failed to parse PDF text: ' + err.message,
    });
    return;
  }

  // 6. Create Report document
  const report = await Report.create({
    bookingId: booking._id,
    patientId: booking.patientId,
    fileKey,
    mimeType: file.mimetype,
    uploadedBy: new mongoose.Types.ObjectId(req.user.id),
    tags: [],
    textContent,
    vectorized: false,
  });

  // 6b. Vectorize and upsert report chunks to Pinecone (non-fatal)
  try {
    await aiAssistantService.upsertReportVectors(
      booking.patientId.toString(),
      report._id.toString(),
      textContent
    );
    report.vectorized = true;
    await report.save();
  } catch (err) {
    logger.error('Pinecone vector upsert failed:', err);
  }

  // 6c. Generate AI plain-language summary (non-fatal)
  try {
    const summary = await aiAssistantService.generateSummary(textContent);
    report.summary = summary;
    report.summaryGeneratedAt = new Date();
    await report.save();
  } catch (err) {
    logger.error('AI summary generation failed:', err);
  }

  // 7. Update booking status to 'report_ready'
  booking.status = 'report_ready';
  await booking.save();

  // Trigger Report Ready Notification
  try {
    const { notifyReportReady } = await import('../services/notification.service.js');
    await notifyReportReady(booking.patientId.toString(), booking._id.toString());
  } catch (err) {
    logger.error('Failed to trigger report ready notification:', err);
  }

  // 8. Log Audit
  await logAudit({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'UPLOAD_REPORT',
    targetModel: 'Report',
    targetId: report.id,
    metadata: { bookingId, fileKey },
  });

  const reportObj = report.toObject();

  res.status(201).json({
    success: true,
    data: { report: reportObj },
  });
});

export const getMyReports = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const reports = await Report.find({ patientId: req.user.id })
    .select('-textContent -summary -fileUrl')
    .populate('bookingId', 'tests')
    .sort({ createdAt: -1 });

  res.status(200).json({
    success: true,
    data: { reports },
  });
});

export const getReportById = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const report = await Report.findById(req.params.id)
    .populate('bookingId', 'tests')
    .populate('accessLog.viewedBy', 'name');
  if (!report) {
    res.status(404).json({ success: false, message: 'Report not found' });
    return;
  }

  // Access Control: Patient can only view their own reports
  const patientIdStr = (report.patientId._id || report.patientId).toString();
  if (req.user.role === 'patient' && patientIdStr !== req.user.id) {
    res.status(403).json({ success: false, message: 'Forbidden: Access to another patient\'s report is denied' });
    return;
  }

  const reportObj = report.toObject();
  delete reportObj.fileUrl;

  res.status(200).json({
    success: true,
    data: { report: reportObj },
  });
});

export const deleteReport = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const report = await Report.findById(req.params.id);
  if (!report) {
    res.status(404).json({ success: false, message: 'Report not found' });
    return;
  }

  // 1. Delete physical object from S3
  try {
    await s3Service.deleteFile(report.fileKey);
  } catch (err) {
    logger.error(`Failed to delete S3 file for key ${report.fileKey}:`, err);
    // Log failure but proceed with DB cleanup so records do not get orphaned
  }

  // 2. Delete database entry
  await Report.findByIdAndDelete(req.params.id);

  // 3. Log Audit
  await logAudit({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'DELETE_REPORT',
    targetModel: 'Report',
    targetId: report.id,
    metadata: { fileKey: report.fileKey, bookingId: report.bookingId },
  });

  res.status(200).json({
    success: true,
    message: 'Report deleted successfully',
  });
});

export const viewReportFile = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const report = await Report.findById(req.params.id)
    .populate('patientId', 'name')
    .populate('bookingId', 'tests');

  if (!report) {
    res.status(404).json({ success: false, message: 'Report not found' });
    return;
  }

  // Access Control: Patient can only view their own reports
  const patientIdStr = (report.patientId._id || report.patientId).toString();
  if (req.user.role === 'patient' && patientIdStr !== req.user.id) {
    res.status(403).json({ success: false, message: 'Forbidden: Access to another patient\'s report is denied' });
    return;
  }

  // Log staff/admin accesses to accessLog and update lastViewedAt
  if (req.user.role === 'staff' || req.user.role === 'admin') {
    if (!report.accessLog) {
      report.accessLog = [];
    }
    report.accessLog.push({
      viewedBy: new mongoose.Types.ObjectId(req.user.id),
      viewedAt: new Date(),
      role: req.user.role,
    });
    report.lastViewedAt = new Date();
    await report.save();
  }

  const fileData = await s3Service.getFileStream(report.fileKey);
  if (!fileData) {
    res.status(404).json({ success: false, message: 'Report file not found' });
    return;
  }

  // Generate dynamic clean filename
  let patientName = 'Patient';
  if (report.patientId && (report.patientId as any).name) {
    patientName = (report.patientId as any).name;
  }
  
  let testNames: string[] = [];
  const booking = report.bookingId as any;
  if (booking && booking.tests && Array.isArray(booking.tests)) {
    testNames = booking.tests.map((t: any) => t.name);
  }

  const filename = buildReportFilename({
    patientName,
    testNames,
    createdAt: report.createdAt,
    versionSuffix: report.versionSuffix,
  }, {
    includePatientName: env.INCLUDE_PATIENT_NAME_IN_FILENAME !== false,
  });

  res.setHeader('Content-Type', fileData.mimeType || 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
  if (fileData.contentLength) {
    res.setHeader('Content-Length', fileData.contentLength);
  }

  (fileData.stream as any).pipe(res);
});

export const downloadReportFile = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const report = await Report.findById(req.params.id)
    .populate('patientId', 'name')
    .populate('bookingId', 'tests');
  
  if (!report) {
    res.status(404).json({ success: false, message: 'Report not found' });
    return;
  }

  // Access Control: Patient can only download their own reports
  const patientIdStr = (report.patientId._id || report.patientId).toString();
  if (req.user.role === 'patient' && patientIdStr !== req.user.id) {
    res.status(403).json({ success: false, message: 'Forbidden: Access to another patient\'s report is denied' });
    return;
  }

  const fileData = await s3Service.getFileStream(report.fileKey);
  if (!fileData) {
    res.status(404).json({ success: false, message: 'Report file not found' });
    return;
  }

  // Generate dynamic clean filename
  let patientName = 'Patient';
  if (report.patientId && (report.patientId as any).name) {
    patientName = (report.patientId as any).name;
  }
  
  let testNames: string[] = [];
  const booking = report.bookingId as any;
  if (booking && booking.tests && Array.isArray(booking.tests)) {
    testNames = booking.tests.map((t: any) => t.name);
  }

  const filename = buildReportFilename({
    patientName,
    testNames,
    createdAt: report.createdAt,
    versionSuffix: report.versionSuffix,
  }, {
    includePatientName: env.INCLUDE_PATIENT_NAME_IN_FILENAME !== false,
  });

  res.setHeader('Content-Type', fileData.mimeType || 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  if (fileData.contentLength) {
    res.setHeader('Content-Length', fileData.contentLength);
  }

  (fileData.stream as any).pipe(res);
});

export const retryReportAI = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const report = await Report.findById(req.params.id);
  if (!report) {
    res.status(404).json({ success: false, message: 'Report not found' });
    return;
  }

  // Access Control: Patient can only view/modify their own reports, staff and admin can access any report
  const patientIdStr = (report.patientId._id || report.patientId).toString();
  if (req.user.role === 'patient' && patientIdStr !== req.user.id) {
    res.status(403).json({ success: false, message: "Forbidden: Access to another patient's report is denied" });
    return;
  }

  const force = req.query.force === 'true';
  let vectorSuccess = report.vectorized;
  let summarySuccess = !!report.summary;
  let vectorErrorMsg = '';
  let summaryErrorMsg = '';

  // 1. Retry vectorization if not vectorized or forced
  if (!report.vectorized || force) {
    try {
      await aiAssistantService.upsertReportVectors(
        report.patientId.toString(),
        report._id.toString(),
        report.textContent || ''
      );
      report.vectorized = true;
      vectorSuccess = true;
      await report.save();
    } catch (err: any) {
      logger.error('Pinecone vector retry failed:', err);
      vectorErrorMsg = err.message || String(err);
      vectorSuccess = false;
    }
  }

  // 2. Retry summary if not generated or forced
  if (!report.summary || force) {
    try {
      const summary = await aiAssistantService.generateSummary(report.textContent || '');
      report.summary = summary;
      report.summaryGeneratedAt = new Date();
      summarySuccess = true;
      await report.save();
    } catch (err: any) {
      logger.error('AI summary retry failed:', err);
      summaryErrorMsg = err.message || String(err);
      summarySuccess = false;
    }
  }

  // Log Audit
  await logAudit({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: 'RETRY_REPORT_AI',
    targetModel: 'Report',
    targetId: report.id,
    metadata: { 
      bookingId: report.bookingId, 
      vectorSuccess, 
      summarySuccess,
      vectorError: vectorErrorMsg,
      summaryError: summaryErrorMsg
    },
  });

  if (!vectorSuccess || !summarySuccess) {
    res.status(500).json({
      success: false,
      message: `AI retry partially failed. Vectorized: ${vectorSuccess ? 'Yes' : 'No'}. Summary: ${summarySuccess ? 'Yes' : 'No'}.`,
      data: { report }
    });
    return;
  }

  res.status(200).json({
    success: true,
    message: 'AI processing completed successfully',
    data: { report },
  });
});


