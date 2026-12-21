import { useState, useEffect, useRef, useId, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  CreditCard,
  ShieldCheck,
  Wrench,
  Clock,
  MessageSquare,
  Sparkles,
  CheckCheck,
  ChevronDown,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { resolveCanonicalPortalCustomer } from '../../utils/clientPortalSync';

function formatRelativeTime(iso) {
  if (!iso) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString();
}

function getTypeIcon(type) {
  switch (type) {
    case 'invoice_due':
      return CreditCard;
    case 'vault_record':
      return ShieldCheck;
    case 'work_order_update':
      return Wrench;
    case 'labor_hours':
      return Clock;
    case 'chat_message':
      return MessageSquare;
    default:
      return Sparkles;
  }
}

export function NotificationsPanel({
  userId,
  userEmail = '',
  crmCustomerId: initialCrmCustomerId = null,
  onNavigateNotification,
  open: controlledOpen,
  onOpenChange,
}) {
  const [notifications, setNotifications] = useState([]);
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = (next) => {
    const resolved = typeof next === 'function' ? next(open) : next;
    if (controlledOpen === undefined) setInternalOpen(resolved);
    onOpenChange?.(resolved);
  };
  const [loading, setLoading] = useState(true);
  const [canScrollMore, setCanScrollMore] = useState(false);
  const containerRef = useRef(null);
  const mobileSheetRef = useRef(null);
  const desktopListRef = useRef(null);
  const mobileListRef = useRef(null);
  const instanceId = useId();

  const updateScrollIndicator = useCallback((el) => {
    if (!el) return;
    const remaining = el.scrollHeight - el.scrollTop - el.clientHeight;
    setCanScrollMore(remaining > 8);
  }, []);

  useEffect(() => {
    let active = true;
    if (!userId) {
      Promise.resolve().then(() => {
        if (active) setLoading(false);
      });
      return () => { active = false; };
    }

    let ownCrmCustomerId = initialCrmCustomerId || null;

    async function loadNotifications() {
      try {
        if (!ownCrmCustomerId) {
          const crmCustomer = await resolveCanonicalPortalCustomer(userId, userEmail);
          ownCrmCustomerId = crmCustomer?.id || null;
        }

        let query = supabase
          .from('client_notifications')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(50);

        if (ownCrmCustomerId) {
          query = query.or(`auth_user_id.eq.${userId},customer_id.eq.${ownCrmCustomerId}`);
        } else {
          query = query.eq('auth_user_id', userId);
        }

        const { data, error } = await query;
        if (!active) return;
        if (error) {
          console.warn('Notifications unavailable:', error.message);
          setNotifications([]);
        } else {
          setNotifications(data ?? []);
        }
      } catch (err) {
        console.warn('Notifications load failed:', err);
        if (active) setNotifications([]);
      } finally {
        if (active) setLoading(false);
      }
    }

    loadNotifications();

    let channel = null;
    try {
      const belongsToCurrentUser = (row) =>
        Boolean(
          row &&
          (row.auth_user_id === userId || (ownCrmCustomerId && row.customer_id === ownCrmCustomerId))
        );

      channel = supabase
        .channel(`client-notifications-${userId}-${instanceId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'client_notifications',
          },
          (payload) => {
            if (!active) return;
            if (payload.eventType === 'INSERT' && payload.new) {
              if (!belongsToCurrentUser(payload.new)) return;
              setNotifications((prev) => [payload.new, ...prev.filter((n) => n.id !== payload.new.id)].slice(0, 50));
            } else if (payload.eventType === 'UPDATE' && payload.new) {
              if (!belongsToCurrentUser(payload.new)) return;
              setNotifications((prev) => prev.map((n) => (n.id === payload.new.id ? payload.new : n)));
            } else if (payload.eventType === 'DELETE' && payload.old) {
              setNotifications((prev) => prev.filter((n) => n.id !== payload.old.id));
            }
          }
        )
        .subscribe();
    } catch (err) {
      console.warn('Notifications realtime subscription failed:', err);
    }

    return () => {
      active = false;
      if (channel) {
        try {
          supabase.removeChannel(channel);
        } catch {
          // Ignore cleanup errors
        }
      }
    };
  }, [userId, userEmail, initialCrmCustomerId, instanceId]);

  useEffect(() => {
    if (!open) return undefined;
    const raf = requestAnimationFrame(() => {
      const targetEl =
        desktopListRef.current && desktopListRef.current.offsetParent !== null
          ? desktopListRef.current
          : mobileListRef.current;
      updateScrollIndicator(targetEl);
    });
    return () => cancelAnimationFrame(raf);
  }, [open, notifications.length, loading, updateScrollIndicator]);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e) {
      const inContainer = containerRef.current && containerRef.current.contains(e.target);
      const inMobileSheet = mobileSheetRef.current && mobileSheetRef.current.contains(e.target);
      if (!inContainer && !inMobileSheet) {
        if (controlledOpen === undefined) setInternalOpen(false);
        onOpenChange?.(false);
      }
    }
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        if (controlledOpen === undefined) setInternalOpen(false);
        onOpenChange?.(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, controlledOpen, onOpenChange]);

  const unreadCount = notifications.filter((n) => !n.read_at).length;
  const badgeText = unreadCount > 99 ? '99+' : String(unreadCount);

  async function handleMarkAllRead() {
    const unreadIds = notifications.filter((n) => !n.read_at).map((n) => n.id);
    if (unreadIds.length === 0) return;
    const prevSnapshot = notifications;
    const nowIso = new Date().toISOString();
    setNotifications((prev) => prev.map((n) => (n.read_at ? n : { ...n, read_at: nowIso })));
    const { error } = await supabase
      .from('client_notifications')
      .update({ read_at: nowIso })
      .in('id', unreadIds);
    if (error) {
      console.error('Failed to mark all notifications read:', error);
      setNotifications(prevSnapshot);
      toast.error(error.message || 'Could not mark notifications as read.');
    }
  }

  async function handleTapNotification(item) {
    if (!item.read_at) {
      const prevSnapshot = notifications;
      const nowIso = new Date().toISOString();
      setNotifications((prev) => prev.map((n) => (n.id === item.id ? { ...n, read_at: nowIso } : n)));
      const { error } = await supabase
        .from('client_notifications')
        .update({ read_at: nowIso })
        .eq('id', item.id);
      if (error) {
        console.error('Failed to mark notification read:', error);
        setNotifications(prevSnapshot);
        toast.error(error.message || 'Could not update notification status.');
      }
    }
    setOpen(false);
    onNavigateNotification?.(item);
  }

  const renderListBody = (scrollRef) => (
    <>
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="m-0 text-sm font-heading font-bold uppercase tracking-wider text-white">
            Notifications
          </h3>
          {unreadCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-brand-gold text-[#0A0A0A] text-[10px] font-black font-number">
              {badgeText}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {notifications.length > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              disabled={unreadCount === 0}
              className="min-h-[36px] inline-flex items-center gap-1 px-2 rounded-lg text-[11px] font-bold uppercase tracking-wider text-brand-gold hover:bg-white/5 disabled:text-[#64748B] disabled:hover:bg-transparent disabled:cursor-default cursor-pointer transition-colors"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark all as read</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close notifications"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg bg-white/5 hover:bg-white/10 text-[#CBD5E1] hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="relative flex-1 min-h-0 flex flex-col">
        <div
          ref={scrollRef}
          onScroll={(e) => updateScrollIndicator(e.currentTarget)}
          className="overflow-y-auto flex-1 divide-y divide-white/10"
        >
          {loading ? (
            <div className="p-6 text-center text-xs text-[#CBD5E1]">Loading notifications...</div>
          ) : notifications.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <Bell className="w-7 h-7 text-brand-gold/60 mx-auto" />
              <p className="text-sm font-semibold text-white m-0">You&apos;re all caught up</p>
              <p className="text-xs text-[#9CA3AF] m-0">
                New invoices, Vault records, work order updates, and messages will appear here.
              </p>
            </div>
          ) : (
            notifications.map((item) => {
              const Icon = getTypeIcon(item.type);
              const isUnread = !item.read_at;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleTapNotification(item)}
                  className={`w-full text-left px-4 py-3.5 flex items-center gap-3 transition-colors cursor-pointer min-h-[56px] ${
                    isUnread ? 'bg-sky-500/10 hover:bg-sky-500/15' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="shrink-0 w-10 h-10 rounded-full bg-[#0A0A0A] border border-white/10 flex items-center justify-center">
                    <Icon className="w-4 h-4 text-brand-gold" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className={`text-xs m-0 ${isUnread ? 'font-bold text-white' : 'font-medium text-[#CBD5E1]'}`}>
                        {item.title}
                      </p>
                      <span className={`text-[11px] whitespace-nowrap shrink-0 font-mono ${isUnread ? 'text-sky-400 font-semibold' : 'text-[#9CA3AF]'}`}>
                        {formatRelativeTime(item.created_at)}
                      </span>
                    </div>
                    {item.body && (
                      <p className="text-xs text-[#9CA3AF] m-0 mt-1 line-clamp-2 leading-snug">
                        {item.body}
                      </p>
                    )}
                  </div>
                  {isUnread && (
                    <span className="shrink-0 w-2.5 h-2.5 rounded-full bg-sky-500" aria-hidden="true" />
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Subtle bottom scroll fade & indicator */}
        {canScrollMore && notifications.length > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#111111] via-[#111111]/85 to-transparent flex items-end justify-center pb-1.5"
          >
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#0A0A0A]/90 border border-white/15 text-[10px] font-semibold uppercase tracking-wider text-[#CBD5E1] shadow">
              <ChevronDown className="w-3 h-3 text-brand-gold" />
              Scroll for more
            </span>
          </div>
        )}
      </div>
    </>
  );

  return (
    <div ref={containerRef} className="relative print:hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        className={`relative min-h-[44px] min-w-[44px] w-11 h-11 inline-flex items-center justify-center rounded-full border transition-colors cursor-pointer ${
          open
            ? 'bg-brand-gold/20 border-brand-gold/50 text-brand-gold'
            : 'bg-white/10 hover:bg-white/15 border-white/15 text-white hover:text-brand-gold'
        }`}
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[11px] font-bold font-number flex items-center justify-center ring-2 ring-[#111111] shadow">
            {badgeText}
          </span>
        )}
      </button>

      {open && (
        <>
          {/* Mobile Bottom Sheet (< md) — portaled to body to escape page-fade-in transform */}
          {typeof document !== 'undefined' &&
            createPortal(
              <div
                className="md:hidden fixed inset-0 z-[70] bg-black/75 flex items-end print:hidden"
                onClick={() => setOpen(false)}
              >
                <div
                  ref={mobileSheetRef}
                  className="w-full bg-[#111111] border-t border-white/15 rounded-t-2xl max-h-[85dvh] flex flex-col overflow-hidden shadow-2xl"
                  style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {renderListBody(mobileListRef)}
                </div>
              </div>,
              document.body
            )}

          {/* Desktop Popover (>= md) */}
          <div className="hidden md:flex flex-col absolute right-0 mt-2 w-96 max-h-[520px] bg-[#111111] border border-white/15 rounded-2xl shadow-2xl z-50 overflow-hidden print:hidden">
            {renderListBody(desktopListRef)}
          </div>
        </>
      )}
    </div>
  );
}
