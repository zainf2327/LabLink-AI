import mongoose, { Schema, Document } from 'mongoose';

export interface ICartItem {
  testId: mongoose.Types.ObjectId;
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
        testId: { type: Schema.Types.ObjectId, ref: 'Test', required: true }
      }
    ]
  },
  {
    timestamps: true,
  }
);

// Indexes
CartSchema.index({ userId: 1 });

const Cart = mongoose.model<ICart>('Cart', CartSchema);
export default Cart;
