// Deterministic trigonometry in degrees.
//
// Math.sin / Math.cos / Math.pow / Math.hypot are "implementation-approximated" in
// ECMAScript: two engines may disagree in the last bit, which would split a state hash
// between the room server and a browser client. Everything here is built from + - * /,
// which IEEE-754 requires to be correctly rounded, so the result is identical everywhere.

const RAD = 3.141592653589793 / 180;

// Taylor series. The reduced argument satisfies |x| <= pi/4, so the terms below are exact
// to about 1e-16.
function sinRad(x) {
  const x2 = x * x;
  return x * (1 + x2 * (-1 / 6 + x2 * (1 / 120 + x2 * (-1 / 5040 + x2 * (1 / 362880
    + x2 * (-1 / 39916800 + x2 * (1 / 6227020800)))))));
}

function cosRad(x) {
  const x2 = x * x;
  return 1 + x2 * (-1 / 2 + x2 * (1 / 24 + x2 * (-1 / 720 + x2 * (1 / 40320
    + x2 * (-1 / 3628800 + x2 * (1 / 479001600 + x2 * (-1 / 87178291200)))))));
}

// The angle in [0, 360) and its quadrant, with the remainder left in a module-level pair so
// the reduction allocates nothing.
let quadrant = 0;
let remainder = 0;

function reduce(deg) {
  let d = deg % 360;
  if (d < 0) d += 360;
  quadrant = Math.floor((d + 45) / 90);
  remainder = d - quadrant * 90; // [-45, 45)
  if (quadrant > 3) quadrant -= 4; // 315..360 wraps onto quadrant 0
}

export function sinDeg(deg) {
  reduce(deg);
  const x = remainder * RAD;
  if (quadrant === 0) return sinRad(x) + 0;
  if (quadrant === 1) return cosRad(x) + 0;
  if (quadrant === 2) return -sinRad(x) + 0;
  return -cosRad(x) + 0;
}

export function cosDeg(deg) {
  reduce(deg);
  const x = remainder * RAD;
  if (quadrant === 0) return cosRad(x) + 0;
  if (quadrant === 1) return -sinRad(x) + 0;
  if (quadrant === 2) return -cosRad(x) + 0;
  return sinRad(x) + 0;
}
