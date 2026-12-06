import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabase';

const CHAT_ID_KEY = 'nips_chat_id';
const CHAT_SECRET_KEY = 'nips_chat_secret';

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

function ChatBubble({ onOpenChange }) {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [sessionState, setSessionState] = useState(() => readStoredSession());
  const conversationId = sessionState.id;
  const visitorSecret = sessionState.secret;
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [name, setName] = useState('');
  const [visitorEmail, setVisitorEmail] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [started, setStarted] = useState(() => Boolean(sessionState.id && sessionState.secret));
  const [unread, setUnread] = useState(false);
  const messagesEndRef = useRef(null);

  const resetSession = useCallback(() => {
    localStorage.removeItem(CHAT_ID_KEY);
    localStorage.removeItem(CHAT_SECRET_KEY);
    setSessionState({ id: null, secret: null });
    setMessages([]);
    setStarted(false);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      const u = session?.user;
      if (u) {
        const fullName = u.user_metadata?.full_name || [u.user_metadata?.first_name, u.user_metadata?.last_name].filter(Boolean).join(' ');
        setName(fullName || u.email || '');
        setVisitorEmail(u.email || '');
        const { data: prof } = await supabase
          .from('customer_profiles')
          .select('account_number')
          .eq('id', u.id)
          .maybeSingle();
        if (prof?.account_number) setAccountNumber(prof.account_number);
      }
    });
  }, []);

  const fetchMessages = useCallback(async (targetId = conversationId, targetSecret = visitorSecret) => {
    if (!targetId || !targetSecret) return;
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
    setMessages(data || []);
  }, [conversationId, visitorSecret, resetSession]);

  // Short-poll every 4.5s only while the chat window is open; pause when closed/minimized
  useEffect(() => {
    if (!open || !conversationId || !visitorSecret) return undefined;

    let active = true;
    async function pollMessages() {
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
      setMessages(data || []);
    }

    pollMessages();
    const intervalId = setInterval(pollMessages, 4500);

    return () => {
      active = false;
      clearInterval(intervalId);
    };
  }, [open, conversationId, visitorSecret, resetSession]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function startChat(e) {
    e.preventDefault();
    const { data, error } = await supabase.rpc('start_visitor_chat', {
      p_visitor_name: name || 'Visitor',
      p_visitor_email: visitorEmail || null,
    });

    if (!error && data?.id && data?.visitor_secret) {
      localStorage.setItem(CHAT_ID_KEY, data.id);
      localStorage.setItem(CHAT_SECRET_KEY, data.visitor_secret);
      setSessionState({ id: data.id, secret: data.visitor_secret });
      setStarted(true);
      await fetchMessages(data.id, data.visitor_secret);
    }
  }

  async function sendMessage(e) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    if (!conversationId || !visitorSecret) {
      resetSession();
      return;
    }

    const { data, error } = await supabase.rpc('send_visitor_chat_message', {
      p_conversation_id: conversationId,
      p_secret: visitorSecret,
      p_message: trimmed,
    });

    if (error) {
      if (error.message?.includes('Invalid or expired chat session')) {
        resetSession();
      }
      return;
    }

    if (data) {
      setMessages((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data]));
    }
    setInput('');
  }

  if (pathname === '/maintenance-plans' || pathname === '/checkout') return null;

  return (
    <div className="fixed z-40 bottom-20 right-4 md:bottom-6 md:right-6 font-body flex flex-col items-end">
      {open && (
        <div className="mb-6 w-[340px] max-w-[calc(100vw-32px)] bg-[#111111] border border-white/10 rounded-xl shadow-[0_12px_40px_rgba(0,0,0,0.8)] overflow-hidden flex flex-col animate-[pageFadeIn_0.2s_ease-out]">
          
          <div className="bg-[#111111] border-b border-white/10 px-5 py-4 flex justify-between items-center">
            <div>
              <p className="font-heading font-bold uppercase tracking-wider text-sm text-white">Nailed It Support</p>
              <div className="flex items-center gap-2 mt-1">
                <span className="w-2 h-2 rounded-full bg-green-500"></span>
                <span className="text-xs text-[#a0a0a0]">Online</span>{accountNumber && <span className="text-[10px] font-mono text-brand-gold bg-brand-gold/10 border border-brand-gold/30 px-1.5 py-0.5 rounded">{accountNumber}</span>}
              </div>
            </div>
            <button 
              className="text-[#a0a0a0] hover:text-brand-gold text-2xl leading-none transition-colors" 
              onClick={() => { setOpen(false); onOpenChange?.(false); }}
            >
              &times;
            </button>
          </div>

          {!started ? (
            <form className="p-6 flex flex-col gap-4 bg-[#111111]" onSubmit={startChat}>
              <p className="text-sm text-center text-white mb-2">Have a question? Chat with us live.</p>
              {visitorEmail ? (
                <p className="text-xs text-center text-[#CBD5E1]">Signed in as <strong className="text-white">{visitorEmail}</strong></p>
              ) : (
                <input
                  className="w-full bg-[#0A0A0A] border border-white/10 text-white px-4 py-3 rounded focus:outline-none focus:border-brand-gold text-sm"
                  placeholder="Your name (optional)"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              )}
              <button type="submit" className="w-full bg-brand-gold text-[#0A0A0A] hover:opacity-90 text-wood-900 font-heading font-bold uppercase tracking-wider py-3 rounded transition-colors mt-2">
                Start Chat
              </button>
            </form>
          ) : (
            <>
              <div className="p-5 overflow-y-auto flex flex-col gap-4 bg-[#111111] min-h-[250px] max-h-[350px]">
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
                    <div key={msg.id} className={`max-w-[85%] p-3 rounded-lg text-sm leading-relaxed ${isVisitor ? 'self-end bg-brand-gold text-[#0A0A0A] text-wood-900 rounded-br-sm' : 'self-start bg-[#0A0A0A] border border-white/10 text-white rounded-bl-sm'}`}>
                      {agentName && <span className="block text-xs font-bold text-brand-gold mb-1 uppercase tracking-wide">{agentName}</span>}
                      {displayMsg}
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>
              <form className="p-4 border-t border-white/10 bg-[#111111] flex gap-2" onSubmit={sendMessage}>
                <input
                  className="flex-1 bg-[#0A0A0A] border border-white/10 text-white px-3 py-2 rounded focus:outline-none focus:border-brand-gold text-sm"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Type a message..."
                  autoFocus
                />
                <button type="submit" className="bg-brand-gold text-[#0A0A0A] hover:opacity-90 text-wood-900 font-bold px-4 py-2 rounded transition-colors text-sm">
                  Send
                </button>
              </form>
            </>
          )}
        </div>
      )}

      <button
        className="relative w-12 h-12 md:w-14 md:h-14 rounded-full bg-brand-gold text-[#0A0A0A] hover:opacity-90 flex items-center justify-center text-wood-900 border-4 border-wood-900 shadow-[0_0_0_2px_rgba(255,95,31,0.3),_0_8px_24px_rgba(0,0,0,0.6)] hover:shadow-[0_0_0_4px_rgba(255,95,31,0.4),_0_12px_28px_rgba(0,0,0,0.8)] transition-all hover:scale-105"
        onClick={() => {
          const next = !open;
          setOpen(next);
          onOpenChange?.(next);
          setUnread(false);
        }}
        aria-label="Open live chat"
        data-track="Live Chat: Toggle"
      >
        {unread && (
          <span className="absolute top-0 right-0 w-4 h-4 bg-red-500 border-2 border-wood-900 rounded-full animate-pulse"></span>
        )}
        <svg viewBox="0 0 24 24" className="w-8 h-8 fill-current" xmlns="http://www.w3.org/2000/svg">
          <path d="M20 2H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h14l4 4V4c0-1.1-.9-2-2-2zm0 15.17L18.83 16H4V4h16v13.17zM7 9h2v2H7V9zm4 0h2v2h-2V9zm4 0h2v2h-2V9z"/>
        </svg>
      </button>
    </div>
  );
}

export default ChatBubble;
