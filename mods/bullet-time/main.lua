local KEY, SLOW, LASTS = "KeyL", 0.28, 4      -- seconds of real time in a full bar
local left, on = 1, false
local kills = store.get("kills", 0)

local function set(v)
  if v and left < 0.15 then return end
  on = v
  game.time_scale(v and SLOW or 1)
  sound.play("whoosh", { gain = 0.4, rate = v and 0.5 or 1.4 })
end

game.on("key", function(e) if e.key == KEY then set(not on) end end)

game.on("tick", function(dt)
  if on then
    left = left - dt / SLOW / LASTS           -- dt is slowed too, so turn it back into real time
    if left <= 0 then left = 0; set(false) end
    ui.bar("focus", left, { y = 0.88, label = "" })
  elseif left < 1 then
    left = math.min(1, left + dt / 14)
    ui.bar("focus", left, { y = 0.88 })
    if left >= 1 then ui.remove("focus") end
  end
end)

game.on("kill", function()
  left = math.min(1, left + 0.35)
  kills = kills + 1
  store.set("kills", kills)
end)

-- Shots placed while time is slow hurt a little more.
game.filter("damage", function(amount, hit) if on then return amount * 1.25 end end)
