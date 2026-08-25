import { Router } from 'express';
import {
  createPaymentIntent,
  confirmPayment,
  getMyBillingHistory,
  getAllPayments,
  getSavedPaymentMethods,
  createSetupIntent,
  setDefaultPaymentMethod,
  detachPaymentMethod,
} from '../controllers/payment.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorize } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { createPaymentIntentSchema, confirmPaymentSchema } from '../utils/validators.js';

const router = Router();

// Apply auth to all payment routes
router.use(authenticate);

// Saved payment methods management (Patient)
router.get('/methods', authorize('patient'), getSavedPaymentMethods);
router.post('/setup-intent', authorize('patient'), createSetupIntent);
router.patch('/methods/:id/default', authorize('patient'), setDefaultPaymentMethod);
router.delete('/methods/:id', authorize('patient'), detachPaymentMethod);

// Patient checkout
router.post('/create-intent', authorize('patient'), validate(createPaymentIntentSchema), createPaymentIntent);
router.post('/confirm', authorize('patient'), validate(confirmPaymentSchema), confirmPayment);
router.get('/me', authorize('patient'), getMyBillingHistory);

// Admin-only review
router.get('/', authorize('admin'), getAllPayments);

export default router;
