/**
 * Copying a PNG to the system clipboard (paste into Slack, Docs, an email…).
 *
 * Safari only accepts a clipboard write that starts inside the click and
 * takes the image as a promise, so the PNG is passed as a Promise<Blob> and
 * rendered while the write is already pending. Chrome and Edge accept that
 * too; Firefox only allows it in recent versions, so callers hide the action
 * when `canCopyImages()` is false.
 */

/** True when this browser can put a PNG on the clipboard. */
export function canCopyImages(): boolean {
  if (typeof navigator === 'undefined' || typeof ClipboardItem === 'undefined') return false;
  if (!navigator.clipboard || typeof navigator.clipboard.write !== 'function') return false;
  const supports = (ClipboardItem as unknown as { supports?: (type: string) => boolean }).supports;
  return typeof supports === 'function' ? supports('image/png') : true;
}

/** Write the PNG `image` resolves to on the clipboard. Rejects if the browser refuses. */
export async function copyImageToClipboard(image: Promise<Blob>): Promise<void> {
  // The item must be created synchronously, before the first await (see above).
  const item = new ClipboardItem({ 'image/png': image });
  await navigator.clipboard.write([item]);
}
