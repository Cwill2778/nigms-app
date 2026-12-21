import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

function ScrollToTop() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const targetId = hash.slice(1);
      let attempts = 0;
      let timerId = null;
      let rafId = null;

      const scrollToTarget = () => {
        const target = document.getElementById(targetId);
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
        attempts += 1;
        if (attempts < 15) {
          timerId = window.setTimeout(() => {
            rafId = window.requestAnimationFrame(scrollToTarget);
          }, 50);
        }
      };

      rafId = window.requestAnimationFrame(scrollToTarget);
      return () => {
        if (timerId !== null) window.clearTimeout(timerId);
        if (rafId !== null) window.cancelAnimationFrame(rafId);
      };
    }

    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    return undefined;
  }, [pathname, hash]);

  return null;
}

export default ScrollToTop;
