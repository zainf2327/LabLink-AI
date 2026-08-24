import { api } from './api';
import type { Test } from './catalog.service';
import type { TestBundle } from './bundle.service';

export interface CartItem {
  _id: string;
  type: 'test' | 'bundle';
  test?: Test;
  bundle?: TestBundle;
}

export interface CartResponse {
  success: boolean;
  data: CartItem[];
}

export const cartService = {
  async getCart(): Promise<CartResponse> {
    const response = await api.get<CartResponse>('/cart');
    return response.data;
  },

  async addToCart(itemId: string, type: 'test' | 'bundle' = 'test'): Promise<CartResponse> {
    const payload = type === 'test' ? { testId: itemId } : { bundleId: itemId };
    const response = await api.post<CartResponse>('/cart', payload);
    return response.data;
  },

  async removeFromCart(itemId: string): Promise<CartResponse> {
    const response = await api.delete<CartResponse>(`/cart/${itemId}`);
    return response.data;
  },

  async syncCart(items: { type: 'test' | 'bundle'; id: string }[]): Promise<CartResponse> {
    const response = await api.post<CartResponse>('/cart/sync', { items });
    return response.data;
  },

  async clearCart(): Promise<CartResponse> {
    const response = await api.delete<CartResponse>('/cart');
    return response.data;
  },
};

