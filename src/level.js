// The screen normal has vertical component cos(beta) * cos(gamma).
// A horizontal rear camera sees the horizon, a downward one sees the table.
export function cameraTilt(beta, gamma, overhead = false) {
  if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return null;
  const rad = Math.PI / 180;
  const elevation =
    Math.asin(Math.cos(beta * rad) * Math.cos(gamma * rad)) / rad;
  return Math.round(overhead ? 90 - elevation : Math.abs(elevation));
}
