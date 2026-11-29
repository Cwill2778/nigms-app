import { useEffect } from 'react';

function useScrollReveal() {
  useEffect(() => {
    const elements = document.querySelectorAll('.reveal');
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('revealed');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.01 }
    );

    elements.forEach((el) => observer.observe(el));

    const fallbackTimer = setTimeout(() => {
      elements.forEach((el) => el.classList.add('revealed'));
    }, 500);

    return () => {
      clearTimeout(fallbackTimer);
      observer.disconnect();
    };
  }, []);
}

export default useScrollReveal;
