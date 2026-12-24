// Pixel-art mouse cursors, generated as data URLs at startup.

const COLORS = { o: '#140d08', w: '#fff4d8', a: '#f0ab3c', g: '#7dff6e', r: '#ff5640', y: '#ffd23c', b: '#6cc4ff', s: '#9aa3ad' };

const ART = {
  arrow: [[1, 1], ['oo..........', 'owo.........', 'owwo........', 'owawo.......', 'owaawo......', 'owaaawo.....', 'owaaaawo....', 'owaaawooo...', 'owawawo.....', 'owo.owawo...', 'oo..owawo...', '.....owwo...', '......oo....']],
  select: [[8, 8], ['..oooo......oooo', '.owwwo......owww', 'owo............o', 'oo.............o', '................', '................', '................', '.......oo.......', '.......oo.......', '................', '................', '................', 'oo............oo', 'owo..........owo', '.owwwo....owwwo.', '..oooo....oooo..']],
  move: [[8, 8], ['......oggo......', '.....ogggggo....', '....oggggggo....', '......oggo......', '..o...oggo...o..', '.ogo...oo...ogo.', 'oggoooo..ooooggo', 'ggggggo..ogggggg', 'oggoooo..ooooggo', '.ogo...oo...ogo.', '..o...oggo...o..', '......oggo......', '....oggggggo....', '.....ogggggo....', '......oggo......', '.......oo.......']],
  attack: [[8, 8], ['.......rr.......', '.......rr.......', '....orrrrrro....', '...rro.rr.orr...', '..rro......orr..', '..ro........or..', '..r....oo....r..', 'rrrr..orro..rrrr', 'rrrr..orro..rrrr', '..r....oo....r..', '..ro........or..', '..rro......orr..', '...rro.rr.orr...', '....orrrrrro....', '.......rr.......', '.......rr.......']],
  harvest: [[8, 14], ['..oooooooooo....', '.oyyyyyyyyyyo...', 'oyyooooooooyyo..', 'oyo....oo...oyo.', 'oo.....oaao..oo.', '.......oaao.....', '........oaao....', '........oaao....', '.........oaao...', '.........oaao...', '..oyo.....oaao..', '.oyyyo....oaao..', 'oyyyyyo....oo...', 'oyywyyyo........', '.oyyyyyo........', '..ooooo.........']],
  target: [[8, 8], ['......oaao......', '....oaaaaaao....', '..oaao....oaao..', '.oao..oaao..oao.', '.oa..oa..ao..ao.', 'oao.oa....ao.oao', 'aaaaa..oo..aaaaa', 'aa.ao.orro.oa.aa', 'aaaaa..oo..aaaaa', 'oao.oa....ao.oao', '.oa..oa..ao..ao.', '.oao..oaao..oao.', '..oaao....oaao..', '....oaaaaaao....', '......oaao......', '................']],
  repair: [[8, 8], ['...oo....oo.....', '..obbo..obbo....', '..obbo..obbo....', '..obbboobbbo....', '...obbbbbbo.....', '....obbbbo......', '.....obbo.......', '.....obbo.......', '.....obbo.......', '.....obbo.......', '.....obbo.......', '....obbbbo......', '....obbbbo......', '.....oooo.......', '................', '................']],
  sell: [[8, 8], ['.......oo.......', '.....ooyyoo.....', '....oyyyyyyo....', '...oyyooyooyo...', '...oyyo.yo.oo...', '...oyyyoyo......', '....oyyyyyoo....', '.....oooyyyyo...', '.......oyooyyo..', '...oo..oyo.oyyo.', '...oyyooyooyyo..', '....oyyyyyyyo...', '.....ooyyyoo....', '.......oyo......', '.......ooo......', '................']],
  invalid: [[8, 8], ['.....oooooo.....', '...oorrrrrroo...', '..orrroooorrro..', '.orro......orro.', '.oroorro....oro.', 'orro.orrro..orro', 'oro...orrro..oro', 'oro....orrro.oro', 'oro.....orrrooro', 'orro.....orrorro', '.oro......orroo.', '.orro......orro.', '..orrroooorrro..', '...oorrrrrroo...', '.....oooooo.....', '................']],
};

let cache = null;

/** CSS cursor value for each named cursor. */
export function cursorStyles() {
  if (cache) return cache;
  cache = {};
  for (const [name, [[hx, hy], rows]] of Object.entries(ART)) {
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = 16 * scale;
    canvas.height = 16 * scale;
    const ctx = canvas.getContext('2d');
    rows.forEach((row, y) => {
      [...row].forEach((ch, x) => {
        if (ch === '.') return;
        ctx.fillStyle = COLORS[ch];
        ctx.fillRect(x * scale, y * scale, scale, scale);
      });
    });
    cache[name] = `url(${canvas.toDataURL()}) ${hx * scale} ${hy * scale}, default`;
  }
  return cache;
}
