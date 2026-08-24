import { api } from './api';
import type { Test } from './catalog.service';

export interface TestBundle {
  id?: string;
  _id?: string;
  name: string;
  description: string;
  tests: Test[];
  price: number;
  duration?: string;
  isHomeCollectionAvailable: boolean;
  isActive?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface GetBundlesResponse {
  success: boolean;
  bundles: TestBundle[];
  total: number;
  page: number;
  pages: number;
}

export interface CreateBundleInput {
  name: string;
  description: string;
  tests: string[];
  price: number;
  duration?: string;
  isHomeCollectionAvailable?: boolean;
  isActive?: boolean;
}

export interface UpdateBundleInput {
  name?: string;
  description?: string;
  tests?: string[];
  price?: number;
  duration?: string;
  isHomeCollectionAvailable?: boolean;
  isActive?: boolean;
}

export const bundleService = {
  async getBundles(params?: {
    page?: number;
    limit?: number;
    search?: string;
  }): Promise<GetBundlesResponse> {
    const response = await api.get('/bundles', { params });
    return response.data;
  },

  async getBundleById(id: string): Promise<{ success: boolean; bundle: TestBundle }> {
    const response = await api.get(`/bundles/${id}`);
    return response.data;
  },

  async createBundle(data: CreateBundleInput): Promise<{ success: boolean; bundle: TestBundle }> {
    const response = await api.post('/bundles', data);
    return response.data;
  },

  async updateBundle(id: string, data: UpdateBundleInput): Promise<{ success: boolean; bundle: TestBundle }> {
    const response = await api.patch(`/bundles/${id}`, data);
    return response.data;
  },

  async deactivateBundle(id: string): Promise<{ success: boolean; message: string; bundle: TestBundle }> {
    const response = await api.delete(`/bundles/${id}`);
    return response.data;
  },
};
