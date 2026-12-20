import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { MessageSquare, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';

const CHAT_ID_KEY = 'nips_chat_id';
const CHAT_SECRET_KEY = 'nips_chat_secret';
const CHAT_LAST_SEEN_PREFIX = 'nips_chat_last_seen_';

function readStoredSession() {
  const id = localStorage.getItem(CHAT_ID_KEY);
  const secret = localStorage.getItem(CHAT_SECRET_KEY);
  if (id && !secret) {
    // Gracefully clear legacy conversation IDs that lack a visitor_secret
    localStorage.removeItem(CHAT_ID_KEY);
    return { id: null, secret: null };
  }
  return { id, secret };
}

function countUnreadAdminMessages(rows, convId) {
  if (!Array.isArray(rows) || rows.length === 0 || !convId) return 0;
  const lastSeenId = localStorage.getItem(`${CHAT_LAST_SEEN_PREFIX}${convId}`);
  let slice = rows;
  if (lastSeenId) {
    const idx = rows.findIndex((m) => m.id === lastSeenId);
    if (idx >= 0) {
      slice = rows.slice(idx + 1);
    }
  }
  return slice.filter((m) => m.sender === 'admin').length;
}

function markMessagesSeen(rows, convId) {
  if (!Array.isArray(rows) || rows.length === 0 || !convId) return;
  const latestId = rows[rows.length - 1]?.id;
  if (latestId) {
    localStorage.setItem(`${CHAT_LAST_SEEN_PREFIX}${convId}`, latestId);
  }
}

function ChatBubble({
  variant = 'floating',
  open: controlledOpen,
  onOpenChange,
  accountNumber: propAccountNumber = '',
}) {
  const { pathname } = useLocation();
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpenState = useCallback(
    (next) => {
      const resolved = typeof next === 'function' ? next(open) : next;
      if (controlledOpen === undefined) setInternalOpen(resolved);
      onOpenChange?.(resolved);
    },
    [controlledOpen, onOpenChange, open]
  );

  const [sessionState, setSessionState] = useState(() => readStoredSession());
  const conversationId = sessionState.id;
  const visitorSecret = sessionState.secret;
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [name, setName] = useState('');
  const [visitorEmail, setVisitorEmail] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [fetchedAccountNumber, setFetchedAccountNumber] = useState('');
  const accountNumber = propAccountNumber || fetchedAccountNumber;
  const [started, setStarted] = useState(() => Boolean(sessionState.id && sessionState.secret));
  const [starting, setStarting] = useState(false);
  const [sendingMsg, setSendingMsg] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const messagesEndRef = useRef(null);
  const containerRef = useRef(null);
  const mobileSheetRef = useRef(null);

  const resetSession = useCallback(() => {
    const oldId = localStorage.getItem(CHAT_ID_KEY);
    if (oldId) localStorage.removeItem(`${CHAT_LAST_SEEN_PREFIX}${oldId}`);
    localStorage.removeItem(CHAT_ID_KEY);
    localStorage.removeItem(CHAT_SECRET_KEY);
    setSessionState({ id: null, secret: null });
    setMessages([]);
    setUnreadCount(0);
    setStarted(false);
  }, []);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      const u = session?.user;
      if (u && active) {
        const fullName =
          u.user_metadata?.full_name ||
          [u.user_metadata?.first_name, u.user_metadata?.last_name].filter(Boolean).join(' ');
        setName(fullName || u.email || '');
        setVisitorEmail(u.email || '');
        setAuthEmail(u.email || '');
        const { data: prof } = await supabase
          .from('customer_profiles')
          .select('account_number')
          .eq('id', u.id)
          .maybeSingle();
        if (prof?.account_number && active) setFetchedAccountNumber(prof.account_number);

        if (u.email) {
          const { data: existingConv } = await supabase
            .from('chat_conversations')
            .select('id, visitor_secret, status')
            .ilike('visitor_email', u.email)
            .eq('status', 'active')
            .order('updated_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (existingConv?.id && active) {
            localStorage.setItem(CHAT_ID_KEY, existingConv.id);
            if (existingConv.visitor_secret) {
              localStorage.setItem(CHAT_SECRET_KEY, existingConv.visitor_secret);
            }
            setSessionState({ id: existingConv.id, secret: existingConv.visitor_secret || null });
            setStarted(true);
          }
        }
      }
    });
    return () => { active = false; };
  }, []);

  const fetchMessages = useCallback(
    async (targetId = conversationId, targetSecret = visitorSecret, isOpen = open) => {
      if (!targetId) return;
      let rows;
      if (authEmail) {
        const { data, error } = await supabase
          .from('chat_messages')
          .select('*')
          .eq('conversation_id', targetId)
          .order('created_at', { ascending: true });
        if (error) return;
        rows = data || [];
      } else {
        if (!targetSecret) return;
        const { data, error } = await supabase.rpc('get_visitor_chat_messages', {
          p_conversation_id: targetId,
          p_secret: targetSecret,
        });
        if (error) {
          if (error.message?.includes('Invalid or expired chat session')) {
            resetSession();
          }
          return;
        }
        rows = data || [];
      }
      setMessages(rows);
      if (isOpen) {
        markMessagesSeen(rows, targetId);
        setUnreadCount(0);
      } else {
        setUnreadCount(countUnreadAdminMessages(rows, targetId));
      }
    },
    [conversationId, visitorSecret, open, authEmail, resetSession]
  );

  // Poll every 4.5s while open; in topbar mode, lightly check every 20s when closed for unread badge
  useEffect(() => {
    if (!conversationId) return undefined;
    if (!authEmail && !visitorSecret) return undefined;
    if (!open && variant !== 'topbar') return undefined;

    let active = true;
    async function pollMessages() {
      let rows;
      if (authEmail) {
        const { data, error } = await supabase
          .from('chat_messages')
          .select('*')
          .eq('conversation_id', conversationId)
          .order('created_at', { ascending: true });
        if (!active || error) return;
        rows = data || [];
      } else {
        const { data, error } = await supabase.rpc('get_visitor_chat_messages', {
          p_conversation_id: conversationId,
          p_secret: visitorSecret,
        });
        if (!active) return;
        if (error) {
          if (error.message?.includes('Invalid or expired chat session')) {
            resetSession();
          }
          return;
        }
        rows = data || [];
      }
      setMessages(rows);
      if (open) {
        markMessagesSeen(rows, conversationId);
        setUnreadCount(0);
      } else {
        setUnreadCount(countUnreadAdminMessages(rows, conversationId));
      }
    }

    pollMessages();
    const intervalId = setInterval(pollMessages, open ? 4500 : 20000);

    return () => {
      active = false;
      clearInterval(intervalId);
    };
  }, [open, variant, conversationId, visitorSecret, authEmail, resetSession]);

  useEffect(() => {
    if (!open || variant !== 'topbar') return undefined;
    function handleOutside(e) {
      const inContainer = containerRef.current && containerRef.current.contains(e.target);
      const inMobileSheet = mobileSheetRef.current && mobileSheetRef.current.contains(e.target);
      if (!inContainer && !inMobileSheet) {
        setOpenState(false);
      }
    }
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setOpenState(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, variant, setOpenState]);

  useEffect(() => {
    if (open) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open]);

  async function startChat(e) {
    e.preventDefault();
    if (starting) return;
    setStarting(true);
    try {
      if (authEmail) {
        const { data: existingConv, error: lookupErr } = await supabase
          .from('chat_conversations')
          .select('id, visitor_secret')
          .ilike('visitor_email', authEmail)
          .eq('status', 'active')
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (lookupErr) throw lookupErr;

        let conv = existingConv;
        if (!conv?.id) {
          const { data: newConv, error: insertErr } = await supabase
            .from('chat_conversations')
            .insert({
              visitor_name: name || authEmail,
              visitor_email: authEmail,
              status: 'active',
              updated_at: new Date().toISOString(),
            })
            .select('id, visitor_secret')
            .single();
          if (insertErr) throw insertErr;
          conv = newConv;
        }

        localStorage.setItem(CHAT_ID_KEY, conv.id);
        if (conv.visitor_secret) {
          localStorage.setItem(CHAT_SECRET_KEY, conv.visitor_secret);
        }
        setSessionState({ id: conv.id, secret: conv.visitor_secret || null });
        setStarted(true);
        await fetchMessages(conv.id, conv.visitor_secret || null, true);
        return;
      }

      const { data, error } = await supabase.rpc('start_visitor_chat', {
        p_visitor_name: name || 'Visitor',
        p_visitor_email: visitorEmail || null,
      });

      if (error) throw error;
      if (!data?.id || !data?.visitor_secret) {
        throw new Error('Could not start chat session.');
      }

      localStorage.setItem(CHAT_ID_KEY, data.id);
      localStorage.setItem(CHAT_SECRET_KEY, data.visitor_secret);
      setSessionState({ id: data.id, secret: data.visitor_secret });
      setStarted(true);
      await fetchMessages(data.id, data.visitor_secret, true);
    } catch (err) {
      toast.error(err?.message || 'Unable to start chat right now.');
    } finally {
      setStarting(false);
    }
  }

  async function sendMessage(e) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sendingMsg) return;
    if (!conversationId || (!authEmail && !visitorSecret)) {
      resetSession();
      return;
    }

    setSendingMsg(true);
    try {
      let inserted = null;
      if (authEmail) {
        const { data, error } = await supabase
          .from('chat_messages')
          .insert({
            conversation_id: conversationId,
            sender: 'visitor',
            message: trimmed,
          })
          .select('*')
          .single();
        if (error) throw error;
        inserted = data;
        await supabase
          .from('chat_conversations')
          .update({ updated_at: new Date().toISOString(), status: 'active' })
          .eq('id', conversationId);
      } else {
        const { data, error } = await supabase.rpc('send_visitor_chat_message', {
          p_conversation_id: conversationId,
          p_secret: visitorSecret,
          p_message: trimmed,
        });
        if (error) {
          if (error.message?.includes('Invalid or expired chat session')) {
            resetSession();
          }
          throw error;
        }
        inserted = data;
      }

      if (inserted) {
        setMessages((prev) => {
          const next = prev.some((m) => m.id === inserted.id) ? prev : [...prev, inserted];
          markMessagesSeen(next, conversationId);
          return next;
        });
      }
      setInput('');
    } catch (err) {
      toast.error(err?.message || 'Unable to send message.');
    } finally {
      setSendingMsg(false);
    }
  }

  if (
    variant === 'floating' &&
    (pathname.startsWith('/dashboard') || pathname === '/maintenance-plans' || pathname === '/checkout')
  ) {
    return null;
  }

  const displayedUnreadCount = open ? 0 : unreadCount;
  const badgeText = displayedUnreadCount > 99 ? '99+' : String(displayedUnreadCount);

  const chatWindowBody = (
    <>
      <div className="bg-[#111111] border-b border-white/10 px-4 py-3.5 flex justify-between items-center shrink-0">
        <div>
          <p className="font-heading font-bold uppercase tracking-wider text-sm text-white m-0">
            Nailed It Support
          </p>
          <div className="flex items-center gap-2 mt-1">
            <span className="w-2 h-2 rounded-full bg-green-500"></span>
            <span className="text-xs text-[#a0a0a0]">Online</span>
            {accountNumber && (
              <span className="text-[10px] font-mono text-brand-gold bg-brand-gold/10 border border-brand-gold/30 px-1.5 py-0.5 rounded">
                {accountNumber}
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          aria-label="Close live chat"
          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg bg-white/5 text-[#CBD5E1] hover:text-brand-gold transition-colors cursor-pointer"
          onClick={() => setOpenState(false)}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {!started ? (
        <form className="p-5 flex flex-col gap-4 bg-[#111111]" onSubmit={startChat}>
          <p className="text-sm text-center text-white mb-1 m-0">Have a question? Chat with us live.</p>
          {visitorEmail ? (
            <p className="text-xs text-center text-[#CBD5E1] m-0">
              Signed in as <strong className="text-white">{visitorEmail}</strong>
            </p>
          ) : (
            <input
              className="w-full bg-[#0A0A0A] border border-white/10 text-white px-4 py-3 rounded focus:outline-none focus:border-brand-gold text-base sm:text-sm"
              placeholder="Your name (optional)"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          )}
          <button
            type="submit"
            disabled={starting}
            className="min-h-[44px] w-full bg-brand-gold text-[#0A0A0A] hover:opacity-90 font-heading font-bold uppercase tracking-wider py-3 rounded-lg transition-colors mt-1 cursor-pointer disabled:opacity-60"
          >
            {starting ? 'Connecting...' : 'Start Chat'}
          </button>
        </form>
      ) : (
        <>
          <div className="p-4 overflow-y-auto flex-1 flex flex-col gap-3 bg-[#111111] min-h-[240px] max-h-[360px]">
            {messages.map((msg) => {
              let displayMsg = msg.message;
              let agentName = null;
              if (msg.sender === 'admin') {
                const match = displayMsg.match(/^\[Agent (.*?)\]:\s*(.*)$/);
                if (match) {
                  agentName = match[1];
                  displayMsg = match[2];
                }
              }
              const isVisitor = msg.sender === 'visitor';

              return (
                <div
                  key={msg.id}
                  className={`max-w-[85%] p-3 rounded-lg text-sm leading-relaxed ${
                    isVisitor
                      ? 'self-end bg-brand-gold text-[#0A0A0A] rounded-br-sm'
                      : 'self-start bg-[#0A0A0A] border border-white/10 text-white rounded-bl-sm'
                  }`}
                >
                  {agentName && (
                    <span className="block text-xs font-bold text-brand-gold mb-1 uppercase tracking-wide">
                      {agentName}
                    </span>
                  )}
                  {displayMsg}
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </div>
          <form className="p-3 sm:p-4 border-t border-white/10 bg-[#111111] flex gap-2 shrink-0" onSubmit={sendMessage}>
            <input
              className="flex-1 min-h-[44px] bg-[#0A0A0A] border border-white/15 text-white px-3 py-2 rounded-lg focus:outline-none focus:border-brand-gold text-base sm:text-sm"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Type a message..."
              autoFocus
            />
            <button
              type="submit"
              disabled={sendingMsg || !input.trim()}
              className="min-h-[44px] bg-brand-gold text-[#0A0A0A] hover:opacity-90 font-bold px-4 py-2 rounded-lg transition-colors text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {sendingMsg ? '...' : 'Send'}
            </button>
          </form>
        </>
      )}
    </>
  );

  if (variant === 'topbar') {
    return (
      <div ref={containerRef} className="relative print:hidden">
        <button
          type="button"
          onClick={() => {
            const next = !open;
            setOpenState(next);
            if (next) {
              markMessagesSeen(messages, conversationId);
              setUnreadCount(0);
            }
          }}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={`Messages${displayedUnreadCount > 0 ? ` (${displayedUnreadCount} unread)` : ''}`}
          className={`relative min-h-[44px] min-w-[44px] w-11 h-11 inline-flex items-center justify-center rounded-full border transition-colors cursor-pointer ${
            open
              ? 'bg-brand-gold/20 border-brand-gold/50 text-brand-gold'
              : 'bg-white/10 hover:bg-white/15 border-white/15 text-white hover:text-brand-gold'
          }`}
        >
          <MessageSquare className="w-5 h-5" />
          {displayedUnreadCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[11px] font-bold font-number flex items-center justify-center ring-2 ring-[#111111] shadow">
              {badgeText}
            </span>
          )}
        </button>

        {open && (
          <>
            {/* Mobile Slide-Up Sheet (< md) */}
            {typeof document !== 'undefined' &&
              createPortal(
                <div
                  className="md:hidden fixed inset-0 z-[70] bg-black/75 flex items-end print:hidden"
                  onClick={() => setOpenState(false)}
                >
                  <div
                    ref={mobileSheetRef}
                    role="dialog"
                    aria-label="Nailed It Support Chat"
                    className="w-full bg-[#111111] border-t border-white/15 rounded-t-2xl max-h-[85dvh] flex flex-col overflow-hidden shadow-2xl"
                    style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {chatWindowBody}
                  </div>
                </div>,
                document.body
              )}

            {/* Desktop Messenger-Style Popover (>= md) */}
            <div
              role="dialog"
              aria-label="Nailed It Support Chat"
              className="hidden md:flex flex-col absolute right-0 mt-2 w-[360px] max-h-[520px] bg-[#111111] border border-white/15 rounded-2xl shadow-2xl z-50 overflow-hidden print:hidden"
            >
              {chatWindowBody}
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="fixed z-40 bottom-20 right-4 md:bottom-6 md:right-6 font-body flex flex-col items-end print:hidden">
      {open && (
        <div className="mb-6 w-[340px] max-w-[calc(100vw-32px)] bg-[#111111] border border-white/10 rounded-xl shadow-[0_12px_40px_rgba(0,0,0,0.8)] overflow-hidden flex flex-col animate-[pageFadeIn_0.2s_ease-out]">
          {chatWindowBody}
        </div>
      )}

      <button
        type="button"
        className="relative w-12 h-12 md:w-14 md:h-14 rounded-full bg-brand-gold text-[#0A0A0A] hover:opacity-90 flex items-center justify-center border-4 border-[#0A0A0A] shadow-[0_0_0_2px_rgba(255,95,31,0.3),_0_8px_24px_rgba(0,0,0,0.6)] hover:shadow-[0_0_0_4px_rgba(255,95,31,0.4),_0_12px_28px_rgba(0,0,0,0.8)] transition-all hover:scale-105 cursor-pointer"
        onClick={() => {
          const next = !open;
          setOpenState(next);
          if (next) {
            markMessagesSeen(messages, conversationId);
            setUnreadCount(0);
          }
        }}
        aria-label="Open live chat"
        data-track="Live Chat: Toggle"
      >
        {displayedUnreadCount > 0 && (
          <span className="absolute top-0 right-0 w-4 h-4 bg-red-500 border-2 border-[#0A0A0A] rounded-full animate-pulse"></span>
        )}
        <svg viewBox="0 0 24 24" className="w-8 h-8 fill-current" xmlns="http://www.w3.org/2000/svg">
          <path d="M20 2H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h14l4 4V4c0-1.1-.9-2-2-2zm0 15.17L18.83 16H4V4h16v13.17zM7 9h2v2H7V9zm4 0h2v2h-2V9zm4 0h2v2h-2V9z"/>
        </svg>
      </button>
    </div>
  );
}

export default ChatBubble;
