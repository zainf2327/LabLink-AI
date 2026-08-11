import { Request, Response } from 'express';
import asyncHandler from '../utils/asyncHandler.js';
import { AvailabilityService } from '../services/availability.service.js';
import { ReservationService } from '../services/reservation.service.js';
import { AppError } from '../utils/AppError.js';

export const getAvailableSlots = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { regionId, date } = req.query;

  if (!regionId || typeof regionId !== 'string') {
    throw new AppError('regionId is required and must be a string', 400);
  }
  if (!date || typeof date !== 'string') {
    throw new AppError('date (YYYY-MM-DD) is required and must be a string', 400);
  }

  // Validate date format YYYY-MM-DD
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRegex.test(date)) {
    throw new AppError('date must be in YYYY-MM-DD format', 400);
  }

  const slots = await AvailabilityService.computeAvailableSlots(regionId, date);
  res.status(200).json({ success: true, data: slots });
});

export const createReservation = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const reservation = await ReservationService.createReservation(req.user.id, req.body);
  res.status(201).json({ success: true, data: reservation });
});

export const getActiveReservation = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const reservation = await ReservationService.getActiveReservationForUser(req.user.id);
  res.status(200).json({ success: true, data: reservation });
});

export const getReservationById = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const { id } = req.params;
  if (!id) {
    throw new AppError('Reservation ID is required', 400);
  }

  const reservation = await ReservationService.getReservationById(id as string, req.user.id);
  if (!reservation) {
    throw new AppError('Reservation not found or access denied', 404);
  }

  res.status(200).json({ success: true, data: reservation });
});

