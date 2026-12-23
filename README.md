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
| G | Gloves on or off |
| C | Crouch, or slide while sprinting. Press again or jump to come out early, hold to end up crouched |
| X | Dive the way you are moving. Hold X or C to stay down |
| H | Hands free, fists up: put the gun away or bring it back (R or another gun also brings it back) |
| K, middle mouse | Strike with the stock, or punch when holding a pistol. With hands free a click punches too, and quick ones chain jab, cross or hook, a lunging left and a kick |
| T, Y | Smoke and a decoy, one of each per squad fight |
| J (hold) | Aim with help: partial, lock-on or free, set in the Tab list |
| N, M | Training lab, and the drill records |
| Caps Lock | Always sprint, on or off |
| Z | Walk or run |
| V | First person, third person, over the shoulder, from above |
| Mouse | Fire, aim |
| R, F | Reload, inspect |
| Q E, wheel, Tab | Change gun, or pick from all 67 and fit attachments to the one in hand. The Tab list also has six sliders for how moving feels |
| 1 to 6 | Clothed, section, muscle, organs, skeleton, x-ray |
| O | Anatomy studio: drag to turn, wheel to zoom, W S for height |

A controller works too: sticks to move and look, triggers to fire and aim (with help), A jump, B crouch, X reload, Y inspect, bumpers for guns,
left stick in for always sprint, right stick in to dive, up for the view, down hands or gun, left gloves, right walk or run, Back studio, Start gun list. In a squad fight down throws smoke and right a decoy.

## Attachments

Tab opens the list; the gun in hand is at the top with up to five places: sight, muzzle, grip, laser and magazine. There are 44 parts for 53 of the guns
(not the minigun, the launchers, the crossbow or the pairs of pistols), each gun offers what fits it, and what you choose is remembered per gun.

- **Sights**, 13 from 1.3x to 8x. You aim through the real glass: the mark lies where the shot goes, wherever the eye is, and the gun's own sights come off.
- **Muzzle**, 9. A suppressor hides the flash, has its own sound and the squad hears it from 7 metres instead of 25. Brakes and hiders trade recoil, flash and aiming speed; the breacher hits harder with the stock.
- **Grips**, 6. The left hand really holds each one.
- **Lasers**, 4, with a dot where they point. **Magazines and drums**, 12, up to twice the rounds and slower to load.

## The squad

Echo, Kite, Rook and Vale stand on the range and leave you alone until you hit one of them. Then they radio your position, split into
point, cover, flank and watch, take turns shooting, use the targets as cover, reload, treat each other and fall back when it goes badly.
You have 100 points and lose 4 per hit. Break their sight for 12 seconds and they give up. They remember between fights whether you rush,
keep your distance or go for heads, and plan for it (in the browser's own storage). Hits push real joints: they stagger, brace, step, fall and get up.

Things that happen by themselves: rifles, machine guns and marksman rifles shoot through the targets they hide behind, with about half the damage. Rounds passing close pin them down and spoil
their aim, and theirs do the same to your hands. A hit in the arm makes them shoot worse. You can hear their boots, duller behind a wall. Flat shots ricochet, but a ricochet hurts nobody.
Guns lift out of the way of walls, and after a tactical sprint the breathing shows until you have your breath back.

## How it works

- `src/mm/` motion matching over 314,854 frames, about 87 minutes with mirrored copies. The search is a compute shader (`gpuSearch.js`).
- `tools/mocap.py` builds `public/data/motion.bin` from the clips in `mocap/`. It trims T-poses, smooths, mirrors, and marks crouched clips so standing and crouching never mix. Put more clips in the same format there and run it again.
- `src/body.js` the character: retargeting, foot IK, aiming, both hands on the gun, anatomy layers.
- `src/guns/gun.js` weapon bundles. Their hidden hand bones steer the body's own arms and fingers, so every original reload plays on the full body.
- `src/guns/finish.js` the gun materials: the pack's original colour, normal and roughness/metal maps (KTX2), plus baked shade in crevices, smudges and a barrel that glows when hot, edges rubbed bare, and highlights that widen instead of sparkling.
- `src/guns/attach.js` the attachments: what each does (`DOES`, at the top), where it sits, the glass and its marks, and how the gun lies when aiming through it. `bench.js` is the panel, `laser.js` the dot.
- `tools/attachments.py` makes `public/guns/att/` from the attachment pack and finds each gun's rails (`python tools/attachments.py guns` redoes only the guns). `node tools/bake-holds.mjs`, with the game running, fits the left hand to the grips.
- `src/melee.js` whole-body strikes from recorded motion, `public/data/melee.bin`, made by `tools/melee.py`.
- `src/guns/handling.js` weight and recoil: the gun trails the view, never stands quite still, and kicks mostly backwards; camera shake, gun kick and where the shots go are three separate things.
- `src/squad/` the squad. `squad.js` is what they see, decide and say; `orders.js` the trained choice between advancing and holding; `figure.js` the light bodies (one shared copy, three levels of detail, own skeletons); `puppet.js`, `reflex.js`, `footwork.js` the active ragdoll; `smoke.js`, `hud.js`.
- `tools/bake-squad.mjs` makes those bodies from the full one, `public/models/squad.bin`. With the game running: `node tools/bake-squad.mjs`.
- `src/boxing.js`, `src/strikes.js` the guard, the knuckle crack and the punches. `src/gait.js` the forward run, side steps and the free arm. `src/feel.js` how crouching, sprinting, jumping and punching move the view and the gun.
- `src/moves.js` the slide and the dive: pelvis and legs, kept off the floor. How far and how long is in `src/player.js`. `src/tune.js` the sliders and the short praise lines.
- `src/ballistics.js` going through thin cover, and ricochets.
- `src/overhead.js`, `src/assist.js`, `src/pad.js`, `src/lab.js` the view from above, assisted aim, the controller, and the two readouts. The numbers in the readouts were measured in game-45, not here.
- `src/range.js` the greybox range: one flat colour per job (`PAINT`, at the top, to change them), a faint metre grid, a plain sky, and softboxes that only the guns' reflections see.
- `src/shadows.js` the sun's shadow in two maps, a fine one around the hands and gun and a wide one for the range.
- `src/post.js` contact shade, focus blur when aiming, hot air over the muzzle, glow, sharpening and the film grade.
- `src/effects.js`, `src/sound.js` a muzzle flash per kind of gun, smoke, casings by calibre, and layered shots with a different tail near walls.
- `src/gloves.js` fingerless gloves, bent by the same joints as the skin. `src/noise.js` cheap noise shared by the materials.
- `src/materials.js` skin, tissue, x-ray and section shading. `src/studio.js` the anatomy viewer.
- `tools/assets.py`, `tools/anatomy.py` rebuild `public/` from the source folders. The guns' detail comes from the original ARC9 zips, in this order:
  `python -I tools/guns_hd.py [folder]` (maps, normals, 600 MB), `python tools/guns_ao.py` (crevice shade, about 6 minutes), `python -I tools/guns_data.py` (recoil, sounds, sprites). Gloves: `tools/glove_export.py` in Blender, then `tools/gloves.py`.
- `tools/grips.js` lays her hands on each gun. The original hands were 10 to 15 % bigger, so it turns the gun into a solid, then moves the palm and bends the fingers until they rest on it: trigger finger in the guard, thumb round the grip, support hand over the other one. The result is `public/guns/grips.json`. After changing hands, gloves or guns, with the game running: `node tools/bake-grips.mjs` for all of them (a few minutes), or with gun numbers for some.

Address options: `?hands` starts hands free, `?bare` without gloves, `?view=third`, `shoulder` or `top` for another view, `?solo` leaves the squad out, `?cpu` searches on the CPU, `?mocap=old` uses the earlier motion set.

The first start after a change to the shaders takes a few seconds longer while the browser compiles them.

`npm test`, with the game running, checks frame rate, all 67 guns, how the hands lie on six guns, hands free, the legs over jumps and ledges, a whole squad fight, slides, dives and sprints, cover, near misses and walls, the views with controller and assisted aim, every blow on the squad, 53 guns with a full set of attachments, and GPU search against CPU search.
`node test/motion.mjs` compares the old and new motion sets.

Not ported from the original: grenades, weapon skins, and rocket explosions (launchers fire like rifles). From game-45: the phone's touch buttons and the grey mannequin layer.
See `CREDITS.md` before sharing anything.
