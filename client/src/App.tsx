import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import useAuthStore from './store/useAuthStore';
import SplashScreen from './components/SplashScreen';
import Login from './pages/Login';
import Register from './pages/Register';
import { VerifyEmail } from './pages/VerifyEmail';
import { ForgotPassword } from './pages/ForgotPassword';
import { ResetPassword } from './pages/ResetPassword';
import Tests from './pages/Tests';
import PatientDashboard from './pages/patient/Dashboard';
import EditCheckout from './pages/patient/EditCheckout';
import Checkout from './pages/patient/Checkout';
import WalletPage from './pages/patient/WalletPage';
import { CartPage } from './pages/patient/CartPage';
import { MembershipPage } from './pages/patient/MembershipPage';
import AiAssistant from './pages/patient/AiAssistant';
import { GeneralAiAssistant } from './pages/patient/GeneralAiAssistant';
import { PrescriptionUpload } from './pages/patient/PrescriptionUpload';
import StaffDashboard from './pages/staff/Dashboard';
import { UploadReport } from './pages/staff/UploadReport';
import AdminDashboard from './pages/admin/Dashboard';
import ProfileSettings from './pages/ProfileSettings';
import ProtectedRoute from './components/ProtectedRoute';
import Landing from './pages/Landing';
import PrivacyPolicy from './pages/PrivacyPolicy';
import TermsOfService from './pages/TermsOfService';
import MedicalAdvisory from './pages/MedicalAdvisory';
import ConfirmModal from './components/ConfirmModal';

export const App: React.FC = () => {
  const { checkAuth, isCheckingAuth, isAuthenticated, user } = useAuthStore();

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  if (isCheckingAuth) {
    return <SplashScreen message="Initializing LabLink AI" />;
  }

  // Root redirect helper based on roles
  const getDashboardRedirect = () => {
    if (!isAuthenticated || !user) {
      return <Landing />;
    }
    if (user.role === 'admin') return <Navigate to="/admin/dashboard" replace />;
    if (user.role === 'staff') return <Navigate to="/staff/dashboard" replace />;
    return <Navigate to="/patient/dashboard" replace />;
  };

  return (
    <BrowserRouter>
      <ConfirmModal />
      <Routes>
        {/* Public Routes */}
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/tests" element={<Tests />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/terms" element={<TermsOfService />} />
        <Route path="/medical-advisory" element={<MedicalAdvisory />} />

        {/* Protected Patient Routes */}
        <Route
          path="/patient/dashboard"
          element={
            <ProtectedRoute allowedRoles={['patient']}>
              <PatientDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/patient/edit-checkout/:bookingId"
          element={
            <ProtectedRoute allowedRoles={['patient']}>
              <EditCheckout />
            </ProtectedRoute>
          }
        />
        <Route
          path="/checkout"
          element={
            <ProtectedRoute allowedRoles={['patient']}>
              <Checkout />
            </ProtectedRoute>
          }
        />
        <Route
          path="/patient/wallet"
          element={
            <ProtectedRoute allowedRoles={['patient']}>
              <WalletPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/patient/membership"
          element={
            <ProtectedRoute allowedRoles={['patient']}>
              <MembershipPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/patient/ai-assistant"
          element={
            <ProtectedRoute allowedRoles={['patient']}>
              <GeneralAiAssistant />
            </ProtectedRoute>
          }
        />
        <Route
          path="/patient/reports/:reportId/ai-assistant"
          element={
            <ProtectedRoute allowedRoles={['patient']}>
              <AiAssistant />
            </ProtectedRoute>
          }
        />
        <Route
          path="/patient/prescription"
          element={
            <ProtectedRoute allowedRoles={['patient']}>
              <PrescriptionUpload />
            </ProtectedRoute>
          }
        />

        {/* Protected Staff Routes */}
        <Route
          path="/staff/dashboard"
          element={
            <ProtectedRoute allowedRoles={['staff']}>
              <StaffDashboard defaultTab="my_assignments" />
            </ProtectedRoute>
          }
        />
        <Route
          path="/staff/queue"
          element={
            <ProtectedRoute allowedRoles={['staff']}>
              <StaffDashboard defaultTab="all_bookings" />
            </ProtectedRoute>
          }
        />
        <Route
          path="/staff/upload-report/:bookingId"
          element={
            <ProtectedRoute allowedRoles={['staff']}>
              <UploadReport />
            </ProtectedRoute>
          }
        />

        {/* Protected Admin Routes */}
        <Route
          path="/admin/dashboard"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminDashboard defaultTab="overview" />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/bookings"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminDashboard defaultTab="bookings" />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/tests"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminDashboard defaultTab="tests" />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/categories"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminDashboard defaultTab="categories" />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/subscriptions"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminDashboard defaultTab="subscriptions" />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/regions"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminDashboard defaultTab="regions" />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/staff"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminDashboard defaultTab="staff" />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/coupons"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminDashboard defaultTab="coupons" />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/bundles"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminDashboard defaultTab="bundles" />
            </ProtectedRoute>
          }
        />

        {/* Protected Shared Routes */}
        <Route
          path="/settings"
          element={
            <ProtectedRoute allowedRoles={['patient', 'staff', 'admin']}>
              <ProfileSettings />
            </ProtectedRoute>
          }
        />

        {/* Default Routing */}
        <Route path="/" element={getDashboardRedirect()} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
};

export default App;