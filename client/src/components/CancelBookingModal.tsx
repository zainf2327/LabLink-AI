import React, { useState } from 'react';
import { Trash2, AlertTriangle, RefreshCw } from 'lucide-react';
import type { Booking } from '../services/booking.service';

interface CancelBookingModalProps {
  isOpen: boolean;
  booking: Booking | null;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export const CancelBookingModal: React.FC<CancelBookingModalProps> = ({
  isOpen,
  booking,
  onClose,
  onConfirm,
}) => {
  const [loading, setLoading] = useState(false);
  const [now] = useState(() => Date.now());

  if (!isOpen || !booking) return null;

  const handleConfirm = async () => {
    setLoading(true);
    try {
      await onConfirm();
    } finally {
      setLoading(false);
      onClose();
    }
  };

  const hasSampling = !!booking.homeSampling?.scheduledAt;
  const hoursRemaining = hasSampling
    ? (new Date(booking.homeSampling!.scheduledAt!).getTime() - now) / (1000 * 60 * 60)
    : 0;

  // Compute progress bar marker location
  const indicatorPercentage =
    !hasSampling
      ? 0
      : hoursRemaining >= 36
      ? 0
      : hoursRemaining >= 24
      ? ((36 - hoursRemaining) / 12) * 33.3
      : hoursRemaining >= 6
      ? 33.3 + ((24 - hoursRemaining) / 18) * 50
      : hoursRemaining > 0
      ? 83.3 + ((6 - hoursRemaining) / 6) * 16.7
      : 100;

  const isGreenZone = !hasSampling || hoursRemaining >= 24;
  const isAmberZone = hasSampling && hoursRemaining >= 6 && hoursRemaining < 24;
  const isRedZone = hasSampling && hoursRemaining < 6;

  const formattedHours = hoursRemaining > 0 ? Math.floor(hoursRemaining) : 0;
  const formattedMins = hoursRemaining > 0 ? Math.round((hoursRemaining % 1) * 60) : 0;

  // Get active refund calculation details
  const refundPercent = isGreenZone ? 100 : isAmberZone ? 50 : 0;
  const refundAmount = booking.finalAmount * (refundPercent / 100);

  // Status-specific theme styling
  const statusConfig = isGreenZone
    ? {
        colorClass: 'text-emerald-400',
        bgClass: 'bg-emerald-500/10 border-emerald-500/20',
        title: 'Green Zone (100% Refundable)',
        desc: `You will receive a full refund of $${refundAmount.toFixed(2)} to your wallet.`,
      }
    : isAmberZone
    ? {
        colorClass: 'text-amber-400',
        bgClass: 'bg-amber-500/10 border-amber-500/20',
        title: 'Amber Zone (50% Refundable)',
        desc: `You will receive a 50% partial refund of $${refundAmount.toFixed(2)} to your wallet.`,
      }
    : {
        colorClass: 'text-rose-400',
        bgClass: 'bg-rose-500/10 border-rose-500/20',
        title: 'Red Zone (Non-refundable)',
        desc: hoursRemaining > 0
          ? 'Late cancellation window active. No refund will be credited.'
          : 'The scheduled appointment time has passed. No refund will be credited.',
      };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm transition-all duration-300 animate-fadeIn">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950/95 shadow-2xl p-6 relative flex flex-col gap-5 animate-scaleIn pointer-events-auto font-sans">
        
        {/* Header Icon + Title */}
        <div className="flex gap-4 items-center">
          <div className="w-10 h-10 bg-rose-500/10 border border-rose-500/20 text-rose-500 rounded-full flex items-center justify-center shrink-0">
            <Trash2 size={18} />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-base font-bold text-zinc-100 font-sans tracking-wide">
              Cancel Booking
            </h3>
            <p className="text-xs text-zinc-500 font-medium">
              Reference: #{booking._id.substring(18).toUpperCase()}
            </p>
          </div>
        </div>

        {/* Content Body */}
        <div className="space-y-5 text-zinc-300">
          <p className="text-xs leading-relaxed text-zinc-400">
            Are you sure you want to cancel this booking? This action cannot be undone.
          </p>

          {hasSampling && (
            <>
              {/* Sleek Progress Track */}
              <div className="space-y-2">
                <div className="relative h-2 w-full rounded-full bg-zinc-800 flex overflow-visible">
                  <div className="h-full rounded-l-full bg-emerald-500/70 w-[33.3%]" />
                  <div className="h-full bg-amber-500/70 w-[50%]" />
                  <div className="h-full rounded-r-full bg-rose-500/70 w-[16.7%]" />

                  {/* Slider pin */}
                  <div
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 flex flex-col items-center z-10 transition-all duration-500"
                    style={{ left: `${indicatorPercentage}%` }}
                  >
                    <div className={`w-3 h-3 rounded-full border-2 border-zinc-950 shadow-md ${
                      isGreenZone ? 'bg-emerald-400 animate-pulse' : isAmberZone ? 'bg-amber-400 animate-pulse' : 'bg-rose-400 animate-pulse'
                    }`} />
                  </div>
                </div>

                {/* Simplified timeline labels */}
                <div className="flex justify-between text-[8px] text-zinc-500 font-extrabold uppercase tracking-wider px-0.5">
                  <span className={isGreenZone ? 'text-emerald-400' : ''}>24h+ (100%)</span>
                  <span className={isAmberZone ? 'text-amber-400' : ''}>6h-24h (50%)</span>
                  <span className={isRedZone ? 'text-rose-400' : ''}>&lt;6h (0%)</span>
                </div>
              </div>

              {/* Minimalist combined info card */}
              <div className={`p-4 rounded-xl border ${statusConfig.bgClass} transition-all duration-300`}>
                <div className="flex items-start gap-3">
                  <AlertTriangle size={16} className={`${statusConfig.colorClass} shrink-0 mt-0.5`} />
                  <div className="space-y-1 text-left">
                    <span className={`block text-xs font-bold uppercase tracking-wider ${statusConfig.colorClass}`}>
                      {statusConfig.title}
                    </span>
                    <p className="text-[11px] leading-relaxed text-zinc-300">
                      {statusConfig.desc}
                    </p>
                    {hoursRemaining > 0 && (
                      <span className="block text-[10px] text-zinc-500 mt-1 font-medium">
                        Time remaining: <strong className="text-zinc-300">{formattedHours}h {formattedMins}m</strong>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}

          {!hasSampling && (
            <div className="p-4 rounded-xl border border-emerald-500/20 bg-emerald-500/10 text-left flex items-start gap-3">
              <AlertTriangle size={16} className="text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="block text-xs font-bold uppercase tracking-wider text-emerald-400">
                  Full Refund Eligible
                </span>
                <p className="text-[11px] leading-relaxed text-zinc-300">
                  This booking does not include home collection. You will receive a 100% refund of <strong>${booking.finalAmount.toFixed(2)}</strong> to your wallet.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex gap-3 justify-end border-t border-zinc-800/80 pt-4">
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-zinc-800 hover:bg-zinc-900 text-zinc-400 hover:text-zinc-200 text-xs font-bold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={handleConfirm}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed shadow-md shadow-rose-600/10 hover:shadow-rose-600/20"
          >
            {loading && <RefreshCw size={12} className="animate-spin" />}
            <span>{loading ? 'Processing...' : 'Confirm Cancellation'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
