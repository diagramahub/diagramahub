import { afterEach, describe, expect, it, vi } from 'vitest';
import { canCopyImages, copyImageToClipboard } from '../clipboardImage';

class FakeClipboardItem {
  static supports?: (type: string) => boolean;
  constructor(public items: Record<string, Promise<Blob>>) {}
}

/** jsdom's navigator can't be swapped, but its clipboard can be defined. */
function setClipboard(clipboard: Partial<Clipboard> | undefined) {
  Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete FakeClipboardItem.supports;
  setClipboard(undefined);
});

describe('clipboardImage', () => {
  it('is unavailable without ClipboardItem or clipboard.write', () => {
    vi.stubGlobal('ClipboardItem', undefined);
    expect(canCopyImages()).toBe(false);
    vi.stubGlobal('ClipboardItem', FakeClipboardItem);
    setClipboard({});
    expect(canCopyImages()).toBe(false);
  });

  it('follows ClipboardItem.supports when the browser has it', () => {
    vi.stubGlobal('ClipboardItem', FakeClipboardItem);
    setClipboard({ write: vi.fn() });
    expect(canCopyImages()).toBe(true);
    FakeClipboardItem.supports = (type) => type === 'text/plain';
    expect(canCopyImages()).toBe(false);
  });

  it('creates the item before the image resolves and writes it', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('ClipboardItem', FakeClipboardItem);
    setClipboard({ write });
    let resolve!: (blob: Blob) => void;
    const image = new Promise<Blob>((r) => { resolve = r; });
    const done = copyImageToClipboard(image);
    expect(write).toHaveBeenCalledTimes(1);
    const [[items]] = write.mock.calls as [[FakeClipboardItem[]]];
    expect(items[0].items['image/png']).toBe(image);
    resolve(new Blob(['x'], { type: 'image/png' }));
    await done;
  });
});
