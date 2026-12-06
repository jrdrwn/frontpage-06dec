// The Daily World — 6 December 2026
// One image summing up Sunday 6 December 2026's world news.
// Drawn entirely in code: a 5x7 bitmap font, a hand-rolled PNG encoder,
// Node 22 standard library only, no network, fully deterministic.

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------------------
// Deterministic PRNG (mulberry32) — every run draws the same pixels.
// ---------------------------------------------------------------------------
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261206);

// ---------------------------------------------------------------------------
// Framebuffer
// ---------------------------------------------------------------------------
const px = new Uint8Array(W * H * 3);

type RGB = [number, number, number];
const PAPER: RGB = [245, 239, 225];
const PANEL: RGB = [255, 253, 246];
const INK: RGB = [20, 20, 20];
const RED: RGB = [163, 22, 33];
const NAVY: RGB = [22, 53, 95];
const GREY: RGB = [110, 104, 90];
const WHITE: RGB = [255, 255, 255];

function setPixel(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = c[0];
  px[i + 1] = c[1];
  px[i + 2] = c[2];
}

function fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, x);
  const y0 = Math.max(0, y);
  const x1 = Math.min(W, x + w);
  const y1 = Math.min(H, y + h);
  for (let yy = y0; yy < y1; yy++) {
    let i = (yy * W + x0) * 3;
    for (let xx = x0; xx < x1; xx++) {
      px[i] = c[0];
      px[i + 1] = c[1];
      px[i + 2] = c[2];
      i += 3;
    }
  }
}

function hline(x: number, y: number, w: number, c: RGB): void {
  fillRect(x, y, w, 1, c);
}
function vline(x: number, y: number, h: number, c: RGB): void {
  fillRect(x, y, 1, h, c);
}

function drawLine(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    setPixel(x, y, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

function fillCircle(cx: number, cy: number, r: number, c: RGB): void {
  for (let y = -r; y <= r; y++) {
    const half = Math.floor(Math.sqrt(r * r - y * y));
    for (let x = -half; x <= half; x++) setPixel(cx + x, cy + y, c);
  }
}

function fillTriangle(
  ax: number, ay: number, bx: number, by: number, cx: number, cy: number, c: RGB,
): void {
  const minX = Math.max(0, Math.min(ax, bx, cx));
  const maxX = Math.min(W - 1, Math.max(ax, bx, cx));
  const minY = Math.max(0, Math.min(ay, by, cy));
  const maxY = Math.min(H - 1, Math.max(ay, by, cy));
  const d = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (d === 0) return;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const w0 = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / d;
      const w1 = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / d;
      const w2 = 1 - w0 - w1;
      if (w0 >= 0 && w1 >= 0 && w2 >= 0) setPixel(x, y, c);
    }
  }
}

// ---------------------------------------------------------------------------
// 5x7 bitmap font (uppercase). Each glyph: 7 rows of 5 bits.
// ---------------------------------------------------------------------------
const GLYPHS: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  ";": ["00000", "01100", "01100", "00000", "01100", "00100", "01000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  '"': ["01010", "01010", "01010", "00000", "00000", "00000", "00000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  $: ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
  "\u2022": ["00000", "00000", "01100", "01100", "01100", "00000", "00000"],
  "\u2014": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "*": ["00000", "00100", "10101", "01110", "10101", "00100", "00000"],
};

function textWidth(s: string, scale: number): number {
  return s.length * 6 * scale - scale;
}

function drawText(s: string, x: number, y: number, scale: number, c: RGB): void {
  const up = s.toUpperCase();
  let cx = x;
  for (const ch of up) {
    const g = GLYPHS[ch] ?? GLYPHS[" "];
    for (let r = 0; r < 7; r++) {
      const row = g[r];
      for (let col = 0; col < 5; col++) {
        if (row[col] === "1") {
          fillRect(cx + col * scale, y + r * scale, scale, scale, c);
        }
      }
    }
    cx += 6 * scale;
  }
}

function drawTextCentered(s: string, cx: number, y: number, scale: number, c: RGB): void {
  drawText(s, Math.round(cx - textWidth(s, scale) / 2), y, scale, c);
}

function wrapText(s: string, maxW: number, scale: number): string[] {
  const words = s.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? cur + " " + w : w;
    if (textWidth(next, scale) <= maxW) {
      cur = next;
    } else {
      if (cur) lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawBlock(
  s: string, x: number, y: number, maxW: number, scale: number, c: RGB, lineH: number,
): number {
  const lines = wrapText(s, maxW, scale);
  lines.forEach((ln, i) => drawText(ln, x, y + i * lineH, scale, c));
  return y + lines.length * lineH;
}

// ---------------------------------------------------------------------------
// PNG encoder (color type 2, 8-bit RGB, filter 0, zlib level 9)
// ---------------------------------------------------------------------------
const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t.push(c >>> 0);
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePNG(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    raw.set(px.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Paper background with newsprint grain
// ---------------------------------------------------------------------------
function paintPaper(): void {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const n = Math.floor((rand() - 0.5) * 13);
      const i = (y * W + x) * 3;
      px[i] = PAPER[0] + n;
      px[i + 1] = PAPER[1] + n;
      px[i + 2] = PAPER[2] + n;
    }
  }
  // faint halftone speckle
  for (let i = 0; i < 9000; i++) {
    const x = Math.floor(rand() * W);
    const y = Math.floor(rand() * H);
    setPixel(x, y, [225, 218, 200]);
  }
}

// ---------------------------------------------------------------------------
// Lead photo: dusk sky over the Strait of Hormuz, jet silhouette, sea
// ---------------------------------------------------------------------------
function drawLeadPhoto(x: number, y: number, w: number, h: number): void {
  const horizon = y + Math.floor(h * 0.62);
  const top: RGB = [24, 42, 78];
  const mid: RGB = [196, 96, 44];
  const sea: RGB = [16, 58, 66];
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) {
      let c: RGB;
      if (yy < horizon) {
        const t = (yy - y) / (horizon - y);
        c = [
          Math.round(top[0] + (mid[0] - top[0]) * t),
          Math.round(top[1] + (mid[1] - top[1]) * t),
          Math.round(top[2] + (mid[2] - top[2]) * t),
        ];
      } else {
        c = sea;
      }
      const n = Math.floor((rand() - 0.5) * 9);
      setPixel(xx, yy, [c[0] + n, c[1] + n, c[2] + n]);
    }
  }
  // sun low on the horizon
  fillCircle(x + w - 52, horizon - 14, 20, [247, 215, 116]);
  fillCircle(x + w - 52, horizon - 14, 13, [250, 230, 150]);
  // stars in the upper sky
  for (let i = 0; i < 40; i++) {
    const sx = x + Math.floor(rand() * w);
    const sy = y + Math.floor(rand() * (horizon - y) * 0.45);
    setPixel(sx, sy, [255, 255, 255]);
    if (rand() > 0.6) setPixel(sx + 1, sy, [230, 230, 255]);
  }
  // jet silhouette, banking away
  const J: RGB = [12, 14, 18];
  const jx = x + 28;
  const jy = y + 58;
  fillTriangle(jx, jy + 10, jx + 118, jy + 18, jx + 6, jy + 16, J); // fuselage
  fillTriangle(jx + 34, jy + 12, jx + 66, jy - 12, jx + 74, jy + 14, J); // wing up
  fillTriangle(jx + 40, jy + 16, jx + 62, jy + 40, jx + 72, jy + 16, J); // wing down
  fillTriangle(jx + 104, jy + 14, jx + 132, jy + 8, jx + 118, jy + 20, J); // nose
  fillTriangle(jx + 8, jy + 8, jx + 22, jy - 6, jx + 26, jy + 12, J); // tail fin
  // sea waves
  for (let k = 0; k < 7; k++) {
    const wy = horizon + 8 + k * 9;
    for (let xx = x + 4; xx < x + w - 4; xx += 3) {
      const wob = Math.round(Math.sin((xx + k * 37) * 0.09) * 2);
      setPixel(xx, wy + wob, [150, 190, 195]);
    }
  }
  // caption strip on the sea
  fillRect(x, y + h - 26, w, 26, [12, 14, 18]);
  drawText("STRAIT OF HORMUZ", x + 10, y + h - 19, 2, WHITE);
}

// ---------------------------------------------------------------------------
// Hero pictogram strips
// ---------------------------------------------------------------------------
function stripGaza(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [58, 42, 36]);
  // skyline
  const b: RGB = [28, 20, 16];
  fillRect(x + 6, y + 44, 22, h - 44, b);
  fillRect(x + 32, y + 30, 18, h - 30, b);
  fillRect(x + 54, y + 50, 26, h - 50, b);
  fillRect(x + 78, y + 38, 16, h - 38, b);
  // lit windows
  for (let i = 0; i < 10; i++) {
    const wx = x + 10 + Math.floor(rand() * (w - 20));
    const wy = y + 36 + Math.floor(rand() * (h - 44));
    setPixel(wx, wy, [247, 200, 90]);
    setPixel(wx + 1, wy, [247, 200, 90]);
  }
  // smoke
  fillCircle(x + 40, y + 22, 7, [190, 180, 168]);
  fillCircle(x + 46, y + 16, 5, [200, 192, 180]);
  fillCircle(x + 88, y + 30, 6, [185, 176, 164]);
}

function stripGambia(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [29, 92, 63]);
  // ballot box
  fillRect(x + 30, y + 48, 48, 30, [255, 253, 246]);
  fillRect(x + 30, y + 48, 48, 6, [163, 22, 33]);
  fillRect(x + 44, y + 38, 20, 12, [255, 253, 246]);
  fillRect(x + 49, y + 41, 10, 3, [20, 20, 20]);
  // marble dropping in
  fillCircle(x + 54, y + 30, 5, [247, 200, 90]);
  fillCircle(x + 66, y + 66, 4, [247, 200, 90]);
  // drum
  fillRect(x + 8, y + 62, 22, 16, [255, 253, 246]);
  fillCircle(x + 19, y + 62, 11, [255, 253, 246]);
  fillCircle(x + 19, y + 62, 5, [29, 92, 63]);
}

function stripMissile(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [16, 28, 51]);
  // stars
  for (let i = 0; i < 26; i++) {
    setPixel(x + Math.floor(rand() * w), y + Math.floor(rand() * h), [255, 255, 255]);
  }
  // satellite
  fillRect(x + 66, y + 12, 16, 10, [200, 205, 215]);
  fillRect(x + 59, y + 14, 7, 5, [120, 140, 180]);
  fillRect(x + 82, y + 14, 7, 5, [120, 140, 180]);
  // intercept arc
  for (let t = 0; t <= 26; t++) {
    const ax = x + 12 + t * 3;
    const ay = y + h - 10 - Math.round(Math.sin((t / 26) * Math.PI) * 36);
    setPixel(ax, ay, [247, 200, 90]);
    setPixel(ax, ay + 1, [247, 200, 90]);
  }
  // ground missile rising
  fillTriangle(x + 14, y + h - 6, x + 19, y + h - 28, x + 24, y + h - 6, [220, 220, 225]);
  fillCircle(x + 19, y + h - 30, 3, [247, 200, 90]);
}

function stripGaia(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, [11, 16, 48]);
  // milky way band of stars
  for (let i = 0; i < 150; i++) {
    const sx = x + Math.floor(rand() * w);
    const sy = y + Math.floor(h * 0.5 + (rand() - 0.5) * h * 0.8);
    const b = 150 + Math.floor(rand() * 105);
    setPixel(sx, sy, [b, b, Math.min(255, b + 20)]);
    if (rand() > 0.85) {
      setPixel(sx + 1, sy, [b, b, b]);
      setPixel(sx, sy + 1, [b, b, b]);
    }
  }
  // a bright star with cross flare
  const cx = x + w - 22;
  const cy = y + 18;
  fillCircle(cx, cy, 3, [255, 255, 255]);
  drawLine(cx - 9, cy, cx + 9, cy, [255, 255, 255]);
  drawLine(cx, cy - 9, cx, cy + 9, [255, 255, 255]);
}

// ---------------------------------------------------------------------------
// The front page
// ---------------------------------------------------------------------------
function drawFrontPage(): void {
  paintPaper();

  // --- Masthead ---
  fillRect(0, 0, W, 8, INK);
  drawTextCentered("THE DAILY WORLD", W / 2, 20, 9, INK);
  hline(16, 96, W - 32, INK);
  drawTextCentered("SUNDAY 6 DECEMBER 2026", W / 2, 106, 4, RED);
  drawTextCentered("ONE DAY. ONE IMAGE. THE WORLD IN BRIEF.", W / 2, 142, 2, GREY);
  hline(16, 168, W - 32, INK);

  // --- Lead story ---
  const LX = 16;
  const LY = 180;
  const LW = W - 32;
  const LH = 190;
  fillRect(LX, LY, LW, LH, PANEL);
  // panel border
  hline(LX, LY, LW, INK);
  hline(LX, LY + LH - 1, LW, INK);
  vline(LX, LY, LH, INK);
  vline(LX + LW - 1, LY, LH, INK);
  drawText("WAR IN THE GULF", LX + 16, LY + 12, 2, RED);
  drawText("U.S. F-16 DOWN", LX + 16, LY + 34, 6, INK);
  drawText("NEAR HORMUZ", LX + 16, LY + 82, 6, INK);
  drawBlock(
    "Washington probes whether friendly fire downed the jet off Oman. A drone boat rescued the pilot. Tehran calls the moment very dangerous.",
    LX + 16, LY + 132, 612, 2, INK, 16,
  );
  drawLeadPhoto(660, LY + 10, 332, LH - 20);

  // --- Four hero stories: 2x2 grid ---
  const HY = 382;
  drawText("THE DAY IN FOUR PICTURES", 16, HY, 2, RED);
  drawText("FOUR STORIES THAT SHAPED SUNDAY", 560, HY, 2, GREY);
  hline(16, HY + 18, W - 32, INK);

  const heroes = [
    {
      kicker: "GAZA",
      head: "TWO HAMAS MEN KILLED IN GAZA",
      deck: "Khan Yunis and Gaza City hit.",
      strip: stripGaza,
    },
    {
      kicker: "GAMBIA",
      head: "GAMBIA VOTES FOR PRESIDENT",
      deck: "Barrow seeks a third term.",
      strip: stripGambia,
    },
    {
      kicker: "SPACE AND MISSILES",
      head: "CHINA TESTED SPACE MISSILE SHOT",
      deck: "A satellite shot at a missile.",
      strip: stripMissile,
    },
    {
      kicker: "SCIENCE",
      head: "GAIA MAPS TWO BILLION STARS",
      deck: "Biggest Milky Way survey yet.",
      strip: stripGaia,
    },
  ];
  const cardW = 492;
  const cardH = 106;
  heroes.forEach((hero, i) => {
    const cx = 16 + (i % 2) * (cardW + 8);
    const cy = 408 + Math.floor(i / 2) * (cardH + 8);
    fillRect(cx, cy, cardW, cardH, PANEL);
    hline(cx, cy, cardW, INK);
    hline(cx, cy + cardH - 1, cardW, INK);
    vline(cx, cy, cardH, INK);
    vline(cx + cardW - 1, cy, cardH, INK);
    hero.strip(cx + 1, cy + 1, 96, cardH - 2);
    const tx = cx + 104;
    drawText(hero.kicker, tx, cy + 8, 2, RED);
    drawBlock(hero.head, tx, cy + 28, cardW - 114, 3, INK, 23);
    drawBlock(hero.deck, tx, cy + 80, cardW - 114, 2, INK, 14);
  });

  // --- Briefs ---
  const BY = 640;
  drawText("AROUND THE WORLD, IN BRIEF", 16, BY, 2, RED);
  hline(16, BY + 18, W - 32, INK);
  const colA = [
    "IRAN HINTS NUCLEAR DOCTRINE MAY SHIFT",
    "FIVE TANKERS ABLAZE IN THE HORMUZ",
    "CHINA TUNNEL FIRE KILLS 26 PEOPLE",
    "GUNMEN HIT PAKISTAN MINE; 8 DEAD",
    "FLOODS SWAMP TENT CAMPS IN GAZA",
    "INDIA: QUOTA BILL CLEARS PARLIAMENT",
    "RBI LIFTS KEY RATE TO 6 PER CENT",
    "TRUMP PARDONS BILLIE HOLIDAY",
    "U.S. STOCKS TO TRADE 23 HOURS A DAY",
    "BITCOIN SLIPS BELOW $42,000",
    "NVIDIA DELAYS FILING OVER CONTROLS",
    "U.S. AUDITS H-1B AND PERM VISAS",
    "FIRST U.S. MILITARY EXECUTION IN 65 YRS",
    "DUTERTE 'RAN DAVAO POLICE', ICC TOLD",
    "EISENKOT SET TO ANNOUNCE COALITION",
    "BARCELONA BEAT CELTA 4-1 IN LA LIGA",
  ];
  const colB = [
    "HADJAR TAKES MAIDEN F1 POLE",
    "EUROPA CLIPPER BUZZES PAST EARTH",
    "INDIA'S HENNA JOINS UNESCO LIST",
    "U.S. PAYROLLS FELL BY 6,000 IN NOV.",
    "UK SPY CHIEF: 600,000 RUSSIANS KILLED",
    "FORTNITE OUTAGE BEFORE LIVE FINALE",
    "STALLONE TO GET DEMILLE AWARD IN 2027",
    "'SUNRISE ON THE REAPING' STAYS NO. 1",
    "SK HYNIX UNIT DROPS $45BN U.S. PLANT",
    "THAI MALL SHOOTING LEAVES DEAD",
    "UNREST FLARES IN PAPUA NEW GUINEA",
    "BOULDER SHUTS SCOTLAND'S A83 ROAD",
    "TIGER ESCAPES ZOO IN INDIA; HUNT ON",
    "KASHMIR GETS FIRST BIG SNOWFALL",
    "MANGIONE SEEKS MAX 25-YEAR TERM",
    "TEXAS DEMOCRAT-ELECT BARRED FROM SEAT",
  ];
  const rowH = 19;
  colA.forEach((s, i) => {
    const y = BY + 26 + i * rowH;
    drawText("\u2022", 24, y, 2, RED);
    drawText(s, 40, y, 2, INK);
  });
  colB.forEach((s, i) => {
    const y = BY + 26 + i * rowH;
    drawText("\u2022", 524, y, 2, RED);
    drawText(s, 540, y, 2, INK);
  });
  vline(508, BY + 24, colA.length * rowH, GREY);

  // --- Footer ---
  const FY = 980;
  hline(16, FY, W - 32, INK);
  drawTextCentered(
    "SOURCES: REUTERS, AP, BBC, AL JAZEERA, ESA, THE GUARDIAN",
    W / 2, FY + 10, 2, GREY,
  );
  drawTextCentered(
    "ALL STORIES HAPPENED OR WERE FIRST REPORTED ON SUNDAY 6 DECEMBER 2026",
    W / 2, FY + 28, 2, GREY,
  );
}

// ---------------------------------------------------------------------------
function main(): void {
  drawFrontPage();
  const png = encodePNG();
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "out";
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "entry.png"), png);
}

main();
