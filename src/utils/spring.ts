export interface SpringSample {
  offset: number;
  value: number;
}

/**
 * Solve a damped harmonic oscillator (m*x'' + c*x' + k*(x - 1) = 0)
 * until |x - 1| < 0.002 and |v| < 0.002, capped at 2500ms.
 */
export function sampleSpringCurve(
  stiffness = 280,
  damping = 24,
  mass = 1,
  numPoints = 24
): { durationMs: number; samples: SpringSample[] } {
  const k = Math.max(10, stiffness);
  const c = Math.max(1, damping);
  const m = Math.max(0.1, mass);
  const dt = 1 / 60;
  const maxSteps = Math.round(2.5 / dt);

  let x = 0;
  let v = 0;
  const raw: number[] = [0];

  for (let i = 1; i <= maxSteps; i++) {
    const accel = (-k * (x - 1) - c * v) / m;
    v += accel * dt;
    x += v * dt;
    raw.push(x);
    if (i > 6 && Math.abs(x - 1) < 0.002 && Math.abs(v) < 0.002) {
      break;
    }
  }

  raw[raw.length - 1] = 1;
  const durationMs = Math.min(2500, Math.max(150, Math.round((raw.length - 1) * dt * 1000)));
  const samples: SpringSample[] = [];

  for (let i = 0; i < numPoints; i++) {
    const t = i / (numPoints - 1);
    const idx = Math.min(raw.length - 1, Math.round(t * (raw.length - 1)));
    samples.push({ offset: Number(t.toFixed(3)), value: Number(raw[idx].toFixed(4)) });
  }

  return { durationMs, samples };
}
