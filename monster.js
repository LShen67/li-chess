// The monsters: each mistake makes its own, always the same one, drawn here from its id (no pictures are downloaded).
function dice(text) {   // the same numbers every time for the same text
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
const COLOURS = [['#7C5CFF', '#5A3BD6'], ['#FF7A59', '#D9532F'], ['#2FB98A', '#1C8C66'], ['#3E9BF0', '#1F74C4'], ['#F25C9A', '#C93A77'], ['#F2B02E', '#C98612'], ['#8BC34A', '#649329'], ['#26B5C4', '#148592']];
// Names a young reader can say: two plain, spooky words that start with the same sound
const NAMES = [
  [['Bony', 'Beastly', 'Bumpy', 'Black', 'Bad'], ['Bite', 'Bones', 'Boom', 'Bat', 'Beast']],
  [['Creepy', 'Crooked', 'Cold', 'Cross'], ['Claw', 'Crunch', 'Cloak', 'Creak']],
  [['Fierce', 'Foggy', 'Frosty', 'Furry'], ['Fang', 'Fright', 'Foot', 'Fist']],
  [['Grim', 'Gloomy', 'Greedy', 'Green'], ['Growl', 'Ghost', 'Goo', 'Grab']],
  [['Hairy', 'Hungry', 'Haunted', 'Horrid'], ['Howl', 'Horns', 'Hiss', 'Hand']],
  [['Mean', 'Murky', 'Midnight', 'Mad'], ['Moan', 'Munch', 'Mist', 'Mouth']],
  [['Spiky', 'Sneaky', 'Stinky', 'Scary', 'Shadow'], ['Snap', 'Snarl', 'Spook', 'Stomp', 'Slime']],
  [['Terrible', 'Thorny', 'Tangly', 'Tall'], ['Tooth', 'Tail', 'Thump', 'Toes']],
];
const TYPE = { P: 'Pawn Nibbler', N: 'Knight Napper', B: 'Bishop Biter', R: 'Rook Rattler', Q: 'Queen Quaker', K: 'King Tickler' };
export const SIZE = { small: 'Little', big: 'Big', legend: 'Legendary' };
export const typeOf = (piece) => TYPE[piece] || TYPE.P;

export function nameOf(id) { const d = dice(id + 'name'); const one = (list) => list[Math.floor(d() * list.length)], [first, second] = one(NAMES); return one(first) + ' ' + one(second); }

export function drawMonster(id, size, mood) {   // mood: '' waiting, 'happy' caught, 'ouch' just beaten, 'cheeky' after a miss
  const d = dice(id), pick = (a) => a[Math.floor(d() * a.length)], [c, dark] = pick(COLOURS), legend = size === 'legend';
  const bodies = ['M30 104V62a30 32 0 0 1 60 0v42q-7 8-15 0t-15 0-15 0-15 0z', 'M22 78a38 36 0 1 1 76 0q0 32-38 32T22 78z', 'M34 106q-14-8-8-40 6-38 34-38t34 38q6 32-8 40-26 8-52 0z', 'M26 50q2-22 34-22t34 22v44q0 16-16 16H42q-16 0-16-16z', 'M60 26q14 0 26 34t10 44q-6 8-36 8t-36-8q-4-10 10-44t26-34z'];
  const body = pick(bodies), top = pick([0, 1, 2, 3, 4]), eyes = pick([1, 2, 2, 2, 3]), marks = pick([0, 1, 2]), arms = pick([0, 1]);
  const tops = ['<path d="M38 40L28 14l20 16zM82 40l10-26-20 16z" fill="#FFF3D6" stroke="' + dark + '" stroke-width="3" stroke-linejoin="round"/>', '<path d="M46 32Q40 12 30 12M74 32q6-20 16-20" fill="none" stroke="' + dark + '" stroke-width="4" stroke-linecap="round"/><circle cx="29" cy="12" r="6" fill="' + c + '" stroke="' + dark + '" stroke-width="3"/><circle cx="91" cy="12" r="6" fill="' + c + '" stroke="' + dark + '" stroke-width="3"/>',
    '<path d="M36 44Q20 34 24 18q16 0 24 16zM84 44q16-10 12-26-16 0-24 16z" fill="' + c + '" stroke="' + dark + '" stroke-width="3" stroke-linejoin="round"/>', '<path d="M44 32l4-18 8 13 4-17 4 17 8-13 4 18z" fill="' + dark + '"/>', '<path d="M60 32V12" stroke="' + dark + '" stroke-width="4" stroke-linecap="round"/><path d="M60 14l16-6-5 13z" fill="#FFF3D6" stroke="' + dark + '" stroke-width="3" stroke-linejoin="round"/>'];
  const spots = ['', '<g fill="' + dark + '" opacity=".35"><circle cx="38" cy="84" r="5"/><circle cx="82" cy="88" r="6"/><circle cx="46" cy="98" r="4"/></g>', '<g stroke="' + dark + '" stroke-width="4" stroke-linecap="round" opacity=".35"><path d="M33 88h12M75 88h12M35 98h9M76 98h9"/></g>'][marks];
  const at = { 1: [[60, 58, 14]], 2: [[47, 58, 10], [73, 58, 10]], 3: [[41, 60, 8], [60, 52, 10], [79, 60, 8]] }[eyes];
  const eye = ([x, y, r]) => (mood === 'ouch' ? '<path d="M' + (x - r * .6) + ' ' + (y - r * .6) + 'l' + r * 1.2 + ' ' + r * 1.2 + 'm0-' + r * 1.2 + 'l-' + r * 1.2 + ' ' + r * 1.2 + '" stroke="#1B2338" stroke-width="4" stroke-linecap="round"/>'
    : mood === 'happy' ? '<path d="M' + (x - r * .8) + ' ' + (y + 2) + 'q' + r * .8 + '-' + r * 1.3 + ' ' + r * 1.6 + ' 0" fill="none" stroke="#1B2338" stroke-width="4" stroke-linecap="round"/>'
      : '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="#fff" stroke="' + dark + '" stroke-width="2"/><circle cx="' + (x + (mood === 'cheeky' ? r * .35 : 0)) + '" cy="' + (y + r * .15) + '" r="' + r * .48 + '" fill="#1B2338"/><circle cx="' + (x - r * .15) + '" cy="' + (y - r * .15) + '" r="' + r * .17 + '" fill="#fff"/>');
  const mouths = ['<path d="M46 78q14 14 28 0z" fill="#1B2338"/><path d="M52 79l4 5 4-5zM62 79l4 5 4-5z" fill="#fff"/>', '<path d="M48 78q12 10 24 0" fill="none" stroke="#1B2338" stroke-width="4" stroke-linecap="round"/><path d="M50 80l3 7 4-5z" fill="#fff" stroke="#1B2338" stroke-width="1.5"/>', '<ellipse cx="60" cy="82" rx="9" ry="7" fill="#1B2338"/><path d="M55 86q5-4 10 0-5 4-10 0z" fill="#F2728C"/>'];
  const own = pick(mouths), mouth = mood === 'happy' ? '<path d="M45 76q15 18 30 0z" fill="#1B2338"/><path d="M53 84q7-4 14 0-7 5-14 0z" fill="#F2728C"/>' : mood === 'ouch' ? '<path d="M48 84q6-7 12 0t12 0" fill="none" stroke="#1B2338" stroke-width="4" stroke-linecap="round"/>' : mood === 'cheeky' ? '<path d="M45 76q15 16 30 0z" fill="#1B2338"/><path d="M56 83h10v7q-5 5-10 0z" fill="#F2728C"/>' : own;
  const limbs = arms ? '<path d="M28 78Q14 74 12 62M92 78q14-4 16-16" fill="none" stroke="' + dark + '" stroke-width="6" stroke-linecap="round"/>' : '';
  const extra = legend ? '<path d="M24 74Q2 58 4 36q14 4 24 18zM96 74q22-16 20-38-14 4-24 18z" fill="#FFE08A" stroke="#C98612" stroke-width="3" stroke-linejoin="round"/>' : '';
  const crown = legend ? '<path d="M44 34l-3-20 10 8 9-13 9 13 10-8-3 20z" fill="#FFC93C" stroke="#C98612" stroke-width="3" stroke-linejoin="round"/>' : tops[top];
  return '<svg class="mon ' + size + '" viewBox="0 0 120 120" role="img" aria-label="' + nameOf(id) + ', a ' + SIZE[size].toLowerCase() + ' monster">' + extra + limbs + crown + '<path d="' + body + '" fill="' + c + '" stroke="' + dark + '" stroke-width="3" stroke-linejoin="round"/>' + spots + at.map(eye).join('') + mouth + '</svg>';
}

// What it says when you find it: a little rhyme with the move that let it in
const RHYMES = [(m) => 'You played ' + m + ' and let me in. Find a better move to win!', (m) => 'Creak, creak, creak, I\'m in your game! ' + m + ' let me in. What a shame!', (m) => 'I\'m big, I\'m bad, I love to bite. You played ' + m + '. Now put it right!', (m) => 'Grr! You played ' + m + ', so here I hide. Can you make me run outside?', (m) => 'Stomp, stomp, stomp, I shake the floor! ' + m + ' opened up the door!'];
export function rhyme(id, move) { return RHYMES[Math.floor(dice(id + 'rhyme')() * RHYMES.length)](move); }
