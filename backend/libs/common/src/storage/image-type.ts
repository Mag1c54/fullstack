export type AllowedImageMime =
  'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';

export interface DetectedImageType {
  mime: AllowedImageMime;
  extension: '.jpg' | '.png' | '.webp' | '.gif';
}

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

const MIME_TO_EXTENSION: Record<
  AllowedImageMime,
  DetectedImageType['extension']
> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

/**
 * Detects the image format from its magic bytes instead of trusting the
 * client-provided filename or MIME type.
 */
export function detectImageType(buffer: Buffer): DetectedImageType | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) {
    return null;
  }

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', extension: '.jpg' };
  }

  if (
    buffer.length >= PNG_SIGNATURE.length &&
    buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)
  ) {
    return { mime: 'image/png', extension: '.png' };
  }

  const header = buffer.subarray(0, 12).toString('ascii');
  if (header.startsWith('GIF87a') || header.startsWith('GIF89a')) {
    return { mime: 'image/gif', extension: '.gif' };
  }

  if (header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP') {
    return { mime: 'image/webp', extension: '.webp' };
  }

  return null;
}

/**
 * Maps an allowed image MIME type to a safe file extension. Unknown types get
 * no extension so client-supplied filenames can never control the object key.
 */
export function imageExtensionForMime(mimetype: string): string {
  return MIME_TO_EXTENSION[mimetype as AllowedImageMime] ?? '';
}
