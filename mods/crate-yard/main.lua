math.randomseed(7)
-- Stacks to climb.
for i = 0, 11 do
  local x, z = -6 + (i % 4) * 1.25, -6 - math.floor(i / 4) * 1.25
  for h = 0, (i * 5) % 3 do
    world.spawn { x = x, y = h * 0.9, z = z, size = { 0.9, 0.9, 0.9 }, color = h % 2 == 0 and "#b98a56" or "#a87945", breakable = true }
  end
end

-- A lift that goes up and down for ever.
local lift = world.spawn { x = 5, y = 0, z = -4, size = { 1.6, 0.2, 1.6 }, color = "#e08a3a" }
local t = 0
game.on("tick", function(dt) t = t + dt; lift:move(5, 1.4 - 1.4 * math.cos(t * 0.8), -4) end)

-- A gate that slides up while you stand near it.
local gate, open = world.spawn { x = 0, y = 0, z = -12, size = { 3, 2.4, 0.25 }, color = "#6d757d" }, 0
game.on("tick", function(dt)
  local x, y, z = player.pos()
  local near = math.abs(x) < 3 and math.abs(z + 12) < 3.5
  open = math.max(0, math.min(1, open + (near and dt or -dt) * 2))
  gate:move(0, open * 2.3, -12)
end)
