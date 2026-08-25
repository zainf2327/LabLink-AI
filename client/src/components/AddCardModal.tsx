import React, { useState } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, CardElement, useStripe, useElements } from '@stripe/react-stripe-js';
import { X, CreditCard, ShieldCheck, Loader } from 'lucide-react';
import { paymentMethodService } from '../services/paymentMethod.service';
import { useToast } from '../hooks/useToast';

const stripePromise = loadStripe(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || '');

interface AddCardFormProps {
  onSuccess: () => void;
  onClose: () => void;
}

const AddCardForm: React.FC<AddCardFormProps> = ({ onSuccess, onClose }) => {
  const stripe = useStripe();
  const elements = useElements();
  const toast = useToast();

  const [cardholderName, setCardholderName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!stripe || !elements) {
      setError('Stripe has not loaded yet.');
      return;
    }

    if (!cardholderName.trim()) {
      setError('Cardholder name is required.');
      return;
    }

    const cardElement = elements.getElement(CardElement);
    if (!cardElement) {
      setError('Card input is missing.');
      return;
    }

    setLoading(true);
    try {
      // 1. Create SetupIntent on backend
      const { clientSecret } = await paymentMethodService.createSetupIntent();
      if (!clientSecret) {
        throw new Error('Failed to generate setup intent.');
      }

      // 2. Confirm card setup with Stripe
      const result = await stripe.confirmCardSetup(clientSecret, {
        payment_method: {
          card: cardElement,
          billing_details: {
            name: cardholderName,
          },
        },
      });

      if (result.error) {
        setError(result.error.message || 'Failed to save card. Please check details.');
        setLoading(false);
        return;
      }

      toast.success('Card added and saved successfully!');
      onSuccess();
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || 'Failed to save payment method.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="p-6 space-y-4">
      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-600">
          {error}
        </div>
      )}

      <div className="space-y-1.5">
        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider">
          Cardholder Name
        </label>
        <input
          type="text"
          placeholder="Jane Doe"
          value={cardholderName}
          onChange={(e) => setCardholderName(e.target.value)}
          required
          className="w-full px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:border-blue-500 transition-all"
        />
      </div>

      <div className="space-y-1.5">
        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider">
          Card Details
        </label>
        <div className="w-full px-4 py-3 rounded-xl bg-white border border-slate-200 focus-within:border-blue-500 transition-all">
          <CardElement
            options={{
              style: {
                base: {
                  color: '#1e293b',
                  fontFamily: '"Inter", system-ui, sans-serif',
                  fontSize: '14px',
                  fontSmoothing: 'antialiased',
                  '::placeholder': {
                    color: '#94a3b8',
                  },
                },
                invalid: {
                  color: '#ef4444',
                  iconColor: '#ef4444',
                },
              },
            }}
          />
        </div>
      </div>

      <div className="flex items-center gap-2 pt-1 text-xs text-slate-400">
        <ShieldCheck size={14} className="text-emerald-500 shrink-0" />
        <span>Card information is securely tokenized with 256-bit Stripe encryption.</span>
      </div>

      <div className="pt-4 border-t border-slate-100 flex justify-end gap-2.5">
        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold transition-all cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={loading || !stripe}
          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold transition-all shadow-md shadow-blue-600/10 flex items-center gap-2 cursor-pointer"
        >
          {loading ? (
            <>
              <Loader size={14} className="animate-spin" />
              <span>Saving Card...</span>
            </>
          ) : (
            <>
              <CreditCard size={14} />
              <span>Save Card</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
};

interface AddCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const AddCardModal: React.FC<AddCardModalProps> = ({ isOpen, onClose, onSuccess }) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" />
      <div className="relative w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/50">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <CreditCard size={16} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-800">Add Payment Card</h3>
              <p className="text-[11px] text-slate-400">Save a card for faster bookings and top-ups</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <Elements stripe={stripePromise}>
          <AddCardForm onSuccess={onSuccess} onClose={onClose} />
        </Elements>
      </div>
    </div>
  );
};

export default AddCardModal;
