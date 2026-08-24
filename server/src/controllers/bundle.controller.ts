import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import TestBundle from '../models/TestBundle.model.js';
import Test from '../models/Test.model.js';
import asyncHandler from '../utils/asyncHandler.js';
import { logAudit } from '../utils/auditLogger.js';

export const getAllBundles = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 10;
  const skip = (page - 1) * limit;
  const search = req.query.search as string;

  const filter: any = {};

  // Check if admin is requesting to see inactive bundles as well
  let showAll = false;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    try {
      const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as { id: string; role: string };
      if (decoded.role === 'admin') {
        showAll = true;
      }
    } catch (err) {
      // Ignore token verification errors since this endpoint is public
    }
  }

  // If not admin, only show active bundles
  if (!showAll) {
    filter.isActive = true;
  }

  if (search) {
    filter.name = { $regex: search, $options: 'i' };
  }

  const total = await TestBundle.countDocuments(filter);
  const bundles = await TestBundle.find(filter)
    .populate('tests')
    .sort({ name: 1 })
    .skip(skip)
    .limit(limit);

  res.status(200).json({
    success: true,
    bundles,
    total,
    page,
    pages: Math.ceil(total / limit),
  });
});

export const getBundleById = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;

  const bundle = await TestBundle.findById(id).populate('tests');
  if (!bundle) {
    res.status(404).json({
      success: false,
      message: 'Test bundle not found',
    });
    return;
  }

  res.status(200).json({
    success: true,
    bundle,
  });
});

export const createBundle = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const validated = req.body;

  // Validate that all referenced tests exist
  const testsCount = await Test.countDocuments({ _id: { $in: validated.tests }, isActive: true });
  if (testsCount !== validated.tests.length) {
    res.status(400).json({
      success: false,
      message: 'One or more of the selected tests do not exist or are inactive',
    });
    return;
  }

  // Check if bundle name already exists
  const existingBundle = await TestBundle.findOne({ name: { $regex: new RegExp(`^${validated.name}$`, 'i') } });
  if (existingBundle) {
    res.status(409).json({
      success: false,
      message: 'Test bundle name already exists',
    });
    return;
  }

  const bundle = await TestBundle.create(validated);

  if (req.user) {
    await logAudit({
      actorId: req.user.id,
      actorRole: req.user.role,
      action: 'CREATE_BUNDLE',
      targetModel: 'TestBundle',
      targetId: bundle.id,
      metadata: { name: bundle.name },
    });
  }

  res.status(201).json({
    success: true,
    bundle: await TestBundle.findById(bundle.id).populate('tests'),
  });
});

export const updateBundle = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const validated = req.body;

  const bundle = await TestBundle.findById(id);
  if (!bundle) {
    res.status(404).json({
      success: false,
      message: 'Test bundle not found',
    });
    return;
  }

  // Validate tests if provided
  if (validated.tests) {
    const testsCount = await Test.countDocuments({ _id: { $in: validated.tests }, isActive: true });
    if (testsCount !== validated.tests.length) {
      res.status(400).json({
        success: false,
        message: 'One or more of the selected tests do not exist or are inactive',
      });
      return;
    }
  }

  // Check duplicate name
  if (validated.name && validated.name.toLowerCase() !== bundle.name.toLowerCase()) {
    const existingBundle = await TestBundle.findOne({ name: { $regex: new RegExp(`^${validated.name}$`, 'i') } });
    if (existingBundle) {
      res.status(409).json({
        success: false,
        message: 'Test bundle name already exists',
      });
      return;
    }
  }

  const oldName = bundle.name;
  Object.assign(bundle, validated);
  await bundle.save();

  if (req.user) {
    await logAudit({
      actorId: req.user.id,
      actorRole: req.user.role,
      action: 'UPDATE_BUNDLE',
      targetModel: 'TestBundle',
      targetId: bundle.id,
      metadata: { oldName, newName: bundle.name },
    });
  }

  res.status(200).json({
    success: true,
    bundle: await TestBundle.findById(bundle.id).populate('tests'),
  });
});

export const deactivateBundle = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;

  const bundle = await TestBundle.findById(id);
  if (!bundle) {
    res.status(404).json({
      success: false,
      message: 'Test bundle not found',
    });
    return;
  }

  bundle.isActive = false;
  await bundle.save();

  if (req.user) {
    await logAudit({
      actorId: req.user.id,
      actorRole: req.user.role,
      action: 'DEACTIVATE_BUNDLE',
      targetModel: 'TestBundle',
      targetId: bundle.id,
      metadata: { name: bundle.name },
    });
  }

  res.status(200).json({
    success: true,
    message: 'Test bundle deactivated successfully',
    bundle,
  });
});
