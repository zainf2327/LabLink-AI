import { Request, Response } from 'express';
import asyncHandler from '../utils/asyncHandler.js';
import Payment from '../models/Payment.model.js';
import { paymentService } from '../services/payment.service.js';
import { createPaymentIntentSchema, confirmPaymentSchema } from '../utils/validators.js';

export const createPaymentIntent = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const validated = req.body;

  const result = await paymentService.createPaymentIntent(
    req.user.id,
    validated.reservationId || validated.bookingId,
    validated.saveCard
  );

  res.status(200).json({
    success: true,
    data: result,
  });
});

export const getSavedPaymentMethods = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const cards = await paymentService.getSavedCards(req.user.id);

  res.status(200).json({
    success: true,
    data: { cards },
  });
});

export const createSetupIntent = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const result = await paymentService.createSetupIntent(req.user.id);

  res.status(200).json({
    success: true,
    data: result,
  });
});

export const setDefaultPaymentMethod = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const id = req.params.id as string;
  await paymentService.setDefaultCard(req.user.id, id);

  res.status(200).json({
    success: true,
    message: 'Default payment method updated successfully',
  });
});

export const detachPaymentMethod = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const id = req.params.id as string;
  const result = await paymentService.detachCard(req.user.id, id);

  res.status(200).json({
    success: true,
    message: 'Payment method removed successfully',
    data: result,
  });
});

export const confirmPayment = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const validated = req.body;

  const booking = await paymentService.confirmPayment(req.user.id, validated.paymentIntentId);

  res.status(200).json({
    success: true,
    message: 'Payment confirmed and booking scheduled',
    data: { booking },
  });
});


export const getMyBillingHistory = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 10;

  const total = await Payment.countDocuments({ patientId: req.user.id });
  const payments = await Payment.find({ patientId: req.user.id })
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .populate('bookingId');

  res.status(200).json({
    success: true,
    data: {
      payments,
      pagination: {
        page,
        limit,
        total,
      },
    },
  });
});

export const getAllPayments = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 10;

  const total = await Payment.countDocuments();
  const payments = await Payment.find()
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .populate('patientId', 'name email')
    .populate('bookingId');

  res.status(200).json({
    success: true,
    data: {
      payments,
      pagination: {
        page,
        limit,
        total,
      },
    },
  });
});
