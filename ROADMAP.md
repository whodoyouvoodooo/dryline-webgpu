# What comes next

Your list, in the order I would build it. Single player only: no replication, no server code, nothing written "in case". One person playing means the game can slow time,
spend the whole graphics card on one view, and simulate only what is near you.

"Start from" names what is already in this game or on your drives. I looked at the folders and their file lists; I have not read most of that code closely.

| | What | Size | Waits for |
| --- | --- | --- | --- |
| 1 | Jiggle on hair and body | small | |
| 2 | Rope swinging: done. Left: a rope that wraps round an edge | small | |
| 3 | Sound that follows the walls: begun, sounds are duller behind walls and less so near a way round | medium | |
| 4 | Parkour: done. Left: hanging along an edge, tricks on a key | small | |
| 5 | Fists: freeflow, closer to Sifu | large | |
| 6 | Ragdolls that keep trying | large | |
| 7 | Swords | large | 5 and 6 |
| 8 | Cutting bodies open | medium | blood and carving (done) |
| 9 | Whole buildings coming down | large | breaking slabs (done) |
| 10 | Enemies who remember: begun with the squad. Left: sparing them, promotions | medium | 5, 6 |
| 11 | A real interface | medium | knowing which of these stay |
| 12 | Light that bounces | large | |
| 13 | Grass | medium | an outdoor map |
| 14 | Cloth and stockings | large | 1 |
| 15 | Cars, then cars that crumple | very large | an outdoor map |

"A mod" from your list is done: there are four, and `MODDING.md` says how to make more.

## The small ones

**1. Jiggle.** Springs on a handful of extra joints, stepped after the animation, with limits so that nothing passes through the arms or the gun. None of hers move yet: hair, chest, thighs and buttocks
need their own joints and skin weights on her model, which is most of the work. *Start from* the KawaiiPhysics port in your Leg Lab and `D:\GameDev\Engine_And_Library_Source\JigglePhysics`.

**2. Rope.** `src/rope.js` swings, reels and lets go with the speed kept, with a straight line and one arm on it. What follows is what remains to be done to it. One long pendulum with a length that gives a little, and the rope drawn as a hanging curve that wraps round one edge at most. The hard part is the letting go: the speed must carry into the jump and the landing.
*Start from* `src/player.js`, which already handles flight, the recorded leaps, and FS Rope Swinging System v3 in `D:\Unity_Assets_And_Projects` for how the hands and legs move.

**3. Sound through space.** Send a few dozen rays a frame from the ear with `range.cast`, which is fast enough even on the rooftops. How far they get sets the echo; how much of the straight line is blocked sets how dull a sound is; where rays leave through a gap is where the
sound seems to come from. Boots behind a wall already sound duller, so this replaces a guess with a measurement. *Start from* your Lua port in `D:\GAME\Actual game stuff\code\RaytracedAudio`: `Raytracer.lua` and `Materials.lua` carry over almost line by line. The plugin itself is a closed library, so the web version has to be written, not ported.

## Moving

**4. Parkour.** Built in `src/parkour.js`, for the rooftops only; the range keeps its plain movement: it reads the shapes themselves after all, so it works on anything. The plan it came from: the rooftops already mark what is for what: orange plates at the edge are where to jump, waist-high boxes are to vault, tall orange walls are to run along or climb. So the generator can hand each move its exact place and nothing has to be guessed from the shape.
Order: vault, climb onto a ledge, wall run, then tricks on a second key. Tale's Edge scrapped its first parkour because it was "too clean" for the character; her small stumbles in the Storror takes are worth keeping. *Start from* `src/leaps.js`, `mocap/storror.npz` (123 checked clips) and Motion Warping Climb Interact.

## Fighting

**5. Fists.** Sifu differs from Arkham in what blocking costs: a guard that breaks, dodges high and low against attacks high and low, and enemies who do not wait their turn for long. The punches, chains and counters in `src/melee.js` and `src/boxing.js` are the base.
Needed: a target picked by stick direction and distance, a short pull towards it, matched reactions for both bodies, a posture bar. *Start from* `FreeflowTarget.lua` and `FreeflowMoves.lua` (the split into state, target and moves is right; the Roblox networking in `FreeflowServer.lua` goes).

**6. Ragdolls that keep trying.** The squad already braces, steps and gets up. What makes Euphoria look alive is a goal while falling: hands towards the ground, towards the wound, towards something to hold. Those are three new reflexes in `src/squad/reflex.js`, one at a time.
The EUPHORIA folder is good for what each behaviour is called and does; its code is not something to copy into the game.

**7. Swords.** The mouse moves where the hand wants to be, the blade has weight and follows, and the body turns to help: the flashlight in the rooms page is this in small, so try it there first (right mouse button). Then recorded cuts on top, chosen by where the hand is, so that a careless swing still looks like a swing.
Edges, cutting depth and strands of blood exist. *Start from* `src/liminal/torch.js`, `src/knife.js`, and the HalfSword data in your code folder for reach, weight and damage by body part.

**8. Cutting bodies open.** `src/carve.js` cuts convex solids exactly and in milliseconds. A body is not convex, so: a low solid of 20 or so convex parts under the skin, carved where it is hit, with the muscle, organs and skeleton she already has showing through. The anatomy layers are the reason this is medium and not huge.

**10. Enemies who remember.** `src/squad/grudge.js` keeps defeats, wins, weapons and witnesses for the four on the range. The rest: names, traits, grudges and promotions are data, and `NemesisEngine.ts` with its factory and trait pool is written for the browser already. The squad already remembers how you fight. Add: who got away, what you did to them, and a line about it when you meet again.
The Tale's Edge video makes the point that sparing someone should count as much as killing them.

## The world

**9. Whole buildings.** Breaking now works slab by slab, with pieces falling when nothing holds them. The next step is one support graph across slabs, columns and floors, with strain as well as contact, so a floor sags and gives. Rapier holds a few thousand pieces at most on your processor; far or resting debris has to become scenery again.
*Start from* `src/breakables.js`, your `destruction` folder and its notes on DMM.

**12. Light.** For a map that never changes, the answer is what the rooms page does: work it out beforehand, exactly, for free at run time. For one that breaks, screen-space radiance cascades first (cheap, wrong at the picture's edges), then holographic cascades on a coarse grid of the map. On an RX 6600 at 3440×1440 there are about 3 ms to spend on it.
*Start from* `RadienceCascadesSrces.zip` in `D:\Archives\09_Web_And_Code_Projects`.

**13. Grass.** Blades made on the graphics card in tiles, fewer and wider with distance, bent by wind and by feet. There is no ground for it yet. *Start from* `GrassSystemThreeJS-main.zip`, beside the cascades.

**14. Cloth.** The stocking and skirt work in your Leg Lab is further than anything else here. Moving it over means running it on this body, at this body's speed, sprinting and diving.

**15. Cars.** Two jobs. GTA 4 handling is soft long springs, weight that rolls, and tyres that let go gradually: a week with a box on wheels before any model. Crumpling is a coarse cage of points and springs that bends for good and drags the mesh along, stepped only while something hits.
*Start from* `modular-mesh-deformation-car` in your FABLE5.1 folder.

**11. Interface.** Last, on purpose: a menu for a game with swords and cars is a different menu. What is there now (the start screen, the Tab list) is a tool, not a design.

## From Unreal Engine

Seven systems picked by reading parts of the source of Unreal 5.9 (release branch, commit `57158df`) beside this game. In the order I would build them; none is started, and none has been tried here yet.

| | What | What it changes | Start from | Size |
| --- | --- | --- | --- | --- |
| U1 | Enemies that find their way | The squad tries only 11 directions around the straight line to its goal, so it can get stuck behind walls. With real paths it could also fight on the rooftops, where there is no squad now. | Recast/Detour, the open library Unreal's own navigation is built on; `recast-navigation` is the web version (MIT) | medium |
| U2 | Buildings that fail under load (with 9 above) | Pieces fall only when nothing holds them or their foot is too thin. This adds pull, bend and shear at every joint, so overhangs snap and floors give way. | `ClusterUnionStressSolver`, 325 lines | small to medium |
| U3 | Sharper picture, better frame rate | The range ran at 18 to 25 fps when last measured. Draw fewer pixels and rebuild the detail over several frames. | `TAAUNode` in three.js, and the rules in `DynamicResolution` for when to change resolution | medium |
| U4 | Hair and body jiggle (this is 1 above) | A solver with angle limits, body collision and a pull back to the animated pose. | `RigParticleSimulation`, about 1,400 lines, stands alone | small code, but her model needs extra joints |
| U5 | Steps that fit the speed | Clips are sped up by as much as 1.7 times. Lengthening the stride as well makes fast movement look less hurried. | `AnimNode_StrideWarping` | small |
| U6 | Hips and heels on uneven ground | Hips drop, heels lift and weight shifts on stairs, slopes and ledges. `src/footik.js` already does the feet. | `AnimNode_FootPlacement` | medium |
| U7 | Takedowns and paired fighting (with 5 above) | Picks one matched clip for two bodies and lines them up. | `PoseSearchInteraction` | large, and needs two-person clips |

**A mistake not to copy in U2.** Unreal works out the shear stress and then compares the tensile stress with the shear strength. Use the shear value.

**Licence.** Unreal's EULA counts a rewrite in another language as Epic's code too. So whatever is ported (U2, U4 to U7, and the resolution rules of U3) goes in a folder of its own with Epic's notices and a copy of the EULA, and everybody who gets the code gets it on those terms.
Free while the game is not sold; read the EULA before selling it or putting it on a public page. U1 and `TAAUNode` are open code and not touched by this.
