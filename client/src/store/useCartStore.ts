import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Test } from '../services/catalog.service';
import type { TestBundle } from '../services/bundle.service';
import { cartService } from '../services/cart.service';
import type { CartItem } from '../services/cart.service';
import useAuthStore from './useAuthStore';

interface CartState {
  items: CartItem[];
  addItem: (item: Test | TestBundle, type?: 'test' | 'bundle') => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  clearLocalCart: () => void;
  isInCart: (itemId: string, type?: 'test' | 'bundle') => boolean;
  fetchCartFromServer: () => Promise<void>;
  syncLocalCartWithServer: () => Promise<void>;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],

      addItem: async (item, type = 'test') => {
        const itemId = item._id || item.id;
        if (!itemId) return;
        
        const exists = get().isInCart(itemId, type);
        if (!exists) {
          // Optimistically update locally
          const newCartItem: CartItem = {
            _id: `temp_${Date.now()}`,
            type,
            test: type === 'test' ? (item as Test) : undefined,
            bundle: type === 'bundle' ? (item as TestBundle) : undefined,
          };
          set({ items: [...get().items, newCartItem] });

          const isAuthenticated = useAuthStore.getState().isAuthenticated;
          if (isAuthenticated) {
            try {
              const res = await cartService.addToCart(itemId, type);
              if (res.success && res.data) {
                set({ items: res.data });
              }
            } catch (error) {
              console.error('Failed to sync added cart item with server:', error);
            }
          }
        }
      },

      removeItem: async (itemId) => {
        // Optimistically update locally (remove by matching _id, testId or bundleId)
        set({
          items: get().items.filter(
            (item) =>
              item._id !== itemId &&
              (!item.test || (item.test._id !== itemId && item.test.id !== itemId)) &&
              (!item.bundle || (item.bundle._id !== itemId && item.bundle.id !== itemId))
          ),
        });

        const isAuthenticated = useAuthStore.getState().isAuthenticated;
        if (isAuthenticated) {
          try {
            const res = await cartService.removeFromCart(itemId);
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

      isInCart: (itemId, type = 'test') => {
        return get().items.some((item) => {
          if (type === 'test' && item.type === 'test' && item.test) {
            return item.test._id === itemId || item.test.id === itemId;
          }
          if (type === 'bundle' && item.type === 'bundle' && item.bundle) {
            return item.bundle._id === itemId || item.bundle.id === itemId;
          }
          return false;
        });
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
          const itemsToSync = get()
            .items.map((item) => {
              const id = item.type === 'test' ? item.test?._id || item.test?.id : item.bundle?._id || item.bundle?.id;
              if (id) {
                return { type: item.type, id };
              }
              return null;
            })
            .filter((item): item is { type: 'test' | 'bundle'; id: string } => item !== null);

          try {
            const res = await cartService.syncCart(itemsToSync);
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

