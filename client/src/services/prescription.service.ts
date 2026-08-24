import { api } from './api';

export interface PrescribedTest {
  prescribedName: string;
  matchedTestId: string | null;
  matchedName: string | null;
  price: number | null;
  confidence: 'High' | 'Medium' | 'Low' | null;
  reason: string;
}

export interface PrescriptionParseResult {
  isPrescription: boolean;
  extractedText: string;
  prescribedTests: PrescribedTest[];
  matchStats: {
    totalPrescribed: number;
    totalFound: number;
    message: string;
  };
}

export const prescriptionService = {
  async parsePrescription(file: File): Promise<{ success: boolean; data: PrescriptionParseResult }> {
    const formData = new FormData();
    formData.append('prescription', file);

    const response = await api.post('/ai/prescription/parse', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });

    return response.data;
  },
};
