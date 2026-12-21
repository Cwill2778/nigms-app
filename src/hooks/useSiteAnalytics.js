import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import {
  refreshAdminTrackingBypass,
  trackPageChange,
  trackClickElement,
  trackScrollMilestone,
  handlePageHideOrHidden,
} from '../lib/analytics';

export function useSiteAnalytics() {
  const { pathname } = useLocation();

  useEffect(() => {
    refreshAdminTrackingBypass();
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      refreshAdminTrackingBypass();
    });
    return () => {
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    trackPageChange(pathname);
  }, [pathname]);

  useEffect(() => {
    function onDocumentClick(e) {
      const target = e.target?.closest?.('[data-track], a, button');
      if (target) {
        trackClickElement(target);
      }
    }

    function onScroll() {
      trackScrollMilestone();
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'hidden') {
        handlePageHideOrHidden();
      }
    }

    function onPageHide() {
      handlePageHideOrHidden();
    }

    document.addEventListener('click', onDocumentClick, { capture: true, passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      document.removeEventListener('click', onDocumentClick, { capture: true });
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);
}
