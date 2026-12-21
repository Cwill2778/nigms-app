import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import Header from './Header';
import Footer from './Footer';
import ChatBubble from './ChatBubble';
import MobileActionBar from './MobileActionBar';
import CookieNotice from './CookieNotice';
import useScrollToTop from '../hooks/useScrollToTop';
import usePageTracker from '../hooks/usePageTracker';
import useScrollDepthTracker from '../hooks/useScrollDepthTracker';
import useClickTracker from '../hooks/useClickTracker';
import useExitTracker from '../hooks/useExitTracker';
import useFormAbandonTracker from '../hooks/useFormAbandonTracker';
import useDwellTimeTracker from '../hooks/useDwellTimeTracker';
import useLeadAttribution from '../hooks/useLeadAttribution';

function Layout() {
  useScrollToTop();
  usePageTracker();
  useScrollDepthTracker();
  useClickTracker();
  useExitTracker();
  useFormAbandonTracker();
  useDwellTimeTracker();
  useLeadAttribution();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col w-full relative overflow-x-clip pb-20 md:pb-0">
      <Header onMenuOpenChange={setMobileMenuOpen} />
      <main className="flex-1 w-full page-fade-in pb-20 md:pb-0">
        <Outlet />
      </main>
      <CookieNotice />
      <Footer />
      <ChatBubble onOpenChange={setChatOpen} />
      <MobileActionBar hidden={mobileMenuOpen || chatOpen} />
    </div>
  );
}

export default Layout;
