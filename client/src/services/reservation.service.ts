import { api } from './api';

export interface Reservation {
  _id: string;
  userId: string;
  staffId: string;
  regionId: string;
  startTime: string;
  endTime: string;
  totalAmount: number;
  discountAmount: number;
  finalAmount: number;
  walletAmountUsed: number;
  tests: {
    testId: string;
    name: string;
    price: number;
  }[];
  couponId: string | null;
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
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export const reservationService = {
  async getAvailableSlots(regionId: string, date: string): Promise<{ success: boolean; data: string[] }> {
    const response = await api.get('/reservations/available-slots', { params: { regionId, date } });
    return response.data;
  },

  async createReservation(data: {
    forMemberId?: string | null;
    tests?: string[];
    bundles?: string[];
    couponCode?: string | null;
    region: string;
    streetAddress: string;
    blockNumber?: string;
    landmark?: string;
    city: string;
    country: string;
    scheduledAt: string;
    notes?: string;
  }): Promise<{ success: boolean; data: Reservation }> {
    const response = await api.post('/reservations/reserve', data);
    return response.data;
  },

  async getActiveReservation(): Promise<{ success: boolean; data: Reservation | null }> {
    const response = await api.get('/reservations/active');
    return response.data;
  },

  async getReservationById(id: string): Promise<{ success: boolean; data: Reservation }> {
    const response = await api.get(`/reservations/${id}`);
    return response.data;
  },
};

