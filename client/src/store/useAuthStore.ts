import { create } from 'zustand';
import type { User } from '../types/auth';
import { authService } from '../services/auth.service';
import { setApiToken, setLogoutCallback } from '../services/api';
import useNotificationStore from './useNotificationStore';
import { useAiStore } from './useAiStore';

interface AuthState {
  user: User | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isCheckingAuth: boolean;
  
  login: (credentials: { email: string; password?: string }) => Promise<void>;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
  setAccessToken: (token: string | null) => void;
  logoutStore: () => void;
}

const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  isAuthenticated: false,
  isLoading: false,
  isCheckingAuth: true, // starts checking auth silently on startup

  setAccessToken: (token: string | null) => {
    setApiToken(token);
    set({ accessToken: token });
  },

  logoutStore: () => {
    setApiToken(null);
    set({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isLoading: false,
      isCheckingAuth: false,
    });
    import('./useCartStore')
      .then(({ useCartStore }) => {
        useCartStore.getState().clearLocalCart();
      })
      .catch((err) => console.error('Failed to clear cart in logoutStore:', err));
  },

  login: async (credentials) => {
    set({ isLoading: true });
    try {
      const response = await authService.login(credentials);
      setApiToken(response.accessToken);
      set({
        user: response.user,
        accessToken: response.accessToken,
        isAuthenticated: true,
        isLoading: false,
      });
      // Sync local guest cart items with backend database cart
      try {
        const { useCartStore } = await import('./useCartStore');
        await useCartStore.getState().syncLocalCartWithServer();
      } catch (cartError) {
        console.error('Failed to sync cart after login:', cartError);
      }
    } catch (error) {
      set({ isLoading: false });
      throw error;
    }
  },

  logout: async () => {
    set({ isLoading: true });
    try {
      await authService.logout();
    } catch (error) {
      console.error('API logout failed:', error);
    } finally {
      // Clear store anyway
      set({
        user: null,
        accessToken: null,
        isAuthenticated: false,
        isLoading: false,
      });
      setApiToken(null);
      useNotificationStore.getState().clearStore();
      useAiStore.getState().clearStore();
      try {
        const { useCartStore } = await import('./useCartStore');
        useCartStore.getState().clearLocalCart();
      } catch (cartError) {
        console.error('Failed to clear cart on logout:', cartError);
      }
    }
  },

  checkAuth: async () => {
    set({ isCheckingAuth: true });
    try {
      // Step 1: Attempt to refresh the access token silently
      const refreshResponse = await authService.refresh();
      const token = refreshResponse.accessToken;
      
      setApiToken(token);
      set({ accessToken: token });

      // Step 2: Fetch user profile using the new access token
      const meResponse = await authService.getMe();
      
      set({
        user: meResponse.user,
        isAuthenticated: true,
      });

      // Sync local guest cart items with backend database cart
      try {
        const { useCartStore } = await import('./useCartStore');
        await useCartStore.getState().syncLocalCartWithServer();
      } catch (cartError) {
        console.error('Failed to sync cart after silent refresh:', cartError);
      }
    } catch (error) {
      // If silent refresh fails, clear auth states quietly
      set({
        user: null,
        accessToken: null,
        isAuthenticated: false,
      });
    } finally {
      set({ isCheckingAuth: false });
    }
  },
}));

setLogoutCallback(() => {
  useAuthStore.getState().logoutStore();
  useNotificationStore.getState().clearStore();
  useAiStore.getState().clearStore();
  import('./useCartStore')
    .then(({ useCartStore }) => {
      useCartStore.getState().clearLocalCart();
    })
    .catch((err) => console.error('Failed to clear cart in logout callback:', err));
});

export default useAuthStore;
export type { AuthState };
