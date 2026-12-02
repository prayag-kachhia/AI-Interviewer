import { describe, it, expect, vi } from 'vitest';
import {
  extractTextFromPdfBuffer,
  InvalidPdfError,
  isPdfBuffer,
} from '../services/pdf.service';

describe('pdf.service validation (FX-8)', () => {
  it('detects %PDF- magic bytes and rejects non-PDF buffers', () => {
    expect(isPdfBuffer(Buffer.from('%PDF-1.7\n...'))).toBe(true);
    expect(isPdfBuffer(Buffer.from('<html>not a pdf</html>'))).toBe(false);
    expect(isPdfBuffer(Buffer.from('\x89PNG\r\n\x1a\n'))).toBe(false);
    expect(isPdfBuffer(Buffer.alloc(0))).toBe(false);
    expect(isPdfBuffer(Buffer.from('%PDF'))).toBe(false);
  });

  it('throws InvalidPdfError (400) for buffers missing %PDF- magic bytes', async () => {
    await expect(extractTextFromPdfBuffer(Buffer.from('plain text masquerading as pdf'))).rejects.toThrow(
      InvalidPdfError
    );
  });

  it('throws InvalidPdfError (400) when pdf-parse fails on a corrupted PDF', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(
      extractTextFromPdfBuffer(Buffer.from('%PDF-1.4\nthis is not valid pdf structure'))
    ).rejects.toThrow(InvalidPdfError);

    errSpy.mockRestore();
  });
});
