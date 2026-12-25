# Brings the pictures of the art branch into this game. Run it only when they change:
#   python3 examples/keep-them-honest/bring-art.py <examples/gridiron/art of the art branch>
# It needs Pillow. Memory is counted by the frame, and a Look has one anchor for all its frames. So each Look
# loses what is empty in every frame at the left and top, and each frame what is empty at its own right and bottom.
import json, sys
from pathlib import Path
from PIL import Image

ART, FROM = Path(__file__).parent / 'art', Path(sys.argv[1])
WIDE = 2040
FLUNG = ['Flung', 'Back', 'Front']
END = ['Get up', 'Cheer', 'Pump', 'Hands on head', 'Lend a hand', 'Walk']
LOOSE = ['Dive on it', 'Curled', 'Thrown off']
# An id may not be long, so this one has a shorter name here.
CALLED = {'Curled': 'Curled round the ball'}
ATTACK = ['Ready', 'Run', 'Block', 'Beaten', *LOOSE]
HOLDS = ['Carry', 'Stagger', 'Catch', 'Stiff-arm', 'Point', *FLUNG[:2]]
DEFENCE = ['Ready', 'Run', 'Block', 'Beaten', 'Tackle', 'Front', *LOOSE]
COVERS = ['Backpedal', 'Swat', 'Carry', 'Stagger']
SHEETS = {}
for team, short in (('lamplighters', 'l'), ('quarrymen', 'q')):
    SHEETS |= {
        f'{short}-attack-heavy': (team, 'heavy', ATTACK + END),
        f'{short}-attack-runner': (team, 'runner', ATTACK + HOLDS + ['Cut'] + END),
        f'{short}-attack-thrower': (team, 'thrower', ATTACK + HOLDS + ['Hold', 'Throw', 'Kick ready', 'Punt', 'Place kick', 'Kneel'] + END),
        f'{short}-defence-heavy': (team, 'heavy', DEFENCE + ['Block kick'] + END),
        f'{short}-defence-runner': (team, 'runner', DEFENCE + COVERS + ['Block kick'] + END),
        f'{short}-defence-thrower': (team, 'thrower', DEFENCE + COVERS + END),
    }

def webp(image, name):
    image.save(ART / f'{name}.webp', lossless=True, quality=75, method=6)

def look(file):
    record = json.loads((FROM / f'{file}.json').read_text())
    return record['look'], Image.open(FROM / f'{file}.png').convert('RGBA')

def trimmed(file):
    """Its anchor, and its facings: each a list of pictures, a mirror, or None."""
    one, sheet = look(file)
    cut = lambda f: sheet.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))
    facings = [f if not f or 'mirrorOf' in f else [cut(frame) for frame in f['frames']] for f in one['facings']]
    boxes = [im.getbbox() or (0, 0, 1, 1) for f in facings if isinstance(f, list) for im in f]
    left, top = min(b[0] for b in boxes), min(b[1] for b in boxes)
    # A mirrored picture turns about the anchor, so nothing else depends on the width.
    facings = [[im.crop((left, top, *(im.getbbox() or (0, 0, left + 1, top + 1))[2:])) for im in f] if isinstance(f, list) else f for f in facings]
    d = one['density']
    return one, dict(x=one['anchor']['x'] - left / d, y=one['anchor']['y'] - top / d), facings

def pack(cells, wide=WIDE):
    """Rows of like height, two pixels apart. A sheet may be 4096 high at most."""
    x = y = high = 0
    places = {}
    for i in sorted(range(len(cells)), key=lambda i: -cells[i].height):
        w, h = cells[i].size
        if x + w > wide: x, y, high = 0, y + high + 2, 0
        places[i] = (x, y); x += w + 2; high = max(high, h)
    if y + high > 4000: return pack(cells, wide + 560)
    sheet = Image.new('RGBA', (wide, y + high))
    for i, at in places.items(): sheet.paste(cells[i], at)
    return sheet.crop((0, 0, max(places[i][0] + cells[i].width for i in places), sheet.height)), places

def smaller(facings, by):
    size = lambda im: (max(1, round(im.width * by)), max(1, round(im.height * by)))
    return [[im.resize(size(im), Image.LANCZOS) for im in f] if isinstance(f, list) else f for f in facings]

record = {}
# The players are drawn at four pixels a unit and kept at three and a half. So the field and a big picture fit in the
# memory for pictures together, and nothing has to be read again at the whistle.
PLAYERS = 3.5
def bring(name, files, density=None):
    looks, cells = {}, []
    for label, file in files:
        one, anchor, facings = trimmed(file)
        if density: facings = smaller(facings, density / one['density']); one = dict(one, density=density)
        out = []
        for f in facings:
            if isinstance(f, list):
                out.append([len(cells) + k for k in range(len(f))]); cells += f
            else: out.append(f)
        looks[label] = dict(anchor=anchor, density=one['density'], facings=out, fps=one['fps'], repeats='once' if one['repeats'] == 'once' else 'loop')
    sheet, places = pack(cells)
    rect = lambda i: dict(x=places[i][0], y=places[i][1], w=cells[i].width, h=cells[i].height)
    for one in looks.values():
        one['facings'] = [dict(frames=[rect(i) for i in f]) if isinstance(f, list) else f for f in one['facings']]
    # Made smaller, a sheet has thousands of shades. 256 look the same and take a third of the file.
    if density: sheet = sheet.quantize(256, method=Image.Quantize.FASTOCTREE, dither=0).convert('RGBA')
    webp(sheet, name)
    record[name] = dict(width=sheet.width, height=sheet.height, looks=looks)
    return sum((c.width + 16) * (c.height + 16) for c in cells)

slug = lambda t: t.lower().replace(' ', '-')
total = {}
for name, (team, body, poses) in SHEETS.items():
    total[name] = bring(name, [(p, f'{team}-{body}-{slug(CALLED.get(p, p))}') for p in poses], PLAYERS)
total['official'] = bring('official', [(p, f'official-{slug(p)}') for p in ('Stand', 'Run', 'Touchdown', 'First down', 'Stopped')])
total['ball'] = bring('ball', [('Still', 'ball'), ('Tumble', 'ball-tumble')])
numbers = sorted(p.stem for p in FROM.glob('number-*.png'))
total['numbers'] = bring('numbers', [(n, n) for n in numbers])
# What marks a star: one sheet, and for each a Look to go with Run, with Carry, and with the three pictures of Get up.
def star(names):
    looks, cells = {}, []
    for number, file in names:
        one, anchor, facings = trimmed(file)
        facings = smaller(facings, PLAYERS / one['density']); one = dict(one, density=PLAYERS)
        for pose, which, fps in (('Run', [0], 1), ('Carry', [1], 1), ('Get up', [2, 3, 4], 6)):
            out = []
            for f in facings: out.append([len(cells) + k for k in range(len(which))]); cells += [f[k] for k in which]
            looks[f'{number} {pose}'] = dict(anchor=anchor, density=one['density'], facings=out, fps=fps, repeats='loop' if fps == 1 else 'once')
    sheet, places = pack(cells)
    rect = lambda i: dict(x=places[i][0], y=places[i][1], w=cells[i].width, h=cells[i].height)
    for one in looks.values(): one['facings'] = [dict(frames=[rect(i) for i in f]) for f in one['facings']]
    webp(sheet.quantize(256, method=Image.Quantize.FASTOCTREE, dither=0).convert('RGBA'), 'stars')
    record['stars'] = dict(width=sheet.width, height=sheet.height, looks=looks)
star([('28', 'star-lamplighters-28'), ('81', 'star-lamplighters-81'), ('52', 'star-quarrymen-52'), ('24', 'star-quarrymen-24')])
# The big pictures: each on a sheet of its own, so that a scene loads only the one that it shows.
for moment, team in (('touchdown', 'lamplighters'), ('touchdown', 'quarrymen'), ('stop', 'lamplighters'), ('stop', 'quarrymen'), ('picked', 'lamplighters'), ('picked', 'quarrymen')):
    of = lambda kind: sorted(p.stem for p in FROM.glob(f'big-{kind}-{team}-*.json'))
    files = of(moment) + (of('scorer') if (moment, team) == ('touchdown', 'lamplighters') else [])
    name = f'big-{moment}-{team[0]}'
    total[name] = bring(name, [(p.split(f'-{team}-')[1], p) for p in files])
# The last kick of a match: good or missed, for either side.
for team in ('lamplighters', 'quarrymen'):
    for how in ('good', 'missed'):
        name = f'big-kick-{team[0]}-{how}'
        total[name] = bring(name, [(p, f'big-kick-{team}-{how}-{p}') for p in ('back', 'people', 'hero', 'ball', 'word')])
singles = ['posts', 'ring', 'glow', 'shadow', 'shadow-free', 'shadow-ball', 'landing', 'marker', 'line-to-gain', 'line-of-scrimmage', 'burst', 'scrape', 'trail',
    'turf-1', 'turf-2', 'turf-3', 'turf-4', 'arrow-head', 'arrow-shaft', 'shield', 'crowd-far', 'crowd-near', 'bench-lamplighters', 'bench-quarrymen',
    *[f'{kind}-{side}' for kind in ('end-zone', 'end-name', 'banner') for side in ('lamplighters', 'quarrymen')], *[f'yards-{n}0' for n in range(1, 6)],
    'board', 'note', 'card', 'card-pick', 'button-normal', 'button-over', 'button-pressed', 'bar-track', 'bar-fill', 'bar-fill-most',
    *[f'coach-lamplighters-{m}' for m in ('sure', 'thinking', 'worried', 'pleased')],
    'title', 'title-name', 'end-won', 'end-lost', 'end-comeback', 'play-power', 'play-stretch', 'call-cover-three', 'call-cover-two', 'call-stack-the-box']
for one in singles:
    if (FROM / f'{one}.json').exists(): total[one] = bring(one, [('Still', one)])
    else: print('not there:', one)
webp(Image.open(FROM / 'field-tiles.png').convert('RGBA'), 'field-tiles')
for side in ('attack', 'defend'):
    # The paper behind the cards, whole: 640 x 360 units. It is a soft pattern, so 1.25 pixels a unit are enough. (Not 1:
    # a smooth game repeats the pixels of a picture drawn at 1, up to four times each way.)
    tile = Image.open(FROM / f'paper-{side}.png').convert('RGBA').resize((40, 40), Image.LANCZOS)
    paper = Image.new('RGBA', (800, 450))
    for y in range(0, 450, 40):
        for x in range(0, 800, 40): paper.paste(tile, (x, y))
    webp(paper, f'paper-{side}')
    record[f'paper-{side}'] = dict(width=800, height=450, looks=dict(Still=dict(anchor=dict(x=0, y=0), density=1.25, fps=1, repeats='loop', facings=[dict(frames=[dict(x=0, y=0, w=800, h=450)])])))
(ART / 'pictures.json').write_text(json.dumps(record))
# Seven that draw-flat.py used to draw. It still says how large they are and hangs them from their middle.
for one in ('watch', 'count-disc', 'late-plate', 'live-good', 'live-bad', 'style-card', 'style-card-gold'):
    webp(Image.open(FROM / f'{one}.png').convert('RGBA'), one)
page = 2048 * 2048
for part in ('l-attack', 'q-defence', 'q-attack', 'l-defence', 'numbers', 'official'): print(part, round(sum(v for k, v in total.items() if k.startswith(part)) / page, 2), 'pages')
print('the rest', round(sum(v for k, v in total.items() if k in singles) / page, 2))
