import { useState, useEffect, useCallback, useRef } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { signOutAndClearPortalState, verifyActiveStaffSession } from '../../utils/authSession';
import { AuthLoadingScreen, RestrictedAccessWall } from './AuthWalls';

/**
 * Fail-closed route guard for /admin and all nested /admin/* routes.
 * Never mounts children or triggers admin queries until an active row in
 * public.admin_profiles (is_active = true) is verified.
 */
export function RequireAdmin({ children }) {
  const location = useLocation();
  const [authState, setAuthState] = useState('loading'); // 'loading' | 'unauthenticated' | 'restricted' | 'needs_password_setup' | 'authorized'
  const verifiedUserIdRef = useRef(null);

  const checkSession = useCallback(async (session, isActiveRef) => {
    if (!session?.user) {
      verifiedUserIdRef.current = null;
      if (isActiveRef.current) setAuthState('unauthenticated');
      return;
    }

    const result = await verifyActiveStaffSession(session.user);
    if (!isActiveRef.current) return;

    if (result.isRevoked) {
      verifiedUserIdRef.current = null;
      toast.error('Your staff access has been revoked.');
      await signOutAndClearPortalState();
      if (isActiveRef.current) setAuthState('unauthenticated');
      return;
    }

    if (!result.isStaff) {
      verifiedUserIdRef.current = null;
      setAuthState('restricted');
      return;
    }

    if (result.needsPasswordSetup) {
      verifiedUserIdRef.current = null;
      setAuthState('needs_password_setup');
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
    return <AuthLoadingScreen label="Verifying administrator access..." />;
  }

  if (authState === 'unauthenticated') {
    const rawTarget = `${location.pathname || '/admin'}${location.search || ''}`;
    const safeTarget =
      rawTarget === '/admin/login' || !rawTarget.startsWith('/admin')
        ? '/admin'
        : rawTarget;
    return <Navigate to={`/login?redirect=${encodeURIComponent(safeTarget)}`} replace />;
  }

  if (authState === 'needs_password_setup') {
    return <Navigate to="/set-password" replace />;
  }

  if (authState !== 'authorized') {
    return <RestrictedAccessWall />;
  }

  return children;
}
