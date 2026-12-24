# Credits

Personal, non-commercial project. Several inputs below forbid commercial use or redistribution,
so don't publish, upload or sell this folder or a build of it without checking each licence first.

## Animation

- **Motion-Matching** by Daniel Holden (orangeduck), MIT: <https://github.com/orangeduck/Motion-Matching>.
  `src/mm/{database,controller,math}.js` are JavaScript ports of his `database.h`, `controller.cpp` and `spring.h`,
  copied from the `motion-matching-web` project. `src/mm/gpuSearch.js`, the WebGPU search, is new here and scores the same features.
- **LAFAN1**, Ubisoft La Forge (Harvey, Yurick, Nowrouzezahrai, Pal, *Robust Motion In-betweening*, SIGGRAPH 2020),
  **CC BY-NC-ND 4.0**: <https://github.com/ubisoft/ubisoft-laforge-animation-dataset>. `public/data/database.bin` is the subset distributed with Motion-Matching.
  The running, sprinting and walking takes in `mocap/` are Daniel Holden's re-solved version, on the same terms: <https://github.com/orangeduck/lafan1-resolved>.
- **100STYLE** by Ian Mason (Mason, Starke, Komura, *Real-Time Style Modelling of Human Locomotion via Feature-Wise Transformations
  and Local Motion Phases*, 2022), **CC BY 4.0**: <https://zenodo.org/record/8127870>. The Neutral and Crouched styles are used, from
  Daniel Holden's retarget: <https://github.com/orangeduck/100style-retarget>.
- `mocap/gait.npz`, most of `public/data/motion.bin` and `motion-2.bin`: 1,082 clips from Epic Games' **Game Animation Sample** and the women's moves of **Lyra**, supplied by the project's owner.
  Epic licenses that content for use with Unreal Engine only, so check before sharing this game. Moved to our skeleton by `tools/gait_clips.py`.
- `mocap/storror.npz` (9 minutes of `motion.bin` and `motion-2.bin`, before mirroring) and `public/data/leaps.bin`: walking, running and jumping from **STORROR Parkour PRO**, extracted from the game and supplied by the project's owner.
  No licence for reuse came with it, so get permission or take it out before sharing this game. Moved to our skeleton by `tools/storror_clips.py` and `tools/leap_clips.py`.
- `public/data/parkour.bin`: vaults, climbs, wall runs, rolls and flips from **STORROR Parkour PRO** (as above) and from **Parkour Animation Set 1.1** by **Threepeat**, a paid Unity asset supplied by the project's owner.
  Neither may be passed on, so the file has to be replaced before sharing this game. Moved to our skeleton by `tools/move_clips.py`.
- Changes to all: trimmed, smoothed, partly mirrored and packed into `public/data/motion.bin` and `motion-2.bin` by `tools/mocap.py`, whose features and contacts
  follow `generate_database.py` from Motion-Matching (MIT). They no longer hold LAFAN1 unless built with `lafan`; the earlier `database.bin` does,
  and can't be shared or used commercially.
- The kick, punches and lunge in `public/data/melee.bin` are cut from LAFAN1's fight takes (Daniel Holden's re-solved version) by `tools/melee.py`, on LAFAN1's terms.
- The karambit's stance and cuts in `mocap/blade.npz` and `melee.bin` are animations of Kallari and Countess from **Paragon** (Epic Games), supplied by the project's owner.
  Epic licenses that content for use with Unreal Engine only, so check before sharing this game.
- The hard right and the uppercut come from the owner's `a_hard_punch_v1` and the Fight Animation Mocap Pack (`05_01_004_Hit_punch_R_03`); their authors' terms weren't in the files.
  All were moved to our skeleton by `tools/blade_clips.py`.
- `src/retarget.js` and `src/footik.js` come from `motion-matching-web`, extended for crouching and sliding.

## Character

- Body, face, rig, hair and clothes ("Petite") exported from **Humanoit** by Avetis Zakharyan (editor code MIT):
  <https://github.com/azakhary/humanoit>. The body, head and rig derive from **Epic Games MetaHuman** assets, under Epic's terms.
- Body skin textures: **Genesis 9**, © DAZ 3D, under the DAZ EULA (geometry not included), baked in `motion-matching-web`.
- Skin scattering is adapted from `motion-matching-web`'s `look.js`, after Eric Penner's pre-integrated skin shading.

## Anatomy

- **Atlas** (Spawn game-28): anatomical reskin, rig and art by Savi for @justdontcallmezesty. Adapted from
  **Animated Full Human Body Anatomy** by **AVRcontent** (Sketchfab `9b0b079953b840bc9a13f524b60041e4`).
- Donor parts in Atlas: **Photorealistic 3D Heart** (Sketchfab `0f45e6ebc1174e6ca51a217b2d5c051b`), the liver from
  **Photorealistic Organs for Laparoscopy** (`1495ca759cb547609ce47103e33b0218`), and the texture of **Human Eye** (`6adbd6538cd146d484c9ad950be69aa5`).
  Their authors' names weren't recorded in the source project; look them up by ID.
- `tools/anatomy.py` refits it to the MetaHuman skeleton. The section windows follow the idea of Atlas's `atlas.js`.

## Game

- **Dryline** (Spawn game-24): range layout, movement, weapon handling, recoil, gun framing tables, scoring and brass, ported in
  `src/{player,trigger,range,effects}.js` and `src/guns/`.
- Weapon models, textures, animations, recoil tables, gun sounds and muzzle/smoke sprites: the **ARC9 COD2019** pack for Garry's Mod
  (original files supplied by the project's owner). Individual authors weren't recorded there. The art and sound come from
  **Call of Duty: Modern Warfare (2019)**, © Activision / Infinity Ward, so none of it may be redistributed.
- Attachments in `public/guns/att/`: models and textures from the **Modern Warfare II (2022)** attachment library supplied by the project's owner, © Activision / Infinity Ward,
  so they may not be redistributed either. The idea of fitting parts per slot, and what they trade, follows `fittings.js` in **Dryline** (Spawn game-24). The sight glass, marks, mounting and hand poses are new here.
- **Cinder volume lab** by **zestybesty** (Spawn world `@zestybesty/cinder-volume-lab`): the smoke. `src/clouds.js` is a port of its fog simulation and lighting to WebGPU compute shaders.
- The AR-15 (`ar15.zip`) and the karambit (`karambit-knife.zip`) are models supplied by the project's owner, who handles their licences; their authors weren't recorded in the files. They were refitted by `tools/guns_new.py`.
  The M61A1's barrels, clamps and housing and the Javelin's launch unit are new; the M61A1's grips, motor, feeder and belt, and all hand motions but the karambit's, are the pack's. The AR-15's surfaces are painted by `tools/guns_paint.py`.
- Gloves: from an AKM first-person model by **BarcodeGames** (Sketchfab), refitted to the character's hands by `tools/gloves.py`.
- The spring layer in `src/guns/handling.js` is ported from `ViewModelMotion.ts` in the **notsrike** project.
- Modern Warfare screenshots in `reference/mw2019/` were only looked at while tuning light, framing and wear. Nothing in the game is made from them.
- Concrete textures: **Runway Concrete** (Sketchfab `c59eebfd164e43ba9f090d5f58db0483`) and **Damaged Concrete Wall**
  (`0d281e7933db416dafbdd854cf2fc69a`) by **CATholic**. The greybox range no longer uses them; the files are still in `public/textures/`.
- **Dryline, later version** (Spawn game-45) by **@justdontcallmezesty** with **Savi**, Spawn's assistant: the squad and its trained orders, active ragdoll, reflexes
  and footwork, smoke and decoy, punches and guard, run and side steps, sprint, crouch and jump weight, sprint streaks, top-down and shoulder views, aim assist,
  controller, training lab and drill records, movement sliders, praise lines and the plate ring. Ported in `src/squad/`, `src/{gait,boxing,strikes,feel,overhead,assist,pad,lab,tune}.js` and parts of `src/{player,trigger,body,post}.js`; data in `public/data/drills.json`.
  Its ragdoll was inspired by PhoriaSB. Its punch timing was measured from Punching, Quad Punch and Punching Bag animation files uploaded to that project; their source isn't recorded there.
  Its own notes say to keep it unpublished.
- Vest, plate, knuckle, rifle and smoke sounds: from game-45's sound files.
- Footsteps and interface sounds: generated on Spawn for Dryline.

- `public/data/props.bin`: tanks, crates, barrels, cars and other things. Those from the Toon Shooter, Zombie Apocalypse and Realistic Car kits by **Quaternius** are CC0. The air conditioners, scaffold, bicycle, bench, planter, railings, ladder, electrical box, bus stop and food stall
  come from **STORROR Parkour PRO**, extracted from the game, so they may not be passed on. All were simplified and lost their textures in `tools/props.py`.
- The squad's memory (`src/squad/grudge.js`) follows `memory.ts` of the owner's **fps-nemesis-system-simulation**. Blink is after **Dishonored**; nothing of the game is in here.
- **Wojak Sight Pic, Rail Edition** by **Sbarash**, Creative Commons Attribution: Thingiverse 6444002. Converted by `tools/wojak_sight.py`.
- Wet hit sounds `public/sounds/flesh-*`: taken from a game's files among the owner's Unity exports, not cleared for release. Replace them before sharing this.
- Source-style developer textures `public/textures/dev/`: from the owner's own collection.
- The blood is modelled on posts by **7vin** (x.com/xounotop). No code or files of theirs are in here.

## Libraries

- **three.js**, MIT: <https://threejs.org> (WebGPU renderer, bloom, GTAO contact shade, SVGF denoiser, loaders; `src/shadows.js` follows the pattern of its `CSMShadowNode`). **Basis Universal** transcoder by Binomial, Apache 2.0. **meshoptimizer** by Arseny Kapoulkine, MIT.
- **Vite**, MIT: <https://vite.dev>.
- **wasmoon** 1.16 by Gabriel Francisco and others, with **Lua** 5.4, MIT. Licence in `src/vendor/wasmoon/`.
- **Rapier** 0.12 by Dimforge, Apache 2.0. Licence in `src/vendor/rapier/`.
