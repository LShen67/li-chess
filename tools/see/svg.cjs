// Pictures of the pieces from Lichess's open piece sets (dl/lila/<set>/wK.svg ...), 12 in a row, in sets/
const { chromium } = require('playwright'), fs = require('fs');
(async () => { const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 96 * 12, height: 96 } });
  fs.mkdirSync('sets', { recursive: true });
  for (const s of fs.readdirSync('dl/lila').filter((d) => fs.statSync('dl/lila/' + d).isDirectory()).filter((d) => fs.existsSync('dl/lila/' + d) && fs.readdirSync('dl/lila/' + d).length === 12 && !['letter', 'kiwen-suwi'].includes(d))) {
    const im = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'].map((k) => '<img style="width:96px;height:96px;display:block;float:left" src="data:image/svg+xml;base64,' + fs.readFileSync('dl/lila/' + s + '/' + k + '.svg').toString('base64') + '">').join('');
    await p.setContent('<body style="margin:0;background:transparent;width:1152px">' + im); await p.waitForTimeout(60);
    await p.screenshot({ path: 'sets/svg-' + s + '.png', omitBackground: true });
  } await b.close(); })();
