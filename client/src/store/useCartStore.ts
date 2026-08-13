import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Test } from '../services/catalog.service';
import { cartService } from '../services/cart.service';
import useAuthStore from './useAuthStore';

interface CartState {
  items: Test[];
  addItem: (test: Test) => Promise<void>;
  removeItem: (testId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  clearLocalCart: () => void;
  isInCart: (testId: string) => boolean;
  fetchCartFromServer: () => Promise<void>;
  syncLocalCartWithServer: () => Promise<void>;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],

      addItem: async (test) => {
        const exists = get().items.some((item) => item._id === test._id);
        if (!exists) {
          // Optimistically update locally (and persist to localStorage)
          set({ items: [...get().items, test] });

          const isAuthenticated = useAuthStore.getState().isAuthenticated;
          if (isAuthenticated && test._id) {
            try {
              const res = await cartService.addToCart(test._id);
              if (res.success && res.data) {
                set({ items: res.data });
              }
            } catch (error) {
              console.error('Failed to sync added cart item with server:', error);
            }
          }
        }
      },

      removeItem: async (testId) => {
        // Optimistically update locally
        set({ items: get().items.filter((item) => item._id !== testId) });

        const isAuthenticated = useAuthStore.getState().isAuthenticated;
        if (isAuthenticated) {
          try {
            const res = await cartService.removeFromCart(testId);
            if (res.success && res.data) {
              set({ items: res.data });
            }
          } catch (error) {
            console.error('Failed to sync removed cart item with server:', error);
          }
        }
      },

      clearCart: async () => {
        set({ items: [] });

        const isAuthenticated = useAuthStore.getState().isAuthenticated;
        if (isAuthenticated) {
          try {
            await cartService.clearCart();
          } catch (error) {
            console.error('Failed to clear cart on server:', error);
          }
        }
      },

      clearLocalCart: () => {
        set({ items: [] });
      },

      isInCart: (testId) => {
        return get().items.some((item) => item._id === testId);
      },

      fetchCartFromServer: async () => {
        const isAuthenticated = useAuthStore.getState().isAuthenticated;
        if (isAuthenticated) {
          try {
            const res = await cartService.getCart();
            if (res.success && res.data) {
              set({ items: res.data });
            }
          } catch (error) {
            console.error('Failed to fetch cart from server:', error);
          }
        }
      },

      syncLocalCartWithServer: async () => {
        const isAuthenticated = useAuthStore.getState().isAuthenticated;
        if (isAuthenticated) {
          const localTestIds = get()
            .items.map((item) => item._id)
            .filter((id): id is string => typeof id === 'string');

          try {
            const res = await cartService.syncCart(localTestIds);
            if (res.success && res.data) {
              set({ items: res.data });
            }
          } catch (error) {
            console.error('Failed to sync guest cart with server:', error);
            // Fallback: load cart items from server directly
            await get().fetchCartFromServer();
          }
        }
      },
    }),
    {
      name: 'lablink-cart', // Unique localStorage key name
    }
  )
);

export default useCartStore;
