import React, { useState, useEffect } from 'react';
import { useNavigate, useParams, useLocation, Link } from 'react-router-dom';
import { bookingService } from '../../services/booking.service';
import type { Booking } from '../../services/booking.service';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, CardElement, useStripe, useElements } from '@stripe/react-stripe-js';
import {
  CreditCard,
  CheckCircle,
  ArrowLeft,
  Loader,
  Wallet,
  AlertTriangle,
  FileText,
  PlusCircle,
  MinusCircle,
  RefreshCw,
} from 'lucide-react';
import { useToast } from '../../hooks/useToast';
import { catalogService } from '../../services/catalog.service';
import type { Test } from '../../services/catalog.service';

const stripePromise = loadStripe(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || '');

interface EditPreviewData {
  newTotal: number;
  newDiscount: number;
  newFinalAmount: number;
  priceDiff: number;
  refundAmount: number;
  walletAmountToCharge: number;
  stripeAmountToCharge: number;
  stripePaymentRequired: boolean;
  newTests: { testId: string; name: string; price: number }[];
}

const EditCheckoutContent: React.FC<{
  booking: Booking;
  selectedTests: string[];
  availableTests: Test[];
  onSuccess: (updatedBooking: Booking, walletUsed: number, stripeCharged: number) => void;
}> = ({ booking, selectedTests, availableTests, onSuccess }) => {
  const stripe = useStripe();
  const elements = useElements();
  const toast = useToast();
  const navigate = useNavigate();

  const [preview, setPreview] = useState<EditPreviewData | null>(null);
  const [previewLoading, setPreviewLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [cardName, setCardName] = useState('');
  const [hoursRemaining, setHoursRemaining] = useState<number>(24);

  // Periodic deadline checker (check every 30 seconds)
  useEffect(() => {
    if (!booking.homeSampling?.scheduledAt) return;

    const checkDeadline = () => {
      const scheduledTime = new Date(booking.homeSampling.scheduledAt!).getTime();
      const remaining = (scheduledTime - Date.now()) / (1000 * 60 * 60);
      setHoursRemaining(remaining);

      if (remaining < 24) {
        toast.error('The 24-hour edit window has expired for this booking. You will be redirected back.');
        navigate('/patient/dashboard');
      }
    };

    checkDeadline();
    const interval = setInterval(checkDeadline, 30000);
    return () => clearInterval(interval);
  }, [booking, navigate, toast]);

  // Fetch edit preview
  useEffect(() => {
    const fetchPreview = async () => {
      setPreviewLoading(true);
      try {
        const res = await bookingService.editBookingPreview(booking._id, selectedTests);
        if (res.success) {
          setPreview(res.data);
        }
      } catch (err: unknown) {
        const error = err as { response?: { data?: { message?: string } } };
        toast.error(error.response?.data?.message || 'Failed to fetch price preview.');
        navigate('/patient/dashboard');
      } finally {
        setPreviewLoading(false);
      }
    };
    fetchPreview();
  }, [booking._id, selectedTests, navigate, toast]);

  const handleConfirmEdit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    if (hoursRemaining < 24) {
      toast.error('The 24-hour edit window has expired.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await bookingService.editBookingConfirm(booking._id, selectedTests);
      if (res.success) {
        if (res.data.requiresPayment && res.data.clientSecret) {
          setClientSecret(res.data.clientSecret);
        } else {
          toast.success(res.message || 'Booking edited successfully!');
          onSuccess(res.data.booking, preview?.walletAmountToCharge || 0, 0);
        }
      }
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      toast.error(error.response?.data?.message || 'Failed to confirm booking modification.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements || !clientSecret || !preview) return;

    if (!cardName.trim()) {
      toast.error('Please enter the cardholder name.');
      return;
    }

    const cardElement = elements.getElement(CardElement);
    if (!cardElement) return;

    setSubmitting(true);
    try {
      const stripeResult = await stripe.confirmCardPayment(clientSecret, {
        payment_method: {
          card: cardElement,
          billing_details: {
            name: cardName,
          },
        },
      });

      if (stripeResult.error) {
        toast.error(stripeResult.error.message || 'Payment failed.');
        setSubmitting(false);
        return;
      }

      if (stripeResult.paymentIntent && stripeResult.paymentIntent.status === 'succeeded') {
        const confirmRes = await bookingService.confirmPayment(stripeResult.paymentIntent.id);
        if (confirmRes.success) {
          toast.success('Payment confirmed and booking updated successfully!');
          onSuccess(confirmRes.data.booking, preview.walletAmountToCharge, preview.stripeAmountToCharge);
        }
      }
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      toast.error(error.response?.data?.message || 'Payment confirmation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (previewLoading) {
    return (
      <div className="flex flex-col justify-center items-center py-24 gap-4">
        <RefreshCw className="animate-spin text-teal-400" size={36} />
        <span className="text-zinc-400 text-sm font-semibold tracking-wider uppercase">Calculating price adjustment...</span>
      </div>
    );
  }

  if (!preview) return null;

  // Determine added and removed tests
  const originalTestIds = booking.tests.map((t) => t.testId);
  const addedTests = availableTests.filter(
    (t) => selectedTests.includes(t._id || '') && !originalTestIds.includes(t._id || '')
  );
  const removedTests = booking.tests.filter((t) => !selectedTests.includes(t.testId));
  const unchangedTests = booking.tests.filter((t) => selectedTests.includes(t.testId));

  // Determine if fasting is required for newly added tests
  const fastingTests = addedTests.filter(
    (t) => t.preparationInstructions?.toLowerCase().includes('fast')
  );

  const renderTestChangesBreakdown = () => (
    <div className="glassmorphic-card p-6 rounded-3xl border border-zinc-800 bg-zinc-900/20 space-y-4 animate-fade-in">
      <h3 className="text-sm font-extrabold text-zinc-300 uppercase tracking-wider border-b border-zinc-900 pb-2.5">
        Test Changes Breakdown
      </h3>

      <div className="space-y-3">
        {/* Added Tests */}
        {addedTests.map((test) => (
          <div
            key={test._id}
            className="flex items-center justify-between p-3 rounded-2xl border border-emerald-500/20 bg-emerald-500/5 text-emerald-300 animate-fade-in"
          >
            <div className="flex items-center gap-3">
              <PlusCircle size={18} className="text-emerald-400 shrink-0" />
              <div>
                <span className="text-xs font-bold block">{test.name}</span>
                <span className="text-[10px] text-zinc-400 block mt-0.5">{test.description}</span>
              </div>
            </div>
            <span className="text-xs font-black text-emerald-400 shrink-0">+${test.price.toFixed(2)}</span>
          </div>
        ))}

        {/* Unchanged/Retained Tests */}
        {unchangedTests.map((test) => (
          <div
            key={test.testId}
            className="flex items-center justify-between p-3 rounded-2xl border border-zinc-800 bg-zinc-900/10 text-zinc-400"
          >
            <div className="flex items-center gap-3">
              <FileText size={18} className="text-zinc-500 shrink-0" />
              <div>
                <span className="text-xs font-medium block text-zinc-300">{test.name}</span>
              </div>
            </div>
            <span className="text-xs font-semibold text-zinc-400 shrink-0">${test.price.toFixed(2)}</span>
          </div>
        ))}

        {/* Removed Tests */}
        {removedTests.map((test) => (
          <div
            key={test.testId}
            className="flex items-center justify-between p-3 rounded-2xl border border-rose-500/10 bg-rose-500/5 text-rose-300/80 animate-fade-in"
          >
            <div className="flex items-center gap-3">
              <MinusCircle size={18} className="text-rose-400 shrink-0" />
              <div>
                <span className="text-xs font-medium block line-through">{test.name}</span>
              </div>
            </div>
            <span className="text-xs font-bold text-rose-400 line-through shrink-0">-${test.price.toFixed(2)}</span>
          </div>
        ))}
      </div>
    </div>
  );

  const renderFastingGuidelines = () => {
    if (fastingTests.length === 0) return null;
    return (
      <div className="p-5 rounded-3xl border border-amber-500/30 bg-amber-500/5 text-zinc-200 space-y-3 animate-fade-in">
        <h4 className="text-xs font-extrabold text-amber-400 uppercase tracking-widest flex items-center gap-2">
          <AlertTriangle size={16} />
          <span>Fasting Guidelines & Recommendations</span>
        </h4>
        <p className="text-[11px] text-zinc-400 leading-relaxed">
          The following newly added test(s) require fasting: 
          <span className="text-zinc-200 font-bold"> {fastingTests.map((t) => t.name).join(', ')}</span>.
          Fasting for 8–12 hours before sampling is necessary for diagnostics accuracy.
        </p>
        {booking.homeSampling?.scheduledAt && (
          <div className="pt-2 border-t border-amber-500/10 flex items-center justify-between flex-wrap gap-2 text-[11px]">
            <span className="text-zinc-400">
              Current slot: <strong className="text-zinc-200">{new Date(booking.homeSampling.scheduledAt).toLocaleString()}</strong>
            </span>
            <span className="text-amber-400 font-medium">
              Recommendation: Schedule in the morning (8 AM - 11 AM)
            </span>
          </div>
        )}
      </div>
    );
  };

  const renderPricingBreakdown = (isPaymentRequired: boolean) => (
    <div className="glassmorphic-card p-6 rounded-3xl border border-zinc-800 bg-zinc-900/20 space-y-6">
      <h3 className="text-sm font-extrabold text-zinc-300 uppercase tracking-wider border-b border-zinc-900 pb-2.5">
        Pricing Adjustment
      </h3>

      <div className="space-y-3.5 text-xs text-zinc-400">
        <div className="flex justify-between">
          <span>Original Paid:</span>
          <span className="font-semibold text-zinc-300">${booking.finalAmount.toFixed(2)}</span>
        </div>
        <div className="flex justify-between">
          <span>New Catalog Total:</span>
          <span className="font-semibold text-zinc-300">${preview.newTotal.toFixed(2)}</span>
        </div>
        {preview.newDiscount > 0 && (
          <div className="flex justify-between text-teal-400">
            <span>New Total Discounts:</span>
            <span>-${preview.newDiscount.toFixed(2)}</span>
          </div>
        )}
        <div className="flex justify-between border-b border-zinc-800 pb-3 text-zinc-200">
          <span className="font-bold">New Final Cost:</span>
          <span className="font-extrabold text-sm text-zinc-100">${preview.newFinalAmount.toFixed(2)}</span>
        </div>

        <div className="pt-2">
          {preview.priceDiff < 0 ? (
            <div className="space-y-3 animate-fade-in">
              <div className="flex justify-between items-center text-teal-400 font-bold bg-teal-500/10 border border-teal-500/20 p-3 rounded-2xl">
                <span className="flex items-center gap-1.5">
                  <Wallet size={14} />
                  Refund to Wallet:
                </span>
                <span>${preview.refundAmount.toFixed(2)}</span>
              </div>
              <button
                onClick={() => handleConfirmEdit()}
                disabled={submitting}
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-black text-xs font-bold transition-all disabled:opacity-50 cursor-pointer text-center"
              >
                {submitting ? 'Confirming...' : 'Save & Confirm Refund'}
              </button>
            </div>
          ) : preview.priceDiff === 0 ? (
            <div className="space-y-3 animate-fade-in">
              <div className="text-zinc-400 font-medium bg-zinc-900/40 border border-zinc-800 p-3 rounded-2xl text-center">
                No price difference.
              </div>
              <button
                onClick={() => handleConfirmEdit()}
                disabled={submitting}
                className="w-full py-3 rounded-2xl bg-zinc-850 hover:bg-zinc-800 text-zinc-200 text-xs font-bold transition-all border border-zinc-800 disabled:opacity-50 cursor-pointer text-center"
              >
                {submitting ? 'Updating...' : 'Confirm Changes'}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex justify-between items-center text-amber-400 font-bold bg-amber-500/10 border border-amber-500/20 p-3 rounded-2xl">
                <span>Additional Surcharge:</span>
                <span>+${preview.priceDiff.toFixed(2)}</span>
              </div>
              {preview.walletAmountToCharge > 0 && (
                <div className="flex justify-between text-zinc-400 px-1 text-[11px]">
                  <span>Deducted from Wallet:</span>
                  <span className="font-semibold text-zinc-300">-${preview.walletAmountToCharge.toFixed(2)}</span>
                </div>
              )}
              {preview.stripeAmountToCharge > 0 && (
                <div className="flex justify-between text-zinc-200 font-bold px-1 border-t border-zinc-800/80 pt-2 text-[11px]">
                  <span>Due via Card (Stripe):</span>
                  <span>${preview.stripeAmountToCharge.toFixed(2)}</span>
                </div>
              )}

              {!isPaymentRequired && (
                <button
                  onClick={() => handleConfirmEdit()}
                  disabled={submitting}
                  className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-black text-xs font-bold transition-all disabled:opacity-50 cursor-pointer text-center animate-fade-in"
                >
                  {submitting ? 'Generating Checkout...' : 'Confirm & Proceed to Payment'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const renderStripeForm = () => (
    <div className="glassmorphic-card p-6 rounded-3xl border border-zinc-800 bg-zinc-900/20 space-y-6 animate-fade-in">
      <h3 className="text-sm font-extrabold text-zinc-300 uppercase tracking-wider border-b border-zinc-900 pb-2.5 flex items-center gap-2">
        <CreditCard size={18} className="text-emerald-400" />
        <span>Secure Card Payment Details</span>
      </h3>

      <form onSubmit={handlePaymentSubmit} className="space-y-6">
        <div className="bg-emerald-500/10 border border-emerald-500/20 p-4 rounded-2xl text-emerald-300 space-y-1.5">
          <span className="font-extrabold text-xs flex items-center gap-1.5">
            Card Surcharge
          </span>
          <p className="text-[11px] text-zinc-400 leading-tight">
            Please pay the remaining amount of <strong className="text-zinc-200">${preview.stripeAmountToCharge.toFixed(2)}</strong> via credit/debit card to apply changes.
          </p>
        </div>

        <div className="space-y-4 text-zinc-800">
          <div>
            <label className="block text-[9px] font-extrabold text-zinc-500 uppercase tracking-widest mb-1.5">
              Cardholder Name
            </label>
            <input
              type="text"
              value={cardName}
              onChange={(e) => setCardName(e.target.value)}
              placeholder="e.g. John Doe"
              required
              className="w-full px-4 py-2.5 rounded-2xl border border-slate-200 bg-white focus:outline-none focus:border-emerald-500/50 text-xs font-semibold text-slate-800 placeholder-slate-400"
            />
          </div>

          <div>
            <label className="block text-[9px] font-extrabold text-zinc-500 uppercase tracking-widest mb-1.5">
              Card Details
            </label>
            <div className="p-4 border border-slate-200 rounded-2xl bg-white focus-within:border-emerald-500/50">
              <CardElement
                options={{
                  style: {
                    base: {
                      fontSize: '12px',
                      color: '#1e293b',
                      '::placeholder': {
                        color: '#94a3b8',
                      },
                    },
                    invalid: {
                      color: '#f43f5e',
                    },
                  },
                }}
              />
            </div>
          </div>
        </div>

        <div className="flex gap-4 pt-2">
          <button
            type="button"
            onClick={() => setClientSecret(null)}
            className="flex-1 py-3 rounded-2xl border border-zinc-800 hover:bg-zinc-850 text-zinc-400 text-xs font-bold transition-all cursor-pointer text-center"
          >
            Modify Selection
          </button>
          <button
            type="submit"
            disabled={submitting || !stripe}
            className="flex-2 py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-black text-xs font-bold transition-all disabled:opacity-50 cursor-pointer flex justify-center items-center gap-2"
          >
            {submitting ? (
              <>
                <RefreshCw size={14} className="animate-spin" />
                <span>Processing...</span>
              </>
            ) : (
              <span>Pay & Confirm Update</span>
            )}
          </button>
        </div>
      </form>
    </div>
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
      {clientSecret ? (
        <>
          {/* Surcharge checkout active: Card Details on Left (2 cols) */}
          <div className="lg:col-span-2 space-y-6">
            {renderStripeForm()}
          </div>
          {/* Changes summary & pricing breakdown on Right (1 col) */}
          <div className="lg:col-span-1 space-y-6 animate-fade-in">
            {renderPricingBreakdown(true)}
            {renderTestChangesBreakdown()}
            {renderFastingGuidelines()}
          </div>
        </>
      ) : (
        <>
          {/* Preview state: changes list on Left (2 cols) */}
          <div className="lg:col-span-2 space-y-6">
            {renderTestChangesBreakdown()}
            {renderFastingGuidelines()}
          </div>
          {/* Pricing summary/Proceed action on Right (1 col) */}
          <div className="lg:col-span-1 space-y-6">
            {renderPricingBreakdown(false)}
          </div>
        </>
      )}
    </div>
  );
};

export const EditCheckout: React.FC = () => {
  const { bookingId } = useParams<{ bookingId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();

  const [booking, setBooking] = useState<Booking | null>(null);
  const [availableTests, setAvailableTests] = useState<Test[]>([]);
  const [loading, setLoading] = useState(true);
  const [successBooking, setSuccessBooking] = useState<Booking | null>(null);
  const [walletUsed, setWalletUsed] = useState(0);
  const [stripeCharged, setStripeCharged] = useState(0);

  const state = location.state as { selectedTests?: string[] } | null;
  const selectedTests = state?.selectedTests;

  // Handle reloads or page direct access without state
  useEffect(() => {
    if (!selectedTests || selectedTests.length === 0) {
      const delay = setTimeout(() => {
        toast.warning('No pending test edits detected. Returning to dashboard.');
        navigate('/patient/dashboard');
      }, 3000);
      return () => clearTimeout(delay);
    }
  }, [selectedTests, navigate, toast]);

  // Fetch original booking and tests catalog
  useEffect(() => {
    if (!selectedTests || !bookingId) return;

    const initializeData = async () => {
      setLoading(true);
      try {
        const [bookingRes, catalogRes] = await Promise.all([
          bookingService.getBookingById(bookingId),
          catalogService.getTests({ page: 1, limit: 100 }),
        ]);

        if (bookingRes.success && bookingRes.data?.booking) {
          const b = bookingRes.data.booking;
          // Security checks: ensure it is in editable state
          if (b.status !== 'scheduled' && b.status !== 'pending_manual_assignment') {
            toast.error('Only bookings in scheduled or pending assignment states can be edited.');
            navigate('/patient/dashboard');
            return;
          }
          setBooking(b);
        }

        if (catalogRes.success && catalogRes.tests) {
          setAvailableTests(catalogRes.tests.filter((t) => t.isActive));
        }
      } catch (err: unknown) {
        const error = err as { response?: { data?: { message?: string } } };
        toast.error(error.response?.data?.message || 'Failed to initialize edit checkout page.');
        navigate('/patient/dashboard');
      } finally {
        setLoading(false);
      }
    };

    initializeData();
  }, [bookingId, selectedTests, navigate, toast]);

  const handleSuccess = (updatedBooking: Booking, wUsed: number, sCharged: number) => {
    setWalletUsed(wUsed);
    setStripeCharged(sCharged);
    setSuccessBooking(updatedBooking);
  };

  // 1. Success state template
  if (successBooking) {
    return (
      <div className="min-h-screen bg-zinc-950 bg-grid-pattern text-zinc-100 flex flex-col justify-center items-center px-4 py-12">
        <div className="glassmorphic-card max-w-xl w-full p-8 rounded-3xl text-center border-emerald-500/30 flex flex-col items-center gap-6">
          <div className="w-20 h-20 rounded-full bg-emerald-500/10 border-2 border-emerald-400 flex items-center justify-center shadow-lg shadow-emerald-500/5 animate-pulse">
            <CheckCircle className="text-emerald-400" size={40} />
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl font-extrabold bg-gradient-to-r from-emerald-400 to-teal-300 bg-clip-text text-transparent">
              Booking Updated Successfully!
            </h2>
            <p className="text-zinc-400 text-sm">
              Your modifications have been locked in and confirmed on our records.
            </p>
          </div>

          <div className="w-full bg-zinc-900/50 rounded-2xl p-5 border border-zinc-800 text-left space-y-3.5">
            <div className="flex justify-between text-xs text-zinc-500">
              <span>Booking ID</span>
              <span className="font-mono text-zinc-300 font-bold">{successBooking._id}</span>
            </div>
            <div className="flex justify-between text-xs text-zinc-500">
              <span>Updated Cost</span>
              <span className="text-zinc-300 font-bold">${successBooking.finalAmount.toFixed(2)}</span>
            </div>
            {walletUsed > 0 && (
              <div className="flex justify-between text-xs text-zinc-500">
                <span className="text-teal-400 font-bold flex items-center gap-1">
                  Wallet Charged:
                </span>
                <span className="text-teal-400 font-bold">${walletUsed.toFixed(2)}</span>
              </div>
            )}
            {stripeCharged > 0 && (
              <div className="flex justify-between text-xs text-zinc-500">
                <span className="text-emerald-400 font-bold flex items-center gap-1">
                  Paid via Card:
                </span>
                <span className="text-emerald-400 font-bold">${stripeCharged.toFixed(2)}</span>
              </div>
            )}
            <div className="pt-2.5 border-t border-zinc-800 text-xs text-zinc-400 leading-normal">
              <span className="font-semibold block text-zinc-300 mb-1">Updated Diagnostic Tests:</span>
              <ul className="list-disc pl-4 space-y-0.5">
                {successBooking.tests.map((t) => (
                  <li key={t.testId}>{t.name}</li>
                ))}
              </ul>
            </div>
          </div>

          <Link
            to="/patient/dashboard"
            className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-black text-sm font-bold shadow-lg shadow-emerald-500/10 transition-all text-center"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  // 2. Reload fallback error layout
  if (!selectedTests || selectedTests.length === 0) {
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col justify-center items-center px-4">
        <div className="glassmorphic-card max-w-md w-full p-8 rounded-3xl text-center border-amber-500/20 flex flex-col items-center gap-4">
          <AlertTriangle className="text-amber-500" size={48} />
          <h2 className="text-lg font-bold text-zinc-200">No modifications detected</h2>
          <p className="text-xs text-zinc-400 leading-normal">
            We couldn't find any pending test edits for this session. You will be automatically redirected to the dashboard in a few seconds.
          </p>
          <button
            onClick={() => navigate('/patient/dashboard')}
            className="mt-2 w-full py-2.5 rounded-xl border border-zinc-800 hover:bg-zinc-900 text-zinc-300 text-xs font-bold transition-all cursor-pointer"
          >
            Go Back Now
          </button>
        </div>
      </div>
    );
  }

  // 3. Loading state template
  if (loading || !booking) {
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col justify-center items-center">
        <Loader className="animate-spin text-emerald-400" size={36} />
        <p className="text-xs text-zinc-500 uppercase font-bold tracking-widest mt-4">
          Loading Edit Summary Details...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 bg-grid-pattern text-zinc-100 flex flex-col">
      {/* Header */}
      <header className="border-b border-zinc-900 bg-zinc-950/80 sticky top-0 z-40 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link
            to="/patient/dashboard"
            className="flex items-center gap-2 text-zinc-400 hover:text-zinc-200 transition-colors text-xs font-semibold"
          >
            <ArrowLeft size={16} />
            <span>Cancel & Back</span>
          </Link>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
            <span className="text-zinc-400 text-xs font-bold uppercase tracking-wider">Secure Booking Edit</span>
          </div>
        </div>
      </header>

      {/* Main Content Grid */}
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 flex-1">
        <div className="mb-8">
          <h2 className="text-2xl font-extrabold bg-gradient-to-r from-teal-400 to-emerald-400 bg-clip-text text-transparent">
            Review Booking Modifications
          </h2>
          <p className="text-xs text-zinc-500 mt-1 uppercase font-bold tracking-wide">
            Original Booking ID: {booking._id}
          </p>
        </div>

        <Elements stripe={stripePromise}>
          <EditCheckoutContent
            booking={booking}
            selectedTests={selectedTests}
            availableTests={availableTests}
            onSuccess={handleSuccess}
          />
        </Elements>
      </main>
    </div>
  );
};

export default EditCheckout;
