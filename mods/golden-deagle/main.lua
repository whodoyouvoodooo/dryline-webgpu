-- Three guns built on ones that are already there. Everything not named here stays as it was on the base gun.
local deagle = guns.add {
  name = "Golden Deagle", base = "Desert Eagle",
  tint = "#ffb52e", metal = 1, rough = 0.22,       -- the colour goes over the painted maps
  damage = 2.5, rounds = 9, recoil = 0.075, blood = 2,
}

local quint = guns.add {
  name = "M4 Quintet", base = "M4A1",
  tint = "#8a2f2f", tint_strength = 0.6,
  pellets = 5, spread = 2.2, rpm = 380, damage = 0.6, rounds = 20, recoil = 0.03,
}

local boom = guns.add {
  name = "Door Knocker", base = "Remington 700",
  tint = "#3a4148", damage = 1.5, rounds = 5,
}

game.on("shot", function(s)
  if s.gun == boom and s.hit then world.explode(s.hit.x, s.hit.y, s.hit.z, 0.9) end
end)
