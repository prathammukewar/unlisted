// Draws the share card. It only ever shows a count, never anything the visitor typed.

const W = 1200;
const H = 630;
const C = {
  paper: '#eef0f0',
  rule: 'rgba(20,21,23,0.07)',
  ink: '#141517',
  ink2: '#42484c',
  bar: '#121110',
  red: '#b42318',
};

const DISPLAY = 'Archivo, "Arial Narrow", Arial, sans-serif';
const MONO = '"IBM Plex Mono", Menlo, Consolas, monospace';

let fontsReady = null;
function loadFonts() {
  if (!document.fonts || !document.fonts.load) return Promise.resolve();
  if (!fontsReady) {
    fontsReady = Promise.all([
      document.fonts.load('900 100px Archivo'),
      document.fonts.load('500 24px "IBM Plex Mono"'),
      document.fonts.load('600 24px "IBM Plex Mono"'),
    ]).catch(() => {});
  }
  return fontsReady;
}

function setFont(ctx, spec, stretch = 'normal') {
  ctx.font = spec;
  if ('fontStretch' in ctx) ctx.fontStretch = stretch;
}

export function cardLines(count) {
  if (count <= 0) return { small: "I'm getting my address off", num: '', big: 'people-search sites.' };
  if (count === 1) return { small: 'I just got myself off', num: '1', big: 'people-search site.' };
  return { small: 'I just removed myself from', num: String(count), big: 'people-search sites.' };
}

export async function drawShareCard(canvas, count) {
  await loadFonts();
  const ctx = canvas.getContext('2d');
  canvas.width = W;
  canvas.height = H;

  // paper
  ctx.fillStyle = C.paper;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = C.rule;
  for (let y = 31; y < H; y += 32) ctx.fillRect(0, y, W, 1);

  const L = 64;
  const R = W - 64;

  // brand
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(L + 1, 50, 34, 34);
  ctx.fillStyle = C.ink;
  ctx.fillRect(L + 8, 58, 21, 3);
  ctx.fillRect(L + 8, 65, 21, 7);
  ctx.fillRect(L + 8, 76, 13, 3);
  setFont(ctx, '900 40px ' + DISPLAY, 'extra-condensed');
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('UNLISTED', L + 50, 82);

  setFont(ctx, '500 20px ' + MONO);
  ctx.fillStyle = C.ink2;
  ctx.textAlign = 'right';
  ctx.fillText('EXAMPLE LISTING, BLACKED OUT', R, 76);
  ctx.textAlign = 'left';

  // redacted listing rows
  const rows = [
    ['LIVES AT', 0.62],
    ['PHONE', 0.38],
    ['RELATIVES', 0.72],
  ];
  let y = 128;
  for (const [label, frac] of rows) {
    setFont(ctx, '500 18px ' + MONO);
    ctx.fillStyle = C.ink2;
    ctx.fillText(label, L, y + 22);
    ctx.fillStyle = C.bar;
    ctx.fillRect(L + 150, y, (R - L - 150) * frac, 30);
    y += 48;
  }

  // stamp
  ctx.save();
  ctx.translate(R - 150, 196);
  ctx.rotate((-8 * Math.PI) / 180);
  setFont(ctx, '900 54px ' + DISPLAY, 'extra-condensed');
  const sw = ctx.measureText('UNLISTED').width + 36;
  ctx.strokeStyle = C.red;
  ctx.lineWidth = 5;
  ctx.fillStyle = 'rgba(241,237,226,0.9)';
  ctx.fillRect(-sw / 2, -40, sw, 76);
  ctx.strokeRect(-sw / 2, -40, sw, 76);
  ctx.fillStyle = C.red;
  ctx.textAlign = 'center';
  ctx.fillText('UNLISTED', 0, 20);
  ctx.restore();
  ctx.textAlign = 'left';

  // headline
  const lines = cardLines(count);
  setFont(ctx, '600 28px ' + MONO);
  ctx.fillStyle = C.ink2;
  ctx.fillText(lines.small.toUpperCase(), L, 330);

  const maxW = R - L;
  let size = 172;
  const numText = lines.num ? lines.num + ' ' : '';
  const bigText = lines.big.toUpperCase();
  for (; size > 60; size -= 4) {
    setFont(ctx, `900 ${size}px ${DISPLAY}`, 'extra-condensed');
    if (ctx.measureText(numText + bigText).width <= maxW) break;
  }
  setFont(ctx, `900 ${size}px ${DISPLAY}`, 'extra-condensed');
  const base = 330 + 20 + size * 0.8;
  let x = L;
  if (numText) {
    ctx.fillStyle = C.red;
    ctx.fillText(numText, x, base);
    x += ctx.measureText(numText).width;
  }
  ctx.fillStyle = C.ink;
  ctx.fillText(bigText, x, base);

  // footer
  ctx.fillStyle = C.ink;
  ctx.fillRect(L, 540, R - L, 3);
  setFont(ctx, '500 22px ' + MONO);
  ctx.fillStyle = C.ink2;
  ctx.fillText('Free, biggest sites first.', L, 584);
  setFont(ctx, '600 22px ' + MONO);
  ctx.fillStyle = C.ink;
  ctx.textAlign = 'right';
  ctx.fillText('prathammukewar.github.io/unlisted', R, 584);
  ctx.textAlign = 'left';
}
