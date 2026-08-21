import { Router } from 'express';
import { createBooking, getMyBookings, getBookingById, getAllBookings, updateBookingStatus, cancelBooking, assignStaff, autoAssignBooking, autoAssignAllBookings, editBookingPreview, editBookingConfirm } from '../controllers/booking.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorize } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { createBookingSchema, updateBookingStatusSchema, assignStaffSchema, editBookingSchema } from '../utils/validators.js';
import { resolveSubscription } from '../middleware/subscriptionResolver.middleware.js';

const router = Router();

// Apply auth to all booking routes
router.use(authenticate, resolveSubscription);

// Patient actions
router.post('/', authorize('patient'), validate(createBookingSchema), createBooking);
router.get('/me', authorize('patient'), getMyBookings);
router.post('/:id/edit-preview', authorize('patient'), validate(editBookingSchema), editBookingPreview);
router.post('/:id/edit-confirm', authorize('patient'), validate(editBookingSchema), editBookingConfirm);

// Shared role read access
router.get('/:id', authorize('patient', 'staff', 'admin'), getBookingById);

// Staff/Admin actions
router.get('/', authorize('staff', 'admin'), getAllBookings);
router.post('/auto-assign-all', authorize('admin'), autoAssignAllBookings);
router.post('/:id/auto-assign', authorize('admin', 'staff'), autoAssignBooking);
router.patch('/:id/status', authorize('staff'), validate(updateBookingStatusSchema), updateBookingStatus);
router.patch('/:id/assign-staff', authorize('admin'), validate(assignStaffSchema), assignStaff);

// Cancellation endpoint (patient status limits enforced in logic)
router.patch('/:id/cancel', authorize('patient', 'staff', 'admin'), cancelBooking);

export default router;
