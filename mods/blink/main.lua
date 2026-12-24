local KEY, FAR, CHARGES, BACK = "Backquote", 13, 3, 3.2   -- metres, how many, seconds until one is back
local charges, wait, held, to, moving = CHARGES, 0, false, nil, nil

local ring = world.spawn { shape = "cylinder", x = 0, y = -50, z = 0, size = { 0.9, 0.04, 0.9 }, color = "#7fd8ff", glow = 2.5, solid = false }
local mark = world.spawn { shape = "cylinder", x = 0, y = -50, z = 0, size = { 0.05, 1.7, 0.05 }, color = "#7fd8ff", glow = 1.5, solid = false }
local function hide() ring:move(0, -50, 0); mark:move(0, -50, 0) end

-- Room for somebody to stand there?
local function fits(x, y, z)
  local h = world.ray(x, y + 0.15, z, 0, 1, 0, 1.6)
  if h then return false end
  for _, d in ipairs { { 1, 0 }, { -1, 0 }, { 0, 1 }, { 0, -1 } } do
    if world.ray(x, y + 0.9, z, d[1], 0, d[2], 0.32) then return false end
  end
  return true
end

-- Along the view as far as it goes. A ledge just above what was hit counts: that is how you get up on things.
local function aim()
  local ex, ey, ez, dx, dy, dz = player.eye()
  local h = world.ray(ex, ey, ez, dx, dy, dz, FAR)
  local far = h and math.max(0, h.distance - 0.4) or FAR
  if h and h.ny and h.ny < 0.5 then
    local x, z = h.x + dx * 0.5, h.z + dz * 0.5
    local top = world.floor(x, z, h.y + 1.3)
    if top > h.y - 0.05 and top - ey < 5 and fits(x, top, z) then return x, top, z end
  end
  while far > 1 do
    local x, y, z = ex + dx * far, ey + dy * far, ez + dz * far
    local top = world.floor(x, z, y + 0.1)
    if y - top < 14 and fits(x, top, z) then return x, top, z end
    far = far - 0.7
  end
end

game.on("tick", function(dt)
  if moving then                                 -- a very short rush rather than a cut
    moving.t = math.min(1, moving.t + dt / 0.11)
    local a, b, t = moving.from, moving.to, moving.t
    player.teleport(a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t + 0.05, a[3] + (b[3] - a[3]) * t)
    if t >= 1 then moving = nil end
  end
  if charges < CHARGES then
    wait = wait + dt
    if wait >= BACK then wait = 0; charges = charges + 1 end
    ui.text("blink", string.rep("●", charges) .. string.rep("○", CHARGES - charges), { x = 0.5, y = 0.92, size = 15, color = "#9fe2ff", align = "center" })
    if charges == CHARGES then ui.remove("blink") end
  end
  local down = game.key(KEY)
  if down and charges > 0 and not moving then
    local x, y, z = aim()
    to = x and { x, y, z }
    if to then ring:move(x, y + 0.01, z); mark:move(x, y, z) else hide() end
  elseif held and not down then
    if to then
      local x, y, z = player.pos()
      moving = { from = { x, y, z }, to = to, t = 0 }
      charges = charges - 1
      sound.play("whoosh", { gain = 0.6, rate = 1.8 })
    end
    to = nil; hide()
  end
  held = down
end)
