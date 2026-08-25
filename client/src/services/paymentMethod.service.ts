import { api } from './api';

export interface SavedCard {
  id: string;
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
  isDefault: boolean;
}

export interface GetSavedCardsResponse {
  success: boolean;
  data: {
    cards: SavedCard[];
  };
}

export interface SetupIntentResponse {
  success: boolean;
  data: {
    clientSecret: string | null;
    id: string;
  };
}

export const paymentMethodService = {
  async getSavedCards(): Promise<SavedCard[]> {
    const response = await api.get<GetSavedCardsResponse>('/payments/methods');
    return response.data.data.cards || [];
  },

  async createSetupIntent(): Promise<SetupIntentResponse['data']> {
    const response = await api.post<SetupIntentResponse>('/payments/setup-intent', {});
    return response.data.data;
  },

  async setDefaultCard(paymentMethodId: string): Promise<{ success: boolean; message: string }> {
    const response = await api.patch(`/payments/methods/${paymentMethodId}/default`, {});
    return response.data;
  },

  async removeCard(paymentMethodId: string): Promise<{ success: boolean; message: string }> {
    const response = await api.delete(`/payments/methods/${paymentMethodId}`);
    return response.data;
  },
};
