# Making mods

A mod is a folder in `mods/` with a `main.lua` in it. With `npm start` running, save a file and the mod restarts by itself; there is nothing to build.
Tab opens the list of mods. Click one to switch it on or off. When it is switched off, everything it added goes away again: guns, things in the world, text, timers, slow motion.

    mods/my-mod/
      mod.json      { "name": "My mod", "description": "What it does", "enabled": true }
      main.lua
      anything.lua  local t = require "anything"
      gun.glb  bang.mp3

`"enabled": false` leaves it off until it is clicked in the list. `?nomods` in the address starts the game without any.

Four come with the game: `golden-deagle` (guns), `bullet-time` (L, slows time and refills with kills), `blink` (hold the key left of 1, let go to be there) and `crate-yard` (things in the world, off at first).

If something goes wrong the mod's entry in the list turns red and shows the message with its line. A handler that fails five times is dropped, and one that takes longer
than a quarter of a second is stopped, so a mistake cannot freeze the game. Mods run in their own Lua 5.4 each. They cannot read other files, open web addresses or reach the page.

Lengths are metres, times are seconds, x is right, y is up and -z is ahead at the start.

## A first gun

```lua
local g = guns.add {
  name = "Golden Deagle", base = "Desert Eagle",
  tint = "#ffb52e", metal = 1, rough = 0.22,
  damage = 2.5, rounds = 9,
}

game.on("shot", function(s)
  if s.gun == g and s.hit then world.explode(s.hit.x, s.hit.y, s.hit.z, 0.9) end
end)
```

It appears in the Tab list under "From mods". Every added gun is built on one of the 70, so its hands, reload and attachments work from the start.

| `guns.add` field | |
| --- | --- |
| `name`, `base` | Its name; the gun it is built on, by name (`guns.list()` gives them all) |
| `damage` | 1 is as much as the base gun |
| `rounds`, `rpm` or `interval` | Magazine; rounds a minute, or seconds between two |
| `auto` | `true` keeps firing while the button is down |
| `pellets`, `spread` | Rounds in one shot, and how wide they go, in degrees |
| `recoil`, `ads`, `zoom`, `draw` | Kick; seconds to aim; magnification; seconds to draw |
| `blood` | How much a hit bleeds, 1 is normal |
| `tint`, `tint_strength`, `metal`, `rough` | Colour over the painted gun, 0 to 1 how much of it, and its surface |
| `model`, `at`, `turn`, `scale` | A `.glb` in the mod's folder instead of the gun's own body: moved `{forward, up, right}` in metres, turned `{x, y, z}` in degrees, sized |
| `hide_base` | `false` keeps the base gun's body showing too |
| `sound`, `sound_gain`, `sound_rate` | An `.mp3`, `.ogg` or `.wav` for the shot |

A model should point along its own -z with y up; use `turn` if it does not. It sits where a sight would be on the base gun, so expect to move it with `at`.

## Everything there is

**game**

| | |
| --- | --- |
| `game.on(event, fn)` | Calls `fn` each time. Returns a function that stops it |
| `game.filter(name, fn)` | `fn(value, info)` may return another value. `"damage"`: what your hit does (`info.who, head, gun, distance`). `"hurt"`: what you lose (`info.who`) |
| `game.emit(event, data)` | Tells all mods. Any name; this is how mods talk to each other |
| `game.after(s, fn)`, `game.every(s, fn)` | Once later, or again and again. Both return a function that stops it |
| `game.time()`, `game.time_scale(k)` | Seconds played; 0.05 to 3, 1 is normal speed |
| `game.key("KeyG")` | Whether a key is down. A controller's buttons count as the keys they stand for (`LAYOUT` in `src/pad.js`) |

| Event | Data |
| --- | --- |
| `start`, `stop` | |
| `tick` | seconds since the last frame |
| `key` | `key`, such as `"KeyL"` |
| `shot` | `gun, name, x, y, z, dx, dy, dz, left`, and `hit` with `x, y, z` if it met something |
| `hit`, `kill` | `who, kind, head, health, x, y, z` |
| `hurt` | `amount, health` |
| `equip`, `reload` | `gun`, and `name` for `equip` |
| `jump`, `land`, `slide`, `dive` | |
| `parkour` | `move`, such as `"vault"`, `"climb"`, `"wallrun"`, `"roll"`, `"climbleap"`, `"slip"` (off something narrow) |
| `explosion` | `x, y, z, size` |
| `broken` | `thing, x, y, z`: something this mod spawned was destroyed |

**guns**: `add(t)`, `set(gun, t)` changes any gun, the game's own too, `get(gun)`, `list()`, `equip(gun)`, `current()`, `ammo([n])`.

**player**: `pos()`, `velocity()`, `look()` (yaw, pitch), `eye()` (place, then direction), `state()` (all of it, with `ground, crouch, slide, dive, aim, sprint`), `teleport(x, y, z)`, `push(x, y, z)`, `speed(k)`, `jump_power(k)`, `health([n])`.

**world**

| | |
| --- | --- |
| `world.spawn { ... }` | `shape` ("box", "sphere", "cylinder") or `model` ("x.glb") with `scale`; `size` (a number or `{x, y, z}`), `x, y, z` (the middle of its underside), `yaw`, `color`, `glow`, `metal`, `rough`; `solid = false` to walk through it; `breakable = true` so that shots and blasts break it to pieces; `weapon = "Name"` and `category` to give it the weapon box. Returns the thing: `t:move(x, y, z, yaw)`, `t:set { color, glow, ... }`, `t:remove()` |
| `world.ray(x, y, z, dx, dy, dz, far)` | The first thing on the line, or nil: `x, y, z, distance`, and `nx, ny, nz` or `who, head` |
| `world.floor(x, z, top)` | The height of the ground there, below `top` |
| `world.explode(x, y, z, size)`, `world.smoke(x, y, z)` | |
| `world.blood(x, y, z, dx, dy, dz, { strands, speed, size, wide, mist })` | |
| `world.gore(x, y, z, n)`, `world.fracture(thing)` | |

**squad**: `list()` (`id, name, x, y, z, health, active, role`), `hurt(who, amount, kind)`, `reset()`, `say(who, text)`. There is no squad on the rooftops; the list is empty there.

**sound**: `play(name, { gain, rate, x, y, z })`. A file in the mod's folder, or one of the game's: step, click, ping, slide, whoosh, brass, clank, boom. With a place it comes from there.

**ui**: `text(id, text, { x, y, size, color, align })`, `bar(id, 0 to 1, { x, y, label, color })`, `toast(text)`, `remove(id)`. `x` and `y` go from 0 to 1 over the screen.

**store**: `get(key, default)`, `set(key, value)`. Kept in this browser between visits.
