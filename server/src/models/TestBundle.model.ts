import mongoose, { Schema, Document } from 'mongoose';

export interface ITestBundle extends Document {
  name: string;
  description: string;
  tests: mongoose.Types.ObjectId[];
  price: number;
  duration?: string;
  isHomeCollectionAvailable: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const TestBundleSchema: Schema = new Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    description: { type: String, required: true, trim: true },
    tests: {
      type: [{ type: Schema.Types.ObjectId, ref: 'Test' }],
      validate: [
        (val: mongoose.Types.ObjectId[]) => val.length > 0,
        'Test bundle must contain at least one test',
      ],
      required: true,
    },
    price: { type: Number, required: true, min: 0 },
    duration: { type: String, trim: true },
    isHomeCollectionAvailable: { type: Boolean, default: true, required: true },
    isActive: { type: Boolean, default: true, required: true },
  },
  {
    timestamps: true,
  }
);

// Indexes
TestBundleSchema.index({ isActive: 1 });
TestBundleSchema.index({ name: 'text' });

const TestBundle = mongoose.model<ITestBundle>('TestBundle', TestBundleSchema);
export default TestBundle;
