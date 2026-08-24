import { Request, Response } from 'express';
import asyncHandler from '../utils/asyncHandler.js';
import Cart from '../models/Cart.model.js';
import Test from '../models/Test.model.js';
import TestBundle from '../models/TestBundle.model.js';
import logger from '../utils/logger.js';

/**
 * Helper to return cart items as a clean list of populated Test and TestBundle objects
 */
const getPopulatedCartItems = async (userId: string) => {
  const cart = await Cart.findOne({ userId })
    .populate({
      path: 'items.testId',
      model: 'Test',
    })
    .populate({
      path: 'items.bundleId',
      model: 'TestBundle',
      populate: {
        path: 'tests',
        model: 'Test',
      },
    });

  if (!cart) {
    return [];
  }

  // Map each cart item explicitly returning { _id, type: 'test'|'bundle', test?: ..., bundle?: ... }
  return cart.items
    .map((item: any) => {
      if (item.type === 'test' && item.testId) {
        return {
          _id: item._id,
          type: 'test',
          test: item.testId,
        };
      } else if (item.type === 'bundle' && item.bundleId) {
        return {
          _id: item._id,
          type: 'bundle',
          bundle: item.bundleId,
        };
      }
      return null;
    })
    .filter((item: any) => item !== null);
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

  const { testId, bundleId } = req.body;
  if (!testId && !bundleId) {
    res.status(400).json({ success: false, message: 'testId or bundleId is required' });
    return;
  }

  const type = bundleId ? 'bundle' : 'test';
  const id = bundleId || testId;

  if (type === 'test') {
    const testExists = await Test.findById(id);
    if (!testExists) {
      res.status(404).json({ success: false, message: 'Test not found' });
      return;
    }
  } else {
    const bundleExists = await TestBundle.findById(id);
    if (!bundleExists) {
      res.status(404).json({ success: false, message: 'Test bundle not found' });
      return;
    }
  }

  let cart = await Cart.findOneAndUpdate(
    { userId: req.user.id },
    { $setOnInsert: { items: [] } },
    { upsert: true, returnDocument: 'after' }
  );

  // Deduplicate
  const exists = cart.items.some((item) => {
    if (type === 'test' && item.type === 'test' && item.testId) {
      return item.testId.toString() === id;
    }
    if (type === 'bundle' && item.type === 'bundle' && item.bundleId) {
      return item.bundleId.toString() === id;
    }
    return false;
  });

  if (!exists) {
    if (type === 'test') {
      cart.items.push({ testId: id as any, type: 'test' });
    } else {
      cart.items.push({ bundleId: id as any, type: 'bundle' });
    }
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

  const { testId } = req.params; // acts as generic item ID (either testId or bundleId)
  if (!testId) {
    res.status(400).json({ success: false, message: 'ID is required' });
    return;
  }

  const cart = await Cart.findOne({ userId: req.user.id });
  if (cart) {
    cart.items = cart.items.filter((item) => {
      if (item.type === 'test' && item.testId) {
        return item.testId.toString() !== testId;
      }
      if (item.type === 'bundle' && item.bundleId) {
        return item.bundleId.toString() !== testId;
      }
      return true;
    });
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

  const { testIds, items: syncItems } = req.body;

  const itemsToSync: { type: 'test' | 'bundle'; id: string }[] = [];
  if (Array.isArray(syncItems)) {
    itemsToSync.push(...syncItems);
  } else if (Array.isArray(testIds)) {
    for (const testId of testIds) {
      if (typeof testId === 'string') {
        itemsToSync.push({ type: 'test', id: testId });
      }
    }
  }

  let cart = await Cart.findOneAndUpdate(
    { userId: req.user.id },
    { $setOnInsert: { items: [] } },
    { upsert: true, returnDocument: 'after' }
  );

  for (const itemToSync of itemsToSync) {
    const { type, id } = itemToSync;
    const exists = cart.items.some((item) => {
      if (type === 'test' && item.type === 'test' && item.testId) {
        return item.testId.toString() === id;
      }
      if (type === 'bundle' && item.type === 'bundle' && item.bundleId) {
        return item.bundleId.toString() === id;
      }
      return false;
    });

    if (!exists) {
      if (type === 'test') {
        const testExists = await Test.findById(id);
        if (testExists) {
          cart.items.push({ testId: id as any, type: 'test' });
        }
      } else if (type === 'bundle') {
        const bundleExists = await TestBundle.findById(id);
        if (bundleExists) {
          cart.items.push({ bundleId: id as any, type: 'bundle' });
        }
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

