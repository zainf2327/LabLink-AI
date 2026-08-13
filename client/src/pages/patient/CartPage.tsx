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

  const subtotal = items.reduce((sum, item) => sum + item.price, 0);

  const handleRemoveItem = async (e: React.MouseEvent, test: any) => {
    e.preventDefault();
    if (test._id) {
      await removeItem(test._id);
      toast.success(`Removed "${test.name}" from cart`);
    }
  };

  const handleClearCart = () => {
    confirm({
      title: 'Clear Shopping Cart',
      message: 'Are you sure you want to remove all tests from your shopping cart?',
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
      <div className="absolute inset-0 bg-grid-pattern opacity-30 pointer-events-none z-0"></div>

      {/* Header / Navbar */}
      <nav className="border-b border-zinc-800/50 bg-zinc-950/60 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <Link to="/" className="flex items-center gap-3 group">
              <Logo size="md" className="group-hover:scale-105 group-hover:rotate-1 transition-transform" />
              <div>
                <span className="font-extrabold text-lg tracking-tight bg-gradient-to-r from-emerald-400 via-teal-350 to-emerald-300 bg-clip-text text-transparent">
                  LabLink AI
                </span>
                <span className="text-zinc-550 text-[10px] uppercase font-bold tracking-wider block -mt-1 font-mono">Precision Diagnostics</span>
              </div>
            </Link>

            <div className="flex items-center gap-4">
              <Link
                to="/tests"
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 transition-colors font-bold uppercase tracking-wider"
              >
                <ArrowLeft size={14} className="text-emerald-400" />
                <span>Add Tests</span>
              </Link>
              {isAuthenticated ? (
                <Link
                  to={user?.role === 'admin' ? '/admin/dashboard' : user?.role === 'staff' ? '/staff/dashboard' : '/patient/dashboard'}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl border border-zinc-800 bg-zinc-900/60 hover:bg-zinc-900 text-xs font-bold uppercase tracking-wider text-zinc-300 hover:text-emerald-400 transition-all duration-200"
                >
                  <span>Dashboard</span>
                </Link>
              ) : (
                <Link
                  to="/login"
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black uppercase tracking-wider transition-all duration-200 shadow-lg shadow-emerald-500/10 hover:shadow-emerald-500/20 active:scale-[0.97]"
                >
                  <span>Sign In</span>
                </Link>
              )}
            </div>
          </div>
        </div>
      </nav>

      {/* Main Body */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 flex flex-col gap-10 relative z-10">
        
        {/* Guided Steps Stepper */}
        {items.length > 0 && (
          <div className="w-full max-w-2xl mx-auto px-4 mb-4">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-zinc-500">
              <div className="flex flex-col items-center gap-2 text-emerald-400">
                <span className="w-8 h-8 rounded-full border border-emerald-500/30 bg-emerald-500/10 flex items-center justify-center font-black shadow-[0_0_15px_rgba(16,185,129,0.15)]">1</span>
                <span>Review Cart</span>
              </div>
              <div className="flex-1 h-[2px] bg-gradient-to-r from-emerald-500/20 to-zinc-800 mx-4 -mt-5"></div>
              <div className="flex flex-col items-center gap-2">
                <span className="w-8 h-8 rounded-full border border-zinc-800 bg-zinc-900 flex items-center justify-center font-black">2</span>
                <span>Schedule</span>
              </div>
              <div className="flex-1 h-[2px] bg-zinc-800 mx-4 -mt-5"></div>
              <div className="flex flex-col items-center gap-2">
                <span className="w-8 h-8 rounded-full border border-zinc-800 bg-zinc-900 flex items-center justify-center font-black">3</span>
                <span>Payment</span>
              </div>
            </div>
          </div>
        )}

        {/* Page Title & Actions */}
        <div className="flex items-center justify-between pb-4 border-b border-zinc-850">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-zinc-900/60 border border-zinc-850 flex items-center justify-center text-emerald-400 shadow-inner">
              <ShoppingCart size={22} />
            </div>
            <div>
              <h1 className="text-2xl font-black text-zinc-100 tracking-tight flex items-center gap-2">
                <span>Selected Diagnostic Assays</span>
                <span className="text-[10px] bg-emerald-100 text-emerald-600 border border-emerald-200/50 px-2 py-0.5 rounded-full font-mono font-bold tracking-wide">
                  {items.length} items
                </span>
              </h1>
              <p className="text-xs text-zinc-550 font-medium">Verify biomarkers and tests package before scheduling slot.</p>
            </div>
          </div>
          {items.length > 0 && (
            <button
              onClick={handleClearCart}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-red-900/10 bg-red-50 hover:bg-red-100 text-red-500 hover:text-red-600 font-bold text-xs transition-all cursor-pointer shadow-sm hover:border-red-200"
            >
              <Trash2 size={13} />
              <span>Clear Cart</span>
            </button>
          )}
        </div>

        {items.length === 0 ? (
          /* Premium Empty State */
          <div className="glassmorphic-card rounded-3xl p-16 border border-zinc-850 flex flex-col items-center justify-center text-center max-w-lg mx-auto mt-8 relative shadow-2xl overflow-hidden group">
            <div className="absolute inset-0 bg-gradient-to-b from-emerald-500/[0.02] via-transparent to-transparent pointer-events-none"></div>
            
            {/* AI scanner visual pulse circle */}
            <div className="relative flex items-center justify-center w-20 h-20 bg-zinc-900 border border-zinc-850 rounded-full shadow-inner mb-6 group-hover:border-emerald-500/25 transition-colors duration-300">
              <div className="absolute inset-[-4px] rounded-full border border-dashed border-zinc-800 animate-spin [animation-duration:15s]"></div>
              <ShoppingCart size={26} className="text-zinc-550 group-hover:text-emerald-500 transition-colors" />
            </div>

            <h3 className="text-lg font-extrabold text-zinc-200 tracking-tight">Your cart is empty</h3>
            <p className="text-sm text-zinc-550 mt-2.5 mb-8 max-w-xs leading-relaxed">
              No diagnostic markers or lab reports have been selected. Discover our medical catalog to package your health insights.
            </p>
            <Link
              to="/tests"
              className="flex items-center gap-2 px-6 py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-450 text-black font-extrabold text-xs uppercase tracking-wider transition-all shadow-lg shadow-emerald-500/10 hover:shadow-emerald-500/20 cursor-pointer active:scale-[0.97]"
            >
              <FlaskConical size={14} />
              <span>Browse catalog</span>
            </Link>
          </div>
        ) : (
          /* Cart Content Layout - 3 Cols grid */
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
            
            {/* Items List (Left 2 columns) */}
            <div className="lg:col-span-2 space-y-4">
              {items.map((test) => (
                <div
                  key={test._id}
                  className="bg-zinc-900/30 backdrop-blur-md rounded-3xl p-5 border border-zinc-850/80 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 hover:border-emerald-500/30 hover:scale-[1.015] hover:shadow-[0_12px_45px_rgba(16,185,129,0.04)] transition-all duration-350 group/card relative overflow-hidden"
                >
                  {/* Left indicator bar based on type */}
                  <div className={`absolute left-0 top-0 bottom-0 w-1.5 transition-all duration-300 ${
                    test.type === 'lab' ? 'bg-blue-500' : 'bg-purple-500'
                  }`}></div>

                  <div className="flex items-start gap-4 pl-2">
                    <div className={`w-12 h-12 rounded-2xl bg-zinc-950 border ${
                      test.type === 'lab' ? 'border-blue-500/10' : 'border-purple-500/10'
                    } flex items-center justify-center shrink-0 shadow-inner group-hover/card:scale-105 transition-all duration-300`}>
                      <FlaskConical size={20} className={test.type === 'lab' ? 'text-blue-500' : 'text-purple-500'} />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[8px] font-extrabold border uppercase tracking-widest ${
                          test.type === 'lab'
                            ? 'bg-blue-50 text-blue-600 border-blue-100'
                            : 'bg-purple-100 text-purple-600 border-purple-200/50'
                        }`}>
                          {test.type === 'lab' ? 'Lab Test' : 'Radiology'}
                        </span>
                        {test.isHomeCollectionAvailable && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[8px] font-extrabold uppercase tracking-widest bg-teal-50 text-teal-600 border border-teal-100">
                            <Home size={9} />
                            Home Sample
                          </span>
                        )}
                      </div>
                      
                      <h3 className="font-extrabold text-zinc-150 text-sm sm:text-base tracking-tight mt-2.5 group-hover/card:text-emerald-500 transition-colors duration-250">
                        {test.name}
                      </h3>
                      <p className="text-xs text-zinc-450 mt-1.5 leading-relaxed max-w-md">
                        {test.description}
                      </p>
                      
                      <div className="flex items-center gap-2 mt-3.5 text-[10px] text-zinc-500 font-bold uppercase tracking-wider">
                        <Clock size={12} className="text-zinc-400" />
                        <span>Duration: <strong className="text-zinc-400 font-mono">{test.duration}</strong></span>
                      </div>
                    </div>
                  </div>

                  <div className="flex md:flex-col items-center md:items-end justify-between w-full md:w-auto shrink-0 border-t border-zinc-900 md:border-t-0 pt-3.5 md:pt-0 gap-3 md:pl-6 pl-2">
                    <div>
                      <span className="text-[10px] text-zinc-500 block font-bold uppercase tracking-wider md:text-right">Price</span>
                      <span className="text-xl font-black text-emerald-600 tracking-tight font-mono">${test.price.toFixed(2)}</span>
                    </div>
                    <button
                      onClick={(e) => handleRemoveItem(e, test)}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-zinc-500 hover:text-red-500 hover:bg-red-50 border border-transparent hover:border-red-100 transition-all cursor-pointer text-xs font-bold"
                      title="Remove test"
                    >
                      <Trash2 size={14} />
                      <span className="md:hidden">Remove</span>
                    </button>
                  </div>
                </div>
              ))}

              <div className="pt-2">
                <Link
                  to="/tests"
                  className="inline-flex items-center gap-2 text-xs font-bold text-emerald-450 hover:text-emerald-350 transition-colors uppercase tracking-widest"
                >
                  <ArrowLeft size={14} />
                  <span>Add more tests to cart</span>
                </Link>
              </div>
            </div>

            {/* Cart Summary Panel (Right 1 column) */}
            <div className="lg:col-span-1 space-y-4">
              <div className="glassmorphic-card rounded-3xl p-6 space-y-6">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-2">
                  <FileText size={16} className="text-emerald-400" />
                  <span>Cart Summary</span>
                </h3>

                {/* Test items list matching checkout page summary design */}
                <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                  {items.map((test) => (
                    <div key={test._id} className="flex justify-between items-start gap-4">
                      <div className="space-y-0.5">
                        <span className="text-sm font-bold text-zinc-200 line-clamp-1">{test.name}</span>
                        <span className="text-[10px] text-zinc-500 uppercase font-semibold">
                          {test.type === 'lab' ? 'Lab Test' : 'Radiology'}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <strong className="text-sm text-zinc-300 font-extrabold">
                          ${test.price.toFixed(2)}
                        </strong>
                      </div>
                    </div>
                  ))}
                </div>
                
                {/* Calculations container matching checkout summary exactly */}
                <div className="border-t border-zinc-900 pt-4 space-y-2.5">
                  <div className="flex justify-between text-xs text-zinc-500">
                    <span>Subtotal</span>
                    <span className="text-zinc-300 font-medium">${subtotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center pt-2.5 border-t border-zinc-900">
                    <span className="text-sm font-bold text-zinc-200">
                      Total
                    </span>
                    <strong className="text-xl font-extrabold text-emerald-400">
                      ${subtotal.toFixed(2)}
                    </strong>
                  </div>
                </div>

                <Link
                  to="/checkout"
                  className="flex items-center justify-center gap-2 w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold text-xs uppercase tracking-widest transition-all cursor-pointer shadow-lg shadow-emerald-500/10 hover:shadow-emerald-500/20 active:scale-[0.97]"
                >
                  <Calendar size={16} />
                  <span>Book Appointment</span>
                  <ChevronRight size={14} className="animate-pulse" />
                </Link>
              </div>
            </div>

          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-zinc-900/80 bg-zinc-950 py-8 text-center text-xs text-zinc-650 uppercase tracking-wider mt-auto z-10">
        All AI insights require medical practitioner sign-off.
      </footer>
    </div>
  );
};

export default CartPage;
