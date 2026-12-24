# Dryline, local WebGPU version

A shooting range with one full body for first and third person. First person is the same body with the camera at its eyes;
there is no separate viewmodel. Needs Chrome or Edge with WebGPU.

First time, with [Node.js](https://nodejs.org) 20 or newer and Git installed:

    git clone https://github.com/whodoyouvoodooo/dryline-webgpu.git
    cd dryline-webgpu
    npm install

After that:

    npm start

| Key | |
| --- | --- |
| W A S D, Shift, Space | Move, sprint (tap Shift twice for tactical sprint, gun up: about 4 seconds of breath, the bar at the bottom shows what is left), jump |
| Space, while running, on the rooftops | Parkour: vaults, climbs, wall runs. C in the air rolls out of a fall. More below |
| Space held against a high wall, on the rooftops | Climb. W A S D along the wall, Space with a direction leaps, C lets go. More below |
| F, or a side button of the mouse, on the rooftops | The grapple, up to 45 m; a small ring shows where it will catch. Tap: she flies there and climbs on. Hold: she swings, Shift reels in, S lets out; let go or Space keeps the speed |
| U | On the rooftops: a run against the clock |
| L, the key left of 1 | Bullet time, blink (two of the mods) |
| G | Gloves on or off |
| C | Crouch, or slide while sprinting. Press again or jump to come out early, hold to end up crouched |
| X | Dive the way you are moving. Hold X or C to stay down |
| H | Hands free, fists up: the gun goes on her back, or comes back to her hands (R or another gun also brings it back) |
| K, middle mouse | Strike with the stock, or punch when holding a pistol. With hands free a click punches too, and quick ones chain jab, cross, hook or a hard right, a lunging left, and a kick or an uppercut |
| T, Y | Throw smoke, any time (one can per squad fight); a decoy, one per squad fight |
| J (hold) | Aim with help: partial, lock-on or free, set in the Tab list |
| N, M | Training lab, and the drill records |
| Caps Lock | Always sprint, on or off |
| Z | Walk or run |
| V | First person, third person, over the shoulder, from above |
| Mouse | Fire, aim. With the karambit: left cuts, right stabs |
| R, I | Reload, inspect; on the range F inspects too (the karambit spins on her finger, two ways in turn) |
| B | Fire selector: semi or auto, on the AR-15 and every rifle and submachine gun that has one. Each gun remembers its setting |
| Q E, wheel, Tab | Change gun, or pick from all 70 and fit attachments to the one in hand. The Tab list also has six sliders for how moving feels |
| 1 to 6 | Clothed, section, muscle, organs, skeleton, x-ray |
| O | Anatomy studio: drag to turn, wheel to zoom, W S for height |

### Controller

Plug one in and press a button: the start screen, the hints and the button names follow it (Xbox, PlayStation or Nintendo). Names here are Xbox's.

| Button | Does | Held |
| --- | --- | --- |
| Left stick, right stick | Move, look | |
| RT, LT | Fire, aim | |
| A | Jump, vault, climb | Keeps vaulting and climbing while running |
| B | Crouch, or slide while sprinting. On a wall: let go | Dive |
| X | Reload | Inspect the gun |
| Y | Next gun | Hands free, or gun |
| LB | Grapple on the rooftops, blink on the range | Swing |
| RB | On the rope: reel in. In a squad fight: smoke. Else blink | In a squad fight: decoy |
| Left stick pressed | Sprint until the stick is let go; twice for the tactical sprint | |
| Right stick pressed | Punch, or strike with the gun | |
| Up, Down | Change the view, fire mode | See inside the body, gloves |
| Left, Right | Gun before, bullet time | Walk or run, the timed run (drill records on the range) |
| Menu, View | Guns and settings, anatomy studio | View: training lab |

Assisted aim is always on with a controller, with nothing to hold: near a target the view slows and goes along with it while a stick is in use, and aiming draws the sights towards it. It never turns the view when your thumbs are off the sticks, and never with a mouse. Its strength, down to none, is in the Menu list.
That list also has look speed, flipped up and down, always sprint, rumble, the whole layout, and a button for each of the rarer actions. In a panel, arrows or the left stick move about, the bumpers go from heading to heading, A presses, B closes.
The rooms have their own few buttons, listed on their start screen.

## Three places

The start screen links to them.

- **The range**, with the squad. On the left stands a ruin that breaks.
- **Endless rooftops** (`?map=rooftops`, add `&seed=7` for a certain city). Grey is building; orange is for running: planks, steps, vaults, walls. The city goes on for ever and the same seed always gives the same one.
  Falling puts you back on the last roof. Tab has the seed, sliders for heights, gaps and clutter, and buttons that save the blocks around you as GLB, OBJ, JSON, JavaScript or Roblox Luau. Cars drive in the streets below. There is no squad here.
- **Rooms** (`/liminal.html`), a page of its own: a hut with a hall in it, which has a hut with a hall in it; a tunnel three metres long outside and forty inside; a corridor without an end.
  Wheel up is a dolly zoom: the camera backs away while the view narrows, so what you look at keeps its size and everything behind it swells. It needs room behind you. Wheel down is a fisheye. The flashlight has weight and trails your aim;
  hold the right mouse button to swing it by hand.

## Parkour, climbing, the grapple and runs

Parkour and the rope belong to the rooftops. The range keeps its own plain movement: walk, sprint, jump, crouch, slide and dive. To try one place with the other's movement, add `&moves=parkour` or `&moves=classic` to the address.

Press Space while you run at something, or hold it. She takes things from any side, at a slant and close to a corner, and carries on the way you are looking, about as fast as she came. What stands ahead decides the move: up to 1.3 m she vaults it, up to 1.9 m she goes over it at a run, up to 3.7 m she climbs; along a wall she runs on it, and Space again jumps off.
In the air she grabs an edge within reach. Out of a run she rolls when she comes down from more than about 2.7 m, and C just before landing rolls from less; standing still, a long fall costs a moment. A wall met at a slant turns her along it. With a gun in hand one hand stays on it. Space again high in the air is a flip: forward, sideways with A or D, back with S. All of it is recorded motion with hands and feet fitted to the real edges.
On the rooftops Tab switches parkour off, or only the turning of the view in rolls and flips.

A gun put away hangs on her back: long guns on a sling, pistols at the small of the back. It has weight, so it swings as she runs, jumps and lands.

**Climbing.** Jump at a wall that is too high for a single move and keep Space held: she takes hold and climbs, up, down and along it, round outer and inner corners, over ledges and boxes that stand out. Each hand and foot keeps its hold until the body has left it behind. Space with W, A or D leaps to the next holds; Space with S, or while you look away from the wall, jumps off it. At the top, W takes her over the edge,
or up to stand on it when it is only an edge. Falling along a wall, W catches it again. Crouched and slowly over a roof's edge, she turns round and hangs from it.

**Balancing.** On anything narrow with a drop on both sides (parapets, walls, the tops of signs, pipes) she keeps to the middle, one foot before the other, arms out when they are free, and leans against every wobble. Speed and turning make it worse, crouching helps. Coming down on it hard from the side she slips, and catches the edge. To step off, hold a key across it for a moment, or jump. Falling almost onto something narrow, she is helped the last bit.

**In the air** she keeps the speed she took off with, and the keys only bend her path. She tips into it, and on a long fall arms and legs go round.

The grapple works on any wall or edge in reach, and prefers an edge close to where you look. The rope bends round one corner after another, and comes free again on the way back. On the rooftops **U** sets out ten posts of light over the roofs. The clock starts when you move, the best time is kept for each start and city, and your best run goes along as a ghost.

## Breaking things, blood, and mods

- **Glass** cracks where a round goes through and comes down after a few. At a run you go straight through it. Three panes stand at the left of the range; the roofs have screens and skylights.
- **Fuel barrels and gas tanks** burn where they are hit and go off a moment later, together with what stands next to them.

- **The ruin** is cut where you hit it, into pieces that fit together exactly. Shots chip and punch holes that you can shoot through, blasts throw pieces, and what nothing holds up falls. Tab puts it back.
- **Blood** leaves in strands that stretch and tear, runs down walls, spreads into pools, and is smeared and carried off by feet. The amount is in the Tab list.
- **The weapon box**: look at a weapon and a frame slides onto it with its name. Tab turns it off.
- **At a wall in third person** the gun is tucked in. Rounds always leave the barrel; if something stands between it and the middle of the screen, a small orange cross shows where they will really hit.
- **Mods** in Lua: guns, things in the world, rules. Four come with the game, among them bullet time and blink. See [MODDING.md](MODDING.md). What is planned is in [ROADMAP.md](ROADMAP.md).

## Attachments

Tab opens the list; the gun in hand is at the top with up to five places: sight, muzzle, grip, laser and magazine. There are 45 parts for 54 of the guns
(not the minigun, the M61A1, the karambit, the launchers, the crossbow or the pairs of pistols), each gun offers what fits it, and what you choose is remembered per gun.

- **Sights**, 14 from 1.3x to 8x. You aim through the real glass: the mark lies where the shot goes, wherever the eye is, and the gun's own sights come off.
- **Muzzle**, 9. A suppressor hides the flash, has its own sound and the squad hears it from 7 metres instead of 25. Brakes and hiders trade recoil, flash and aiming speed; the breacher hits harder with the stock.
- **Grips**, 6. The left hand really holds each one.
- **Lasers**, 4, with a dot where they point. **Magazines and drums**, 12, up to twice the rounds and slower to load.

## From above

V, or `?view=top`. The camera leans toward the pointer, and further while you aim. The reticle opens with the gun's real spread; the ring round it is the magazine, and fills up
again as you reload. It turns orange over an enemy, and a small cross shows where cover stops the shot short. You see only what she sees: the floor behind walls is shaded and people there
are hidden, though a `?` stays for a few seconds where one was last seen, and close footsteps show as rings. A red line grows from anyone about to fire at you. Sprinting, she
looks where she runs until you aim or fire.

## Smoke and rockets

Smoke fills the space it is given: it flows round cover, casts and takes shadow, and shots, blasts and people open holes in it. It hides you from the squad and them from you.
Rockets and grenades fly, trail smoke, and go off with a fireball, dust, soot on the walls, a flash and a shake; the blast hurts the squad. The Javelin climbs and comes down on what you aimed at.

## The squad

Echo, Kite, Rook and Vale stand on the range and leave you alone until you hit one of them. Then they radio your position, split into
point, cover, flank and watch, take turns shooting, use the targets as cover, reload, treat each other and fall back when it goes badly.
You have 100 points and lose 4 per hit. Break their sight for 12 seconds and they give up. They remember between fights whether you rush,
keep your distance or go for heads, and plan for it (in the browser's own storage). Hits push real joints: they stagger, brace, step, fall and get up.

They also remember you, each for himself or herself: how often you put them down and with what, who watched, how often they got you. It earns them a name ("Kite the scarred", "Rook your bane"), a line when you meet again,
up to a third less damage from what they know best, and a steadier hand. Tab shows it and makes them forget.

Things that happen by themselves: rifles, machine guns and marksman rifles shoot through the targets they hide behind, with about half the damage. Rounds passing close pin them down and spoil
their aim, and theirs do the same to your hands. A hit in the arm makes them shoot worse. You can hear their boots, duller behind a wall. Flat shots ricochet, but a ricochet hurts nobody.
Guns lift out of the way of walls, and after a tactical sprint the breathing shows until you have your breath back.

## How it works

- `src/mm/` motion matching over 503,923 frames, 140 minutes of walking, running, sprinting and crouching: starts, stops, reversals, side steps and turns, from either foot. The search is a compute shader (`gpuSearch.js`).
- `tools/mocap.py` builds `public/data/motion.bin` and `motion-2.bin` (one file cut in two, as GitHub takes none over 100 MB) from the clips in `mocap/`. It trims T-poses, smooths, mirrors, and marks crouched clips so standing and crouching never mix. Put more clips in the same format there and run it again. The LAFAN1 takes are
  left out unless you add `lafan`: feet slide less without them.
- `tools/gait_clips.py` puts movement recorded on Unreal's mannequins on our skeleton (`mocap/gait.npz`), read from FBX files by `tools/blend_moves.py`.
- `tools/storror_clips.py` does the same for Storror's motion capture (`mocap/storror.npz`), read by `tools/psa_moves.py`. `tools/check_clips.py` measures every stretch on her skeleton first (sliding or uneven feet, jerks, knees bent the wrong way, frozen or doubled-over poses) and faulty ones are left out: 123 of 168 went in.
- `src/leaps.js` recorded jumps over the running body, `public/data/leaps.bin`, made by `tools/leap_clips.py`. How high and how far she jumps is still up to `src/player.js`; the clip is stretched over the flight she has. Backwards, a running jump plays in reverse.
- `src/parkour.js` parkour: what stands ahead, which recorded move fits it, and hips, hands and feet along the way. The clip and the frame it starts on are picked by where her legs are, how fast they move and how far off the edge is; afterwards the running picks up on the same foot. `public/data/parkour.bin` is made by `tools/move_clips.py`, after `tools/blend_pack.py` has read the clips.
- `src/holster.js` the gun on her back: two points on springs, with gravity, stopped by her back, and a sling fitted to her clothes.
- `src/climb.js` free climbing, `src/balance.js` narrow things, `src/air.js` the way through the air. The poses are worked out as she goes and need no recordings. Recorded ones can be laid underneath: give a clip in `tools/move_clips.py` one of the kinds `climbidle`, `climbup`, `climbdown`, `climbside` (to her right; the other side is mirrored), `hangidle` or `climbleap`, for example
  `'MyClimbUp':('climbup',0,40,0,40,0,0,0,None,None)`, and run it again. Only how the joints turn is used; hands and feet still go to the holds. `test/climb.mjs` checks all of it.
- `src/rope.js`, `src/route.js` the grapple and the timed runs. `src/glass.js` panes and their pieces, `src/fuel.js` what goes off, `src/squad/grudge.js` what the squad remembers of you.
- `src/props.js` the 46 things with a shape of their own, `public/data/props.bin`, made by `tools/props.py`. They have no textures and take on the look of the place. `src/traffic.js` the cars.
- `src/body.js` the character: retargeting, foot IK, aiming, both hands on the gun, anatomy layers.
- `src/guns/gun.js` weapon bundles. Their hidden hand bones steer the body's own arms and fingers, so every original reload plays on the full body.
- `src/guns/finish.js` the gun materials: the pack's original colour, normal and roughness/metal maps (KTX2), plus baked shade in crevices, smudges and a barrel that glows when hot, edges rubbed bare, and highlights that widen instead of sparkling.
- `src/guns/attach.js` the attachments: what each does (`DOES`, at the top), where it sits, the glass and its marks, and how the gun lies when aiming through it. `bench.js` is the panel, `laser.js` the dot.
- `tools/attachments.py` makes `public/guns/att/` from the attachment pack and finds each gun's rails (`python tools/attachments.py guns` redoes only the guns). `node tools/bake-holds.mjs`, with the game running, fits the left hand to the grips.
- `src/melee.js` whole-body strikes from recorded motion, `public/data/melee.bin`, made by `tools/melee.py`.
- `src/guns/irons.js` where each gun's own sights line up, measured from its model.
- `src/knife.js` the karambit: grip, idle, draw, spins and cuts, all done by the hand and its fingers. `tools/blade_clips.py` puts the recorded knife moves and two punches
  on our skeleton (`mocap/blade.npz`, from FBX files by way of `tools/blend_anim.py`), and `tools/melee.py` packs them.
- `tools/guns_paint.py` paints the AR-15 by its shape: coats, worn edges, scratches and lettering.
- `tools/guns_new.py` builds guns 63's launch unit, 67, 68 and 69 (AR-15, M61A1, karambit); `tools/blend_mesh.py` gets models out of Blender for it. The notes at the top say how to run them.
- `src/clouds.js` the smoke and fire: a small fluid simulation in compute shaders. `src/rockets.js` rockets, grenades and smoke cans in flight, and what happens where they land.
- `src/sight.js` what can be seen from where she stands, for the view from above.
- `src/guns/handling.js` weight and recoil: the gun trails the view, never stands quite still, and kicks mostly backwards; camera shake, gun kick and where the shots go are three separate things.
- `src/squad/` the squad. `squad.js` is what they see, decide and say; `orders.js` the trained choice between advancing and holding; `figure.js` the light bodies (one shared copy, three levels of detail, own skeletons); `puppet.js`, `reflex.js`, `footwork.js` the active ragdoll; `smoke.js`, `hud.js`.
- `tools/bake-squad.mjs` makes those bodies from the full one, `public/models/squad.bin`. With the game running: `node tools/bake-squad.mjs`.
- `src/boxing.js`, `src/strikes.js` the guard, the knuckle crack and the punches. `src/gait.js` the forward run, the free arm, and level side steps for first person (from outside, the recorded ones play). `src/feel.js` how crouching, sprinting, jumping and punching move the view and the gun.
- `src/moves.js` the slide and the dive: pelvis and legs, kept off the floor. How far and how long is in `src/player.js`. `src/tune.js` the sliders and the short praise lines.
- `src/ballistics.js` going through thin cover, and ricochets.
- `src/overhead.js`, `src/assist.js`, `src/pad.js`, `src/lab.js` the view from above, assisted aim, the controller, and the two readouts. The numbers in the readouts were measured in game-45, not here.
- `src/range.js` the greybox range: one flat colour per job (`PAINT`, at the top, to change them), a faint metre grid, a plain sky, and softboxes that only the guns' reflections see.
- `src/rooftops.js` the endless city, worked out block by block from the seed; `src/export.js` saves it to a file. The five textures in `public/textures/dev/` are fitted to each box.
- `src/liminal/` the rooms page. `world.js` is the rooms and which door leads where; after changing it run `node tools/bake_rooms.mjs` (about a minute), which works out the light. Until then the page does it itself while you walk. `lens.js`, `torch.js`, `ears.js` are the camera, the flashlight and the sound.
- `src/carve.js` cuts solids exactly, `src/breakables.js` decides what breaks, holds and falls (Rapier moves the pieces).
- `src/blood/` the strands, the wet surfaces and what joins them. `src/barrel.js` where the rounds go in third person, `src/spot.js` the weapon box.
- `src/mods/` the Lua side: `prelude.lua` is what a mod sees, `mods.js` the game's side of it, `arsenal.js` added guns. Lua runs in `src/vendor/wasmoon`.
- `src/shadows.js` the sun's shadow in two maps, a fine one around the hands and gun and a wide one for the range.
- `src/post.js` contact shade, focus blur when aiming, hot air over the muzzle, glow, sharpening and the film grade.
- `src/effects.js`, `src/sound.js` a muzzle flash per kind of gun, smoke, casings by calibre, and layered shots with a different tail near walls.
- `src/gloves.js` fingerless gloves, bent by the same joints as the skin. `src/noise.js` cheap noise shared by the materials.
- `src/materials.js` skin, tissue, x-ray and section shading. `src/studio.js` the anatomy viewer.
- `tools/assets.py`, `tools/anatomy.py` rebuild `public/` from the source folders. The guns' detail comes from the original ARC9 zips, in this order:
  `python -I tools/guns_hd.py [folder]` (maps, normals, 600 MB), `python tools/guns_ao.py` (crevice shade, about 6 minutes), `python -I tools/guns_data.py` (recoil, sounds, sprites). Gloves: `tools/glove_export.py` in Blender, then `tools/gloves.py`.
- `tools/grips.js` lays her hands on each gun. The original hands were 10 to 15 % bigger, so it turns the gun into a solid, then moves the palm and bends the fingers until they rest on it: trigger finger in the guard, thumb round the grip, support hand over the other one. The result is `public/guns/grips.json`. After changing hands, gloves or guns, with the game running: `node tools/bake-grips.mjs` for all of them (a few minutes), or with gun numbers for some.

Address options: `?moves=parkour` or `classic` for the way she moves, `?hands` starts hands free, `?bare` without gloves, `?view=third`, `shoulder` or `top` for another view, `?solo` leaves the squad out, `?cpu` searches on the CPU, `?mocap=old` uses the earlier motion set.

The first start after a change to the shaders takes a few seconds longer while the browser compiles them.

`npm test`, with the game running, checks frame rate, all 70 guns, every button of a controller, how the hands lie on six guns, hands free, the legs over jumps and ledges, the recorded jumps, a whole squad fight, slides, dives and sprints, cover, near misses and walls, the views with controller and assisted aim, every blow on the squad, 54 guns with a full set of attachments, and GPU search against CPU search.
Also the blood, the mods and what they may not do, breaking, every parkour move from several speeds, things met at any angle and corner, how much speed each move keeps, the gun on her back, glass, barrels, the rope, the squad's memory, runs, where rounds go in third person, the rooftops and their exports, and the rooms with every door. It runs four parts at a time; `npm test -- 2 rooms roofs` runs two at a time and only those.
`node test/motion.mjs` runs her round a course and measures how well she follows and how much her feet slide. Add `epic`, `before` or `first` to try parts of the motion set, or `no-` and part of a clip's name to leave those out.

Not ported from the original: hand grenades and weapon skins. From game-45: the phone's touch buttons and the grey mannequin layer.
See `CREDITS.md` before sharing anything.
