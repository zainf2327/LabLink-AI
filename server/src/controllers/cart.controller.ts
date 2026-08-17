import { Request, Response } from 'express';
import asyncHandler from '../utils/asyncHandler.js';
import Cart from '../models/Cart.model.js';
import Test from '../models/Test.model.js';
import logger from '../utils/logger.js';

/**
 * Helper to return cart items as a clean list of populated Test objects
 */
const getPopulatedCartItems = async (userId: string) => {
  const cart = await Cart.findOne({ userId }).populate({
    path: 'items.testId',
    model: 'Test',
  });

  if (!cart) {
    return [];
  }

  // Filter out any null/undefined references if a test was deleted in the catalog
  return cart.items
    .map((item: any) => item.testId)
    .filter((test: any) => test !== null && test !== undefined);
};

export const getCart = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const items = await getPopulatedCartItems(req.user.id);
  res.status(200).json({
    success: true,
    data: items,
  });
});

export const addToCart = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const { testId } = req.body;
  if (!testId) {
    res.status(400).json({ success: false, message: 'testId is required' });
    return;
  }

  // Verify the test exists
  const testExists = await Test.findById(testId);
  if (!testExists) {
    res.status(404).json({ success: false, message: 'Test not found' });
    return;
  }

  let cart = await Cart.findOneAndUpdate(
    { userId: req.user.id },
    { $setOnInsert: { items: [] } },
    { upsert: true, returnDocument: 'after' }
  );

  // Deduplicate
  const exists = cart.items.some((item) => item.testId.toString() === testId);
  if (!exists) {
    cart.items.push({ testId: testId as any });
    await cart.save();
  }

  const items = await getPopulatedCartItems(req.user.id);
  res.status(200).json({
    success: true,
    data: items,
  });
});

export const removeFromCart = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const { testId } = req.params;
  if (!testId) {
    res.status(400).json({ success: false, message: 'testId is required' });
    return;
  }

  const cart = await Cart.findOne({ userId: req.user.id });
  if (cart) {
    cart.items = cart.items.filter((item) => item.testId.toString() !== testId);
    await cart.save();
  }

  const items = await getPopulatedCartItems(req.user.id);
  res.status(200).json({
    success: true,
    data: items,
  });
});

export const syncCart = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const { testIds } = req.body; // Array of test ID strings from the guest/local cart
  if (!Array.isArray(testIds)) {
    res.status(400).json({ success: false, message: 'testIds must be an array' });
    return;
  }

  let cart = await Cart.findOneAndUpdate(
    { userId: req.user.id },
    { $setOnInsert: { items: [] } },
    { upsert: true, returnDocument: 'after' }
  );

  // Collect existing test IDs in database cart
  const existingTestIds = new Set(cart.items.map((item) => item.testId.toString()));

  // Add any new test IDs from guest cart
  for (const testId of testIds) {
    if (typeof testId === 'string' && !existingTestIds.has(testId)) {
      // Verify test exists before adding
      const testExists = await Test.findById(testId);
      if (testExists) {
        cart.items.push({ testId: testId as any });
        existingTestIds.add(testId);
      }
    }
  }

  await cart.save();

  const items = await getPopulatedCartItems(req.user.id);
  res.status(200).json({
    success: true,
    data: items,
  });
});

export const clearCart = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const cart = await Cart.findOne({ userId: req.user.id });
  if (cart) {
    cart.items = [];
    await cart.save();
  }

  res.status(200).json({
    success: true,
    data: [],
  });
});
