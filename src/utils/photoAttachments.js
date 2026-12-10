export const MAX_ATTACHMENT_COUNT = 5;
export const MAX_ATTACHMENT_SIZE_BYTES = 25 * 1024 * 1024; // 25MB

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif|heic|heif)$/i;
const VIDEO_EXT_REGEX = /\.(mp4|mov|webm)$/i;

export function isAcceptedAttachment(file, { allowVideo = false } = {}) {
  if (!file) return false;
  const mime = (file.type || '').toLowerCase();
  const name = file.name || '';

  if (mime.startsWith('image/')) return true;
  if ((mime === '' || mime === 'application/octet-stream') && IMAGE_EXT_REGEX.test(name)) {
    return true;
  }

  if (allowVideo) {
    if (mime.startsWith('video/')) return true;
    if ((mime === '' || mime === 'application/octet-stream') && VIDEO_EXT_REGEX.test(name)) {
      return true;
    }
  }

  return false;
}

export function resolveUploadContentType(file) {
  if (file?.type && file.type.trim() !== '') {
    return file.type;
  }
  const name = (file?.name || '').toLowerCase();
  if (name.endsWith('.heic')) return 'image/heic';
  if (name.endsWith('.heif')) return 'image/heif';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.gif')) return 'image/gif';
  if (name.endsWith('.mp4')) return 'video/mp4';
  if (name.endsWith('.mov')) return 'video/quicktime';
  if (name.endsWith('.webm')) return 'video/webm';
  return 'application/octet-stream';
}

export function formatFileSize(bytes = 0) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function processPickedAttachments(
  pickedFiles,
  existingFiles = [],
  { maxCount = MAX_ATTACHMENT_COUNT, maxSizeBytes = MAX_ATTACHMENT_SIZE_BYTES, allowVideo = false } = {}
) {
  const picked = Array.from(pickedFiles || []);
  if (picked.length === 0) {
    return { nextFiles: existingFiles, errorMessage: '' };
  }

  const reasons = [];
  const accepted = [];

  for (const file of picked) {
    if (!isAcceptedAttachment(file, { allowVideo })) {
      reasons.push(`"${file.name || 'File'}" is not a supported ${allowVideo ? 'image or video' : 'image'} format.`);
      continue;
    }
    if (file.size > maxSizeBytes) {
      reasons.push(`"${file.name || 'File'}" exceeds the 25 MB limit.`);
      continue;
    }
    accepted.push(file);
  }

  const remainingSlots = Math.max(0, maxCount - existingFiles.length);
  let finalToAdd = accepted;
  if (accepted.length > remainingSlots) {
    finalToAdd = accepted.slice(0, remainingSlots);
    reasons.push(`Maximum ${maxCount} photos allowed${remainingSlots === 0 ? ' (limit reached).' : '; extra files were skipped.'}`);
  }

  return {
    nextFiles: [...existingFiles, ...finalToAdd],
    errorMessage: reasons.join(' '),
  };
}
