(function (PF) {
const { TABLE } = PF;

function getEffectivePocketRadius() {
  return TABLE.basePocketRadius;
}

function getEffectiveObjectBallRadius(upgrades) {
  return TABLE.baseBallRadius * (1 - upgrades.slimBalls * 0.03);
}

/**
 * Extract all wall line segments from a Lunar Ball polygonal map (outer polygon + inner cutout islands).
 */
function buildMapWalls(map) {
  const segs = [];
  const addPoly = (poly) => {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) continue;
      segs.push({
        x1: a[0],
        y1: a[1],
        x2: b[0],
        y2: b[1],
        dx,
        dy,
        len,
        ux: dx / len,
        uy: dy / len,
        // Unit perpendicular
        nx: -dy / len,
        ny: dx / len,
      });
    }
  };
  addPoly(map.outer);
  if (map.inners) {
    for (const inner of map.inners) addPoly(inner);
  }
  return segs;
}

function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSegment(px, py, seg) {
  const t = Math.max(0, Math.min(seg.len, (px - seg.x1) * seg.ux + (py - seg.y1) * seg.uy));
  const cx = seg.x1 + seg.ux * t;
  const cy = seg.y1 + seg.uy * t;
  return Math.hypot(px - cx, py - cy);
}

function isPointInsideMap(x, y, map, walls, margin) {
  if (!pointInPolygon(x, y, map.outer)) return false;
  if (map.inners) {
    for (const inner of map.inners) {
      if (pointInPolygon(x, y, inner)) return false;
    }
  }
  for (const seg of walls) {
    if (distToSegment(x, y, seg) < margin) return false;
  }
  return true;
}

function stepPhysics(state, dt, callbacks) {
  const { balls, pockets, walls, obstacles, upgrades } = state;

  let maxSpeed = 0;
  for (const b of balls) {
    if (b.pocketed || b.dropping) continue;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > maxSpeed) maxSpeed = sp;
  }
  // Fine micro-substeps (~0.5px max travel per substep) so thin cut angles & wall bounces match the raycast precisely!
  const subSteps = Math.max(12, Math.min(48, Math.ceil((maxSpeed * dt) / 0.5)));
  const subDt = dt / subSteps;

  const glideLevel = upgrades.ballGlide - 1;
  const linearDecel = Math.max(3.5, 8.5 - glideLevel * 0.65);
  const expDrag = Math.max(0.055, 0.13 - glideLevel * 0.01);
  const restitutionBall = 0.948;
  const restitutionWall = Math.min(0.96, 0.86 + glideLevel * 0.018);

  const magnetLv = upgrades.ballMagnet;
  const activeBalls = balls.filter((b) => !b.pocketed && !b.dropping);

  for (let step = 0; step < subSteps; step++) {
    // 1. Integrate + Object-Ball-Only Pocket Guidance & Cue-Safe Capture!
    for (const b of activeBalls) {
      if (b.pocketed || b.dropping) continue;

      b.x += b.vx * subDt;
      b.y += b.vy * subDt;

      const spd = Math.hypot(b.vx, b.vy);
      if (spd > 1) {
        b.rollAngle = (b.rollAngle || 0) + (spd * subDt) / b.r;
        b.rollDir = Math.atan2(b.vy, b.vx);
      }

      for (const p of pockets) {
        const pRad = getEffectivePocketRadius();
        const dx = p.x - b.x;
        const dy = p.y - b.y;
        const dist = Math.hypot(dx, dy);

        // Stricter capture on Cue Ball (0.72) so white ball doesn't scratch easily; forgiving on Object Balls (0.96)!
        const captureDist = b.isCue ? pRad * 0.72 : pRad * (0.96 + magnetLv * 0.015);
        if (dist < captureDist) {
          b.dropping = true;
          b.dropPocket = p;
          b.dropProgress = 0;
          b.dropStartX = b.x;
          b.dropStartY = b.y;
          b.vx *= 0.18;
          b.vy *= 0.18;
          callbacks.onPocket(b, p);
          break;
        }

        // Rim Magnet ONLY applies when player upgrades ballMagnet (0% drift when Lv.0, and 0% on Cue Ball!)
        if (!b.isCue && magnetLv > 0) {
          const funnelReach = pRad * 1.15 + magnetLv * 9;
          if (dist < funnelReach && dist > 0.001) {
            const t = 1 - dist / funnelReach;
            const basePull = magnetLv * 75;
            const speedGate = spd > 4 ? 1 : 0.45;
            const accel = basePull * t * t * speedGate;
            b.vx += (dx / dist) * accel * subDt;
            b.vy += (dy / dist) * accel * subDt;
          }
        }
      }
    }

    // 2. Polygonal Lunar Ball Wall Collisions (supports horizontal, vertical, 45° diagonals, notches, islands!)
    for (const b of activeBalls) {
      if (b.pocketed || b.dropping) continue;

      for (const seg of walls) {
        const proj = Math.max(0, Math.min(seg.len, (b.x - seg.x1) * seg.ux + (b.y - seg.y1) * seg.uy));
        const cx = seg.x1 + seg.ux * proj;
        const cy = seg.y1 + seg.uy * proj;
        const dx = b.x - cx;
        const dy = b.y - cy;
        const distSq = dx * dx + dy * dy;

        if (distSq < b.r * b.r) {
          // If contact point lies inside a pocket mouth opening, let the ball drop in smoothly!
          let inPocketMouth = null;
          for (const p of pockets) {
            const pRad = getEffectivePocketRadius(p, upgrades);
            if (Math.hypot(cx - p.x, cy - p.y) < pRad * 0.88) {
              inPocketMouth = p;
              break;
            }
          }
          if (inPocketMouth) continue;

          const dist = Math.sqrt(distSq);
          let nx, ny;
          if (dist > 1e-5) {
            nx = dx / dist;
            ny = dy / dist;
          } else {
            nx = seg.nx;
            ny = seg.ny;
          }

          const push = b.r - dist;
          b.x += nx * push;
          b.y += ny * push;

          const vn = b.vx * nx + b.vy * ny;
          if (vn < 0) {
            // Pure mirror reflection + isotropic restitution so angle of reflection === angle of incidence (matches aim line 1:1!)
            b.vx = (b.vx - 2 * vn * nx) * restitutionWall;
            b.vy = (b.vy - 2 * vn * ny) * restitutionWall;
            b.cushionHits = (b.cushionHits || 0) + 1;
            if (Math.abs(vn) > 18) callbacks.onCushion(b, Math.abs(vn));
          }
        }
      }

      // Outer safety catch in case a ball slips past a pocket mouth opening
      if (
        b.x < TABLE.playLeft - 8 ||
        b.x > TABLE.playRight + 8 ||
        b.y < TABLE.playTop - 8 ||
        b.y > TABLE.playBottom + 8
      ) {
        let nearest = pockets[0];
        let bestD = Infinity;
        for (const p of pockets) {
          const d = Math.hypot(b.x - p.x, b.y - p.y);
          if (d < bestD) { bestD = d; nearest = p; }
        }
        if (nearest) {
          b.dropping = true;
          b.dropPocket = nearest;
          b.dropProgress = 0;
          b.dropStartX = b.x;
          b.dropStartY = b.y;
          callbacks.onPocket(b, nearest);
          continue;
        }
      }
    }

    // 3. 3D Metallic Pyramid Stud Collisions (Stage 40 stud corridors!)
    if (obstacles && obstacles.length > 0) {
      const studRest = Math.min(1.03, restitutionWall + 0.06);
      for (const b of activeBalls) {
        if (b.pocketed || b.dropping) continue;
        for (const obs of obstacles) {
          const hw = obs.w / 2;
          const hh = obs.h / 2;
          const cx = Math.max(obs.x - hw, Math.min(obs.x + hw, b.x));
          const cy = Math.max(obs.y - hh, Math.min(obs.y + hh, b.y));
          const dx = b.x - cx;
          const dy = b.y - cy;
          const distSq = dx * dx + dy * dy;

          if (distSq < b.r * b.r) {
            let dist = Math.sqrt(distSq);
            let nx, ny;
            if (dist < 1e-5) {
              const ox = (b.x - obs.x) / hw;
              const oy = (b.y - obs.y) / hh;
              nx = Math.abs(ox) > Math.abs(oy) ? (ox >= 0 ? 1 : -1) : 0;
              ny = Math.abs(ox) > Math.abs(oy) ? 0 : (oy >= 0 ? 1 : -1);
              dist = 0;
            } else {
              nx = dx / dist;
              ny = dy / dist;
            }

            const push = b.r - dist;
            b.x += nx * push;
            b.y += ny * push;

            const vn = b.vx * nx + b.vy * ny;
            if (vn < 0) {
              b.vx = (b.vx - 2 * vn * nx) * studRest;
              b.vy = (b.vy - 2 * vn * ny) * studRest;
              b.bumperHits = (b.bumperHits || 0) + 1;
              obs.flash = 1;
              if (callbacks.onBumper) callbacks.onBumper(b, obs, Math.abs(vn));
            }
          }
        }
      }
    }

    // 4. Ball-to-ball elastic collisions
    for (let i = 0; i < activeBalls.length; i++) {
      const a = activeBalls[i];
      if (a.pocketed || a.dropping) continue;
      for (let j = i + 1; j < activeBalls.length; j++) {
        const b = activeBalls[j];
        if (b.pocketed || b.dropping) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.r + b.r;
        const distSq = dx * dx + dy * dy;

        if (distSq < minDist * minDist && distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;

          const invMassA = 1 / a.mass;
          const invMassB = 1 / b.mass;
          const invMassSum = invMassA + invMassB;
          const overlap = minDist - dist;

          a.x -= nx * overlap * (invMassA / invMassSum);
          a.y -= ny * overlap * (invMassA / invMassSum);
          b.x += nx * overlap * (invMassB / invMassSum);
          b.y += ny * overlap * (invMassB / invMassSum);

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;

          if (velAlongNormal < 0) {
            const jImp = (-(1 + restitutionBall) * velAlongNormal) / invMassSum;
            a.vx -= jImp * nx * invMassA;
            a.vy -= jImp * ny * invMassA;
            b.vx += jImp * nx * invMassB;
            b.vy += jImp * ny * invMassB;

            if (!a.isCue && !b.isCue) {
              a.ballHits = (a.ballHits || 0) + 1;
              b.ballHits = (b.ballHits || 0) + 1;
            }

            callbacks.onBallCollision(a, b, Math.abs(velAlongNormal), a.x + nx * a.r, a.y + ny * a.r);
          }
        }
      }
    }

    // 5. Rolling friction (extra smooth half-half friction!)
    const dragFactor = Math.exp(-expDrag * subDt);
    for (const b of activeBalls) {
      if (b.pocketed || b.dropping) continue;
      b.vx *= dragFactor;
      b.vy *= dragFactor;

      const spd = Math.hypot(b.vx, b.vy);
      if (spd > 0) {
        const newSpd = Math.max(0, spd - linearDecel * subDt);
        if (newSpd < 1.8) {
          b.vx = 0;
          b.vy = 0;
        } else {
          const ratio = newSpd / spd;
          b.vx *= ratio;
          b.vy *= ratio;
        }
      }
    }
  }

  let anyDropping = false;
  for (const b of balls) {
    if (b.dropping && !b.pocketed) {
      anyDropping = true;
      b.dropProgress += dt * 5.2;
      if (b.dropProgress >= 1) {
        b.dropProgress = 1;
        b.dropping = false;
        b.pocketed = true;
      } else if (b.dropPocket) {
        const t = b.dropProgress;
        const ease = 1 - Math.pow(1 - t, 2.2);
        b.x = b.dropStartX + (b.dropPocket.x - b.dropStartX) * ease;
        b.y = b.dropStartY + (b.dropPocket.y - b.dropStartY) * ease;
      }
    }
  }

  if (obstacles) {
    for (const obs of obstacles) {
      if (obs.flash > 0) obs.flash = Math.max(0, obs.flash - dt * 5);
    }
  }

  let moving = anyDropping;
  if (!moving) {
    for (const b of balls) {
      if (!b.pocketed && (Math.abs(b.vx) > 0.1 || Math.abs(b.vy) > 0.1)) {
        moving = true;
        break;
      }
    }
  }
  return moving;
}

/**
 * Exact swept-circle raycast against arbitrary polygonal walls (including 45° diagonals!), studs, and object balls.
 */
function castSingleRay(originX, originY, dirX, dirY, radius, maxDist, balls, walls, obstacles, pockets, ignoreBallId) {
  let bestT = maxDist;
  let hitType = 'none';
  let normalX = 0;
  let normalY = 0;
  let targetBall = null;

  const isInsidePocketMouth = (wx, wy) => {
    if (!pockets) return false;
    const pRad = getEffectivePocketRadius();
    for (const p of pockets) {
      if (Math.hypot(wx - p.x, wy - p.y) < pRad * 0.88) return true;
    }
    return false;
  };

  // Helper: exact swept-circle test against a wall segment (offset lines + rounded endpoint caps!)
  const testSegment = (seg, checkPocketMouth) => {
    for (const sign of [1, -1]) {
      const nx = seg.nx * sign;
      const ny = seg.ny * sign;
      const denom = dirX * nx + dirY * ny;
      if (denom >= -1e-6) continue;

      const ax = seg.x1 + nx * radius;
      const ay = seg.y1 + ny * radius;
      const distStart = (originX - ax) * nx + (originY - ay) * ny;
      if (distStart < -1e-4) continue;

      const t = -distStart / denom;
      if (t > 1e-4 && t < bestT) {
        const hx = originX + dirX * t;
        const hy = originY + dirY * t;
        const proj = (hx - ax) * seg.ux + (hy - ay) * seg.uy;
        if (proj >= 0 && proj <= seg.len) {
          const contactX = seg.x1 + seg.ux * proj;
          const contactY = seg.y1 + seg.uy * proj;
          if (checkPocketMouth && isInsidePocketMouth(contactX, contactY)) {
            bestT = t;
            hitType = 'pocket';
            normalX = nx;
            normalY = ny;
          } else {
            bestT = t;
            hitType = 'wall';
            normalX = nx;
            normalY = ny;
          }
        }
      }
    }

    // Rounded vertex cap around seg.x1, seg.y1
    const vx = seg.x1 - originX;
    const vy = seg.y1 - originY;
    const projV = vx * dirX + vy * dirY;
    if (projV > 0) {
      const perpSq = vx * vx + vy * vy - projV * projV;
      if (perpSq < radius * radius) {
        const t = projV - Math.sqrt(radius * radius - perpSq);
        if (t > 1e-4 && t < bestT) {
          if (checkPocketMouth && isInsidePocketMouth(seg.x1, seg.y1)) {
            bestT = t;
            hitType = 'pocket';
          } else {
            const hx = originX + dirX * t;
            const hy = originY + dirY * t;
            const dLen = Math.hypot(hx - seg.x1, hy - seg.y1) || 1;
            bestT = t;
            hitType = 'wall';
            normalX = (hx - seg.x1) / dLen;
            normalY = (hy - seg.y1) / dLen;
          }
        }
      }
    }
  };

  // 1. Polygonal wall segments
  if (walls) {
    for (const seg of walls) {
      testSegment(seg, true);
    }
  }

  // 2. Metallic pyramid studs (exact 4-segment rounded-corner test matching stepPhysics 1:1!)
  if (obstacles) {
    for (const obs of obstacles) {
      const hw = obs.w / 2;
      const hh = obs.h / 2;
      const pts = [
        [obs.x - hw, obs.y - hh],
        [obs.x + hw, obs.y - hh],
        [obs.x + hw, obs.y + hh],
        [obs.x - hw, obs.y + hh],
      ];
      for (let i = 0; i < 4; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % 4];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len = Math.hypot(dx, dy);
        testSegment({
          x1: a[0], y1: a[1], x2: b[0], y2: b[1],
          len, ux: dx / len, uy: dy / len, nx: -dy / len, ny: dx / len,
        }, false);
      }
    }
  }

  // 3. Swept circle vs object balls
  if (balls) {
    for (const b of balls) {
      if (b.isCue || b.pocketed || b.dropping || b.id === ignoreBallId) continue;
      const ocX = b.x - originX;
      const ocY = b.y - originY;
      const proj = ocX * dirX + ocY * dirY;
      if (proj <= 0) continue;

      const sumR = radius + b.r;
      const perpSq = ocX * ocX + ocY * ocY - proj * proj;
      if (perpSq >= sumR * sumR) continue;

      const thc = Math.sqrt(sumR * sumR - perpSq);
      const t = proj - thc;
      if (t > 1e-4 && t < bestT) {
        bestT = t;
        hitType = 'ball';
        targetBall = b;
      }
    }
  }

  return {
    t: bestT,
    endX: originX + dirX * bestT,
    endY: originY + dirY * bestT,
    hitType,
    normalX,
    normalY,
    targetBall,
  };
}

function computeAimGuide(cueBall, dirX, dirY, balls, walls, obstacles, pockets, aimLevel) {
  const maxBounces = aimLevel >= 6 ? 3 : aimLevel >= 4 ? 2 : 1;
  const bounceLengths = [0, 150, 235, 295, 345, 445, 560];
  const postBounceMaxLen = bounceLengths[Math.min(bounceLengths.length - 1, aimLevel)] || 150;

  const segments = [];
  let curX = cueBall.x;
  let curY = cueBall.y;
  let curDX = dirX;
  let curDY = dirY;

  let hitBall = null;
  let hitBallX = 0;
  let hitBallY = 0;
  let hitInDirX = dirX;
  let hitInDirY = dirY;

  for (let bIdx = 0; bIdx <= maxBounces; bIdx++) {
    const isBounceSeg = bIdx > 0;
    const segMaxLen = isBounceSeg ? postBounceMaxLen * Math.pow(0.76, bIdx - 1) : 660;
    const checkBalls = !isBounceSeg || aimLevel >= 2 ? balls : null;

    const ray = castSingleRay(curX, curY, curDX, curDY, cueBall.r, segMaxLen, checkBalls, walls, obstacles, pockets, null);
    segments.push({
      x1: curX,
      y1: curY,
      x2: ray.endX,
      y2: ray.endY,
      bounceIndex: bIdx,
      hitType: ray.hitType,
    });

    if (ray.hitType === 'ball' && ray.targetBall) {
      hitBall = ray.targetBall;
      hitBallX = ray.endX;
      hitBallY = ray.endY;
      hitInDirX = curDX;
      hitInDirY = curDY;
      break;
    }

    if (ray.hitType === 'wall' && bIdx < maxBounces) {
      const dot = curDX * ray.normalX + curDY * ray.normalY;
      curDX = curDX - 2 * dot * ray.normalX;
      curDY = curDY - 2 * dot * ray.normalY;
      curX = ray.endX + ray.normalX * 0.25;
      curY = ray.endY + ray.normalY * 0.25;
    } else {
      break;
    }
  }

  const targetSegments = [];
  let cueDeflectX = 0;
  let cueDeflectY = 0;

  if (hitBall) {
    const nx = hitBall.x - hitBallX;
    const ny = hitBall.y - hitBallY;
    const len = Math.hypot(nx, ny) || 1;
    const tdx = nx / len;
    const tdy = ny / len;

    // Exact mass-aware & restitution-aware cue ball deflection matching stepPhysics!
    const restitutionBall = 0.948;
    const invA = 1 / cueBall.mass;
    const invB = 1 / hitBall.mass;
    const vn = -(hitInDirX * tdx + hitInDirY * tdy); // relative vel along normal
    const jImp = (-(1 + restitutionBall) * vn) / (invA + invB);
    const afterX = hitInDirX - jImp * tdx * invA;
    const afterY = hitInDirY - jImp * tdy * invA;
    const aLen = Math.hypot(afterX, afterY);
    if (aLen > 0.02) {
      cueDeflectX = afterX / aLen;
      cueDeflectY = afterY / aLen;
    }

    const objLen = aimLevel >= 6 ? 340 : aimLevel >= 5 ? 250 : aimLevel >= 3 ? 180 : aimLevel >= 2 ? 105 : 68;
    const objRay1 = castSingleRay(hitBall.x, hitBall.y, tdx, tdy, hitBall.r, objLen, null, walls, obstacles, pockets, hitBall.id);
    targetSegments.push({
      x1: hitBall.x,
      y1: hitBall.y,
      x2: objRay1.endX,
      y2: objRay1.endY,
      bounceIndex: 0,
    });

    if (objRay1.hitType === 'wall' && aimLevel >= 2) {
      const odot = tdx * objRay1.normalX + tdy * objRay1.normalY;
      const rdx = tdx - 2 * odot * objRay1.normalX;
      const rdy = tdy - 2 * odot * objRay1.normalY;
      const bounceRem = aimLevel >= 5 ? 190 : aimLevel >= 3 ? 125 : 75;
      const objRay2 = castSingleRay(
        objRay1.endX + objRay1.normalX * 0.25,
        objRay1.endY + objRay1.normalY * 0.25,
        rdx,
        rdy,
        hitBall.r,
        bounceRem,
        null,
        walls,
        obstacles,
        pockets,
        hitBall.id
      );
      targetSegments.push({
        x1: objRay1.endX,
        y1: objRay1.endY,
        x2: objRay2.endX,
        y2: objRay2.endY,
        bounceIndex: 1,
      });
    }
  }

  return {
    segments,
    targetBall: hitBall,
    hitBallX,
    hitBallY,
    targetSegments,
    cueDeflectX,
    cueDeflectY,
  };
}

Object.assign(PF, {
  getEffectivePocketRadius,
  getEffectiveObjectBallRadius,
  buildMapWalls,
  isPointInsideMap,
  stepPhysics,
  computeAimGuide,
});
})(window.PF = window.PF || {});
