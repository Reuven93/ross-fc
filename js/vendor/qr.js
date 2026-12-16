// QR helpers: encode with vendor/qrcode.js (MIT), decode camera frames with vendor/jsqr.js (Apache-2.0).
// iOS Safari has no BarcodeDetector, so decoding is done in JS on a downscaled canvas.
import qrcode from './qrcode.js';

// Draw `text` as a QR on `canvas` (pixel size ~ `size`, crisp, quiet zone included). Returns module count.
// Text made only of QR alphanumeric characters (0-9 A-Z space $%*+-./:) is stored in the dense alphanumeric mode.
export function drawQR(canvas, text, size = 360, ecc = 'M') {
  const alnum = /^[0-9A-Z $%*+\-./:]*$/.test(text);
  const qr = qrcode(0, ecc);
  qr.addData(text, alnum ? 'Alphanumeric' : 'Byte');
  qr.make();
  const n = qr.getModuleCount(), quiet = 4;
  const cell = Math.max(2, Math.floor(size / (n + quiet * 2)));
  const px = cell * (n + quiet * 2);
  canvas.width = canvas.height = px;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, px, px);
  g.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
  return n;
}

let jsQRp = null;
export function loadDecoder() { return jsQRp || (jsQRp = import('./jsqr.js').then(m => m.default)); }

// Decode an ImageData; returns the text or null.
export async function decodeImageData(img) {
  const jsQR = await loadDecoder();
  const r = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
  return r ? r.data : null;
}
