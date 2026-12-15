const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif|heic|heif)$/i;
const MAX_DIMENSION = 1920;

function isImageFile(file) {
  if (!file) return false;
  const mime = (file.type || '').toLowerCase();
  const name = file.name || '';
  if (mime.startsWith('image/')) return true;
  if ((mime === '' || mime === 'application/octet-stream') && IMAGE_EXT_REGEX.test(name)) {
    return true;
  }
  return false;
}

function formatEasternTimestamp24(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: '2-digit',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = map.hour === '24' ? '00' : map.hour || '00';
  return `${map.month || '01'}/${map.day || '01'}/${map.year || '26'} @ ${hour}:${map.minute || '00'}`;
}

async function decodeImageSource(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close?.(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Browser could not decode image'));
    };
    img.src = objectUrl;
  });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function buildWatermarkLines(options = {}) {
  const { mode = 'public_clean', accountNumber, email, phone, employeeId } = options;

  if (mode === 'client_private') {
    const acct = typeof accountNumber === 'string' ? accountNumber.trim() : '';
    const em = typeof email === 'string' ? email.trim() : '';
    const ph = typeof phone === 'string' ? phone.trim() : '';
    const label = acct ? `ACCT: ${acct}` : em || ph || 'CLIENT UPLOAD';
    return [{ text: label, color: '#FFFFFF' }];
  }

  if (mode === 'admin_proof_of_work') {
    const emp = typeof employeeId === 'string' && employeeId.trim() ? employeeId.trim() : 'STAFF';
    return [
      { text: formatEasternTimestamp24(new Date()), color: '#FFFFFF' },
      { text: `EMP ID: ${emp}`, color: '#D4AF37' },
    ];
  }

  return [];
}

function drawWatermarkBadge(ctx, width, height, lines) {
  if (!lines || lines.length === 0) return;

  const margin = Math.max(10, Math.round(width * 0.015));
  const maxBadgeWidth = Math.max(120, width - margin * 2);
  let fontSize = Math.max(13, Math.round(width * 0.018));
  let padX = Math.round(fontSize * 0.75);
  let padY = Math.round(fontSize * 0.5);

  const measureLongest = (size) => {
    ctx.font = `600 ${size}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
    return Math.max(...lines.map((l) => ctx.measureText(l.text).width));
  };

  let textWidth = measureLongest(fontSize);
  while (textWidth + padX * 2 > maxBadgeWidth && fontSize > 10) {
    fontSize -= 1;
    padX = Math.round(fontSize * 0.75);
    padY = Math.round(fontSize * 0.5);
    textWidth = measureLongest(fontSize);
  }

  const lineHeight = Math.round(fontSize * 1.32);
  const badgeW = Math.min(maxBadgeWidth, Math.ceil(textWidth + padX * 2));
  const badgeH = Math.ceil(lines.length * lineHeight + padY * 2 - (lineHeight - fontSize) * 0.35);

  const boxX = width - margin - badgeW;
  const boxY = height - margin - badgeH;
  const radius = Math.max(6, Math.round(fontSize * 0.45));

  ctx.save();
  drawRoundedRect(ctx, boxX, boxY, badgeW, badgeH, radius);
  ctx.fillStyle = 'rgba(10, 10, 10, 0.76)';
  ctx.fill();
  ctx.lineWidth = Math.max(1, Math.round(fontSize * 0.09));
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.45)';
  ctx.stroke();

  ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  lines.forEach((line, idx) => {
    ctx.fillStyle = line.color || '#FFFFFF';
    ctx.fillText(line.text, boxX + padX, boxY + padY + idx * lineHeight, badgeW - padX * 2);
  });
  ctx.restore();
}

function toJpegFileName(originalName = 'photo.jpg') {
  const base = originalName.replace(/\.[^.]+$/, '') || 'photo';
  return `${base}.jpg`;
}

/**
 * Strips all EXIF, GPS, device, XMP, and IPTC metadata by decoding and
 * re-encoding through an offscreen canvas (capped at 1920px longest edge),
 * and optionally burns a proportional bottom-right watermark badge.
 */
export async function sanitizeAndWatermarkImage(file, options = {}) {
  if (!isImageFile(file)) {
    return file;
  }

  let decoded = null;
  try {
    decoded = await decodeImageSource(file);
    const { source, width: srcW, height: srcH } = decoded;
    if (!srcW || !srcH) return file;

    const scale = Math.min(1, MAX_DIMENSION / Math.max(srcW, srcH));
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.drawImage(source, 0, 0, width, height);

    const lines = buildWatermarkLines(options);
    if (lines.length > 0) {
      drawWatermarkBadge(ctx, width, height, lines);
    }

    const blob = await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.88)
    );
    if (!blob) return file;

    return new File([blob], toJpegFileName(file.name), {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });
  } catch {
    // Fallback if a browser cannot decode a format like HEIC natively
    return file;
  } finally {
    decoded?.cleanup?.();
  }
}
