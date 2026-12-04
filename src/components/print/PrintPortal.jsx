import { createPortal } from 'react-dom';

/**
 * Renders printable content directly into document.body inside `.nips-print-portal`
 * so `@media print` can hide `#root` completely without hiding the active document.
 */
export function PrintPortal({ children }) {
  if (typeof document === 'undefined' || !children) return null;
  return createPortal(
    <div className="nips-print-portal">{children}</div>,
    document.body
  );
}
