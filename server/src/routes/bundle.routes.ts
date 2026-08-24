import { Router } from 'express';
import { getAllBundles, getBundleById, createBundle, updateBundle, deactivateBundle } from '../controllers/bundle.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { authorize } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { createBundleSchema, updateBundleSchema } from '../utils/validators.js';

const router = Router();

// Publicly viewable bundle catalog
router.get('/', getAllBundles);
router.get('/:id', getBundleById);

// Admin-only management endpoints
router.post('/', authenticate, authorize('admin'), validate(createBundleSchema), createBundle);
router.patch('/:id', authenticate, authorize('admin'), validate(updateBundleSchema), updateBundle);
router.delete('/:id', authenticate, authorize('admin'), deactivateBundle);

export default router;
