import { Router } from 'express';
import { getCart, addToCart, removeFromCart, syncCart, clearCart } from '../controllers/cart.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';

const router = Router();

// All cart endpoints require user authentication
router.get('/', authenticate, getCart);
router.post('/', authenticate, addToCart);
router.post('/sync', authenticate, syncCart);
router.delete('/:testId', authenticate, removeFromCart);
router.delete('/', authenticate, clearCart);

export default router;
