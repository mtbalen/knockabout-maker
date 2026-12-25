# 09. Car

Follows the brief. The thirteenth trait: **v1**, built with a racing game. 03 owns the runtime it joins, 02 the rules. Everything is **v1** unless marked **later** or **no**.

**Car** is a mover for anything that has a front and must turn to change direction: a car, a boat, a tank, a sledge, a trolley, a snail. It is arcade driving, with one body, a heading and sideways grip. There are no wheels, gears, damage or suspension: **no**.

It works seen from above and in isometric scenes. In documents and rules its name is `car`.

## 1. Settings

A maker who adds Car to a picture and presses Play can drive at once.

| Setting | Rule name | Default | Range |
|---|---|---|---|
| Controlled by | `controlledBy` | Player 1 (also Player 2, Rules) | |
| Steering | `steering` | Automatic (also The wheel, Point the way) | |
| Goes by itself | `goesByItself` | off | |
| Top speed | `topSpeed` | 200 px/s | 0 to 1000 |
| Speed up | `speedUp` | 220 px/s² | 0 to 5000 |
| Slow down | `slowDown` | 110 px/s², with nothing pressed | 0 to 5000 |
| Brakes | `brake` | 420 px/s² | 0 to 5000 |
| Reverse speed | `reverseSpeed` | 70 px/s; 0 is no reverse | 0 to 1000 |
| Turning | `turnRate` | 200 degrees/s | 0 to 720 |
| Grip | `grip` | 700 px/s² | 0 to 5000 |
| Slide control | `slideControl` | `action1`: that button of whoever controls the Car (also `action2`, any one control, or off) | |
| Grip while sliding | `slideGrip` | 70 % | 0 to 100 |
| Weight | `weight` | 100 | 1 to 1000 |
| Bounce | `bounce` | 25 % | 0 to 100 |
| Bumps other Cars | `bumpsCars` | on | |
| Speed here | `speedHere` | 100 % | 0 to 300 |
| Grip here | `gripHere` | 100 % | 0 to 300 |

The editor shows the first ten and folds the rest under "More". `speedHere` and `gripHere` are for the ground (section 4).

**Measured with the defaults:** 90 % of top speed in 0.8 s over 78 px; a stop from top speed in 0.5 s and 46 px; a full circle 176 px across. A right-angle turn needs 89 px of room at full speed, 57 if you brake first, and about 75 with the slide control, which is also a little quicker. So a road 128 px wide can be driven flat out by someone good, and with a touch of brake by anyone.

## 2. Two ways to steer

| | Left and Right | Up | Down |
|---|---|---|---|
| **The wheel** | Turn left or right, as seen from the driver's seat | Go | Brake, then reverse |
| **Point the way** | The Car turns to the direction you push and drives that way. Further is faster | | |

**Automatic** uses the wheel for keys and a d-pad, and points for a stick, on a gamepad or on the screen. The input frame already tells them apart: controls held, or analogue axes. If both are used, the stick wins. Automatic is the default because each suits its device: eight arrow directions are too few to point along a bend, and a thumb cannot hold two buttons and steer.

- **Pointing follows the screen.** In an isometric scene the push is turned back into a ground direction with the exact inverse of the projection: `(x, y) = (sy + sx / 2, sy - sx / 2)`. So pushing along a road as drawn drives along it. Top-down Mover turns its input by 45° instead, which for a road along the tiles is 18° out. That suits eight-way walking. It is wrong here.
- **Goes by itself** holds *go* whenever nothing is pressed. With the wheel, Left and Right are then enough: one hand, or two switches.
- Pointing never reverses. Nose against a wall, push away from it and the Car turns on the spot.
- Mouse and finger: use the action *drive towards pointer x, pointer y* (section 6).

## 3. The step

Each Car has, besides position and velocity: `heading` in degrees; `steer`, from -1 to 1; and, for computer drivers, `stuck`, `backing` and its last position. All are in the hash and the snapshot. `sin`, `cos` and `direction` are from `kmath`. `signed(a, b)` is the turn from a to b, from -180 to 180. `toward(v, t, d)` moves v to t by at most d. `clamp01` keeps to 0 to 1. `dt` is 1/60.

**Phase 2.**

```
limit = topSpeed * speedHere / 100
f = (cos heading, sin heading)                      # forward; side is (-f.y, f.x)
vf = v . f

# What is wanted: want (-1..1), target speed, rate
wheel:  want = right - left
  go         target = limit * go           rate = vf < 0 ? brake : speedUp
  down       if vf > 0: target = 0,        rate = brake
             else target = -reverseSpeed,  rate = speedUp
  neither    target = 0                    rate = slowDown
point, towards angle A with power P (0..1):
  e = signed(heading, A);  a = |e|
  want = clamp(e / 30, -1, 1)
  target = limit * P * (1 - 0.6 * clamp01((a - 30) / 90))         # lift off for a corner
  rate = vf < target ? speedUp : a > 30 ? brake : slowDown
P = 0 is the wheel with nothing pressed
if vf > limit: rate = max(rate, 0.7 * brake)        # slow ground drags; it does not stop you dead

# Turning
steer = toward(steer, want, 10 * dt)                # full lock in 0.1 s
g = clamp01(|vf| / (0.3 * topSpeed));  if pointing and P > 0: g = max(g, 0.4)
slip = |v| < 20 ? 0 : |signed(heading, direction(v))|
turn = turnRate * (1 - 0.35 * clamp01(|vf| / topSpeed)) * (sliding control held ? 1.35 : 1)
if vf >= 0: turn = turn * (1 - 0.8 * clamp01((slip - 30) / 30)) # a slide does not become a spin
back = vf < 0 and (wheel or backing) ? -1 : 1
heading = wrapDegrees(heading + steer * turn * g * back * dt)

# Speed along and across the new heading
f, side from the new heading;  vf = v . f;  vs = v . side
vf = toward(vf, target, rate * dt)
vs = toward(vs, 0, grip * gripHere / 100 * (sliding control held ? slideGrip / 100 : 1) * dt)
v = f * vf + side * vs
```

If `topSpeed` is 0, the two divisions by it count as 0.

**Why it slides.** Turning the nose leaves some of the old speed pointing sideways. Grip removes up to `grip × dt` of it each step. At 200 px/s and full lock, turning makes about 450 px/s² of it, so 700 holds. On ice at 30 % grip it does not, and the Car drifts wide. Nothing is random and nothing is scripted.

**Phase 3.** The per-axis sweep of 03, section 5. On a blocked axis the speed becomes `-speed × bounce / 100`. Then **the nose is helped along the wall**: with w the wall's direction nearer to the heading, if `|signed(heading, w)|` is below 80 and the Car was going forward, the heading turns towards w by up to 300 degrees/s. Without this, beginners stick to walls, and so did the computer drivers. If both axes are blocked, use the second.

A million steps of random driving through scattered blocks never ended inside one.

**Computer drivers get unstuck.** Only when controlled by rules and driven by an action: each step that moves the Car less than 0.25 px adds 1 to `stuck`, and any other step takes 1 away, down to 0. At 40, it backs away for 36 steps at `reverseSpeed`, steering the other way, and starts again.

## 4. Ground: ice, mud, snow, boost

A surface is two settings, `speedHere` and `gripHere`, changed by a rule. The Car's own top speed and grip are never touched, so nothing needs putting back by arithmetic.

> When Cars is touching Mud, do set Cars' Car speedHere to 50. *Otherwise,* set it to 100.

With several Cars, put both halves inside "for each Cars", as 02 explains, or set every Car to 100 first: the last setting in a step wins. Settings act on the next step.

For a surface laid in squares, choose the nearest: *when Cars is touching Ground, and choose the nearest Ground to Cars, only when it starts*. That gives the square under the middle of the Car, once for each square entered. The racing game does everything this way.

`speedHere` of 150 is a boost pad. Leaving it, the Car eases back at 0.7 of its brakes.

**Surfaces painted as tiles: later.** They would need a field on each tile. Things do the job, and unlike tiles they can wear away.

## 5. Bumping

**Solids and `full` blocks** stop a Car as above. In isometric scenes heights count as usual, so a Car passes under a bridge.

**Other Cars.** After all movers have moved, in phase 3, every pair of Cars with this on whose footprints and heights overlap is taken once, in order of lower Serial, then higher. Both count as circles, with half the smaller side of the shape as radius.

```
n = from a to b, length 1 (or (1, 0) if they are in the same place)
over = ra + rb - distance;  W = weight a + weight b
sweep a by -n * over * weight b / W,  sweep b by n * over * weight a / W    # walls still stop them
rel = (vb - va) . n
if rel < 0: k = -1.25 * rel / W;  va -= n * k * weight b;  vb += n * k * weight a
```

One pass a step. A tight pack takes a few steps to settle, which looks like jostling. The pair counts as touching for that step, though pushing apart has ended the overlap, so `copy.touches` works. Heading is not changed. A Car and any other mover pass through each other unless a rule says otherwise.

Use a **circle** for a Car's shape, about its half width. Shapes do not turn, so a long box would catch on things to the side of it. Noses then overlap a little in a queue; at this scale it reads as contact.

## 6. In rules

**Readings:** `heading` (degrees), `forwardSpeed` (px/s, negative in reverse), `sliding` (sideways px/s, never negative).

| Id | Sentence | Kind |
|---|---|---|
| `car.isSliding` | [who: Van] is sliding | O. `sliding` is above 40 |
| `car.isReversing` | [who: Van] is reversing | O. `forwardSpeed` is below -5 |
| `car.hitsHard` | [who: Van] hits something hard | M. Stopped by a Solid or block at 80 px/s or more on that axis |
| `car.driveTowards` | drive [who: Taxi] towards [target: Van]⌖ at [power: 100] % power | action |
| `car.driveTo` | drive [who: Taxi] towards [x: 100], [y: 40] at [power: 100] % power | action |

Both actions feed *point the way* for the next step only, in place of keys and stick, for any Car. Asked for every step, they are a driver. The last one in a step wins. Without one, a Car controlled by rules slows to a stop. `power` is limited to 0 to 100. If the target is where the Car already is, power is 0.

All settings can be read and set, as with any trait.

**What other words do to a Car**

| Word | Effect |
|---|---|
| `[van.direction]` | The way it is travelling, as for every Copy. In a slide or in reverse this is not the heading |
| `[van.facing]`, `[van.angle]` | From the heading |
| *Ahead* in create and move | Along the drawn facing, as 02 says |
| *Launch* | A shove: sets the velocity, not the heading. Used in full for one step; then the Car's own grip and brakes take over |
| *Turn to face*, *point at* | Set the heading, and leave the velocity, so a moving Car slides |
| *Stop* | Velocity and steer become 0 |
| *Send home*, *appears* | Heading is the angle, or the facing, it was created with |
| Switching to Car from another mover | Velocity is kept. Heading is its direction if it moves at 5 px/s or more, else its facing |

## 7. Computer drivers

No path-finding and no racing trait. A rival is a Car controlled by rules, and one action.

- **A chase:** always, drive Police towards Van.
- **A lap:** unseen *Posts*, each with a Number and the next Number. *Choose the nearest Post to Rivals* says where each one is; the Post after it is where to drive. This was the third design tried. Two others, which remembered the next Post, left drivers stuck behind corners when they were pushed off course. This one remembers nothing, so it recovers from anything.
- **Character** comes from settings and Values: how far to the left they keep, whether they take short cuts, how fast they are in mud.

Put a Post on each corner, one within 4 squares after it, and no more than 6 squares apart. The ready-made *Rival car* suggests this in its note. In the racing game's simulation, all 10,800 rival drives finished.

**Follow a path drawn on the Stage: later.** It would be easier still, but 02's paths are measured from where each Copy starts, so four cars on a starting grid would follow four shifted roads.

## 8. How it looks

A Car's **facing comes from its heading, not from its movement**. Otherwise a sliding or reversing Car would show its side.

| | Isometric | Flat, from above |
|---|---|---|
| One facing | Always looks the same way. Refuse to suggest it | **Best.** The picture is turned to the exact heading. One drawing |
| Eight | Up to 22.5° out. Over 12° out for 23 % of a simulated race. Seen as crabbing in bends, then a jump | The same |
| **Sixteen** | Up to 11.25° out | Not needed |

**Recommendation: add sixteen facings to v1, for isometric vehicles.** Eight is fine for a snail, a tank or a first try, and undrawn facings use the nearest drawn one, so a maker can start with eight and add the rest.

**The cost.**

- *Rendered from a model:* nothing to draw. Twice the pictures. Six vehicles of 2 frames are 192 pictures instead of 96. At 4 picture pixels per unit they take about 50 MB of graphics memory, three of the six pages 03 allows a scene. Their size on disk is not measured.
- *Drawn by hand:* mirroring helps. In an isometric view a facing and its mirror are the ground angles A and 90 - A. So eight facings need 5 drawings and sixteen need 9. Mirroring also flips the light, so our own sets render all sixteen.
- Entry i is for direction i × 22.5. The anti-flicker margin of 5° in 03 becomes 2.5° for sixteen, as the steps are half as wide.
- Characters keep eight. Sixteen is offered under "More facings" and suggested when a Look belongs to a Thing with Car.

**Shadows** come from 03. **Skid marks** left on the ground: **later**; *when Van is sliding, at most every 0.05 seconds, create Skid at Van*, with Fades, does it now.

**Rolling sound** is not a Car setting. It is the sound of a Look (02, section 1), played *by speed* with `fullSpeed` at the Car's top speed; 03, section 9, gives pitch, volume and limits. The same field gives footsteps and machines. A Car waiting on the grid therefore ticks over, and a Look without a sound is silent.

## 9. With other traits

| With | Result |
|---|---|
| Another mover | Only one is on, as always |
| Solid, One-way Ledge | Refused, as for Chaser |
| Camera Target | Works. Look ahead of 40 to 60 px helps |
| Screen Wrap | Works. Keeps heading and speed. In isometric scenes, at the ground's edges only |
| Draggable | Holding suspends it. On release, velocity and steer are 0; heading is kept |
| Fades | Works |
| Hop and drop | Works by action. In the air, grip and turning are 0 and `target` is the present speed, so it flies straight |
| Path Follower that is Solid | Pushes and carries it, as it does any mover |

It keeps going past the edge of the scene unless walls or *keep inside the scene* stop it. The same input along the tiles gives the same positions in flat and isometric scenes, except where *point the way* or *on screen* is used.

## 10. Cost

Two `sin`, two `cos` and one `direction` for each Car in each step, and one sweep. The prototype took 0.013 ms a step for five Cars and a race model, in Node on the development Mac. That is not the runtime. Ordinary limits apply; 03's 1,000 moving Copies includes Cars.

## 11. Tests

| # | Case | Result |
|---|---|---|
| 1 | Defaults, *go* held from rest | 180 px/s on step 50 or within one of it |
| 2 | Top speed, Down held | Stops on step 29 or within one, then reverses to 70 |
| 3 | Full lock at top speed | Holds: `sliding` is 0 at the end of each step. At `gripHere` 30 it slides |
| 4 | Enter `speedHere` 55 at 200 px/s | About 0.3 s to come down to 110. Never at once |
| 5 | Stick pushed along a drawn road, isometric | Heading settles exactly along the tiles |
| 6 | Glancing wall, 10° to 79° | Runs along it. Head on: stops, and a push away frees it |
| 7 | Weight 220 meets 80 | The light one moves 220/300 of the overlap. Same result with creation order swapped, mirrored |
| 8 | Two Cars in the same place | They part along x |
| 9 | Pushed into a wall by another Car | Never inside it |
| 10 | Slide, reverse, launch | Facing shows the heading, `direction` the travel |
| 11 | Random input for a million steps among blocks | Never inside a block; no `NaN` |
| 12 | Snapshot in mid-slide and while backing; restore | Same hashes |
| 13 | The racing game's three tracks, 50 seeds | Every rival finishes |
| 14 | Its Look with and without a sound | Same hashes |

## 12. Tested and not tested

**Prototyped** in Node with the runtime's `kmath`: sections 3 and 5 on square blocks, the unstuck rule, `speedHere` and `gripHere`, and drivers as in section 7. The prototype gave every Car the unstuck rule, test players included. Its picture turned sixteen ways in one still frame.

**Not tested:** stick input through the projection, goes by itself, launching, hopping, moving Solids, sixteen facings in motion, sound, and how any of it feels in the hand.

**Open questions**

| Question | Recommended answer |
|---|---|
| Is Automatic steering a surprise when a player changes device? | No. Each device then does what it does in other games. Watch for it with keys in isometric scenes, where the wheel is hard while driving towards you. If so, suggest Point the way |
| Is the help along walls too strong for a tidy driver? | Keep it. Lower 300 degrees/s before removing it |
| Do 8 facings look bad enough to need 16? | I think so. Render one van both ways and look, before building the rest |
