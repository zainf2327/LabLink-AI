import { z } from 'zod';

export const registerSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters long').max(50, 'Name must not exceed 50 characters'),
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters long'),
  phone: z.string().min(1, 'Phone number is required'),
});

export const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters long'),
});

export const createCategorySchema = z.object({
  name: z.string().min(2, 'Category name must be at least 2 characters long').max(50, 'Category name must not exceed 50 characters'),
  description: z.string().optional(),
});

export const updateCategorySchema = createCategorySchema.partial();

export const createTestSchema = z.object({
  name: z.string().min(2, 'Test name must be at least 2 characters long').max(100, 'Test name must not exceed 100 characters'),
  description: z.string().min(5, 'Description must be at least 5 characters long'),
  type: z.enum(['lab', 'radiology']),
  categoryId: z.string().refine((val) => /^[0-9a-fA-F]{24}$/.test(val), { message: 'Invalid Category ID' }),
  price: z.number().min(0, 'Price must be a positive number'),
  preparationInstructions: z.string().optional(),
  duration: z.string().min(1, 'Duration turnaround description is required'),
  isHomeCollectionAvailable: z.boolean().optional(),
});

export const updateTestSchema = createTestSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const createCouponSchema = z.object({
  code: z.string().min(1, 'Coupon code is required'),
  discountType: z.enum(['percentage', 'fixed']),
  discountValue: z.number().min(0, 'Discount value must be a non-negative number'),
  minOrderValue: z.number().min(0, 'Minimum order value must be a non-negative number').nullable().optional(),
  maxUses: z.number().int().min(0, 'Max uses must be a non-negative integer').nullable().optional(),
  expiresAt: z.coerce.date().nullable().optional(),
  isActive: z.boolean().optional(),
});

export const updateCouponSchema = createCouponSchema.partial();

export const validateCouponSchema = z.object({
  code: z.string().min(1, 'Coupon code is required'),
  totalAmount: z.number().min(0, 'Total amount must be a non-negative number'),
});

export const createBookingSchema = z.object({
  forMemberId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid family member ID').nullable().optional(),
  tests: z.array(z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid test ID')).optional(),
  bundles: z.array(z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid bundle ID')).optional(),
  couponCode: z.string().nullable().optional(),
  homeSampling: z.object({
    requested: z.boolean(),
    address: z.string().optional(),
    scheduledAt: z.string().optional(),
    region: z.string().optional(),
    streetAddress: z.string().optional(),
    blockNumber: z.string().optional(),
    landmark: z.string().optional(),
    city: z.string().optional(),
    country: z.string().optional(),
  }).optional(),
  notes: z.string().optional(),
}).refine((data) => {
  const hasTests = data.tests && data.tests.length > 0;
  const hasBundles = data.bundles && data.bundles.length > 0;
  return hasTests || hasBundles;
}, {
  message: 'Booking must contain at least one test or bundle',
  path: ['tests'],
});

export const updateBookingStatusSchema = z.object({
  status: z.enum([
    'pending_payment',
    'scheduled',
    'sample_collected',
    'in_lab',
    'report_ready',
    'completed',
    'cancelled',
    'pending_manual_assignment',
  ], {
    message: 'Invalid booking status',
  }),
});

export const assignStaffSchema = z.object({
  assignedStaffId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid staff ID').nullable().optional(),
});

export const createPaymentIntentSchema = z.object({
  bookingId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid booking ID').optional(),
  reservationId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid reservation ID').optional(),
  saveCard: z.boolean().optional(),
}).refine((data) => data.bookingId || data.reservationId, {
  message: "Either bookingId or reservationId must be provided",
  path: ["bookingId"],
});

export const confirmPaymentSchema = z.object({
  paymentIntentId: z.string().min(1, 'paymentIntentId is required'),
});

export const verifyEmailSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  code: z.string().length(6, 'Verification code must be exactly 6 digits'),
});

export const resendVerificationSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Reset token is required'),
  password: z.string().min(6, 'Password must be at least 6 characters long'),
});

export const setPasswordSchema = z.object({
  password: z.string().min(6, 'Password must be at least 6 characters long'),
});

export const createSubscriptionPlanSchema = z.object({
  name: z.string().min(2, 'Plan name must be at least 2 characters long').max(50, 'Plan name must not exceed 50 characters'),
  price: z.number().min(0, 'Price must be a positive number'),
  maxFamilyMembers: z.number().int().min(0, 'maxFamilyMembers must be a non-negative integer'),
  features: z.array(z.string().min(1)).min(1, 'At least one feature is required'),
});

export const updateSubscriptionPlanSchema = createSubscriptionPlanSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const createSubscriptionSchema = z.object({
  planId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid Plan ID'),
});

export const createFamilyMemberSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters long').max(50, 'Name must not exceed 50 characters'),
  dateOfBirth: z.coerce.date(),
  relationship: z.string().min(2, 'Relationship is required'),
  gender: z.enum(['male', 'female', 'other']),
});

export const updateFamilyMemberSchema = createFamilyMemberSchema.partial();

export const createRegionSchema = z.object({
  city: z.string().min(2, 'City name must be at least 2 characters long').max(50, 'City name must not exceed 50 characters'),
  name: z.string().min(2, 'Region name must be at least 2 characters long').max(50, 'Region name must not exceed 50 characters'),
  country: z.string().min(2, 'Country name must be at least 2 characters long').max(50, 'Country name must not exceed 50 characters'),
});

export const updateRegionSchema = createRegionSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const updateStaffRegionsSchema = z.object({
  regions: z.array(z.string().min(1, 'Region ID must not be empty')),
});

export const createStaffSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters long').max(50, 'Name must not exceed 50 characters'),
  email: z.string().email('Please enter a valid email address'),
});

export const updateStaffShiftsSchema = z.object({
  shifts: z.array(
    z.object({
      dayOfWeek: z.number().min(0).max(6),
      startTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Start time must be in HH:MM 24h format'),
      endTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'End time must be in HH:MM 24h format'),
      timezone: z.string().min(1, 'Timezone must not be empty'),
    })
  ),
});

export const topUpWalletSchema = z.object({
  amount: z
    .number()
    .min(1, 'Minimum top-up is $1.00')
    .max(500, 'Maximum single top-up is $500.00'),
});

export const confirmTopUpSchema = z.object({
  paymentIntentId: z.string().min(1, 'Payment intent ID is required'),
});

export const editBookingSchema = z.object({
  tests: z.array(z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid test ID')).min(1, 'Booking must contain at least one test'),
});

export const createBundleSchema = z.object({
  name: z.string().min(2, 'Bundle name must be at least 2 characters long').max(100, 'Bundle name must not exceed 100 characters'),
  description: z.string().min(5, 'Description must be at least 5 characters long'),
  tests: z.array(z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid test ID')).min(1, 'Bundle must contain at least one test'),
  price: z.number().min(0, 'Price must be a positive number'),
  duration: z.string().optional(),
  isHomeCollectionAvailable: z.boolean().optional(),
});

export const updateBundleSchema = createBundleSchema.partial().extend({
  isActive: z.boolean().optional(),
});

