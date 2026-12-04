/**
 * Waits for `.nips-print-portal` DOM commit and all <img> elements inside it
 * to finish loading (with a 1500ms fallback timeout) before calling window.print(),
 * then invokes `onAfterPrint` when the print dialog closes.
 */
export async function triggerPortalPrint(onAfterPrint) {
  await new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))
  );

  const portal = document.querySelector('.nips-print-portal');
  if (portal) {
    const imgs = Array.from(portal.querySelectorAll('img'));
    if (imgs.length > 0) {
      await Promise.race([
        Promise.all(
          imgs.map((img) =>
            img.complete
              ? Promise.resolve()
              : new Promise((res) => {
                  img.addEventListener('load', res, { once: true });
                  img.addEventListener('error', res, { once: true });
                })
          )
        ),
        new Promise((res) => setTimeout(res, 1500)),
      ]);
    }
  }

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    window.removeEventListener('afterprint', cleanup);
    onAfterPrint?.();
  };

  window.addEventListener('afterprint', cleanup);
  window.print();
}
