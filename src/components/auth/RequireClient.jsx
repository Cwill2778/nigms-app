import { useState, useEffect, useCallback, useRef } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { verifyActiveStaffSession } from '../../utils/authSession';
import { AuthLoadingScreen, AdminSessionActiveWall } from './AuthWalls';

/**
 * Route guard for /dashboard and all nested /dashboard/* routes.
 * - Unauthenticated visitors are redirected to /login?redirect=<deep-link>.
 * - Signed-in active administrators are blocked with the Admin Session Active wall
 *   and must sign out before accessing or signing into a client account.
 */
export function RequireClient({ children }) {
  const location = useLocation();
  const [authState, setAuthState] = useState('loading'); // 'loading' | 'unauthenticated' | 'admin_blocked' | 'authorized'
  const verifiedUserIdRef = useRef(null);

  const checkSession = useCallback(async (session, isActiveRef) => {
    if (!session?.user) {
      verifiedUserIdRef.current = null;
      if (isActiveRef.current) setAuthState('unauthenticated');
      return;
    }

    const result = await verifyActiveStaffSession(session.user);
    if (!isActiveRef.current) return;

    if (result.isStaff) {
      verifiedUserIdRef.current = null;
      setAuthState('admin_blocked');
      return;
    }

    verifiedUserIdRef.current = session.user.id;
    setAuthState('authorized');
  }, []);

  useEffect(() => {
    const isActiveRef = { current: true };

    supabase.auth
      .getSession()
      .then(({ data: { session } }) => checkSession(session, isActiveRef))
      .catch(() => {
        verifiedUserIdRef.current = null;
        if (isActiveRef.current) setAuthState('unauthenticated');
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isActiveRef.current) return;
      if (event === 'SIGNED_OUT' || !session?.user) {
        verifiedUserIdRef.current = null;
        setAuthState('unauthenticated');
        return;
      }
      if (session.user.id !== verifiedUserIdRef.current) {
        verifiedUserIdRef.current = null;
        setAuthState('loading');
      }
      checkSession(session, isActiveRef);
    });

    return () => {
      isActiveRef.current = false;
      subscription.unsubscribe();
    };
  }, [checkSession]);

  if (authState === 'loading') {
    return <AuthLoadingScreen label="Loading Client Portal..." />;
  }

  if (authState === 'unauthenticated') {
    const rawTarget = `${location.pathname || '/dashboard'}${location.search || ''}`;
    const safeTarget = rawTarget.startsWith('/dashboard') ? rawTarget : '/dashboard';
    return <Navigate to={`/login?redirect=${encodeURIComponent(safeTarget)}`} replace />;
  }

  if (authState === 'admin_blocked') {
    return <AdminSessionActiveWall />;
  }

  return children;
}
