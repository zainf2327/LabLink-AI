import mongoose, { Schema, Document } from 'mongoose';

export interface IReservation extends Document {
  userId: mongoose.Types.ObjectId;
  staffId: mongoose.Types.ObjectId;
  regionId: string;
  startTime: Date;
  endTime: Date;
  totalAmount: number;
  discountAmount: number;
  finalAmount: number;
  walletAmountUsed: number;
  forMemberId: mongoose.Types.ObjectId | null;
  tests: {
    testId: mongoose.Types.ObjectId;
    name: string;
    price: number;
  }[];
  bundles?: {
    bundleId: mongoose.Types.ObjectId;
    name: string;
    price: number;
  }[];
  couponId: mongoose.Types.ObjectId | null;
  notes: string;
  streetAddress: string;
  blockNumber: string;
  landmark: string;
  city: string;
  country: string;
  requestHomeSampling: boolean;
  technicianName: string;
  regionName: string;
  couponCode: string | null;
  subscriptionTierUsed: string | null;
  paymentIntentId: string | null;
  clientSecret: string | null;
  status: 'ACTIVE' | 'COMPLETED' | 'EXPIRED' | 'CANCELLED';
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ReservationSchema: Schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    staffId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    regionId: { type: String, required: true },
    startTime: { type: Date, required: true },
    endTime: { type: Date, required: true },
    totalAmount: { type: Number, required: true },
    discountAmount: { type: Number, required: true },
    finalAmount: { type: Number, required: true },
    walletAmountUsed: { type: Number, default: 0 },
    forMemberId: { type: Schema.Types.ObjectId, ref: 'FamilyMember', default: null },
    tests: [
      {
        testId: { type: Schema.Types.ObjectId, ref: 'Test', required: true },
        name: { type: String, required: true },
        price: { type: Number, required: true },
      },
    ],
    bundles: [
      {
        bundleId: { type: Schema.Types.ObjectId, ref: 'TestBundle', required: true },
        name: { type: String, required: true },
        price: { type: Number, required: true },
      },
    ],
    couponId: { type: Schema.Types.ObjectId, ref: 'Coupon', default: null },
    notes: { type: String, default: '' },
    streetAddress: { type: String, default: '' },
    blockNumber: { type: String, default: '' },
    landmark: { type: String, default: '' },
    city: { type: String, default: '' },
    country: { type: String, default: '' },
    requestHomeSampling: { type: Boolean, default: true },
    technicianName: { type: String, required: true },
    regionName: { type: String, required: true },
    couponCode: { type: String, default: null },
    subscriptionTierUsed: { type: String, default: null },
    paymentIntentId: { type: String, default: null },
    clientSecret: { type: String, default: null },
    status: {
      type: String,
      enum: ['ACTIVE', 'COMPLETED', 'EXPIRED', 'CANCELLED'],
      default: 'ACTIVE',
      required: true,
    },
    expiresAt: { type: Date, required: true },
  },
  {
    timestamps: true,
  }
);

// Indexes
// 1. Partial compound unique index to block duplicate active reservations per staff member/time slot
ReservationSchema.index(
  { staffId: 1, startTime: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'ACTIVE' },
  }
);

// 2. TTL index for automatic physical document cleanup after 24 hours
ReservationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

const Reservation = mongoose.model<IReservation>('Reservation', ReservationSchema);
export default Reservation;
