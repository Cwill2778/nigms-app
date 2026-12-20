import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  MessageSquare,
  Bell,
  X,
  CheckCheck,
  UserPlus,
  DollarSign,
  Wrench,
  Inbox,
  ArrowRight,
  Clock,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { ADMIN_CHAT_SEEN_PREFIX, markAdminChatSeen } from '../../utils/adminChatSync';

const ADMIN_ALERTS_SEEN_KEY = 'nips_admin_alerts_last_seen';
const ADMIN_ALERTS_READ_IDS_KEY = 'nips_admin_alerts_read_ids';
const REVENUE_EVENT_TYPES = new Set(['subscription_paid', 'labor_pack_purchased', 'diagnostic_paid', 'offline_payment']);

function formatRelativeTime(iso) {
  if (!iso) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 45) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function formatMoney(cents) {
  const dollars = (cents || 0) / 100;
  return dollars.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: dollars % 1 === 0 ? 0 : 2,
  });
}

function cleanMessagePreview(msg) {
  if (!msg) return 'No messages yet';
  return msg.replace(/^\[Agent .*?\]:\s*/, '');
}

function readAlertsReadIds() {
  try {
    const raw = localStorage.getItem(ADMIN_ALERTS_READ_IDS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? new Set(parsed) : new Set();
  } catch {
    return new Set();
  }
}

function writeAlertsReadIds(idSet) {
  try {
    const arr = Array.from(idSet).slice(-120);
    localStorage.setItem(ADMIN_ALERTS_READ_IDS_KEY, JSON.stringify(arr));
  } catch {
    // Ignore storage quota errors
  }
}

export function AdminMessagesMenu({
  open,
  onOpenChange,
  onOpenThread,
  onViewAllChats,
  onUnreadCountChange,
}) {
  const containerRef = useRef(null);
  const mobileSheetRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [threads, setThreads] = useState([]);

  const loadThreads = useCallback(async () => {
    try {
      const [convosRes, msgsRes] = await Promise.allSettled([
        supabase
          .from('chat_conversations')
          .select('id, visitor_name, visitor_email, status, updated_at, created_at')
          .order('updated_at', { ascending: false })
          .limit(30),
        supabase
          .from('chat_messages')
          .select('id, conversation_id, sender, message, created_at')
          .order('created_at', { ascending: true })
          .limit(400),
      ]);

      const convos = convosRes.status === 'fulfilled' && !convosRes.value.error ? convosRes.value.data : [];
      const msgs = msgsRes.status === 'fulfilled' && !msgsRes.value.error ? msgsRes.value.data : [];
      if (convosRes.status === 'fulfilled' && convosRes.value.error) {
        console.error('AdminMessagesMenu chat_conversations error:', convosRes.value.error);
      }
      if (msgsRes.status === 'fulfilled' && msgsRes.value.error) {
        console.error('AdminMessagesMenu chat_messages error:', msgsRes.value.error);
      }

      const msgsByConvo = new Map();
      for (const m of msgs || []) {
        const list = msgsByConvo.get(m.conversation_id) || [];
        list.push(m);
        msgsByConvo.set(m.conversation_id, list);
      }

      const enriched = (convos || []).map((c) => {
        const convoMsgs = msgsByConvo.get(c.id) || [];
        const lastMsg = convoMsgs[convoMsgs.length - 1] || null;
        const lastAdminReply = [...convoMsgs].reverse().find((m) => m.sender === 'admin');
        const seenIso = localStorage.getItem(`${ADMIN_CHAT_SEEN_PREFIX}${c.id}`);

        const unread = convoMsgs.filter((m) => {
          if (m.sender === 'admin') return false;
          if (lastAdminReply && m.created_at <= lastAdminReply.created_at) return false;
          if (seenIso && m.created_at <= seenIso) return false;
          return true;
        }).length;

        return {
          ...c,
          lastMsg,
          unread,
          sortTime: lastMsg?.created_at || c.updated_at || c.created_at,
        };
      });

      enriched.sort((a, b) => {
        if (a.unread > 0 && b.unread === 0) return -1;
        if (a.unread === 0 && b.unread > 0) return 1;
        if (a.status === 'active' && b.status !== 'active') return -1;
        if (a.status !== 'active' && b.status === 'active') return 1;
        return new Date(b.sortTime) - new Date(a.sortTime);
      });

      setThreads(enriched);
      const totalUnread = enriched.reduce((sum, t) => sum + t.unread, 0);
      onUnreadCountChange?.(totalUnread);
    } catch (err) {
      console.error('AdminMessagesMenu loadThreads failed:', err);
    } finally {
      setLoading(false);
    }
  }, [onUnreadCountChange]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadThreads();
    });

    const channel = supabase
      .channel('admin-topbar-chat')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_conversations' }, () => {
        if (active) loadThreads();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_messages' }, () => {
        if (active) loadThreads();
      })
      .subscribe();

    function handleSeenSync() {
      if (active) loadThreads();
    }
    window.addEventListener('nips-admin-chat-seen', handleSeenSync);

    return () => {
      active = false;
      window.removeEventListener('nips-admin-chat-seen', handleSeenSync);
      supabase.removeChannel(channel);
    };
  }, [loadThreads]);

  useEffect(() => {
    if (!open) return undefined;
    function handleOutside(e) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target) &&
        (!mobileSheetRef.current || !mobileSheetRef.current.contains(e.target))
      ) {
        onOpenChange?.(false);
      }
    }
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        onOpenChange?.(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onOpenChange]);

  const totalUnread = threads.reduce((sum, t) => sum + t.unread, 0);
  const badgeText = totalUnread > 99 ? '99+' : String(totalUnread);

  function handleSelectThread(thread) {
    const latestIso = thread.lastMsg?.created_at || new Date().toISOString();
    markAdminChatSeen(thread.id, latestIso);
    onOpenChange?.(false);
    onOpenThread?.(thread.id);
  }

  const sheetBody = (
    <>
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          <h3 className="m-0 text-sm font-bold uppercase tracking-wider text-white">
            Live Chat
          </h3>
          {totalUnread > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-black">
              {badgeText}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onOpenChange?.(false);
              onViewAllChats?.();
            }}
            className="min-h-[34px] inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#C5A059] hover:underline cursor-pointer"
          >
            <span>View All Chats</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onOpenChange?.(false)}
            aria-label="Close Live Chat"
            className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg bg-white/5 text-[#CBD5E1] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="overflow-y-auto flex-1 divide-y divide-white/10">
        {loading ? (
          <div className="p-6 text-center text-xs text-[#CBD5E1]">Loading conversations...</div>
        ) : threads.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <MessageSquare className="w-7 h-7 text-[#C5A059]/60 mx-auto" />
            <p className="text-sm font-semibold text-white m-0">No Live Chat threads yet</p>
            <p className="text-xs text-[#9CA3AF] m-0">
              Visitor and client messages will appear here in real time.
            </p>
          </div>
        ) : (
          threads.map((t) => {
            const isUnread = t.unread > 0;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => handleSelectThread(t)}
                className={`w-full text-left px-4 py-3 flex items-start justify-between gap-3 transition-colors cursor-pointer min-h-[56px] ${
                  isUnread ? 'bg-[#C5A059]/[0.07] hover:bg-[#C5A059]/[0.12]' : 'hover:bg-white/[0.04]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-sm truncate ${isUnread ? 'font-bold text-white' : 'font-semibold text-[#E5E7EB]'}`}>
                      {t.visitor_name || 'Visitor'}
                    </span>
                    <span className="text-[11px] text-[#9CA3AF] whitespace-nowrap shrink-0 flex items-center gap-1">
                      <Clock className="w-3 h-3 opacity-70" />
                      {formatRelativeTime(t.sortTime)}
                    </span>
                  </div>
                  <p className={`text-xs m-0 mt-1 line-clamp-2 leading-snug ${isUnread ? 'text-white font-medium' : 'text-[#9CA3AF]'}`}>
                    {cleanMessagePreview(t.lastMsg?.message)}
                  </p>
                </div>
                {isUnread && (
                  <span className="shrink-0 mt-0.5 min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[11px] font-bold flex items-center justify-center">
                    {t.unread > 99 ? '99+' : t.unread}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>

      <div className="p-3 border-t border-white/10 bg-[#0A0A0A]">
        <button
          type="button"
          onClick={() => {
            onOpenChange?.(false);
            onViewAllChats?.();
          }}
          className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#C5A059] hover:bg-[#d6b36e] text-[#0A0A0A] text-xs font-extrabold uppercase tracking-wider cursor-pointer flex items-center justify-center gap-2 transition-colors"
        >
          <MessageSquare className="w-4 h-4" />
          <span>View All Chats</span>
        </button>
      </div>
    </>
  );

  return (
    <div ref={containerRef} className="relative print:hidden">
      <button
        type="button"
        onClick={() => onOpenChange?.(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Live Chat messages${totalUnread > 0 ? ` (${totalUnread} unread)` : ''}`}
        className={`relative min-h-[44px] min-w-[44px] w-11 h-11 inline-flex items-center justify-center rounded-full border transition-colors cursor-pointer ${
          open
            ? 'bg-[#C5A059]/20 border-[#C5A059]/50 text-[#C5A059]'
            : 'bg-white/10 hover:bg-white/15 border-white/15 text-white hover:text-[#C5A059]'
        }`}
      >
        <MessageSquare className="w-5 h-5" />
        {totalUnread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[11px] font-bold flex items-center justify-center ring-2 ring-[#111111] shadow">
            {badgeText}
          </span>
        )}
      </button>

      {open && (
        <>
          {typeof document !== 'undefined' &&
            createPortal(
              <div
                className="md:hidden fixed inset-0 z-[70] bg-black/75 flex items-end print:hidden"
                onClick={() => onOpenChange?.(false)}
              >
                <div
                  ref={mobileSheetRef}
                  className="w-full bg-[#111111] border-t border-white/15 rounded-t-2xl max-h-[85dvh] flex flex-col overflow-hidden shadow-2xl"
                  style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {sheetBody}
                </div>
              </div>,
              document.body
            )}

          <div
            role="menu"
            aria-label="Live Chat Conversations"
            className="hidden md:flex flex-col absolute right-0 mt-2 w-96 max-h-[520px] bg-[#111111] border border-white/15 rounded-2xl shadow-2xl z-50 overflow-hidden print:hidden"
          >
            {sheetBody}
          </div>
        </>
      )}
    </div>
  );
}

export function AdminNotificationsMenu({
  open,
  onOpenChange,
  pushEnabled,
  onEnablePush,
  onNavigateAlert,
  onNewLeadCountChange,
}) {
  const containerRef = useRef(null);
  const mobileSheetRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [lastSeenIso, setLastSeenIso] = useState(() => localStorage.getItem(ADMIN_ALERTS_SEEN_KEY) || '');
  const [readIds, setReadIds] = useState(() => readAlertsReadIds());

  const loadAlerts = useCallback(async () => {
    try {
      const [feedRes, custRes] = await Promise.allSettled([
        supabase
          .from('admin_activity_feed')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(30),
        supabase
          .from('customers')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(50),
      ]);

      const feedRows = feedRes.status === 'fulfilled' && !feedRes.value.error ? feedRes.value.data : [];
      const recentCustomers = custRes.status === 'fulfilled' && !custRes.value.error ? custRes.value.data : [];
      if (feedRes.status === 'fulfilled' && feedRes.value.error) {
        console.error('AdminNotificationsMenu feed error:', feedRes.value.error);
      }
      if (custRes.status === 'fulfilled' && custRes.value.error) {
        console.error('AdminNotificationsMenu customers error:', custRes.value.error);
      }

      const newClients = (recentCustomers || [])
        .filter((c) => !c.admin_first_viewed_at)
        .slice(0, 20);

      const clientAlerts = newClients.map((c) => {
        const name = `${c.first_name || ''} ${c.last_name || ''}`.trim() || c.email || 'New Client';
        return {
          id: `new-client-${c.id}`,
          kind: 'new_client',
          title: `New Client Signup: ${name}`,
          subtitle: [c.account_number, c.email].filter(Boolean).join(' · ') || 'Unviewed NEW client record',
          created_at: c.created_at,
          customer_id: c.id,
          customer_query: c.email || name,
        };
      });

      const feedAlerts = (feedRows || []).map((row) => ({
        id: `feed-${row.id}`,
        raw_id: row.id,
        kind: row.event_type || 'activity',
        title: row.title || 'Admin Activity',
        subtitle: row.subtitle || '',
        amount_cents: row.amount_cents || 0,
        created_at: row.created_at,
        read_at: row.read_at || null,
        customer_id: row.customer_id || null,
        work_order_id: row.work_order_id || null,
        metadata: row.metadata || null,
      }));

      const combined = [...clientAlerts, ...feedAlerts].sort(
        (a, b) => new Date(b.created_at) - new Date(a.created_at)
      );
      setItems(combined);
    } catch (err) {
      console.error('AdminNotificationsMenu loadAlerts failed:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadAlerts();
    });

    const channel = supabase
      .channel('admin-topbar-notifications')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'admin_activity_feed' }, () => {
        if (active) loadAlerts();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customers' }, () => {
        if (active) loadAlerts();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'work_orders' }, () => {
        if (active) loadAlerts();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'name_your_price' }, () => {
        if (active) loadAlerts();
      })
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [loadAlerts]);

  useEffect(() => {
    if (!open) return undefined;
    function handleOutside(e) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target) &&
        (!mobileSheetRef.current || !mobileSheetRef.current.contains(e.target))
      ) {
        onOpenChange?.(false);
      }
    }
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        onOpenChange?.(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onOpenChange]);

  const isItemUnread = useCallback(
    (item) => {
      if (item.read_at) return false;
      if (readIds.has(item.id)) return false;
      if (lastSeenIso && item.created_at && item.created_at <= lastSeenIso) return false;
      return true;
    },
    [readIds, lastSeenIso]
  );

  const unreadCount = items.filter(isItemUnread).length;
  const badgeText = unreadCount > 99 ? '99+' : String(unreadCount);

  useEffect(() => {
    onNewLeadCountChange?.(unreadCount);
  }, [unreadCount, onNewLeadCountChange]);

  async function handleMarkAllRead() {
    const nowIso = new Date().toISOString();
    const nextRead = new Set(readIds);
    for (const item of items) nextRead.add(item.id);
    localStorage.setItem(ADMIN_ALERTS_SEEN_KEY, nowIso);
    writeAlertsReadIds(nextRead);
    setLastSeenIso(nowIso);
    setReadIds(nextRead);
    setItems((prev) => prev.map((it) => (it.read_at ? it : { ...it, read_at: nowIso })));

    const unreadFeedIds = items
      .filter((it) => it.raw_id && !it.read_at)
      .map((it) => it.raw_id);
    if (unreadFeedIds.length > 0) {
      const { error } = await supabase
        .from('admin_activity_feed')
        .update({ read_at: nowIso })
        .in('id', unreadFeedIds);
      if (error && !error.message?.includes('read_at')) {
        console.error('Failed to persist admin mark-all-read:', error);
        toast.error(error.message || 'Could not persist mark all read.');
      }
    }
  }

  async function handleTapItem(item) {
    const nowIso = new Date().toISOString();
    const nextRead = new Set(readIds);
    nextRead.add(item.id);
    writeAlertsReadIds(nextRead);
    setReadIds(nextRead);
    setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, read_at: nowIso } : it)));
    onOpenChange?.(false);
    onNavigateAlert?.(item);

    if (item.raw_id && !item.read_at) {
      const { error } = await supabase
        .from('admin_activity_feed')
        .update({ read_at: nowIso })
        .eq('id', item.raw_id);
      if (error && !error.message?.includes('read_at')) {
        console.error('Failed to mark admin alert read:', error);
      }
    } else if (item.kind === 'new_client' && item.customer_id) {
      await supabase
        .from('customers')
        .update({ admin_first_viewed_at: nowIso })
        .eq('id', item.customer_id)
        .is('admin_first_viewed_at', null);
    }
  }

  function renderAlertIcon(item) {
    if (item.kind === 'new_client') return <UserPlus className="w-4 h-4 text-emerald-400" />;
    if (REVENUE_EVENT_TYPES.has(item.kind)) return <DollarSign className="w-4 h-4 text-emerald-400" />;
    if (item.work_order_id || item.kind === 'work_order_updated') return <Wrench className="w-4 h-4 text-[#C5A059]" />;
    return <Inbox className="w-4 h-4 text-amber-400" />;
  }

  const sheetBody = (
    <>
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          <h3 className="m-0 text-sm font-bold uppercase tracking-wider text-white">
            Notifications
          </h3>
          {unreadCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-black">
              {badgeText}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="min-h-[34px] inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-sky-400 hover:underline cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark all read</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenChange?.(false)}
            aria-label="Close notifications"
            className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg bg-white/5 text-[#CBD5E1] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="overflow-y-auto flex-1 divide-y divide-white/10">
        {loading ? (
          <div className="p-6 text-center text-xs text-[#CBD5E1]">Loading notifications...</div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <Bell className="w-7 h-7 text-[#C5A059]/60 mx-auto" />
            <p className="text-sm font-semibold text-white m-0">All caught up</p>
            <p className="text-xs text-[#9CA3AF] m-0">
              New client signups, leads, work orders, and payments will appear here.
            </p>
          </div>
        ) : (
          items.map((item) => {
            const unread = isItemUnread(item);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTapItem(item)}
                className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer min-h-[56px] ${
                  unread ? 'bg-[#C5A059]/[0.07] hover:bg-[#C5A059]/[0.12]' : 'hover:bg-white/[0.04]'
                }`}
              >
                <span className="w-8 h-8 rounded-lg bg-[#0A0A0A] border border-white/10 flex items-center justify-center shrink-0 mt-0.5">
                  {renderAlertIcon(item)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <span className={`text-xs leading-snug ${unread ? 'font-bold text-white' : 'font-semibold text-[#E5E7EB]'}`}>
                      {item.title}
                    </span>
                    <span className="text-[11px] text-[#9CA3AF] whitespace-nowrap shrink-0">
                      {formatRelativeTime(item.created_at)}
                    </span>
                  </div>
                  {item.subtitle && (
                    <p className="text-xs text-[#9CA3AF] m-0 mt-1 line-clamp-2 leading-snug">
                      {item.subtitle}
                    </p>
                  )}
                  {item.amount_cents > 0 && (
                    <span className="inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400">
                      {REVENUE_EVENT_TYPES.has(item.kind) ? `+${formatMoney(item.amount_cents)}` : formatMoney(item.amount_cents)}
                    </span>
                  )}
                </div>
                {unread && (
                  <span className="shrink-0 mt-2 w-2.5 h-2.5 rounded-full bg-red-500" aria-hidden="true" />
                )}
              </button>
            );
          })
        )}
      </div>

      {!pushEnabled && (
        <div className="p-3 border-t border-white/10 bg-[#0A0A0A]">
          <button
            type="button"
            onClick={() => {
              onEnablePush?.();
              onOpenChange?.(false);
            }}
            className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold uppercase tracking-wider text-[#C5A059] cursor-pointer flex items-center justify-center gap-2"
          >
            <Bell size={14} />
            <span>Enable Browser Push Alerts</span>
          </button>
        </div>
      )}
    </>
  );

  return (
    <div ref={containerRef} className="relative print:hidden">
      <button
        type="button"
        onClick={() => onOpenChange?.(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Admin notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        className={`relative min-h-[44px] min-w-[44px] w-11 h-11 inline-flex items-center justify-center rounded-full border transition-colors cursor-pointer ${
          open
            ? 'bg-[#C5A059]/20 border-[#C5A059]/50 text-[#C5A059]'
            : 'bg-white/10 hover:bg-white/15 border-white/15 text-white hover:text-[#C5A059]'
        }`}
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[11px] font-bold flex items-center justify-center ring-2 ring-[#111111] shadow">
            {badgeText}
          </span>
        )}
      </button>

      {open && (
        <>
          {typeof document !== 'undefined' &&
            createPortal(
              <div
                className="md:hidden fixed inset-0 z-[70] bg-black/75 flex items-end print:hidden"
                onClick={() => onOpenChange?.(false)}
              >
                <div
                  ref={mobileSheetRef}
                  className="w-full bg-[#111111] border-t border-white/15 rounded-t-2xl max-h-[85dvh] flex flex-col overflow-hidden shadow-2xl"
                  style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {sheetBody}
                </div>
              </div>,
              document.body
            )}

          <div
            role="menu"
            aria-label="Admin Notifications"
            className="hidden md:flex flex-col absolute right-0 mt-2 w-96 max-h-[520px] bg-[#111111] border border-white/15 rounded-2xl shadow-2xl z-50 overflow-hidden print:hidden"
          >
            {sheetBody}
          </div>
        </>
      )}
    </div>
  );
}
