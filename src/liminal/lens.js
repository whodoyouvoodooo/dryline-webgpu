// One number for the lens: 0 is a plain camera, up to 1 is the dolly zoom, down to -1 the fisheye.
// Dolly zoom: the camera moves back while the view narrows just enough for what she looks at to keep its size, so all that is behind it
// swells. It is a real move, so it ends at the wall behind her (`behind`, metres); what is left of the wheel is then an ordinary zoom, at half strength.
// Fisheye: angles are kept instead of straight lines.
export const BASE = Math.tan((35 * Math.PI) / 180);
export function lens(k, focus, aspect, behind = 1e9) {
  const R = Math.hypot(1, aspect); if (k >= 0) { const want = BASE * Math.exp(-2.4 * k), back = Math.min(focus * (BASE / want - 1), Math.max(0, behind)), held = (BASE * focus) / (focus + back), T = held * Math.sqrt(Math.min(1, want / held)); return { tan: T, back, held, c: 1, q: T, scale: 1 }; }
  const f = -k, wide = Math.atan(BASE * R), top = wide + (Math.max(wide, 1.41) - wide) * f, c = 1 - 0.52 * f; return { tan: Math.tan(top) / R, back: 0, held: BASE, c, q: Math.tan(c * top) / R, scale: 1 + 0.6 * Math.ceil(f * 3) / 3 };
}
// Where a point seen `angle` from the middle lands on the picture, 1 being its upper edge.
export const land = (l, angle) => Math.tan(l.c * angle) / l.q;
