# Draws the three small pictures that the artist's set does not have: the rings under two players, seen from the camera's
# slant, and the dot of the marks that only the editor shows. python3 examples/keep-them-honest/draw-flat.py
import json
from pathlib import Path
from PIL import Image, ImageDraw

ART, D, S = Path(__file__).parent / 'art', 4, 4
INK, CREAM, GOLD = (28, 22, 38), (255, 246, 224), (255, 210, 74)
flat = {}
# These have come from the artist since: bring-art.py brings them, and only their sizes are said here.
THEIRS = ('watch', 'count-disc', 'late-plate', 'live-good', 'live-bad', 'style-card', 'style-card-gold')
def draw(name, w, h, paint):
    k = 2 if name == 'help-paper' else D  # a large plain paper: half as fine, a quarter of the memory
    big = Image.new('RGBA', (w * D * S, h * D * S))
    paint(ImageDraw.Draw(big), D * S)
    if name not in THEIRS: big.resize((w * k, h * k), Image.LANCZOS).save(ART / f'{name}.webp', lossless=True, quality=75, method=6)
    flat[name] = dict(width=w * k, height=h * k, density=k, anchor=[0, 0] if name.startswith(('play-', 'call-')) else [w / 2, h / 2])  # drawings hang from their corner, as the artist's do
def ring(edge, colour, wide):
    def paint(d, s):
        d.ellipse([edge * s, edge * s, (34 - edge) * s, (22 - edge) * s], outline=INK + (200,), width=int((wide + 1.4) * s))
        e = edge + 0.7
        d.ellipse([e * s, e * s, (34 - e) * s, (22 - e) * s], outline=colour + (255,), width=int(wide * s))
    return paint
draw('ring-gold', 34, 22, ring(1, GOLD, 2))
draw('ring-plain', 34, 22, ring(3, CREAM, 1.3))
# Over your head: it points down at you.
draw('pointer', 14, 10, lambda d, s: (d.polygon([(0, 0), (14 * s, 0), (7 * s, 10 * s)], fill=INK + (255,)), d.polygon([(2.4 * s, 1.4 * s), (11.6 * s, 1.4 * s), (7 * s, 7.9 * s)], fill=GOLD + (255,))))
draw('dot', 10, 10, lambda d, s: d.ellipse([s, s, 9 * s, 9 * s], fill=GOLD + (255,), outline=INK + (255,), width=s))
# The scale under a kick: small posts, gold where a kick would be good, and what swings along it.
draw('tick', 10, 14, lambda d, s: d.rounded_rectangle([s, s, 9 * s, 13 * s], 2 * s, fill=(86, 78, 104, 255), outline=INK + (255,), width=s))
draw('tick-good', 10, 14, lambda d, s: d.rounded_rectangle([s, s, 9 * s, 13 * s], 2 * s, fill=GOLD + (255,), outline=INK + (255,), width=s))
draw('needle', 14, 16, lambda d, s: d.polygon([(s, s), (13 * s, s), (7 * s, 15 * s)], fill=CREAM + (255,), outline=INK + (255,), width=s))
# The play clock: a small stop-watch on the board, a dark disc for its last five seconds, and a plate behind the match
# clock when a half is nearly over: a shape, so that it does not hang on the colour.
def watch(d, s):
    d.rectangle([6 * s, 0, 9 * s, 4 * s], fill=CREAM + (255,))
    d.ellipse([s, 2.4 * s, 14 * s, 15.4 * s], fill=INK + (255,), outline=CREAM + (255,), width=int(1.7 * s))
    d.line([(7.5 * s, 9 * s), (7.5 * s, 5.4 * s)], fill=GOLD + (255,), width=int(1.4 * s))
    d.line([(7.5 * s, 9 * s), (10.2 * s, 9 * s)], fill=GOLD + (255,), width=int(1.4 * s))
draw('watch', 15, 16, watch)
draw('count-disc', 52, 52, lambda d, s: (d.ellipse([s, s, 51 * s, 51 * s], fill=INK + (235,), outline=GOLD + (255,), width=int(2.6 * s)),))
draw('late-plate', 82, 23, lambda d, s: (d.rounded_rectangle([0, 0, 82 * s - 1, 23 * s - 1], 5 * s, fill=CREAM + (255,)), d.rounded_rectangle([1.4 * s, 1.4 * s, 80.6 * s, 21.6 * s], 4 * s, fill=(178, 40, 44, 255))))
# Behind what is said while the ball is live: as small as the words allow, for it lies over the far end of the picture.
def plate(colour, edge):
    def paint(d, s):
        d.rounded_rectangle([0, 0, 144 * s - 1, 20 * s - 1], 6 * s, fill=edge)
        d.rounded_rectangle([1.4 * s, 1.4 * s, 142.6 * s, 18.6 * s], 5 * s, fill=colour)
    return paint
draw('live-good', 144, 20, plate((21, 83, 102, 255), GOLD + (255,)))
draw('live-bad', 144, 20, plate((150, 38, 52, 255), CREAM + (255,)))
# Where somebody slid: grass pressed flat, darker, and only a little earth in the middle.
def slide(d, s):
    for y, r, a in ((3.2, 1.5, 70), (6.6, 1.8, 90), (4.9, 1.1, 60)):
        for k in range(120):
            x = 2 + k * 0.48; fade = min(1, k / 14, (119 - k) / 50 + 0.15)
            d.ellipse([(x - r) * s, (y - r * fade) * s, (x + r) * s, (y + r * fade) * s], fill=(52, 92, 58, a + 60))
    for k in range(60):
        x = 8 + k * 0.5; r = 0.7 * min(1, k / 10, (59 - k) / 20 + 0.1)
        d.ellipse([(x - r) * s, (5 - r) * s, (x + r) * s, (5 + r) * s], fill=(104, 92, 62, 150))
draw('slide', 61, 10, slide)
flat['slide']['anchor'] = [0, 5]
(ART / 'flat.json').write_text(json.dumps(flat))

from PIL import ImageFont
FONT = '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf'
# The small drawings on the cards, in the manner of the artist's: 100 by 80, eight points to a yard, the line at 58.
GRASS, LIGHT, MARK, BLUE = (95, 146, 86, 255), (106, 157, 95, 255), (134, 178, 120, 255), (63, 127, 214, 255)
DARK, PALE, YELLOW, RUST = INK + (255,), CREAM + (255,), (240, 185, 58, 255), (200, 72, 60, 255)
LINEMEN = [-3.6, -1.8, 0, 1.8, 3.6]
def board(paint):
    def whole(d, s):
        px = lambda x, y: ((50 + x * 2.22) * s, (58 - y * 2.7) * s)
        d.rounded_rectangle([0, 0, 100 * s - 1, 80 * s - 1], 2 * s, fill=DARK)
        for i, y in enumerate(range(58 - 14 * 4, 80, 14)):
            d.rectangle([s, max(1, y) * s, 99 * s, min(79, y + 14) * s], fill=(GRASS, LIGHT)[i % 2])
            if y > 2: d.rectangle([s, y * s, 99 * s, (y + 0.7) * s], fill=MARK)
        d.rectangle([s, 57 * s, 99 * s, 58.6 * s], fill=BLUE)
        paint(d, s, px)
    return whole
def arrow(d, s, points, colour, wide):
    import math
    (x1, y1), (x2, y2) = points[-2:]
    a = math.atan2(y2 - y1, x2 - x1)
    head = [(x2 + math.cos(a + t) * r * s, y2 + math.sin(a + t) * r * s) for t, r in ((0, wide * 1.7), (2.3, wide * 2.1), (-2.3, wide * 2.1))]
    for w, c in ((wide + 1.6, DARK), (wide, colour)):
        d.line(points, fill=c, width=int(w * s), joint='curve')
        if c == DARK: d.line(head + head[:2], fill=DARK, width=int(1.8 * s), joint='curve')
        d.polygon(head, fill=c)
def spot(d, s, at, r, colour, square=False):
    box = [at[0] - r * s, at[1] - r * s, at[0] + r * s, at[1] + r * s]
    (d.rectangle if square else d.ellipse)(box, fill=colour, outline=DARK, width=int(0.7 * s))
def play(wide, routes=(), run=None, first=0):
    def paint(d, s, px):
        for points in routes: arrow(d, s, [px(*p) for p in points], PALE, 1.7)
        if run: arrow(d, s, [px(*p) for p in run], YELLOW, 3)
        for x in LINEMEN: spot(d, s, px(x, -1.2), 1.9, PALE, x == 0)
        spot(d, s, px(*(run[0] if run else (0, -5.6))), 2.1, YELLOW)
        for x, y in wide: spot(d, s, px(x, y), 2.1, PALE)
        # A pass: the number over each head, as on the field, and the first choice in gold.
        if not run:
            for n, (x, y) in enumerate(sorted(wide), 1):
                cx, cy = px(x, y - 1.2)
                d.ellipse([cx - 4.4 * s, cy - 4.4 * s, cx + 4.4 * s, cy + 4.4 * s], fill=YELLOW if n == first else PALE, outline=DARK, width=int(0.8 * s))
                d.text((cx, cy - 0.2 * s), str(n), font=ImageFont.truetype(FONT, int(7 * s)), fill=DARK, anchor='mm')
    return board(paint)
CLOSE, SPREAD = [(-16, -1), (16, -1), (5.4, -1.2), (-5.4, -1.2)], [(-19, -1), (19, -1), (5.4, -1.2), (-10, -1.2), (-3, -4)]
draw('play-go-long', 100, 80, play(SPREAD, [[(-19, 0), (-19, 12), (-16.5, 19)], [(19, 0), (19, 12), (16.5, 19)], [(-10, 0), (-9, 11), (-3, 19)], [(5.4, 0), (6, 6)]], first=5))
draw('play-mesh', 100, 80, play(SPREAD, [[(-19, 0), (-19, 18)], [(-10, 0), (-7, 2.7), (15, 5)], [(-3, -4), (1.5, -1.5), (3.7, 3.4)], [(5.4, 0), (2, 3.4), (-17, 5.4)], [(19, 0), (19, 9.7), (14, 18)]], first=2))
draw('play-slants', 100, 80, play(SPREAD, [[(-19, 0), (-18, 3), (-7, 11)], [(19, 0), (18, 3), (7, 11)], [(-10, 0), (-9.5, 2.5), (-16, 4)], [(5.4, 0), (5.4, 15)]], first=1))
draw('play-corners', 100, 80, play(SPREAD, [[(-19, 0), (-17.5, 11), (-21, 18.5)], [(19, 0), (17.5, 11), (21, 18.5)], [(-10, 0), (-8, 8.5)], [(5.4, 0), (4, 5)]], first=1))
draw('play-counter', 100, 80, play(CLOSE, run=[(0, -6), (2.4, -4), (-3, 0), (-4, 13)]))
draw('play-toss', 100, 80, play(CLOSE, run=[(0, -6), (-9, -4.5), (-13, 1), (-12, 13)]))
def rush_the_edges(d, s, px):
    d.ellipse([*px(-9, 15.5), *px(9, 8.5)], fill=(153, 193, 131, 255), outline=PALE, width=int(s))
    for x in LINEMEN: spot(d, s, px(x, -1.2), 1.9, PALE, x == 0)
    for x, y in SPREAD: spot(d, s, px(x, y), 1.9, PALE)
    for x, to in ((-4.7, -3.5), (-1.5, -1.2), (1.3, 1.2), (4.9, 3.5), (-8.6, -4), (8.6, 4)):
        arrow(d, s, [px(x, 2.5), px(to, -4.5)], RUST, 1.9)
        spot(d, s, px(x, 2.5), 2.3, RUST, True)
    for x in (-19, 19, -11): spot(d, s, px(x, 4.5), 2.3, YELLOW, True)
    spot(d, s, px(0, 12), 2.3, YELLOW, True)
draw('call-rush-the-edges', 100, 80, board(rush_the_edges))
def flag(d, s):
    d.polygon([(1 * s, 5 * s), (5 * s, 1.5 * s), (12 * s, 2.5 * s), (13 * s, 7 * s), (8 * s, 9.5 * s), (4 * s, 8 * s)], fill=GOLD, outline=INK, width=int(0.8 * s))
    d.line([(5 * s, 4 * s), (9 * s, 6.5 * s)], fill=(196, 140, 40), width=int(0.7 * s))
draw('flag', 14, 11, flag)
def style_card(edge, wide):
    def paint(d, s):
        d.rounded_rectangle([0, 0, 204 * s - 1, 62 * s - 1], 6 * s, fill=(242, 232, 204), outline=edge, width=int(wide * s))
    return paint
draw('style-card', 204, 62, style_card(INK, 1.5))
draw('style-card-gold', 204, 62, style_card((242, 182, 50), 4))
# How good the Quarrymen are: a strip under the title.
draw('level-card', 300, 26, lambda d, s: d.rounded_rectangle([0, 0, 300 * s - 1, 26 * s - 1], 6 * s, fill=(242, 232, 204), outline=INK, width=int(1.5 * s)))
(ART / 'flat.json').write_text(json.dumps(flat))

# Keys. Two sheets, each with a list of what is where, so that a few hundred small drawings are two files.
def sheet(name, w, h, columns, cells, anchor):
    """cells: name -> how to paint it into w by h points."""
    rows = -(-len(cells) // columns)
    whole, where = Image.new('RGBA', (w * D * columns, h * D * rows)), {}
    for i, (key, paint) in enumerate(cells.items()):
        big = Image.new('RGBA', (w * D * S, h * D * S))
        paint(ImageDraw.Draw(big), D * S)
        x, y = i % columns * w * D, i // columns * h * D
        whole.paste(big.resize((w * D, h * D), Image.LANCZOS), (x, y))
        where[key] = [x, y]
    whole.save(ART / f'{name}.webp', lossless=True, quality=75, method=6)
    flat[name] = dict(width=whole.width, height=whole.height, density=D, anchor=anchor, cell=[w * D, h * D], cells=where)
def letters(d, s, x, y, words, size, colour):
    d.text((x * s, y * s), words, font=ImageFont.truetype(FONT, int(size * s)), fill=colour, anchor='mm')
def cap(x, y, w, h, colour=PALE):
    """A key seen from in front: a pale top on a darker foot."""
    def paint(d, s):
        d.rounded_rectangle([x * s, y * s, (x + w) * s, (y + h) * s], 3.4 * s, fill=(176, 160, 128, 255), outline=(120, 106, 90, 255), width=int(0.7 * s))
        d.rounded_rectangle([(x + 0.5) * s, (y + 0.4) * s, (x + w - 0.5) * s, (y + h - 2.4) * s], 3 * s, fill=colour)
    return paint
def key(words, w, size=11):
    def paint(d, s):
        cap(23 - w / 2, 1, w, 18)(d, s)
        letters(d, s, 23, 8.6, words, size, DARK)
    return paint
def way_arrow(d, s, x, y, turn, r=2.2):
    import math
    points = [(x + math.cos(math.radians(turn + a)) * r * k, y + math.sin(math.radians(turn + a)) * r * k) for a, k in ((0, 1.1), (130, 1.15), (230, 1.15))]
    d.polygon([(px * s, py * s) for px, py in points], fill=DARK)
def four_keys(words):
    """The four that steer, as they lie on a keyboard."""
    def paint(d, s):
        for (x, y), turn, word in zip(((18.2, 0.4), (7.8, 10), (18.2, 10), (28.6, 10)), (270, 180, 90, 0), words):
            cap(x, y, 9.6, 9.4)(d, s)
            letters(d, s, x + 4.8, y + 3.9, word, 6.6, DARK) if word else way_arrow(d, s, x + 4.8, y + 3.7, turn)
    return paint
def stick(d, s):
    d.ellipse([13.5 * s, 0.5 * s, 32.5 * s, 19.5 * s], fill=(70, 62, 92, 255), outline=PALE, width=int(1.1 * s))
    for turn, x, y in ((270, 23, 3.4), (180, 16.4, 10), (90, 23, 16.6), (0, 29.6, 10)):
        d.ellipse([(x - 0.8) * s, (y - 0.8) * s, (x + 0.8) * s, (y + 0.8) * s], fill=PALE)
    d.ellipse([18 * s, 5 * s, 28 * s, 15 * s], fill=PALE)
def round_button(words, x=23, y=10, r=9.4):
    """One of our own two on a touch screen."""
    def paint(d, s):
        d.ellipse([(x - r) * s, (y - r) * s, (x + r) * s, (y + r) * s], fill=(70, 62, 92, 255), outline=PALE, width=int(1.3 * s))
        letters(d, s, x, y - 0.2, words, 11, PALE)
    return paint
SIDES = dict(north=(0, -1), west=(-1, 0), east=(1, 0), south=(0, 1))
def diamond(which, x=23, y=10, r=9.4, step=5.4, dot=2.5):
    """Four buttons lie so on every gamepad, whatever is written on them. The one that is meant is large and gold."""
    def paint(d, s):
        d.ellipse([(x - r) * s, (y - r) * s, (x + r) * s, (y + r) * s], fill=(48, 40, 64, 255), outline=PALE, width=int(0.9 * s))
        for name, (dx, dy) in SIDES.items():
            big = name == which
            q = dot * (1.35 if big else 0.8)
            d.ellipse([(x + dx * step - q) * s, (y + dy * step - q) * s, (x + dx * step + q) * s, (y + dy * step + q) * s], fill=GOLD + (255,) if big else (150, 140, 160, 255))
    return paint
def shoulder(words):
    def paint(d, s):
        d.rounded_rectangle([10 * s, 3 * s, 36 * s, 17 * s], 6 * s, fill=(48, 40, 64, 255), outline=PALE, width=int(0.9 * s))
        letters(d, s, 23, 9.8, words, 9, GOLD + (255,))
    return paint
def finger(d, s):
    d.ellipse([13.5 * s, 0.5 * s, 32.5 * s, 19.5 * s], outline=GOLD + (255,), width=int(1.4 * s))
    d.ellipse([18 * s, 5 * s, 28 * s, 15 * s], fill=PALE)
sheet('keys', 46, 20, 4, {
    'nothing': lambda d, s: None,
    'arrows': four_keys(['', '', '', '']), 'letters': four_keys('WASD'), 'stick': stick,
    'space': key('Space', 46), 'period': key('.', 20, 14), 'enter': key('Enter', 46), 'slash': key('/', 20),
    'numbers': key('1 – 5', 38), 'help': key('H', 20),
    'down': lambda d, s: (cap(13, 1, 20, 18)(d, s), way_arrow(d, s, 23, 8.4, 90, 4)),
    'touch-a': round_button('A'), 'touch-b': round_button('B'), 'finger': finger, 'any-face': diamond(''),
    'south': diamond('south'), 'west': diamond('west'), 'north': diamond('north'), 'east': diamond('east'),
    'left-shoulder': shoulder('L1'), 'right-shoulder': shoulder('R1'), 'select': shoulder('· · ·'),
}, [0, 10])

# Over each one who can catch it: what throws to them. Open is gold, covered is dark; the play's first choice has a star
# as well, so that nobody needs the colours. Beyond the edge of the picture a point shows the way.
TEAL = (46, 72, 80, 255)
def tag(what, is_open, first, away):
    def paint(d, s):
        x, y, r = 13, 15, 10.2
        if away: d.polygon([(8 * s, 7 * s), (18 * s, 7 * s), (13 * s, 0.4 * s)], fill=PALE, outline=DARK, width=int(0.8 * s))
        d.ellipse([(x - r) * s, (y - r) * s, (x + r) * s, (y + r) * s], fill=DARK)
        d.ellipse([(x - 8.9) * s, (y - 8.9) * s, (x + 8.9) * s, (y + 8.9) * s], fill=GOLD + (255,) if is_open else PALE)
        if not is_open: d.ellipse([(x - 7.6) * s, (y - 7.6) * s, (x + 7.6) * s, (y + 7.6) * s], fill=TEAL)
        ink = DARK if is_open else PALE
        if what in SIDES:
            for name, (dx, dy) in SIDES.items():
                q = 2.9 if name == what else 1.2
                d.ellipse([(x + dx * 4.6 - q) * s, (y + dy * 4.6 - q) * s, (x + dx * 4.6 + q) * s, (y + dy * 4.6 + q) * s], fill=ink)
        else: letters(d, s, x, y - 0.4, 'R1' if what == 'right' else what, 8.4 if what == 'right' else 13, ink)
        if first:
            import math
            for size, colour in ((5.8, DARK), (4.4, PALE)):
                d.polygon([((21 + math.sin(math.pi * k / 5) * size * (1 if k % 2 == 0 else 0.45)) * s, (7 - math.cos(math.pi * k / 5) * size * (1 if k % 2 == 0 else 0.45)) * s) for k in range(10)], fill=colour)
    return paint
sheet('tags', 27, 26, 8, {
    f'{what}-{"open" if is_open else "covered"}{"-first" if first else ""}{"-away" if away else ""}': tag(what, is_open, first, away)
    for what in ('1', '2', '3', '4', '5', 'south', 'west', 'north', 'east', 'right')
    for is_open in (True, False) for first in (False, True) for away in (False, True)
}, [13, 15])
# Behind one short sentence: under the board at the foot, and beside whoever it is about.
draw('hint-plate', 500, 20, lambda d, s: d.rounded_rectangle([0, 0, 500 * s - 1, 20 * s - 1], 6 * s, fill=INK + (255,)))
draw('lesson-plate', 286, 42, lambda d, s: (d.rounded_rectangle([0, 0, 286 * s - 1, 42 * s - 1], 7 * s, fill=INK + (255,)), d.rounded_rectangle([1.3 * s, 1.3 * s, 284.7 * s, 40.7 * s], 6 * s, fill=(255, 246, 224, 255), outline=GOLD + (255,), width=int(1.8 * s))))
draw('help-paper', 624, 296, lambda d, s: (d.rounded_rectangle([0, 0, 624 * s - 1, 296 * s - 1], 10 * s, fill=GOLD + (255,)), d.rounded_rectangle([2 * s, 2 * s, 622 * s, 294 * s], 8 * s, fill=INK + (255,))))
# The strip at the foot, where the keys of the moment lie.
draw('strip', 640, 28, lambda d, s: (d.rectangle([0, 0, 640 * s, 28 * s], fill=INK + (255,)), d.rectangle([0, 0, 640 * s, 1.2 * s], fill=GOLD + (255,))))
draw('question', 22, 22, lambda d, s: (d.ellipse([s, s, 21 * s, 21 * s], fill=INK + (255,), outline=GOLD + (255,), width=int(1.6 * s)), letters(d, s, 11, 10.6, '?', 14, GOLD + (255,))))
# Under the banner: how many yards. The ball says what they are yards of.
def yards_plate(d, s):
    d.rounded_rectangle([0.8 * s, 0.8 * s, 119.2 * s, 21.2 * s], 5 * s, fill=INK + (235,), outline=GOLD, width=int(1.2 * s))
    d.ellipse([8 * s, 6.5 * s, 23 * s, 15.5 * s], fill=(150, 84, 45), outline=CREAM, width=int(0.9 * s))
    d.line([12 * s, 11 * s, 19 * s, 11 * s], fill=CREAM, width=int(1 * s))
    for x in (13.5, 15.5, 17.5): d.line([x * s, 9.7 * s, x * s, 12.3 * s], fill=CREAM, width=int(0.8 * s))
draw('yards-plate', 120, 22, yards_plate)
# The ways of the receivers, drawn on the grass before the snap of a pass. They come from the game itself: routes.json is
# written from routeLines() in project.ts, and a test says when the two differ. 50 yards wide, from 16 yards up to 6 back.
import math
for one in json.loads((ART / 'routes.json').read_text()):
    Y, W, H, d2 = 11, 550, 242, 2
    big = Image.new('RGBA', (W * d2 * 3, H * d2 * 3)); d = ImageDraw.Draw(big); s = d2 * 3
    for line in sorted(one['lines'], key=lambda line: line['first']):
        points = [tuple(p) for p in line['points']]
        cut = [points[0]]
        for a, b in zip(points, points[1:]):
            if b[1] > 15: # Further than one sees: an arrow at the edge.
                t = (15 - a[1]) / (b[1] - a[1]); cut.append((a[0] + (b[0] - a[0]) * t, 15)); break
            cut.append(b)
        px = [((25 + x) * Y * s, (16 - y) * Y * s) for x, y in cut]
        (x1, y1), (x2, y2) = px[-2:]
        a = math.atan2(y2 - y1, x2 - x1)
        head = [(x2 + math.cos(a + t) * r * s, y2 + math.sin(a + t) * r * s) for t, r in ((0, 5), (2.35, 8), (-2.35, 8))]
        for colour, more in ((INK + (150,), 1.6), ((GOLD if line['first'] else CREAM) + (255,), 0)):
            d.line(px, fill=colour, width=int((2.4 + more) * s), joint='curve')
            if more: d.line(head + head[:2], fill=colour, width=int(more * s), joint='curve')
            d.polygon(head, fill=colour)
    name = f"ways-{one['play']}"
    big.resize((W * d2, H * d2), Image.LANCZOS).save(ART / f'{name}.webp', lossless=True, quality=75, method=6)
    flat[name] = dict(width=W * d2, height=H * d2, density=d2, anchor=[W / 2, H / 2])
(ART / 'flat.json').write_text(json.dumps(flat))
