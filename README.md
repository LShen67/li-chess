# Li Chess

<https://lshen67.github.io/li-chess/>: an ad-free chess app that runs entirely in the browser and can be installed as an app.

- **Report:** patterns across your Chess.com and Lichess games.
- **Mistakes** and **Puzzles:** Stockfish finds your mistakes, and they become puzzles.
- **Review:** paste a PGN or pick a loaded game; every move is checked and labelled (`review.js`; the rules are on the page). An optional full-size Stockfish (99 MB, `engine-full.js`) is downloaded once per device from unpkg.com, checked by SHA-256 and kept in the browser.

Lichess (`lichess.js`): its API refuses a player's game list to web pages that aren't signed in (it asks callers for an identifying `User-Agent`, which a page can't send), so the app offers Lichess's own sign-in (OAuth with PKCE, no permissions requested). The token stays on the device. A single game can be reviewed from its link without signing in.

Players: several people can share a device; each has their own accounts, games, mistakes, puzzles and reviews (the storage keys end in `@<player id>`; the first player's have no ending).

A player can have Chess.com and Lichess usernames, several of each (separated by commas): the games are mixed, with one rating chart per account. If one account fails to load, its earlier games are kept.

Only rapid and classical games are used; blitz, bullet and correspondence are left out before counting.

Each review has a one- or two-sentence summary (`story.js`), written by rules from the engine's results: who won and how, whether anyone let a win go, and the move that decided it. No AI service is used.

**Hunt** (`hunt.js`, `monster.js`), for younger players: every real mistake in their own games hides a monster (drawn by the app from the mistake's id), and finding the better move catches it. Lost games come first, there are three to choose from, clues and misses cost only stars, and the collection never shrinks. It has a look of its own (`hunt.css`) with the rest of the app put away behind "Grown-ups". Each position starts with the opponent's last move. A small monster takes one good move to catch, a medium one two and a legendary one three, with the engine's best reply in between.

Reviews are saved on the device (the last 100). Several games can be reviewed in one go, each saved as it finishes.

Speed: reviews and mistake checks run several engines side by side, each taking the next position or game (`crew.js`): all cores but one, half, or one, as chosen on the page; at most three full engines, because of memory.

Games, reviews and usernames stay on the device: this repository holds only the app. It used to live inside [my-news](https://github.com/LShen67/my-news) at `/my-news/chess/`; it has its own address because a browser won't offer to install an app that sits inside another installed app's address range. Licences: `LICENSES.md`.

Sync between devices (`sync.js`) is optional. Each device holds a GitHub key that can reach only one private repository, `li-chess-data`; the key stays in the browser's own storage and passes between devices by QR code (`vendor/qrcode.js`), in the part of the link that browsers don't send to a server. Progress is merged, never overwritten: the best stars, the deepest review and every caught monster win. Nothing personal belongs in this public repository.

The smart review (the default, in `review.js`) checks every position at depth 12, then only the turning points at depth 16. On seven rated games it took 9 s a game against 23 s for depth 16 throughout, and differed from it on 8 of 43 key moments, the same as running depth 16 twice. `pace.js` estimates how long each choice takes on the device in hand. Games over within 10 moves are left out.

A reviewed game feeds everything else: its mistakes, puzzles and monsters come from the review (`learnFrom` in `app.js`), and brilliant and great moves become trophies in the hunt. A caught monster slips out after 3, 10, 30 and 90 days, so the move is practised again. `trends.js` draws accuracy and blunders over time and picks a target to work on each week.

`targets.js` says which of seven tactical targets a missed move was after: an unprotected piece, a weakly protected one, the king's danger zone, a pinned piece, forkable pieces, a royal line-up or a trapped piece. On 300 Lichess puzzles it had not been tuned on, its answer matched one of Lichess's own themes 88% of the time (forks 88%, pins 76%, skewers 96%, trapped pieces 70%, hanging pieces and mates 100%).

A monster takes two puzzles: its own mistake and then a second one, by choice a mistake that is still waiting. Halfway is remembered on the device, so running away costs nothing. The second puzzle is kept with the monster (`part`, `mate`) and comes back with it. The three golden monsters of the week take one puzzle each, and don't count towards the limit.

The hunt limit (`limit.js`, off until a grown-up sets a password) closes the caves after a number of monsters in one go. The usual number is 6, and today's game earns one more: 7 monsters, 14 puzzles. Limits set when a monster took one puzzle are made a quarter smaller (`limitOf`). Only a salted hash of the password is kept.

Everyday use is one button, Check new games (`checkNew` in `app.js`): it fetches what was played since last time and gives the latest games a smart review. The app also does this by itself on opening, at most every half hour and for up to three games. Four tabs: Report, Practise (puzzles by target), Review and Hunt; everything else is behind the settings button. In the hunt a player can also catch the monsters in another player's games.

On a computer there is a fifth tab, Laptop (`lab.js`): deep reviews of every player's games in one run, with one engine per core as far as memory allows (about 0.5 GB for each full one; four side by side were 3.5 times as fast as one). Phones and tablets don't show it: they get the results by sync.

Reviews are synced in one file for each month the games were played in, so a save sends only the month that changed. Those of the newest 400 games of each player are kept (`KEEP` in `pace.js`).

The weekly target's puzzles are the hunt's golden caves: eight seconds to look before a piece can be touched, and a catch first time without clues earns an extra monster under the hunt limit. `coach.js` makes a page to print for a coach, with a running tally of each target missed and found. A computer always uses the full-strength engine and downloads it once by itself.

Puzzles, monsters and the weekly target come from the latest 50 games only. `history.js` keeps a small record (about 0.1 KB) of every game ever analysed, for the charts by month and quarter; the Laptop tab can fill it with older games in the background, at a chosen depth and power and with an estimate of the time each would take, and it syncs as `<id>.history.txt`.

How a tactical target is found (`tactics.js`): it plays the engine's line through, finds the piece the line really wins, and works out why that piece couldn't be saved (attacked twice, pinned, its guard gone, nowhere to go and so on). It follows a line only while every move forces the reply, and says nothing when the reason isn't clear. The rules were worked out on 120,000 puzzles from [Lichess's open puzzle database](https://database.lichess.org/#puzzles) (CC0) and on engine lines like the app's own. On 11,400 puzzles kept aside, those with a target and no checkmate were named right 81% of the time (63% before) and wrong 9% (31% before): 94% right for puzzles rated up to 1200, 87% up to 1700, 63% above. Lichess has no label for some of the seven, so the match is the nearest fair one. "Gave away" uses the same finder on the opponent's best answer to a mistake.

Time estimates (`pace.js`) come from what the engine really took on this device, and allow for engines slowing each other down side by side. No position gets more than about eight times the usual: in a hopelessly won one the engine can get lost for minutes, long after it knows the answer.

Two rates sum up the seven targets, on the Report, in the charts and on the coach's page. Catch rate: chances found out of all that mattered. Giveaway rate: chances given away divided by the games analysed (`point` in `history.js`, `tally` in `coach.js`).

The charts take every analysed game in sets of 20 (`setSize` in `history.js`), as ten hold too few chances to say much; with fewer than 30 games the sets are of ten. Sets of 30 can be chosen from 40 games on. The words beside them compare the same last two sets the charts end with.

"What can they take now?" (`danger.js`): each chance a player gave away becomes a puzzle in two steps. First be the other player and find what the move allowed, then go back to before it and find a safer one. They are under Gave away on the Practise tab, and in the hunt as tricksters, one of the three caves while there are any. A quiet reply that didn't stand out by 5 points of winning chances is left out as too vague; it still counts in the giveaway rate.

With two or more players, a report also shows its player side by side with the others over the last 30 games of each (`versus.js`). It isn't shown to a player whose hunt has a limit.

In Review any other move can be tried by moving a piece (`play.js` moves them and asks what a pawn at the end becomes, `tryMove` in `review.js` judges them): a quick look, then a closer one, as in a smart review. What is tried lives in a copy of the game, never in the saved review.

Games from a tournament (`src: 'Tournament'`) come from no account, so they are kept in a player's list whatever the sites send, by every device, and count as recent for a year.

Solved puzzles are put away on every device (`toDo` in `app.js`), so Practise opens on the next one still to do; "Show the solved" brings them back. A sync that arrives in the middle of a puzzle never redraws it.


When mistakes happen (`moments.js`): each game's record carries, for a few situations (only one good move, an unbalanced position, the move after the opponent's mistake, the moves after one's own, under two minutes on the clock), how many of the player's moves came in it and how many were mistakes. The card on the Report adds them up over the latest 30, 50 or 100 games, or all of them. The situations came out of a study of a year of games; a game without a review on the device keeps the counts it was given.

One game a day (`streak.js`): a log of the days with a game, kept with the player's progress, gives the run of days in a row, the best run, the medals and the records. A shield, won with every five days in a row (two at most), covers a missed day by itself. The card is at the top of the Report and, as a strip, above the caves of the hunt; with a hunt limit on, the day's game is worth one extra monster. Medals and shields count only from the day the player first saw them, so none is handed out for games long past; the records look at every game. Some medals are for being brave and none asks for a win: playing again after a lost game, taking on a stronger player, a long game, and a day on which the whole family played. The family also has a shared run, of the days on which both played. In the hunt, a note about the day's games says what was good and how many monsters they left, never a score or a rating. Each medal has its own little monster, drawn in `streak.js`. The medals are not the trophies of the hunt, which are the player's own brilliant and great moves.

Today's game first (`limit.js`): with the hunt limit on, the caves stay shut each day until a game has been played that day; the app looks for it every minute while it waits. When the game comes in, the monsters wake up with a fanfare and any new medal is shown, once a day on each device. A grown-up's password opens them for the rest of the day. It can be turned off, with the password, beside the hunt limit in the settings.

Lessons to watch (`videos.js`): YouTube videos a grown-up picks for a player, kept with the player's progress and synced. They show on the Report, where they are added and removed, and in the hunt, where they stay open while the caves wait for the day's game. Only YouTube links are taken.

A puzzle from paper (`scan.js`, on the Review tab): a photo or screenshot of a printed diagram becomes a position on the board. `see.js` finds the board and reads the 64 squares with three small networks (`see.bin`, 0.9 MB), on the device; the picture is never sent or kept. When the photo ends one row too early, light and dark squares don't take turns in the frame (`even`): it is then extended past the edge, and the missing row is left to fill in. Squares it isn't sure of get an orange edge, any square can be changed, and a circle beside the diagram, open or filled, says whose move it is; two tabs, there and above the board in Review, change that. The position opens in Review as one without a game (`openPosition` in `review.js`): moves can be tried, and the engine says how good they are without giving the best one away. Show arrows draws the best three at once from a quick look by the small engine, and they change as the device's own engine looks deeper (up to a minute, `bestNow`). Nothing is saved. How the networks were made: `tools/see`.

## Tests

`node --test tests/rules.test.mjs` checks the rules (labels, merging, streaks, pasted games). `node tests/app.test.cjs` opens the app in a browser with made-up players and stand-ins for Lichess, Chess.com and GitHub, so nothing real is asked (needs Playwright with Chromium). The workflow "Safari's engine" runs the same tests in WebKit, which every browser on an iPad uses; it is started by hand.
