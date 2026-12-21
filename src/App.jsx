import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { Toaster } from 'sonner';
import ScrollToTop from './components/ScrollToTop';
import Layout from './components/Layout';
import RouteErrorBoundary from './components/RouteErrorBoundary';
import { RequireAdmin } from './components/auth/RequireAdmin';
import { RequireClient } from './components/auth/RequireClient';
import { useSiteAnalytics } from './hooks/useSiteAnalytics';

function AnalyticsTracker() {
  useSiteAnalytics();
  return null;
}
import Home from './pages/Home';
import ResidentialRepairs from './pages/ResidentialRepairs';
import ApplianceRepair from './pages/ApplianceRepair';
import EmergencyMaintenance from './pages/EmergencyMaintenance';
import MaintenancePlans from './pages/MaintenancePlans';
import LandlordSolutions from './pages/LandlordSolutions';
import WhatWeDo from './pages/WhatWeDo';
import Services from './pages/Services';
import AboutUs from './pages/AboutUs';
import Reviews from './pages/Reviews';
import ReviewFunnel from './pages/ReviewFunnel';
import Contact from './pages/Contact';
import Careers from './pages/Careers';
import FAQ from './pages/FAQ';
const Admin = lazy(() => import('./pages/Admin'));
import Terms from './pages/Terms';
import Privacy from './pages/Privacy';
import Accessibility from './pages/Accessibility';
import NameYourPricePage from './pages/NameYourPricePage';
const Dashboard = lazy(() => import('./pages/Dashboard'));
import Login from './pages/Login';
import Signup from './pages/Signup';
import CheckEmail from './pages/CheckEmail';
import ClaimAccount from './pages/ClaimAccount';
import SetPassword from './pages/SetPassword';
import NotFound from './pages/NotFound';
import Checkout from './pages/Checkout';
import HorselegCreek from './pages/HorselegCreek';
import WinterFreezePrep from './pages/WinterFreezePrep';

function PlansRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/maintenance-plans${search}`} replace />;
}

function RouteFallback() {
  return (
    <div className="min-h-screen bg-[#0A0A0A] flex items-center justify-center text-[#CBD5E1] text-sm font-body">
      Loading...
    </div>
  );
}

function App() {
  return (
    <HelmetProvider>
      <BrowserRouter>
        <AnalyticsTracker />
        <ScrollToTop />
        <Toaster position="top-right" offset={68} mobileOffset={68} richColors />
        <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<Layout />}>
            <Route index element={<Home />} />

            <Route path="services" element={<Services />} />

            {/* SEO Service Pages */}
            <Route path="services/residential-repairs" element={<ResidentialRepairs />} />
            <Route path="services/appliance-repair" element={<ApplianceRepair />} />
            <Route path="services/emergency-maintenance" element={<EmergencyMaintenance />} />

            {/* Core Pages */}
            <Route path="maintenance-plans" element={<MaintenancePlans />} />
            <Route path="plans" element={<PlansRedirect />} />
            <Route path="landlords" element={<LandlordSolutions />} />
            <Route path="landlord-solutions" element={<LandlordSolutions />} />
            <Route path="what-we-do" element={<WhatWeDo />} />
            <Route path="about" element={<AboutUs />} />

            {/* Other Existing Pages */}
            <Route path="reviews" element={<Reviews />} />
            <Route path="review" element={<ReviewFunnel />} />
            <Route path="contact" element={<Contact />} />
            <Route path="careers" element={<Careers />} />
            <Route path="faq" element={<FAQ />} />
            <Route path="terms" element={<Terms />} />
            <Route path="privacy" element={<Privacy />} />
            <Route path="accessibility" element={<Accessibility />} />
            <Route path="name-your-price" element={<NameYourPricePage />} />
            <Route path="horselegcreek" element={<HorselegCreek />} />
            <Route path="winter-freeze-prep" element={<WinterFreezePrep />} />
            <Route path="login" element={<Login />} />
            <Route path="signup" element={<Signup />} />
            <Route path="check-email" element={<CheckEmail />} />
            <Route path="claim/:token" element={<ClaimAccount />} />
            <Route path="set-password" element={<SetPassword />} />
            <Route path="checkout" element={<Checkout />} />
            <Route path="*" element={<NotFound />} />
          </Route>
          <Route
            path="dashboard/*"
            element={
              <RouteErrorBoundary title="Dashboard Error">
                <RequireClient>
                  <Dashboard />
                </RequireClient>
              </RouteErrorBoundary>
            }
          />
          <Route
            path="admin/*"
            element={
              <RouteErrorBoundary title="Admin Portal Error">
                <RequireAdmin>
                  <Admin />
                </RequireAdmin>
              </RouteErrorBoundary>
            }
          />
        </Routes>
        </Suspense>
      </BrowserRouter>
    </HelmetProvider>
  );
}

export default App;
