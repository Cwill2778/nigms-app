export const ADMIN_CHAT_SEEN_PREFIX = 'nips_admin_chat_seen_';

export function markAdminChatSeen(convoId, latestIso) {
  if (!convoId) return;
  const ts = latestIso || new Date().toISOString();
  const prev = localStorage.getItem(`${ADMIN_CHAT_SEEN_PREFIX}${convoId}`);
  if (!prev || ts > prev) {
    localStorage.setItem(`${ADMIN_CHAT_SEEN_PREFIX}${convoId}`, ts);
  }
  window.dispatchEvent(new CustomEvent('nips-admin-chat-seen', { detail: { convoId, ts } }));
}
