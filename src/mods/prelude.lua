-- What every mod starts with. `__h` holds the game's own functions; nothing else of the browser can be reached from here.
local h = __h; __h = nil
io, os, package, debug, dofile, loadfile = nil, { time = os.time, clock = os.clock, date = os.date }, nil, nil, nil, nil
local loaded = {}
function require(name)
  if loaded[name] ~= nil then return loaded[name] end
  local text = h.file(name:gsub('%.lua$', ''):gsub('%.', '/') .. '.lua'); if not text then error("no file '" .. name .. "' in this mod", 2) end
  local f, e = load(text, '@' .. name, 't'); if not f then error(e, 2) end
  local r = f(name); loaded[name] = r == nil and true or r; return loaded[name]
end
function print(...) local t = table.pack(...); for i = 1, t.n do t[i] = tostring(t[i]) end; h.log(table.concat(t, ' ')) end

game = { version = 1 }
function game.on(event, fn) local id = h.on(event, fn); return function() h.off(id) end end
function game.filter(name, fn) local id = h.filter(name, fn); return function() h.off(id) end end
function game.emit(event, data) h.emit(event, data or {}) end
function game.after(seconds, fn) local id = h.timer(seconds, false, fn); return function() h.off(id) end end
function game.every(seconds, fn) local id = h.timer(seconds, true, fn); return function() h.off(id) end end
function game.time() return h.time() end
function game.time_scale(k) return h.time_scale(k) end
function game.key(code) return h.key(code) end

guns = {}
function guns.add(t) return h.gun_add(t) end
function guns.set(gun, t) h.gun_set(gun, t) end
function guns.get(gun) return h.gun_get(gun) end
function guns.list() return h.gun_list() end
function guns.equip(gun) h.gun_equip(gun) end
function guns.current() return h.gun_current() end
function guns.ammo(n) return h.gun_ammo(n) end

player = {}
function player.pos() local p = h.player(); return p.x, p.y, p.z end
function player.velocity() local p = h.player(); return p.vx, p.vy, p.vz end
function player.look() local p = h.player(); return p.yaw, p.pitch end
function player.eye() local p = h.player(); return p.ex, p.ey, p.ez, p.dx, p.dy, p.dz end
function player.state() return h.player() end
function player.teleport(x, y, z) h.player_set { x = x, y = y, z = z } end
function player.push(x, y, z) h.player_set { px = x, py = y, pz = z } end
function player.speed(k) h.player_set { speed = k } end
function player.jump_power(k) h.player_set { jump = k } end
function player.health(n) return h.health(n) end

world = {}
local Thing = {}; Thing.__index = Thing
function Thing:move(x, y, z, yaw) h.thing(self.id, { x = x, y = y, z = z, yaw = yaw }); self.x, self.y, self.z = x, y, z; return self end
function Thing:set(t) h.thing(self.id, t); return self end
function Thing:remove() h.thing_off(self.id) end
function world.spawn(t) local o = setmetatable({ id = h.spawn(t), x = t.x or 0, y = t.y or 0, z = t.z or 0 }, Thing); return o end
function world.ray(x, y, z, dx, dy, dz, far) return h.ray(x, y, z, dx, dy, dz, far or 100) end
function world.floor(x, z, top) return h.floor(x, z, top or 3) end
function world.explode(x, y, z, size) h.explode(x, y, z, size or 1.6) end
function world.smoke(x, y, z) h.smoke(x, y, z) end
function world.blood(x, y, z, dx, dy, dz, opts) h.blood(x, y, z, dx or 0, dy or 1, dz or 0, opts or {}) end
function world.gore(x, y, z, n) h.gore(x, y, z, n or 8) end
function world.fracture(thing_or_table) h.fracture(thing_or_table.id or thing_or_table) end

squad = {}
function squad.list() return h.squad() end
function squad.hurt(who, amount, kind) h.squad_hurt(who, amount or 30, kind or 'rifle') end
function squad.reset() h.squad_reset() end
function squad.say(who, text) h.squad_say(who, text) end

sound = {}
function sound.play(name, t) h.sound(name, t or {}) end

ui = {}
function ui.text(id, text, t) h.ui(id, text, t or {}) end
function ui.bar(id, value, t) t = t or {}; t.bar = value; h.ui(id, t.label or '', t) end
function ui.toast(text) h.toast(text) end
function ui.remove(id) h.ui_off(id) end

store = {}
function store.get(key, default) local v = h.store_get(key); if v == nil then return default end; return v end
function store.set(key, value) h.store_set(key, value) end
