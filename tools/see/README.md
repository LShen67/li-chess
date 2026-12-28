# How `see.bin` was made

`see.bin` holds three small networks that find a printed chess diagram in a photo, put a frame exactly on it, and read its squares (`see.js` runs them in the browser). They have only ever seen made-up pages: no photo, book or player's data was used.

1. In an empty folder, put the piece drawings in `dl/`: the `enpassant` and `skaknew` packages from [CTAN](https://ctan.org/tex-archive/fonts/chess) in `dl/ctan/<name>.d/`, [Noto Sans Symbols 2](https://github.com/google/fonts/tree/main/ofl/notosanssymbols2) as `dl/noto/sym2.ttf`, and open piece sets from [Lichess](https://github.com/lichess-org/lila/tree/master/public/piece) in `dl/lila/<set>/`.
2. `node svg.cjs` and `python fonts.py` turn them into `sets/`.
3. `python gen.py crops <seed> <number> data/cval.npz` and `python gen.py pages <seed> <number> data/pval.npz` make pages to test on; a few times 1,500 pages in `data/pg1.npz`, `data/pg2.npz` ... are for training the finder; `python gen.py near <seed> <number> data/near1.npz` (and `data/nearval.npz`) are for the frame. `gen.py` draws the diagram (hatched, dotted or plain squares, borders, letters and numbers, other diagrams, text) and then photographs it: tilt, bent paper, shadows, blur, noise, JPEG. Coloured boards also get marked squares, arrows and rings, as chess sites draw them.
4. `python train.py crops 1000 nets/squares.pt - 3 1 0.003` and `python train.py pages 540 nets/finder.pt - 2 1 0.003` and `python fit.py 230 nets/fitter.pt - 2 1 0.002` train them (seconds, on an ordinary processor with 4 cores).
5. `python export.py nets/squares.pt nets/finder.pt see.bin nets/fitter.pt` writes the file.

On 100 made-up photos they had not seen, 99 boards were found and 99.7% of the squares on them read rightly. On 60 screenshots, a third of them with arrows drawn over the board, 56 were read without a mistake.

Needs Python with torch, numpy, opencv-python-headless, pillow and freetype-py, and Node with Playwright.
