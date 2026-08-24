import React from 'react';
import { Link } from 'react-router-dom';
import {
  ShoppingCart, 
  Trash2,
  FlaskConical,
  Calendar,
  ArrowLeft,
  Home,
  ChevronRight,
  Clock,
  FileText,
} from 'lucide-react';
import useCartStore from '../../store/useCartStore';
import useAuthStore from '../../store/useAuthStore';
import { useToast } from '../../components/Toast';
import { useConfirm } from '../../hooks/useConfirm';
import Logo from '../../components/Logo';

export const CartPage: React.FC = () => {
 
  const { isAuthenticated, user } = useAuthStore();
  const { items, removeItem, clearCart } = useCartStore();
  const toast = useToast();
  const { confirm } = useConfirm();

  const subtotal = items.reduce((sum, item) => {
    if (item.type === 'test' && item.test) {
      return sum + item.test.price;
    }
    if (item.type === 'bundle' && item.bundle) {
      return sum + item.bundle.price;
    }
    return sum;
  }, 0);

  const handleRemoveItem = async (e: React.MouseEvent, itemId: string, name: string) => {
    e.preventDefault();
    await removeItem(itemId);
    toast.success(`Removed "${name}" from cart`);
  };

  const handleClearCart = () => {
    confirm({
      title: 'Clear Shopping Cart',
      message: 'Are you sure you want to remove all items from your shopping cart?',
      variant: 'danger',
      onConfirm: async () => {
        await clearCart();
        toast.success('Shopping cart cleared');
      },
    });
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col relative overflow-hidden font-sans select-none">
      {/* Dynamic ambient background glow orbs */}
      <div className="absolute top-[-10%] left-[20%] w-[600px] h-[600px] bg-emerald-500/5 rounded-full blur-[140px] pointer-events-none z-0"></div>
      <div className="absolute bottom-[10%] right-[15%] w-[500px] h-[500px] bg-teal-500/5 rounded-full blur-[130px] pointer-events-none z-0 animate-pulse [animation-duration:12s]"></div>
      <div className="absolute top-[40%] right-[-5%] w-[350px] h-[350px] bg-purple-500/5 rounded-full blur-[110px] pointer-events-none z-0"></div>

      {/* Decorative Grid Overlay */}
      <div className="absolute inset-0 bg-grid-pattern opacity-15 pointer-events-none z-0"></div>

      {/* Header / Navbar */}
      <nav className="border-b border-zinc-900 bg-zinc-950/70 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <Link to="/" className="flex items-center gap-3 group">
              <Logo size="md" className="group-hover:scale-105 transition-transform duration-300" />
              <div>
                <span className="font-extrabold text-lg tracking-tight bg-gradient-to-r from-emerald-400 to-teal-400 bg-clip-text text-transparent">
                  LabLink AI
                </span>
                <span className="text-zinc-500 text-[10px] uppercase font-bold tracking-wider block -mt-1 font-mono">Precision Diagnostics</span>
              </div>
            </Link>

            <div className="flex items-center gap-3">
              <Link
                to="/tests"
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold uppercase tracking-wider text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/40 transition-all duration-200"
              >
                <ArrowLeft size={13} className="text-emerald-400" />
                <span>Add Tests</span>
              </Link>
              {isAuthenticated ? (
                <Link
                  to={user?.role === 'admin' ? '/admin/dashboard' : user?.role === 'staff' ? '/staff/dashboard' : '/patient/dashboard'}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-zinc-800 bg-zinc-900/40 hover:bg-zinc-900/80 text-xs font-bold uppercase tracking-wider text-zinc-300 hover:text-emerald-450 transition-all duration-250"
                >
                  <span>Dashboard</span>
                </Link>
              ) : (
                <Link
                  to="/login"
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black uppercase tracking-wider transition-all duration-200 shadow-md shadow-emerald-500/10 hover:shadow-emerald-500/20 active:scale-[0.97]"
                >
                  <span>Sign In</span>
                </Link>
              )}
            </div>
          </div>
        </div>
      </nav>

      {/* Main Body */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col gap-8 relative z-10">
        
        {/* Guided Steps Stepper */}
        {items.length > 0 && (
          <div className="w-full max-w-xl mx-auto px-4 mb-2">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest">
              <div className="flex flex-col items-center gap-2 text-emerald-400">
                <span className="w-8 h-8 rounded-full border border-emerald-500/40 bg-emerald-500/10 flex items-center justify-center font-black shadow-md shadow-emerald-500/10">1</span>
                <span className="font-extrabold">Review Cart</span>
              </div>
              <div className="flex-1 h-[2px] bg-gradient-to-r from-emerald-500/30 to-zinc-850 mx-4 -mt-5"></div>
              <div className="flex flex-col items-center gap-2 text-zinc-500">
                <span className="w-8 h-8 rounded-full border border-zinc-850 bg-zinc-900/50 flex items-center justify-center font-bold">2</span>
                <span className="font-semibold">Schedule</span>
              </div>
              <div className="flex-1 h-[2px] bg-zinc-850 mx-4 -mt-5"></div>
              <div className="flex flex-col items-center gap-2 text-zinc-500">
                <span className="w-8 h-8 rounded-full border border-zinc-850 bg-zinc-900/50 flex items-center justify-center font-bold">3</span>
                <span className="font-semibold">Payment</span>
              </div>
            </div>
          </div>
        )}

        {/* Page Title & Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-zinc-900">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-zinc-900/50 border border-zinc-800/80 flex items-center justify-center text-emerald-450 shadow-inner shrink-0">
              <ShoppingCart size={20} />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-zinc-100 tracking-tight flex flex-wrap items-center gap-2">
                <span>Selected Diagnostics</span>
                <span className="text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2.5 py-0.5 rounded-full font-mono font-bold tracking-wide">
                  {items.length} {items.length === 1 ? 'item' : 'items'}
                </span>
              </h1>
              <p className="text-xs text-zinc-450 mt-1 font-medium">Verify biomarkers and packages before scheduling slot.</p>
            </div>
          </div>
          {items.length > 0 && (
            <button
              onClick={handleClearCart}
              className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-red-900/20 bg-red-950/20 hover:bg-red-950/40 text-red-400 hover:text-red-300 font-bold text-xs transition-all cursor-pointer shadow-sm hover:border-red-900/40 active:scale-[0.98] self-start sm:self-center"
            >
              <Trash2 size={13} />
              <span>Clear Cart</span>
            </button>
          )}
        </div>

        {items.length === 0 ? (
          /* Premium Empty State */
          <div className="glassmorphic-card rounded-3xl p-10 sm:p-16 border border-zinc-800/80 flex flex-col items-center justify-center text-center max-w-lg mx-auto mt-8 relative shadow-2xl overflow-hidden group">
            <div className="absolute inset-0 bg-gradient-to-b from-emerald-500/[0.01] via-transparent to-transparent pointer-events-none"></div>
            
            {/* AI scanner visual pulse circle */}
            <div className="relative flex items-center justify-center w-20 h-20 bg-zinc-950 border border-zinc-800 rounded-full shadow-inner mb-6 group-hover:border-emerald-500/20 transition-colors duration-300">
              <div className="absolute inset-[-4px] rounded-full border border-dashed border-zinc-850 animate-spin [animation-duration:15s]"></div>
              <ShoppingCart size={24} className="text-zinc-500 group-hover:text-emerald-450 transition-colors" />
            </div>

            <h3 className="text-lg font-extrabold text-zinc-200 tracking-tight">Your cart is empty</h3>
            <p className="text-xs sm:text-sm text-zinc-500 mt-2.5 mb-8 max-w-xs leading-relaxed">
              No diagnostic markers or lab reports have been selected. Discover our medical catalog to package your health insights.
            </p>
            <Link
              to="/tests"
              className="flex items-center gap-2 px-6 py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-450 text-black font-extrabold text-xs uppercase tracking-wider transition-all shadow-md shadow-emerald-500/10 hover:shadow-emerald-500/20 cursor-pointer active:scale-[0.97]"
            >
              <FlaskConical size={13} />
              <span>Browse catalog</span>
            </Link>
          </div>
        ) : (
          /* Cart Content Layout - 3 Cols grid */
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
            
            {/* Items List (Left 2 columns) */}
            <div className="lg:col-span-2 space-y-4">
              {items.map((item) => {
                const isTest = item.type === 'test';
                const name = isTest ? item.test?.name : item.bundle?.name;
                const description = isTest ? item.test?.description : item.bundle?.description;
                const price = isTest ? item.test?.price : item.bundle?.price;
                const duration = isTest ? item.test?.duration : item.bundle?.duration;
                const isHomeCollectionAvailable = isTest ? item.test?.isHomeCollectionAvailable : item.bundle?.tests.every(t => t.isHomeCollectionAvailable);
                const typeLabel = isTest ? (item.test?.type === 'lab' ? 'Lab Test' : 'Radiology') : 'Health Package';

                return (
                  <div
                    key={item._id}
                    className="glassmorphic-card hover:bg-zinc-900/40 rounded-2xl p-5 border border-zinc-800/80 hover:border-emerald-500/20 hover:scale-[1.01] transition-all duration-300 relative overflow-hidden flex flex-col md:flex-row justify-between items-start md:items-center gap-5 group/card"
                  >
                    {/* Left indicator bar based on type */}
                    <div className={`absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b ${
                      !isTest ? 'from-emerald-500 to-teal-500 shadow-[0_0_10px_rgba(16,185,129,0.3)]' :
                      item.test?.type === 'lab' ? 'from-blue-500 to-blue-600 shadow-[0_0_10px_rgba(59,130,246,0.3)]' : 'from-purple-500 to-purple-600 shadow-[0_0_10px_rgba(167,139,250,0.3)]'
                    }`}></div>

                    <div className="flex items-start gap-4 pl-2">
                      <div className={`w-11 h-11 rounded-xl bg-zinc-950 border ${
                        !isTest ? 'border-emerald-500/10' :
                        item.test?.type === 'lab' ? 'border-blue-500/10' : 'border-purple-500/10'
                      } flex items-center justify-center shrink-0 shadow-inner group-hover/card:scale-105 transition-all duration-300`}>
                        <FlaskConical size={18} className={!isTest ? 'text-emerald-400' : item.test?.type === 'lab' ? 'text-blue-400' : 'text-purple-400'} />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[8px] font-extrabold border uppercase tracking-widest ${
                            !isTest ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' :
                            item.test?.type === 'lab'
                              ? 'bg-blue-500/10 border-blue-500/20 text-blue-400'
                              : 'bg-purple-500/10 border-purple-500/20 text-purple-400'
                          }`}>
                            {typeLabel}
                          </span>
                          {isHomeCollectionAvailable && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[8px] font-extrabold uppercase tracking-widest bg-teal-500/10 border border-teal-500/20 text-teal-400">
                              <Home size={9} />
                              Home Sample
                            </span>
                          )}
                        </div>
                        
                        <h3 className="font-extrabold text-zinc-100 text-sm sm:text-base tracking-tight mt-2.5 group-hover/card:text-emerald-450 transition-colors duration-250">
                          {name}
                        </h3>
                        <p className="text-[11px] text-zinc-450 mt-1 max-w-lg leading-relaxed font-medium">
                          {description}
                        </p>

                        {!isTest && item.bundle && (
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {item.bundle.tests.map((t) => (
                              <span key={t._id} className="text-[9px] px-2 py-0.5 bg-zinc-950/60 border border-zinc-850/80 rounded text-zinc-400 font-medium">
                                {t.name}
                              </span>
                            ))}
                          </div>
                        )}
                        
                        {duration && (
                          <div className="flex items-center gap-2 mt-3.5 text-[10px] text-zinc-500 font-bold uppercase tracking-wider">
                            <Clock size={11} className="text-zinc-400" />
                            <span>Duration: <strong className="text-zinc-400 font-mono font-extrabold">{duration}</strong></span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex md:flex-col items-center md:items-end justify-between w-full md:w-auto shrink-0 border-t border-zinc-900 md:border-t-0 pt-3.5 md:pt-0 gap-3 md:pl-6 pl-2">
                      <div>
                        <span className="text-[10px] text-zinc-500 block font-bold uppercase tracking-wider md:text-right">Price</span>
                        <span className="text-lg font-black text-emerald-400 tracking-tight font-mono">${price?.toFixed(2)}</span>
                      </div>
                      <button
                        onClick={(e) => handleRemoveItem(e, item._id, name || '')}
                        className="p-2.5 rounded-xl border border-zinc-800/60 bg-zinc-950/40 text-zinc-400 hover:text-red-400 hover:border-red-500/20 hover:bg-red-500/5 transition-all cursor-pointer flex items-center justify-center gap-1.5 text-xs font-bold shadow-sm"
                        title="Remove item"
                      >
                        <Trash2 size={13} />
                        <span className="md:hidden">Remove</span>
                      </button>
                    </div>
                  </div>
                );
              })}

              <div className="pt-2">
                <Link
                  to="/tests"
                  className="inline-flex items-center gap-2 text-xs font-bold text-emerald-450 hover:text-emerald-350 transition-colors uppercase tracking-widest"
                >
                  <ArrowLeft size={13} />
                  <span>Add more to cart</span>
                </Link>
              </div>
            </div>

            {/* Cart Summary Panel (Right 1 column) */}
            <div className="lg:col-span-1 space-y-4">
              <div className="glassmorphic-card rounded-2xl p-6 border border-zinc-800/80 space-y-5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-2">
                  <FileText size={15} className="text-emerald-400" />
                  <span>Cart Summary</span>
                </h3>

                <div className="space-y-3 max-h-56 overflow-y-auto pr-1 [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-thumb]:bg-zinc-800 [&::-webkit-scrollbar-thumb]:rounded-full">
                  {items.map((item) => {
                    const isTest = item.type === 'test';
                    const name = isTest ? item.test?.name : item.bundle?.name;
                    const price = isTest ? item.test?.price : item.bundle?.price;
                    const label = isTest ? (item.test?.type === 'lab' ? 'Lab Test' : 'Radiology') : 'Package';
                    return (
                      <div key={item._id} className="flex justify-between items-start gap-4">
                        <div className="space-y-0.5">
                          <span className="text-xs font-bold text-zinc-250 line-clamp-1">{name}</span>
                          <span className="text-[9px] text-zinc-500 uppercase font-semibold">
                            {label}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <strong className="text-xs text-zinc-300 font-extrabold">
                            ${price?.toFixed(2)}
                          </strong>
                        </div>
                      </div>
                    );
                  })}
                </div>
                
                <div className="border-t border-zinc-800/60 pt-4 space-y-3">
                  <div className="flex justify-between text-xs text-zinc-500">
                    <span>Subtotal</span>
                    <span className="text-zinc-300 font-bold font-mono">${subtotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center pt-3 border-t border-zinc-800/60">
                    <span className="text-xs font-bold text-zinc-200">
                      Total
                    </span>
                    <strong className="text-lg font-extrabold text-emerald-400 font-mono">
                      ${subtotal.toFixed(2)}
                    </strong>
                  </div>
                </div>

                <Link
                  to="/checkout"
                  className="flex items-center justify-center gap-2 w-full py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-450 text-black font-extrabold text-xs uppercase tracking-widest transition-all cursor-pointer shadow-md shadow-emerald-500/10 hover:shadow-emerald-500/20 active:scale-[0.98]"
                >
                  <Calendar size={15} />
                  <span>Book Appointment</span>
                  <ChevronRight size={13} className="animate-pulse" />
                </Link>
              </div>
            </div>

          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-zinc-900 bg-zinc-950 py-8 text-center text-[10px] text-zinc-500 uppercase tracking-widest mt-auto z-10">
        All AI insights require medical practitioner sign-off.
      </footer>
    </div>
  );
};

export default CartPage;
