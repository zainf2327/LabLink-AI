import React, { useEffect, useState } from 'react';
import { CardElement } from '@stripe/react-stripe-js';
import { Plus, CheckCircle2, Sparkles, ShieldCheck } from 'lucide-react';
import { paymentMethodService, type SavedCard } from '../services/paymentMethod.service';

interface SavedCardSelectorProps {
  selectedCardId: string | 'new';
  onSelectCard: (cardId: string | 'new') => void;
  saveCard: boolean;
  onSaveCardChange: (save: boolean) => void;
  cardName: string;
  onCardNameChange: (name: string) => void;
  disabled?: boolean;
  onCardsLoaded?: (cards: SavedCard[]) => void;
}

export const SavedCardSelector: React.FC<SavedCardSelectorProps> = ({
  selectedCardId,
  onSelectCard,
  saveCard,
  onSaveCardChange,
  cardName,
  onCardNameChange,
  disabled = false,
  onCardsLoaded,
}) => {
  const [cards, setCards] = useState<SavedCard[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    const fetchCards = async () => {
      try {
        setLoading(true);
        const fetchedCards = await paymentMethodService.getSavedCards();
        if (isMounted) {
          setCards(fetchedCards);
          if (onCardsLoaded) {
            onCardsLoaded(fetchedCards);
          }
          if (fetchedCards.length > 0) {
            const defaultCard = fetchedCards.find((c) => c.isDefault) || fetchedCards[0];
            onSelectCard(defaultCard.id);
          } else {
            onSelectCard('new');
          }
        }
      } catch (err) {
        console.error('Failed to fetch saved cards:', err);
        if (isMounted) {
          onSelectCard('new');
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchCards();
    return () => {
      isMounted = false;
    };
  }, []);

  const getBrandBadge = (brand: string) => {
    const b = brand.toLowerCase();
    let label = brand.toUpperCase();
    let bgClass = 'bg-blue-600 text-white';

    if (b === 'visa') {
      bgClass = 'bg-indigo-600 text-white';
      label = 'VISA';
    } else if (b === 'mastercard') {
      bgClass = 'bg-amber-600 text-white';
      label = 'MC';
    } else if (b === 'amex' || b === 'american express') {
      bgClass = 'bg-emerald-600 text-white';
      label = 'AMEX';
    } else if (b === 'discover') {
      bgClass = 'bg-orange-600 text-white';
      label = 'DISC';
    }

    return (
      <span className={`text-[10px] font-black px-2 py-0.5 rounded tracking-widest ${bgClass}`}>
        {label}
      </span>
    );
  };

  if (loading) {
    return (
      <div className="space-y-3 animate-pulse">
        <div className="h-16 bg-slate-100 dark:bg-zinc-800/60 rounded-xl border border-slate-200 dark:border-zinc-700/50" />
        <div className="h-16 bg-slate-100 dark:bg-zinc-800/60 rounded-xl border border-slate-200 dark:border-zinc-700/50" />
      </div>
    );
  }

  const hasSavedCards = cards.length > 0;

  return (
    <div className="space-y-4">
      {hasSavedCards && (
        <div className="space-y-2">
          <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider block">
            Payment Method
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {cards.map((card) => {
              const isSelected = selectedCardId === card.id;
              return (
                <div
                  key={card.id}
                  onClick={() => !disabled && onSelectCard(card.id)}
                  className={`relative p-3.5 rounded-xl border cursor-pointer transition-all duration-200 flex flex-col justify-between ${
                    isSelected
                      ? 'bg-emerald-500/10 border-emerald-500/50 shadow-sm shadow-emerald-500/10 ring-1 ring-emerald-500/40'
                      : 'bg-white/80 dark:bg-zinc-900/60 border-slate-200 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700'
                  } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      {getBrandBadge(card.brand)}
                      {card.isDefault && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                          <Sparkles size={10} /> Default
                        </span>
                      )}
                    </div>
                    {isSelected && (
                      <CheckCircle2 size={16} className="text-emerald-500 shrink-0" />
                    )}
                  </div>

                  <div className="flex items-baseline justify-between mt-1">
                    <span className="text-sm font-semibold text-slate-800 dark:text-zinc-200 tracking-wider font-mono">
                      •••• {card.last4}
                    </span>
                    <span className="text-xs text-slate-400 dark:text-zinc-500">
                      Exp {String(card.expMonth).padStart(2, '0')}/{card.expYear.toString().slice(-2)}
                    </span>
                  </div>
                </div>
              );
            })}

            {/* Option to use a new card */}
            <div
              onClick={() => !disabled && onSelectCard('new')}
              className={`relative p-3.5 rounded-xl border cursor-pointer transition-all duration-200 flex items-center justify-center gap-2 ${
                selectedCardId === 'new'
                  ? 'bg-emerald-500/10 border-emerald-500/50 shadow-sm ring-1 ring-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                  : 'bg-white/80 dark:bg-zinc-900/60 border-dashed border-slate-300 dark:border-zinc-700 hover:border-slate-400 dark:hover:border-zinc-600 text-slate-600 dark:text-zinc-400'
              } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              <Plus size={16} />
              <span className="text-sm font-medium">Use a new card</span>
            </div>
          </div>
        </div>
      )}

      {/* When "new card" is selected or user has 0 saved cards */}
      {(selectedCardId === 'new' || !hasSavedCards) && (
        <div className="space-y-4 pt-2">
          {hasSavedCards && (
            <div className="border-t border-slate-200 dark:border-zinc-800 pt-3" />
          )}

          {/* Cardholder Name */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider block">
              Cardholder Name
            </label>
            <input
              type="text"
              value={cardName}
              onChange={(e) => onCardNameChange(e.target.value)}
              placeholder="Jane Doe"
              disabled={disabled}
              required
              className="w-full px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:border-emerald-500/50 transition-all disabled:opacity-50"
            />
          </div>

          {/* Secure Card Element */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider block">
              Card Details
            </label>
            <div className="w-full px-4 py-3 rounded-xl bg-white border border-slate-200 focus-within:border-emerald-500/50 transition-all">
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

          {/* Save Card Checkbox */}
          <label className="flex items-center gap-2.5 cursor-pointer select-none text-xs text-slate-600 dark:text-zinc-400 pt-1">
            <input
              type="checkbox"
              checked={saveCard}
              onChange={(e) => onSaveCardChange(e.target.checked)}
              disabled={disabled}
              className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 focus:ring-offset-0 bg-white"
            />
            <span className="flex items-center gap-1.5">
              <ShieldCheck size={14} className="text-emerald-500" />
              Save this card securely for faster checkout next time
            </span>
          </label>
        </div>
      )}
    </div>
  );
};

export default SavedCardSelector;
