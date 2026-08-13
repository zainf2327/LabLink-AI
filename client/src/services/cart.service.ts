import { api } from './api';
import type { Test } from './catalog.service';

export interface CartResponse {
  success: boolean;
  data: Test[];
}

export const cartService = {
  async getCart(): Promise<CartResponse> {
    const response = await api.get<CartResponse>('/cart');
    return response.data;
  },

  async addToCart(testId: string): Promise<CartResponse> {
    const response = await api.post<CartResponse>('/cart', { testId });
    return response.data;
  },

  async removeFromCart(testId: string): Promise<CartResponse> {
    const response = await api.delete<CartResponse>(`/cart/${testId}`);
    return response.data;
  },

  async syncCart(testIds: string[]): Promise<CartResponse> {
    const response = await api.post<CartResponse>('/cart/sync', { testIds });
    return response.data;
  },

  async clearCart(): Promise<CartResponse> {
    const response = await api.delete<CartResponse>('/cart');
    return response.data;
  },
};
