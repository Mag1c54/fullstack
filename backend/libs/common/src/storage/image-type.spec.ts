import { describe, expect, it } from 'vitest';
import { detectImageType, imageExtensionForMime } from './image-type.js';

describe('detectImageType', () => {
  it('detects jpeg from magic bytes', () => {
    const buffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

    expect(detectImageType(buffer)).toEqual({
      mime: 'image/jpeg',
      extension: '.jpg',
    });
  });

  it('detects png from magic bytes', () => {
    const buffer = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
    ]);

    expect(detectImageType(buffer)).toEqual({
      mime: 'image/png',
      extension: '.png',
    });
  });

  it('detects gif from magic bytes', () => {
    expect(detectImageType(Buffer.from('GIF89a....', 'ascii'))).toEqual({
      mime: 'image/gif',
      extension: '.gif',
    });
  });

  it('detects webp from RIFF header', () => {
    const buffer = Buffer.concat([
      Buffer.from('RIFF', 'ascii'),
      Buffer.from([0x24, 0x00, 0x00, 0x00]),
      Buffer.from('WEBPVP8 ', 'ascii'),
    ]);

    expect(detectImageType(buffer)).toEqual({
      mime: 'image/webp',
      extension: '.webp',
    });
  });

  it('rejects non-image and truncated input', () => {
    expect(
      detectImageType(
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
      ),
    ).toBeNull();
    expect(detectImageType(Buffer.from('<html></html>'))).toBeNull();
    expect(detectImageType(Buffer.from([0xff, 0xd8]))).toBeNull();
  });
});

describe('imageExtensionForMime', () => {
  it('returns extensions only for allowed image MIME types', () => {
    expect(imageExtensionForMime('image/jpeg')).toBe('.jpg');
    expect(imageExtensionForMime('image/png')).toBe('.png');
    expect(imageExtensionForMime('image/webp')).toBe('.webp');
    expect(imageExtensionForMime('image/gif')).toBe('.gif');
    expect(imageExtensionForMime('text/html')).toBe('');
    expect(imageExtensionForMime('image/svg+xml')).toBe('');
  });
});
