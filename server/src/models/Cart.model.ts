import mongoose, { Schema, Document } from 'mongoose';

export interface ICartItem {
  testId?: mongoose.Types.ObjectId;
  bundleId?: mongoose.Types.ObjectId;
  type: 'test' | 'bundle';
}

export interface ICart extends Document {
  userId: mongoose.Types.ObjectId;
  items: ICartItem[];
  createdAt: Date;
  updatedAt: Date;
}

const CartSchema: Schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    items: [
      {
        testId: { type: Schema.Types.ObjectId, ref: 'Test' },
        bundleId: { type: Schema.Types.ObjectId, ref: 'TestBundle' },
        type: { type: String, enum: ['test', 'bundle'], required: true }
      }
    ]
  },
  {
    timestamps: true,
  }
);

const Cart = mongoose.model<ICart>('Cart', CartSchema);
export default Cart;
