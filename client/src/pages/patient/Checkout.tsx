import React, { useState, useEffect } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import useAuthStore from '../../store/useAuthStore';
import useCartStore from '../../store/useCartStore';
import { bookingService } from '../../services/booking.service';
import { reservationService } from '../../services/reservation.service';
import type { Booking } from '../../services/booking.service';
import { walletService } from '../../services/wallet.service';
import { familyService } from '../../services/family.service';
import type { FamilyMember } from '../../services/family.service';
import { subscriptionService } from '../../services/subscription.service';
import { regionService } from '../../services/region.service';
import type { Region } from '../../services/region.service';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, CardElement, useStripe, useElements } from '@stripe/react-stripe-js';
import {
  Trash2,
  Calendar,
  MapPin,
  Tag,
  CreditCard,
  CheckCircle,
  ArrowLeft,
  ArrowRight,
  Loader,
  Home,
  FileText,
  Wallet,
  Clock,
  AlertCircle,
} from 'lucide-react';
import { useToast } from '../../hooks/useToast';
import { DateTimeSlotPicker } from '../../components/DateTimeSlotPicker';

// Initialize Stripe Promise
const stripePromise = loadStripe(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || '');

const parseLocalDateTime = (localDateTimeStr: string): Date => {
  const [datePart, timePart] = localDateTimeStr.split('T');
  const [year, month, day] = datePart.split('-').map(Number);
  const [hour, minute] = timePart.split(':').map(Number);
  return new Date(year, month - 1, day, hour, minute);
};

const CheckoutForm: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { items, removeItem, clearCart } = useCartStore();

  const stripe = useStripe();
  const elements = useElements();

  // Booking details states
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([]);
  const [activeSubscription, setActiveSubscription] = useState<any>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string>('');
  const [requestHomeSampling, setRequestHomeSampling] = useState(false);
  const [region, setRegion] = useState('lahore_johar_town');
  const [streetAddress, setStreetAddress] = useState('House 123, Street 5');
  const [blockNumber, setBlockNumber] = useState('Block C');
  const [landmark, setLandmark] = useState('Near Central Park');
  const [city, setCity] = useState('Lahore');
  const [country, setCountry] = useState('Pakistan');
  const [scheduledAt, setScheduledAt] = useState('');
  const [notes, setNotes] = useState('');
  const [availableRegions, setAvailableRegions] = useState<Region[]>([]);

  const handleRegionChange = (selectedRegionId: string) => {
    setRegion(selectedRegionId);
    const found = availableRegions.find((r) => r._id === selectedRegionId);
    if (found) {
      setCity(found.city);
      setCountry(found.country);
    }
  };

  // Wallet state
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [walletLoading, setWalletLoading] = useState(true);

  // Coupon states
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<any>(null);
  const [couponError, setCouponError] = useState<string | null>(null);

  // Flow control states
  const [step, setStep] = useState<'details' | 'slots' | 'payment' | 'success'>('details');
  const [loading, setLoading] = useState(false);
  const [createdBooking, setCreatedBooking] = useState<any>(null);
  const [paymentSecret, setPaymentSecret] = useState<string | null>(null);
  const [walletAmountUsed, setWalletAmountUsed] = useState<number>(0);
  const [stripeChargeAmount, setStripeChargeAmount] = useState<number>(0);
  const [refreshCounter, setRefreshCounter] = useState(0);

  // Countdown state
  const [timeLeft, setTimeLeft] = useState<number>(900);
  const [showExpiredModal, setShowExpiredModal] = useState(false);

  const toast = useToast();

  // Credit Card states
  const [cardName, setCardName] = useState('');

  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const paramBookingId = searchParams.get('bookingId') || location.state?.bookingId || null;
  const paramReservationId = searchParams.get('reservationId') || location.state?.reservationId || null;

  const [existingBooking, setExistingBooking] = useState<Booking | null>(null);
  const [loadingBooking, setLoadingBooking] = useState<boolean>(false);
  const [existingReservation, setExistingReservation] = useState<any | null>(null);
  const [loadingReservation, setLoadingReservation] = useState<boolean>(false);

  // Calculate pricing
  const isResumingReservation = !!existingReservation;
  const subtotal = isResumingReservation
    ? existingReservation.totalAmount
    : items.reduce((sum, item) => {
        if (item.type === 'test' && item.test) {
          return sum + item.test.price;
        }
        if (item.type === 'bundle' && item.bundle) {
          return sum + item.bundle.price;
        }
        return sum;
      }, 0);
  const subDiscountPercent = activeSubscription?.planSnapshot?.testDiscountPercent || 0;
  const subDiscount = isResumingReservation
    ? existingReservation.discountAmount
    : (subDiscountPercent / 100) * subtotal;
  const afterSubDiscount = subtotal - subDiscount;

  const discount = isResumingReservation
    ? 0 // discount is already factored into totalAmount/finalAmount
    : (appliedCoupon ? appliedCoupon.discountAmount : 0);
  const afterCoupon = Math.max(0, afterSubDiscount - discount);

  const walletApplied = isResumingReservation
    ? existingReservation.walletAmountUsed
    : Math.min(walletBalance, afterCoupon);

  const finalTotal = isResumingReservation
    ? existingReservation.finalAmount
    : Math.max(0, afterCoupon - walletApplied);

  useEffect(() => {
    // Redirect if cart is empty and not on success step and not loading an existing booking or reservation
    if (!paramBookingId && !paramReservationId && items.length === 0 && step !== 'success') {
      navigate('/tests');
    }
  }, [items, navigate, step, paramBookingId, paramReservationId]);



  useEffect(() => {
    // Fetch family members and active subscription
    const fetchFamilyAndSub = async () => {
      try {
        const [familyRes, subRes] = await Promise.all([
          familyService.getMyFamilyMembers(),
          subscriptionService.getMySubscription(),
        ]);

        let activeMemberIds: string[] = [];
        if (subRes.success && subRes.subscription) {
          setActiveSubscription(subRes.subscription);
          activeMemberIds = subRes.subscription.activeFamilyMemberIds || [];
        }

        if (familyRes.success && familyRes.data) {
          const filtered = familyRes.data.filter((m: FamilyMember) => activeMemberIds.includes(m._id));
          setFamilyMembers(filtered);
        }
      } catch (err) {
        console.error('Failed to load family details and active subscription:', err);
      }
    };
    fetchFamilyAndSub();

    // Fetch wallet balance
    const fetchWallet = async () => {
      try {
        const res = await walletService.getWalletBalance();
        if (res.success) {
          setWalletBalance(res.data.walletBalance);
        }
      } catch {
        // Wallet fetch is non-critical — fail silently
      } finally {
        setWalletLoading(false);
      }
    };
    fetchWallet();
  }, []);

  useEffect(() => {
    const fetchRegions = async () => {
      try {
        const res = await regionService.getRegions({ all: true });
        if (res.success && res.regions) {
          setAvailableRegions(res.regions);
          // If the current region is not in the list of fetched active regions, select the first active region as default
          if (res.regions.length > 0) {
            const hasDefault = res.regions.some((r) => r._id === 'lahore_johar_town');
            if (hasDefault) {
              setRegion('lahore_johar_town');
              setCity('Lahore');
              setCountry('Pakistan');
            } else {
              const first = res.regions[0];
              setRegion(first._id);
              setCity(first.city);
              setCountry(first.country);
            }
          }
        }
      } catch (err) {
        console.error('Failed to load regions:', err);
      }
    };
    fetchRegions();
  }, []);

  useEffect(() => {
    if (step !== 'payment' || !createdBooking || !('expiresAt' in createdBooking)) {
      return;
    }

    const expiryTime = new Date(createdBooking.expiresAt).getTime();
    
    const calculateTimeLeft = () => {
      const difference = expiryTime - Date.now();
      if (difference <= 0) {
        setTimeLeft(0);
        setShowExpiredModal(true);
        return false;
      }
      setTimeLeft(Math.floor(difference / 1000));
      return true;
    };

    calculateTimeLeft();

    const timer = setInterval(() => {
      const active = calculateTimeLeft();
      if (!active) {
        clearInterval(timer);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [step, createdBooking]);

  const handleExpiredModalClose = () => {
    setShowExpiredModal(false);
    setPaymentSecret(null);
    const reservationToRehydrate = existingReservation || createdBooking;

    setExistingReservation(null);
    setCreatedBooking(null);

    if (reservationToRehydrate && reservationToRehydrate.tests && reservationToRehydrate.tests.length > 0) {
      const { addItem } = useCartStore.getState();
      reservationToRehydrate.tests.forEach((t: any) => {
        addItem({
          _id: t.testId,
          name: t.name,
          price: t.price,
          isHomeCollectionAvailable: true,
          type: 'lab',
          description: '',
          categoryId: '',
          duration: '30 mins',
        });
      });
    }

    navigate('/checkout', { replace: true });
    setStep('slots');
    toast.info('Your reservation expired. We have restored your tests to the cart. Please select a new appointment date and time slot.');
  };

  useEffect(() => {
    if (paramBookingId) {
      const loadBooking = async () => {
        setLoadingBooking(true);
        try {
          const res = await bookingService.getBookingById(paramBookingId);
          if (res.success && res.data?.booking) {
            const booking = res.data.booking;
            setExistingBooking(booking);
            
            // Generate or fetch payment intent
            const intentRes = await bookingService.createPaymentIntent(booking._id);
            if (intentRes.success) {
              const { clientSecret, walletAmountUsed: wUsed, stripeAmount } = intentRes.data;
              setWalletAmountUsed(wUsed);
              setStripeChargeAmount(stripeAmount);
              
              if (!clientSecret || stripeAmount === 0) {
                // If it is covered by wallet
                setCreatedBooking({ ...booking, status: 'scheduled' });
                setStep('success');
              } else {
                setPaymentSecret(clientSecret);
                setStep('payment');
              }
            }
          }
        } catch (err: any) {
          toast.error(err.response?.data?.message || 'Failed to load booking details.');
        } finally {
          setLoadingBooking(false);
        }
      };
      loadBooking();
    }
  }, [paramBookingId]);

  useEffect(() => {
    if (paramReservationId) {
      const loadReservation = async () => {
        setLoadingReservation(true);
        try {
          const res = await reservationService.getReservationById(paramReservationId);
          if (res.success && res.data) {
            const reservation = res.data;
            if (reservation.status !== 'ACTIVE' || new Date(reservation.expiresAt).getTime() <= Date.now()) {
              toast.error('This reservation has expired or is not active.');
              navigate('/tests');
              return;
            }

            setExistingReservation(reservation);
            setCreatedBooking(reservation); // sets state so the countdown timer hook runs
            setRequestHomeSampling(true);
            setRegion(reservation.regionId);
            setStreetAddress(reservation.streetAddress);
            setBlockNumber(reservation.blockNumber);
            setLandmark(reservation.landmark);
            setCity(reservation.city);
            setCountry(reservation.country);
            setScheduledAt(new Date(reservation.startTime).toISOString().slice(0, 16));
            setNotes(reservation.notes);

            // Generate or fetch payment intent for reservation
            const intentRes = await bookingService.createPaymentIntent(reservation._id, true);
            if (intentRes.success) {
              const { clientSecret, walletAmountUsed: wUsed, stripeAmount, booking } = intentRes.data;
              setWalletAmountUsed(wUsed);
              setStripeChargeAmount(stripeAmount);

              if (!clientSecret || stripeAmount === 0) {
                clearCart();
                if (booking) {
                  setCreatedBooking(booking);
                } else {
                  setCreatedBooking({ ...reservation, status: 'scheduled' });
                }
                setStep('success');
              } else {
                setPaymentSecret(clientSecret);
                setStep('payment');
              }
            }
          }
        } catch (err: any) {
          toast.error(err.response?.data?.message || 'Failed to load reservation details.');
          navigate('/tests');
        } finally {
          setLoadingReservation(false);
        }
      };
      loadReservation();
    }
  }, [paramReservationId, navigate]);


  const handleApplyCoupon = async () => {
    if (!couponCode.trim()) return;
    setCouponError(null);
    try {
      const res = await bookingService.validateCoupon(couponCode, afterSubDiscount);
      if (res.success) {
        setAppliedCoupon(res.data);
        setCouponError(null);
      }
    } catch (err: any) {
      setAppliedCoupon(null);
      setCouponError(err.response?.data?.message || 'Failed to validate coupon');
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponCode('');
  };



  const handleDetailsSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (requestHomeSampling) {
      const unavailableTest = items.find((item) => {
        if (item.type === 'test' && item.test) {
          return !item.test.isHomeCollectionAvailable;
        }
        if (item.type === 'bundle' && item.bundle) {
          return item.bundle.isHomeCollectionAvailable === false || !item.bundle.tests.every((t: { isHomeCollectionAvailable: boolean }) => t.isHomeCollectionAvailable);
        }
        return false;
      });
      if (unavailableTest) {
        const name = unavailableTest.type === 'test' ? unavailableTest.test?.name : unavailableTest.bundle?.name;
        toast.error(`Home collection is not available for test/package: "${name}"`);
        return;
      }

      if (!streetAddress.trim()) {
        toast.error('Please enter a street address for home sampling collection.');
        return;
      }
    }

    setStep('slots');
  };

  const handleSlotsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!scheduledAt) {
      toast.error('Please select a scheduled date and time.');
      return;
    }
    if (parseLocalDateTime(scheduledAt) <= new Date()) {
      toast.error('Appointment slot must be in the future.');
      return;
    }

    setLoading(true);
    try {
      if (requestHomeSampling) {
        const reservationRes = await reservationService.createReservation({
          forMemberId: selectedMemberId || null,
          tests: items.filter((item) => item.type === 'test').map((item) => item.test?._id || ''),
          bundles: items.filter((item) => item.type === 'bundle').map((item) => item.bundle?._id || ''),
          couponCode: appliedCoupon ? couponCode : null,
          region,
          streetAddress,
          blockNumber: blockNumber || undefined,
          landmark: landmark || undefined,
          city,
          country,
          scheduledAt: parseLocalDateTime(scheduledAt).toISOString(),
          notes,
        });

        if (reservationRes.success) {
          const reservation = reservationRes.data;
          setCreatedBooking(reservation);

          const intentRes = await bookingService.createPaymentIntent(reservation._id, true);
          if (intentRes.success) {
            const { clientSecret, walletAmountUsed: wUsed, stripeAmount, booking } = intentRes.data;
            setWalletAmountUsed(wUsed);
            setStripeChargeAmount(stripeAmount);

            if (!clientSecret || stripeAmount === 0) {
              clearCart();
              if (booking) {
                setCreatedBooking(booking);
              } else {
                setCreatedBooking((prev: any) => {
                  if (!prev) return null;
                  return { ...prev, status: 'scheduled' };
                });
              }
              setStep('success');
            } else {
              setPaymentSecret(clientSecret);
              setStep('payment');
            }
          }
        }
      } else {
        const bookingRes = await bookingService.createBooking({
          forMemberId: selectedMemberId || null,
          tests: items.filter((item) => item.type === 'test').map((item) => item.test?._id || ''),
          bundles: items.filter((item) => item.type === 'bundle').map((item) => item.bundle?._id || ''),
          couponCode: appliedCoupon ? couponCode : null,
          homeSampling: {
            requested: false,
            scheduledAt: parseLocalDateTime(scheduledAt).toISOString(),
          },
          notes,
        });

        if (bookingRes.success) {
          const booking = bookingRes.data.booking;
          setCreatedBooking(booking);

          const intentRes = await bookingService.createPaymentIntent(booking._id, false);
          if (intentRes.success) {
            const { clientSecret, walletAmountUsed: wUsed, stripeAmount, booking: completedBooking } = intentRes.data;
            setWalletAmountUsed(wUsed);
            setStripeChargeAmount(stripeAmount);

            if (!clientSecret || stripeAmount === 0) {
              clearCart();
              if (completedBooking) {
                setCreatedBooking(completedBooking);
              } else {
                setCreatedBooking((prev: any) => {
                  if (!prev) return null;
                  return { ...prev, status: 'scheduled' };
                });
              }
              setStep('success');
            } else {
              setPaymentSecret(clientSecret);
              setStep('payment');
            }
          }
        }
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to create booking or reservation.');
      if (err.response?.status === 409) {
        setRefreshCounter((prev) => prev + 1);
        setScheduledAt('');
      }
    } finally {
      setLoading(false);
    }
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!stripe || !elements || !paymentSecret) {
      toast.error('Stripe has not initialized. Please try again.');
      return;
    }

    if (!cardName.trim()) {
      toast.error('Please enter the cardholder name.');
      return;
    }

    const cardElement = elements.getElement(CardElement);
    if (!cardElement) {
      toast.error('Payment element missing.');
      return;
    }

    setLoading(true);
    try {
      // 1. Confirm Card Payment client-side with Stripe
      const stripeResult = await stripe.confirmCardPayment(paymentSecret, {
        payment_method: {
          card: cardElement,
          billing_details: {
            name: cardName,
            email: user?.email || undefined,
          },
        },
      });

      if (stripeResult.error) {
        toast.error(stripeResult.error.message || 'Payment failed. Please check card details.');
        setLoading(false);
        return;
      }

      if (stripeResult.paymentIntent && stripeResult.paymentIntent.status === 'succeeded') {
        // 2. Call backend confirmation with real payment intent ID
        const confirmRes = await bookingService.confirmPayment(stripeResult.paymentIntent.id);
        if (confirmRes.success) {
          clearCart();
          setCreatedBooking(confirmRes.data.booking);
          toast.success('Payment confirmed! Your booking is now scheduled.');
          setStep('success');
        }
      }
    } catch (err) {
      const apiError = err as { response?: { data?: { message?: string } } };
      toast.error(
        apiError.response?.data?.message || 'Payment confirmation failed. Please check card details.'
      );
    } finally {
      setLoading(false);
    }
  };

  if (step === 'success') {
    return (
      <div className="min-h-screen bg-zinc-950 bg-grid-pattern text-zinc-100 flex flex-col justify-center items-center px-4 py-12">
        <div className="glassmorphic-card max-w-xl w-full p-8 rounded-3xl text-center border-emerald-500/30 flex flex-col items-center gap-6">
          <div className="w-20 h-20 rounded-full bg-emerald-500/10 border-2 border-emerald-400 flex items-center justify-center shadow-lg shadow-emerald-500/5 animate-pulse">
            <CheckCircle className="text-emerald-400" size={40} />
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl font-extrabold bg-gradient-to-r from-emerald-400 to-teal-300 bg-clip-text text-transparent">
              Booking Confirmed!
            </h2>
            <p className="text-zinc-400 text-sm">
              Thank you for trusting LabLink AI. Your payment has been received successfully.
            </p>
          </div>

          <div className="w-full bg-zinc-900/50 rounded-2xl p-5 border border-zinc-800 text-left space-y-3">
            <div className="flex justify-between text-xs text-zinc-500">
              <span>Booking ID</span>
              <span className="font-mono text-zinc-300 font-bold">{createdBooking?._id}</span>
            </div>
            <div className="flex justify-between text-xs text-zinc-500">
              <span>Patient Name</span>
              <span className="text-zinc-300 font-medium">{user?.name}</span>
            </div>
            <div className="flex justify-between text-xs text-zinc-500">
              <span>Scheduled Status</span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 text-[10px] uppercase font-bold border border-emerald-500/20">
                {createdBooking?.status}
              </span>
            </div>
            {walletAmountUsed > 0 && (
              <div className="flex justify-between text-xs text-zinc-500 border-t border-zinc-800 pt-2">
                <span className="text-teal-600 flex items-center gap-1">
                  <Wallet size={11} />
                  Wallet Credit Used
                </span>
                <span className="text-teal-600 font-semibold">${walletAmountUsed.toFixed(2)}</span>
              </div>
            )}
            {stripeChargeAmount > 0 && (
              <div className="flex justify-between text-xs text-zinc-500">
                <span>Charged via Stripe</span>
                <span className="text-zinc-300 font-semibold">${stripeChargeAmount.toFixed(2)}</span>
              </div>
            )}
            {createdBooking?.homeSampling?.requested && (
              <div className="pt-2 border-t border-zinc-800 space-y-1">
                <span className="text-xs text-emerald-400 font-semibold flex items-center gap-1">
                  <Home size={12} />
                  <span>Home Sampling Scheduled</span>
                </span>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Address: {createdBooking?.homeSampling?.address}
                </p>
                <p className="text-[11px] text-zinc-400">
                  Time: {new Date(createdBooking?.homeSampling?.scheduledAt).toLocaleString()}
                </p>
                <p className="text-[11px] text-teal-400 flex items-center gap-1 mt-1">
                  <Calendar size={12} />
                  <span>Google Calendar Event Scheduled: {createdBooking?.homeSampling?.calendarEventId}</span>
                </p>
              </div>
            )}
          </div>

          <div className="w-full grid grid-cols-2 gap-4">
            <Link
              to="/tests"
              className="px-5 py-3 rounded-2xl bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 hover:border-zinc-700 text-zinc-300 text-sm font-semibold transition-all text-center"
            >
              Browse Catalog
            </Link>
            <Link
              to="/patient/dashboard"
              className="px-5 py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-black text-sm font-bold shadow-lg shadow-emerald-500/10 transition-all text-center"
            >
              Go to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (loadingBooking || loadingReservation) {
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col justify-center items-center">
        <Loader className="animate-spin text-emerald-400" size={36} />
        <p className="text-xs text-zinc-500 uppercase font-bold tracking-widest mt-4">
          Loading Checkout Details...
        </p>
      </div>
    );
  }


  return (
    <div className="min-h-screen bg-zinc-950 bg-grid-pattern text-zinc-100 flex flex-col">
      {/* Header */}
      <header className="border-b border-zinc-900 bg-zinc-950/80 sticky top-0 z-40 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link to="/tests" className="flex items-center gap-2 text-zinc-400 hover:text-zinc-200 transition-colors text-xs font-semibold">
            <ArrowLeft size={16} />
            <span>Back to Tests</span>
          </Link>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
            <span className="text-zinc-400 text-xs font-bold uppercase tracking-wider">Secure Checkout</span>
          </div>
        </div>
      </header>

      {/* Main Grid */}
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-1 lg:grid-cols-3 gap-8 flex-1">
        {/* Left Columns: Form Steps */}
        <div className="lg:col-span-2 space-y-6">

          {step === 'details' && (
            <form onSubmit={handleDetailsSubmit} className="glassmorphic-card p-6 rounded-3xl space-y-6">
              <h3 className="text-lg font-bold text-zinc-100 flex items-center gap-2 border-b border-zinc-900 pb-3">
                <MapPin size={18} className="text-emerald-400" />
                <span>Patient & Location Details</span>
              </h3>

              {/* Patient Selection */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider block">
                  Testing For
                </label>
                <select
                  value={selectedMemberId}
                  onChange={(e) => setSelectedMemberId(e.target.value)}
                  className="w-full py-3 px-4 rounded-xl border border-zinc-800/80 bg-zinc-900/40 text-zinc-200 text-sm focus:outline-none focus:border-emerald-500/50 cursor-pointer"
                >
                  <option value="" className="bg-zinc-950">{user?.name || 'Self'} (Self)</option>
                  {familyMembers.map((member) => (
                    <option key={member._id} value={member._id} className="bg-zinc-950">
                      {member.name} ({member.relationship})
                    </option>
                  ))}
                </select>
              </div>

              {/* Home Sampling Toggle */}
              <div className="p-4 rounded-2xl border border-zinc-800/80 bg-zinc-900/20 space-y-4">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requestHomeSampling}
                    onChange={(e) => setRequestHomeSampling(e.target.checked)}
                    className="w-4 h-4 rounded border-zinc-800 bg-zinc-900 text-emerald-500 focus:ring-emerald-500/30 accent-emerald-500"
                  />
                  <div>
                    <span className="text-sm font-bold text-zinc-200 block">Request Home Sampling Collection</span>
                    <span className="text-[11px] text-zinc-500 block mt-0.5">
                      A certified lab technician will visit your address to collect samples.
                    </span>
                  </div>
                </label>

                {requestHomeSampling && (
                  <div className="pt-4 border-t border-zinc-900 space-y-4 animate-fadeIn">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider block">
                          Region
                        </label>
                        <select
                          value={region}
                          onChange={(e) => handleRegionChange(e.target.value)}
                          className="w-full py-3 px-4 rounded-xl border border-zinc-800/80 bg-zinc-900/40 text-zinc-200 text-sm focus:outline-none focus:border-emerald-500/50 cursor-pointer"
                        >
                          {availableRegions.length === 0 ? (
                            <option value="" disabled>No regions available</option>
                          ) : (
                            Object.entries(
                              availableRegions.reduce((groups: Record<string, Region[]>, r) => {
                                const groupKey = `${r.city}, ${r.country}`;
                                if (!groups[groupKey]) groups[groupKey] = [];
                                groups[groupKey].push(r);
                                return groups;
                              }, {})
                            ).map(([groupLabel, regs]) => (
                              <optgroup key={groupLabel} label={groupLabel}>
                                {regs.map((r) => (
                                  <option key={r._id} value={r._id}>
                                    {r.name}
                                  </option>
                                ))}
                              </optgroup>
                            ))
                          )}
                        </select>
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider block">
                          Street Address
                        </label>
                        <input
                          type="text"
                          value={streetAddress}
                          onChange={(e) => setStreetAddress(e.target.value)}
                          placeholder="e.g. House 123, Street 5"
                          className="w-full py-3 px-4 rounded-xl border border-zinc-800/80 bg-zinc-900/40 text-zinc-200 text-sm placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500/50"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider block">
                          Block Number (Optional)
                        </label>
                        <input
                          type="text"
                          value={blockNumber}
                          onChange={(e) => setBlockNumber(e.target.value)}
                          placeholder="e.g. Block C"
                          className="w-full py-3 px-4 rounded-xl border border-zinc-800/80 bg-zinc-900/40 text-zinc-200 text-sm placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500/50"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider block">
                          Landmark (Optional)
                        </label>
                        <input
                          type="text"
                          value={landmark}
                           onChange={(e) => setLandmark(e.target.value)}
                          placeholder="e.g. Near Central Park"
                          className="w-full py-3 px-4 rounded-xl border border-zinc-800/80 bg-zinc-900/40 text-zinc-200 text-sm placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500/50"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider block">
                          City
                        </label>
                        <input
                          type="text"
                          value={city}
                          readOnly
                          className="w-full py-3 px-4 rounded-xl border border-zinc-800/80 bg-zinc-900/20 text-zinc-500 text-sm focus:outline-none"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider block">
                          Country
                        </label>
                        <input
                          type="text"
                          value={country}
                          readOnly
                          className="w-full py-3 px-4 rounded-xl border border-zinc-800/80 bg-zinc-900/20 text-zinc-500 text-sm focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Special Notes */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider block">
                  Additional Notes (Optional)
                </label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Please call before arriving, or patient is wheelchair bound."
                  className="w-full py-3 px-4 rounded-xl border border-zinc-800/80 bg-zinc-900/40 text-zinc-200 text-sm placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500/50 min-h-24 resize-none"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-black text-sm font-bold shadow-lg shadow-emerald-500/5 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Select Appointment Slot</span>
                <ArrowRight size={16} />
              </button>
            </form>
          )}

          {step === 'slots' && (
            <form onSubmit={handleSlotsSubmit} className="glassmorphic-card p-6 rounded-3xl space-y-6">
              <h3 className="text-lg font-bold text-zinc-100 flex items-center gap-2 border-b border-zinc-900 pb-3">
                <Calendar size={18} className="text-emerald-400" />
                <span>Select Appointment Slot</span>
              </h3>

              {/* Preferred Date & Time Slot (Always Visible) */}
              <div className="space-y-2">
                <DateTimeSlotPicker
                  key={`${region}-${refreshCounter}`}
                  value={scheduledAt}
                  onChange={setScheduledAt}
                  regionId={region}
                  requestHomeSampling={requestHomeSampling}
                />
              </div>

              {/* Navigation buttons */}
              <div className="flex gap-4 pt-4 border-t border-zinc-900/60">
                <button
                  type="button"
                  onClick={() => setStep('details')}
                  className="flex-1 py-3 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 hover:border-zinc-700 text-zinc-300 text-sm font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ArrowLeft size={16} />
                  <span>Back</span>
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-[2] py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-850 disabled:text-zinc-500 text-black text-sm font-bold shadow-lg shadow-emerald-500/5 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader className="animate-spin" size={18} />
                      <span>Reserving Slot...</span>
                    </>
                  ) : (
                    <>
                      <span>Proceed to Payment</span>
                      <ArrowRight size={16} />
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {step === 'payment' && (
            <form onSubmit={handlePaymentSubmit} className="glassmorphic-card p-6 rounded-3xl space-y-6">
              <h3 className="text-lg font-bold text-zinc-100 flex items-center gap-2 border-b border-zinc-900 pb-3">
                <CreditCard size={18} className="text-emerald-400" />
                <span>Secure Stripe Checkout</span>
              </h3>

              {createdBooking && 'expiresAt' in createdBooking && (
                <div className="bg-teal-500/10 border border-teal-500/20 rounded-2xl p-4 flex flex-col md:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <Clock size={20} className="text-teal-400 animate-pulse shrink-0" />
                    <div>
                      <span className="text-sm font-bold text-zinc-200 block">Slot Reserved!</span>
                      <span className="text-xs text-zinc-400 block mt-0.5">
                        Your phlebotomist slot is held for 15 minutes. Please complete payment to confirm.
                      </span>
                    </div>
                  </div>
                  <div className="bg-zinc-900/80 px-4 py-2 rounded-xl border border-zinc-800 font-mono text-sm font-extrabold text-teal-400">
                    {Math.floor(timeLeft / 60)}:{String(timeLeft % 60).padStart(2, '0')}
                  </div>
                </div>
              )}



              <div className="space-y-4">
                {/* Cardholder Name */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider block">
                    Cardholder Name
                  </label>
                  <input
                    type="text"
                    value={cardName}
                    onChange={(e) => setCardName(e.target.value)}
                    placeholder="Jane Doe"
                    required
                    className="w-full px-4 py-3 rounded-xl bg-white border border-slate-200 text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:border-emerald-500/50 transition-all"
                  />
                </div>

                {/* Secure Card Element */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider block">
                    Card Details
                  </label>
                  <div className="w-full px-4 py-4 rounded-xl bg-white border border-slate-200 focus-within:border-emerald-500/50 transition-all">
                    <CardElement
                      options={{
                        style: {
                          base: {
                            color: '#1e293b', // slate-800 text for readability in light container
                            fontFamily: '"Inter", system-ui, sans-serif',
                            fontSize: '14px',
                            fontSmoothing: 'antialiased',
                            '::placeholder': {
                              color: '#94a3b8', // slate-400 placeholder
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
              </div>

              {/* Pay Now Button */}
              <button
                type="submit"
                disabled={loading || !stripe}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:bg-zinc-850 disabled:text-zinc-500 text-black text-sm font-bold shadow-lg shadow-emerald-500/10 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader className="animate-spin" size={18} />
                    <span>Processing Payment...</span>
                  </>
                ) : (
                  <>
                    <span>Confirm & Pay ${stripeChargeAmount.toFixed(2)}</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>

        {/* Right Column: Order Summary */}
        <div className="space-y-6">
          <div className="glassmorphic-card rounded-3xl p-6 space-y-6">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-2">
              <FileText size={16} className="text-emerald-400" />
              <span>{existingBooking ? 'Booking Summary' : 'Cart Summary'}</span>
            </h3>

            {/* Wallet balance pill */}
            {!existingBooking && !walletLoading && walletBalance > 0 && (
              <div className="flex items-center justify-between bg-teal-500/10 border border-teal-500/20 rounded-xl px-3 py-2">
                <span className="text-xs text-teal-600 flex items-center gap-1.5 font-semibold">
                  <Wallet size={13} />
                  Wallet Balance
                </span>
                <span className="text-xs font-extrabold text-teal-600">${walletBalance.toFixed(2)}</span>
              </div>
            )}

            {/* Test items list */}
            <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
              {existingBooking ? (
                existingBooking.tests.map((test) => (
                  <div key={test.testId} className="flex justify-between items-start gap-4">
                    <div className="space-y-0.5">
                      <span className="text-sm font-bold text-zinc-200 line-clamp-1">{test.name}</span>
                      <span className="text-[10px] text-zinc-500 uppercase font-semibold">
                        Lab Panel
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <strong className="text-sm text-zinc-300 font-extrabold">
                        ${test.price.toFixed(2)}
                      </strong>
                    </div>
                  </div>
                ))
              ) : existingReservation ? (
                existingReservation.tests.map((test: any) => (
                  <div key={test.testId || test._id} className="flex justify-between items-start gap-4">
                    <div className="space-y-0.5">
                      <span className="text-sm font-bold text-zinc-200 line-clamp-1">{test.name}</span>
                      <span className="text-[10px] text-zinc-500 uppercase font-semibold">
                        Reserved Test
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <strong className="text-sm text-zinc-300 font-extrabold">
                        ${test.price.toFixed(2)}
                      </strong>
                    </div>
                  </div>
                ))
              ) : (
                items.map((item) => {
                  const isTest = item.type === 'test';
                  const name = isTest ? item.test?.name : item.bundle?.name;
                  const price = isTest ? item.test?.price : item.bundle?.price;
                  const label = isTest ? (item.test?.type === 'lab' ? 'Lab Test' : 'Radiology') : 'Health Package';
                  return (
                    <div key={item._id} className="flex justify-between items-start gap-4">
                      <div className="space-y-0.5">
                        <span className="text-sm font-bold text-zinc-200 line-clamp-1">{name}</span>
                        <span className="text-[10px] text-zinc-500 uppercase font-semibold">
                          {label}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <strong className="text-sm text-zinc-300 font-extrabold">
                          ${price?.toFixed(2)}
                        </strong>
                        {(step === 'details' || step === 'slots') && (
                          <button
                            onClick={() => removeItem(item._id || '')}
                            className="text-zinc-600 hover:text-red-400 transition-colors cursor-pointer"
                            title="Remove item"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>



            {/* Coupon Application Block */}
            {!existingBooking && !existingReservation && (step === 'details' || step === 'slots') && (
              <div className="border-t border-zinc-900 pt-4 space-y-3">
                <span className="text-xs font-semibold text-zinc-450 uppercase tracking-wider block">
                  Promo / Coupon Code
                </span>
                {appliedCoupon ? (
                  <div className="flex justify-between items-center bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 rounded-xl text-xs">
                    <span className="text-emerald-400 font-bold uppercase flex items-center gap-1.5">
                      <Tag size={12} />
                      <span>{couponCode.toUpperCase()} Applied</span>
                    </span>
                    <button
                      onClick={handleRemoveCoupon}
                      className="text-zinc-400 hover:text-zinc-100 transition-colors font-bold text-xs"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={couponCode}
                      onChange={(e) => setCouponCode(e.target.value)}
                      placeholder="e.g. DISCOUNT10"
                      className="flex-1 px-3 py-2 rounded-xl border border-zinc-800/80 bg-zinc-900/40 text-zinc-200 text-xs placeholder:text-zinc-600 uppercase focus:outline-none focus:border-emerald-500/50"
                    />
                    <button
                      type="button"
                      onClick={handleApplyCoupon}
                      className="px-4 py-2 rounded-xl bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-xs font-semibold text-zinc-300 hover:text-emerald-400 transition-colors"
                    >
                      Apply
                    </button>
                  </div>
                )}
                {couponError && <span className="text-[10px] text-red-400 block">{couponError}</span>}
              </div>
            )}

            {existingBooking ? (
              <div className="border-t border-zinc-900 pt-4 space-y-2.5">
                <div className="flex justify-between text-xs text-zinc-500">
                  <span>Booking Code</span>
                  <span className="text-zinc-300 font-mono text-[10px]">#{existingBooking._id}</span>
                </div>
                {walletAmountUsed > 0 && (
                  <div className="flex justify-between text-xs text-zinc-500">
                    <span className="text-teal-600 flex items-center gap-1.5 font-semibold">
                      <Wallet size={11} />
                      Wallet Applied
                    </span>
                    <span className="text-teal-600 font-semibold">-${walletAmountUsed.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between items-center pt-2.5 border-t border-zinc-900">
                  <span className="text-sm font-bold text-zinc-200">Amount Due</span>
                  <strong className="text-xl font-extrabold text-emerald-400">
                    ${stripeChargeAmount.toFixed(2)}
                  </strong>
                </div>
              </div>
            ) : existingReservation ? (
              <div className="border-t border-zinc-900 pt-4 space-y-2.5">
                <div className="flex justify-between text-xs text-zinc-500">
                  <span>Reservation Code</span>
                  <span className="text-zinc-300 font-mono text-[10px]">#{existingReservation._id}</span>
                </div>
                {existingReservation.walletAmountUsed > 0 && (
                  <div className="flex justify-between text-xs text-zinc-500">
                    <span className="text-teal-600 flex items-center gap-1.5 font-semibold">
                      <Wallet size={11} />
                      Wallet Applied
                    </span>
                    <span className="text-teal-600 font-semibold">-${existingReservation.walletAmountUsed.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between items-center pt-2.5 border-t border-zinc-900">
                  <span className="text-sm font-bold text-zinc-200">Amount Due</span>
                  <strong className="text-xl font-extrabold text-emerald-400">
                    ${stripeChargeAmount.toFixed(2)}
                  </strong>
                </div>
              </div>
            ) : (
              <div className="border-t border-zinc-900 pt-4 space-y-2.5">
                {step === 'payment' && createdBooking && (
                  <div className="flex justify-between text-xs text-zinc-500 border-b border-zinc-900/40 pb-2 mb-2">
                    <span>Booking Code</span>
                    <span className="text-zinc-300 font-mono text-[10px]">#{createdBooking._id}</span>
                  </div>
                )}

                <div className="flex justify-between text-xs text-zinc-500">
                  <span>Subtotal</span>
                  <span className="text-zinc-300 font-medium">${subtotal.toFixed(2)}</span>
                </div>
                {subDiscount > 0 && (
                  <div className="flex justify-between text-xs text-zinc-500">
                    <span className="text-emerald-400">Subscription Discount ({subDiscountPercent}%)</span>
                    <span className="text-emerald-400 font-semibold">-${subDiscount.toFixed(2)}</span>
                  </div>
                )}
                {appliedCoupon && (
                  <div className="flex justify-between text-xs text-zinc-500">
                    <span className="text-emerald-400">Coupon Discount</span>
                    <span className="text-emerald-400 font-semibold">-${discount.toFixed(2)}</span>
                  </div>
                )}
                {requestHomeSampling && (
                  <div className="flex justify-between text-xs text-zinc-500">
                    <span>Home Sampling Collection</span>
                    <span className="text-emerald-400 font-semibold">Included</span>
                  </div>
                )}
                {!walletLoading && walletBalance > 0 && (
                  <div className="flex justify-between text-xs text-zinc-500 border-t border-zinc-900/50 pt-2">
                    <span className="text-teal-600 flex items-center gap-1">
                      <Wallet size={11} />
                      Wallet Credit
                      <span className="text-zinc-650">(bal: ${walletBalance.toFixed(2)})</span>
                    </span>
                    <span className="text-teal-600 font-semibold">-${walletApplied.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between items-center pt-2.5 border-t border-zinc-900">
                  <span className="text-sm font-bold text-zinc-200">
                    {step === 'payment' ? 'Amount Due' : 'You Pay'}
                  </span>
                  <strong className="text-xl font-extrabold text-emerald-400">
                    ${(step === 'payment' ? stripeChargeAmount : finalTotal).toFixed(2)}
                  </strong>
                </div>
              </div>
            )}

            {/* Selected Booking Details (Only visible if we have selected details) */}
            {(step === 'slots' || step === 'payment') && (
              <div className="border-t border-zinc-900 pt-4 space-y-3">
                <span className="text-[10px] font-extrabold text-zinc-400 uppercase tracking-widest block">
                  Appointment Details
                </span>
                <div className="bg-zinc-900/30 rounded-xl p-3 border border-zinc-800/50 space-y-2 text-xs text-zinc-400">
                  <div className="flex justify-between">
                    <span>Patient:</span>
                    <strong className="text-zinc-300 font-bold">
                      {selectedMemberId
                        ? familyMembers.find((m) => m._id === selectedMemberId)?.name
                        : `${user?.name} (Self)`}
                    </strong>
                  </div>
                  {requestHomeSampling ? (
                    <>
                      <div className="flex justify-between">
                        <span>Type:</span>
                        <strong className="text-teal-400 font-bold">Home Sampling</strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Region:</span>
                        <strong className="text-zinc-300 font-semibold">
                          {availableRegions.find((r) => r._id === region)?.name || region}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Address:</span>
                        <strong className="text-zinc-300 font-semibold text-right max-w-[150px] truncate" title={streetAddress}>
                          {streetAddress}
                        </strong>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between">
                      <span>Type:</span>
                      <strong className="text-emerald-400 font-bold">Clinic Visit</strong>
                    </div>
                  )}
                  {scheduledAt && (
                    <div className="flex justify-between">
                      <span>Schedule:</span>
                      <strong className="text-zinc-200 font-bold">
                        {(() => {
                          try {
                            const [d, t] = scheduledAt.split('T');
                            const dateObj = new Date(d);
                            return `${dateObj.toLocaleDateString('en-US', {
                              weekday: 'short',
                              month: 'short',
                              day: 'numeric',
                            })} at ${t}`;
                          } catch {
                            return scheduledAt;
                          }
                        })()}
                      </strong>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Expiration Modal */}
      {showExpiredModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-fadeIn">
          <div className="glassmorphic-card max-w-md w-full p-8 rounded-3xl text-center border-red-500/30 flex flex-col items-center gap-6 shadow-2xl">
            <div className="w-16 h-16 rounded-full bg-red-500/10 border-2 border-red-400 flex items-center justify-center shadow-lg shadow-red-500/5 animate-pulse">
              <AlertCircle className="text-red-400" size={32} />
            </div>

            <div className="space-y-2">
              <h3 className="text-xl font-extrabold bg-gradient-to-r from-red-400 to-pink-500 bg-clip-text text-transparent">
                Reservation Expired!
              </h3>
              <p className="text-zinc-400 text-sm leading-relaxed">
                Your 15-minute slot reservation has expired. The technician's slot has been released for other bookings.
              </p>
            </div>

            <button
              type="button"
              onClick={handleExpiredModalClose}
              className="w-full py-3 rounded-2xl bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 hover:border-zinc-700 text-zinc-200 text-sm font-semibold transition-all cursor-pointer"
            >
              Choose Another Slot
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const Checkout: React.FC = () => {
  return (
    <Elements stripe={stripePromise}>
      <CheckoutForm />
    </Elements>
  );
};

export default Checkout;
