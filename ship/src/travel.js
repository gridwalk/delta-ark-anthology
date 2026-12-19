/**
 * True while the point `p` is on its way from `from` to the rectangle `box`
 * ({ left, top, right, bottom }): inside the area that `from` and the box
 * span together. All values are in viewport pixels.
 *
 * `slack` widens the area a little, so a hand that is not steady stays in it.
 */
export function onTheWay(p, from, box, slack = 12) {
  const corners = [
    { x: box.left - slack, y: box.top - slack },
    { x: box.right + slack, y: box.top - slack },
    { x: box.right + slack, y: box.bottom + slack },
    { x: box.left - slack, y: box.bottom + slack },
  ];
  // The start moves back, away from the box, so the first pixels count too.
  const dx = from.x - (box.left + box.right) / 2;
  const dy = from.y - (box.top + box.bottom) / 2;
  const length = Math.hypot(dx, dy) || 1;
  const apex = { x: from.x + (dx / length) * slack, y: from.y + (dy / length) * slack };
  for (let i = 0; i < 4; i++) {
    for (let j = i + 1; j < 4; j++) if (inTriangle(p, apex, corners[i], corners[j])) return true;
  }
  return false;
}

function inTriangle(p, a, b, c) {
  const side = (q, r) => (p.x - r.x) * (q.y - r.y) - (q.x - r.x) * (p.y - r.y);
  const s = [side(a, b), side(b, c), side(c, a)];
  return !(s.some((v) => v < 0) && s.some((v) => v > 0));
}
