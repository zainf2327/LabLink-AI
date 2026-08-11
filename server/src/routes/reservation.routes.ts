import { Router } from 'express';
import { getAvailableSlots, createReservation, getActiveReservation, getReservationById } from '../controllers/reservation.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorize } from '../middleware/role.middleware.js';
import { resolveSubscription } from '../middleware/subscriptionResolver.middleware.js';

const router = Router();

// Public route: guests and landing page users can browse availability
router.get('/available-slots', getAvailableSlots);

// Authenticated route: only patients can reserve slots for checkout
router.post('/reserve', authenticate, resolveSubscription, authorize('patient'), createReservation);

// Fetch current user's active reservation
router.get('/active', authenticate, authorize('patient'), getActiveReservation);

// Fetch specific reservation by ID
router.get('/:id', authenticate, authorize('patient'), getReservationById);

export default router;

