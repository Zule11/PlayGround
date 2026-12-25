(() => {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const $ = (id) => document.getElementById(id);
  const ui = { speed: $('speedValue'), fill: $('speedFill'), mode: $('speedMode'), boost: $('boostStatus'), distance: $('distanceValue'), best: $('bestValue'), altitude: $('altitude'), toast: $('toast'), flash: $('boostFlash'), start: $('startScreen'), end: $('endScreen'), finalDistance: $('finalDistance'), finalSpeed: $('finalSpeed') };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  let W = 0, H = 0, dpr = 1, lastTime = 0, gameState = 'ready', elapsed = 0, distance = 0, speed = 0, topSpeed = 0;
  let planeX = 0, steering = 0, boostTime = 0, shake = 0, toastTimer = 0, boostGlow = 0, takeoffTime = 0, isFlying = false, soundOn = true;
  let worldOffset = 0, spawnTimer = 0, objects = [], particles = [], best = Number(localStorage.getItem('runwayRushBest') || 0);
  let pointerKeys = { left: false, right: false };
  ui.best.textContent = best;

  function resize() {
    const r = canvas.getBoundingClientRect();
    W = Math.max(1, r.width); H = Math.max(1, r.height); dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize); resize();

  function horizon() { return H * (H < 560 ? .39 : .405); }
  function flightProgress() { return isFlying ? clamp((takeoffTime - 1.2) / 3.3, 0, 1) : 0; }
  function runwayHalf(z) { return lerp(W * .055, W * .47, Math.pow(clamp(z, 0, 1), .91)); }
  function project(x, z) { const y0 = horizon(); const depth = Math.pow(clamp(z, 0, 1.08), 1.3); return { x: W / 2 + x * runwayHalf(z), y: y0 + (H - y0) * depth, scale: .16 + depth * 1.1 }; }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  function drawSky() {
    const h = horizon();
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#77a9bb'); sky.addColorStop(.44, '#c8d7d1'); sky.addColorStop(.72, '#e2dfc9'); sky.addColorStop(1, '#93ac9c');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    const sunX = W * .78, sunY = H * .18;
    const halo = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, H * .29);
    halo.addColorStop(0, 'rgba(255,244,202,.53)'); halo.addColorStop(.25, 'rgba(255,238,196,.17)'); halo.addColorStop(1, 'rgba(255,238,196,0)');
    ctx.fillStyle = halo; ctx.fillRect(sunX - H * .3, sunY - H * .3, H * .6, H * .6);
    ctx.fillStyle = 'rgba(255,248,218,.68)'; ctx.beginPath(); ctx.arc(sunX, sunY, Math.max(13, H * .027), 0, Math.PI * 2); ctx.fill();
    // Thin high clouds and far mountains add depth to the airport horizon.
    ctx.fillStyle = 'rgba(255,255,255,.24)';
    for (let i = 0; i < 5; i++) {
      const cx = W * (.09 + i * .2) - (worldOffset * .035 % (W * .18));
      ctx.beginPath(); ctx.ellipse(cx, H * (.13 + (i % 2) * .09), W * .085, 7 + i % 2 * 3, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.save(); ctx.globalAlpha *= 1 - flightProgress();
    ctx.fillStyle = '#879f9c'; ctx.beginPath(); ctx.moveTo(0, h + 4);
    for (let i = 0; i <= 18; i++) { const x = W * i / 18; const y = h - H * (.035 + Math.sin(i * 1.7) * .018 + Math.cos(i * .79) * .02); ctx.lineTo(x, y); }
    ctx.lineTo(W, h + 20); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#9bb2a7'; ctx.beginPath(); ctx.moveTo(0, h + 12);
    for (let i = 0; i <= 22; i++) { const x = W * i / 22; const y = h - H * (.015 + Math.sin(i * 1.1 + 1) * .011 + Math.cos(i * 1.91) * .008); ctx.lineTo(x, y); }
    ctx.lineTo(W, h + 30); ctx.closePath(); ctx.fill(); ctx.restore();
  }

  function drawAirport() {
    const h = horizon();
    ctx.save(); ctx.globalAlpha *= 1 - flightProgress();
    // Broad apron and grassy margins.
    ctx.fillStyle = '#91a797'; ctx.fillRect(0, h, W, H - h);
    ctx.fillStyle = '#b2b7a3'; ctx.beginPath(); ctx.moveTo(W * .15, h); ctx.lineTo(W * .85, h); ctx.lineTo(W * 1.2, H); ctx.lineTo(-W * .2, H); ctx.closePath(); ctx.fill();
    // Taxiway running along the runway edges.
    for (const side of [-1, 1]) {
      const edge = (z) => W / 2 + side * runwayHalf(z) * 1.22;
      ctx.fillStyle = '#777f7d'; ctx.beginPath(); ctx.moveTo(edge(0), h); ctx.lineTo(edge(1), H); ctx.lineTo(side > 0 ? W * 1.25 : -W * .25, H); ctx.lineTo(side > 0 ? W * .55 : W * .45, h); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(245,230,159,.7)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(edge(.02), h + 5); ctx.lineTo(edge(.98), H); ctx.stroke();
    }
    // Terminal buildings with glass façade, hangars and control tower.
    drawBuilding(W * .045, h - 37, W * .17, 44, '#768f91');
    drawBuilding(W * .76, h - 31, W * .19, 38, '#899e9a');
    const tx = W * .18, ty = h - 63;
    ctx.fillStyle = '#7f9695'; ctx.fillRect(tx, ty + 17, 15, 46);
    ctx.fillStyle = '#516e76'; ctx.fillRect(tx - 7, ty + 12, 29, 8);
    ctx.fillStyle = '#b6c9c5'; ctx.fillRect(tx - 3, ty + 3, 21, 9);
    ctx.fillStyle = '#dce7d9'; ctx.fillRect(tx - 5, ty, 25, 4);
    ctx.fillStyle = '#d2ded5'; ctx.fillRect(tx + 2, ty + 23, 3, 35);
    drawBuilding(W * .66, h - 49, W * .09, 54, '#788e8c');
    // Terminal windows.
    for (let i = 0; i < 11; i++) { const x = W * .053 + i * W * .014; ctx.fillStyle = 'rgba(197,222,216,.68)'; ctx.fillRect(x, h + 4, W * .007, 9); }
    // Distant airport light poles and apron lamps.
    const shift = (worldOffset * .00008) % 1;
    for (let i = 0; i < 6; i++) {
      const z = ((i / 6 + shift) % 1) * .16; const s = .24 + z * 4;
      for (const side of [-1, 1]) {
        const x = W / 2 + side * (runwayHalf(z) * 1.43 + W * .025 * s), y = h + z * (H - h) - 10 * s;
        ctx.strokeStyle = 'rgba(65,83,78,.7)'; ctx.lineWidth = Math.max(1, s * 1.2); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 18 * s); ctx.stroke();
        ctx.fillStyle = '#f3e5ad'; ctx.beginPath(); ctx.arc(x, y, Math.max(1.2, s * 2), 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }
  function drawBuilding(x, y, w, h, color) {
    ctx.fillStyle = color; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(213,230,220,.6)'; ctx.fillRect(x, y, w, 3);
    ctx.fillStyle = 'rgba(177,207,205,.58)';
    const count = Math.max(3, Math.round(w / 18));
    for (let i = 1; i < count; i++) ctx.fillRect(x + w * i / count, y + 8, 2, h - 11);
    ctx.fillStyle = 'rgba(54,83,84,.28)'; ctx.fillRect(x, y + h - 4, w, 4);
  }

  function drawFlightClouds() {
    const progress = flightProgress();
    if (progress <= 0) return;
    ctx.save(); ctx.globalAlpha *= progress * .72;
    for (let i = 0; i < 13; i++) {
      const span = W + 260;
      const x = ((i * W * .31 - worldOffset * .19) % span + span) % span - 130;
      const phase = (i * .173 + worldOffset * .00024) % 1;
      const y = H * (.49 + phase * .45);
      const size = (W * .025 + H * .014) * (.55 + (i % 4) * .26);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,.76)' : 'rgba(244,251,247,.58)';
      ctx.beginPath();
      ctx.ellipse(x, y, size * 2.5, size * .48, -.06, 0, Math.PI * 2);
      ctx.ellipse(x - size * .8, y - size * .13, size * .78, size * .53, -.08, 0, Math.PI * 2);
      ctx.ellipse(x + size * .25, y - size * .28, size, size * .7, .04, 0, Math.PI * 2);
      ctx.ellipse(x + size * 1.08, y - size * .09, size * .76, size * .5, .08, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawRunway() {
    const h = horizon();
    ctx.save(); ctx.globalAlpha *= 1 - flightProgress();
    const rw = ctx.createLinearGradient(0, h, 0, H); rw.addColorStop(0, '#737c7b'); rw.addColorStop(.4, '#606a6a'); rw.addColorStop(1, '#4c5859');
    ctx.fillStyle = rw; ctx.beginPath(); ctx.moveTo(W / 2 - runwayHalf(0), h); ctx.lineTo(W / 2 + runwayHalf(0), h); ctx.lineTo(W / 2 + runwayHalf(1), H); ctx.lineTo(W / 2 - runwayHalf(1), H); ctx.closePath(); ctx.fill();
    // Fine surface seams.
    ctx.strokeStyle = 'rgba(219,225,213,.1)'; ctx.lineWidth = 1;
    for (let i = 1; i < 8; i++) { const z = i / 8; const hw = runwayHalf(z); ctx.beginPath(); ctx.moveTo(W / 2 - hw, h + (H - h) * Math.pow(z, 1.3)); ctx.lineTo(W / 2 + hw, h + (H - h) * Math.pow(z, 1.3)); ctx.stroke(); }
    // Runway edge stripes.
    for (const side of [-1, 1]) {
      ctx.strokeStyle = 'rgba(247,245,220,.8)'; ctx.lineWidth = Math.max(1, W * .002); ctx.beginPath(); ctx.moveTo(W / 2 + side * runwayHalf(.01), h + 3); ctx.lineTo(W / 2 + side * runwayHalf(1), H); ctx.stroke();
      for (let i = 0; i < 8; i++) {
        let z = ((i / 8 + (worldOffset * .0012 % 1)) % 1); z = .08 + z * .88; const p = project(side * .94, z); const s = p.scale;
        ctx.fillStyle = '#e4dfbf'; ctx.fillRect(p.x - 2 * s, p.y - 7 * s, 4 * s, 12 * s);
      }
    }
    // Center dashed line, animated toward the pilot.
    for (let i = 0; i < 9; i++) {
      let z = ((i / 9 + (worldOffset * .0015 % 1)) % 1); z = .04 + z * .92;
      const p = project(0, z), dashH = 11 * p.scale, dashW = Math.max(1, 2.6 * p.scale);
      ctx.fillStyle = 'rgba(246,244,221,.86)'; ctx.fillRect(p.x - dashW / 2, p.y - dashH / 2, dashW, dashH);
    }
    // Runway aiming point blocks.
    for (const side of [-1, 1]) { const p = project(side * .63, .28); ctx.fillStyle = 'rgba(238,239,216,.65)'; ctx.fillRect(p.x - 2, p.y - 10, 4, 18); }
    // Threshold piano stripes visible behind plane.
    if (gameState === 'ready') {
      for (let i = -3; i <= 3; i++) { ctx.fillStyle = 'rgba(237,239,220,.74)'; ctx.beginPath(); ctx.moveTo(W / 2 + i * W * .026, H * .86); ctx.lineTo(W / 2 + i * W * .03, H * .97); ctx.lineTo(W / 2 + i * W * .019, H * .97); ctx.lineTo(W / 2 + i * W * .019, H * .86); ctx.closePath(); ctx.fill(); }
      ctx.fillStyle = 'rgba(242,239,214,.5)'; ctx.font = `800 ${Math.max(12, W * .02)}px 'Barlow Condensed', sans-serif`; ctx.textAlign = 'center'; ctx.fillText('09', W / 2, H * .77);
    }
    ctx.restore();
  }

  function drawObjects() {
    ctx.save(); ctx.globalAlpha *= 1 - flightProgress();
    const sorted = objects.slice().sort((a, b) => a.z - b.z);
    for (const o of sorted) {
      if (o.z < 0 || o.z > 1.15) continue;
      const p = project(o.x, o.z); const sc = p.scale; const x = p.x; const y = p.y;
      if (o.type === 'boost') drawBoostGate(x, y, sc, o);
      else drawCart(x, y, sc, o);
    }
    ctx.restore();
  }
  function drawBoostGate(x, y, sc, o) {
    const s = sc * clamp(W / 1100, .55, 1.3); const w = 33 * s, h = 35 * s;
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(elapsed * 4 + o.phase) * .045);
    ctx.shadowColor = '#ceff4c'; ctx.shadowBlur = 17 * s;
    ctx.fillStyle = 'rgba(8,37,42,.78)'; ctx.strokeStyle = '#d7ff56'; ctx.lineWidth = Math.max(1.3, 2 * s);
    ctx.beginPath(); ctx.moveTo(-w * .7, 0); ctx.lineTo(-w * .68, -h * .56); ctx.lineTo(0, -h); ctx.lineTo(w * .68, -h * .56); ctx.lineTo(w * .7, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#d7ff56'; ctx.beginPath(); ctx.moveTo(-w * .52, -h * .38); ctx.lineTo(-w * .16, -h * .38); ctx.lineTo(-w * .16, -h * .67); ctx.lineTo(w * .48, -h * .25); ctx.lineTo(-w * .16, h * .1); ctx.lineTo(-w * .16, -h * .14); ctx.lineTo(-w * .52, -h * .14); ctx.closePath(); ctx.fill();
    ctx.restore();
    // Glowing strip cast on the runway below the gate.
    const glow = ctx.createRadialGradient(x, y, 0, x, y, 36 * s); glow.addColorStop(0, 'rgba(214,255,80,.24)'); glow.addColorStop(1, 'rgba(214,255,80,0)'); ctx.fillStyle = glow; ctx.fillRect(x - 38 * s, y - 12 * s, 76 * s, 27 * s);
  }
  function drawCart(x, y, sc, o) {
    const s = sc * clamp(W / 1100, .55, 1.25); const w = 30 * s, h = 15 * s;
    ctx.fillStyle = 'rgba(15,25,26,.28)'; ctx.beginPath(); ctx.ellipse(x, y + 3 * s, w * .75, 4 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d58d42'; ctx.beginPath(); ctx.moveTo(x - w * .5, y - h * .4); ctx.lineTo(x - w * .35, y - h); ctx.lineTo(x + w * .35, y - h); ctx.lineTo(x + w * .52, y - h * .4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e9c48b'; ctx.fillRect(x - w * .22, y - h * .82, w * .42, h * .34);
    ctx.fillStyle = '#29383a'; ctx.fillRect(x - w * .53, y - h * .35, w * 1.06, h * .35);
    ctx.fillStyle = '#edf0d2'; ctx.fillRect(x - w * .5, y - h * .36, w * .12, h * .14); ctx.fillRect(x + w * .38, y - h * .36, w * .12, h * .14);
    ctx.fillStyle = '#252e2d'; for (const side of [-1, 1]) { ctx.beginPath(); ctx.arc(x + side * w * .32, y, 2.4 * s, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = 'rgba(250,247,208,.35)'; ctx.fillRect(x - w * .35, y - h * 1.3, w * .7, 1.5 * s);
  }

  function drawPlane() {
    const x = W / 2 + planeX * runwayHalf(.82) * .62;
    const airborne = gameState === 'playing' && (speed > 390 || isFlying) ? clamp(takeoffTime / 6, 0, 1) : 0;
    const baseY = H * (H < 560 ? .82 : .825) - airborne * H * .27;
    const tilt = steering * -.11;
    const scale = clamp(W / 1100, .68, 1.2);
    ctx.save(); ctx.translate(x, baseY); ctx.rotate(tilt); ctx.scale(scale, scale);
    // Soft aircraft shadow, offset toward the runway while airborne.
    ctx.save(); ctx.globalAlpha = .25 * (1 - airborne * .75); ctx.fillStyle = '#122a31'; ctx.beginPath(); ctx.ellipse(0, 47 + airborne * 90, 67 - airborne * 27, 13 - airborne * 3, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    // Engine glow and speed streaks.
    if (gameState === 'playing' && speed > 215) {
      const flame = speed > 390 ? 1 : .4;
      for (const side of [-1, 1]) {
        const gx = side * 20;
        const grad = ctx.createLinearGradient(gx, 23, gx, 55 + 22 * flame); grad.addColorStop(0, 'rgba(111,237,246,.9)'); grad.addColorStop(.5, 'rgba(198,255,96,.75)'); grad.addColorStop(1, 'rgba(255,177,73,0)');
        ctx.fillStyle = grad; ctx.beginPath(); ctx.moveTo(gx - 5, 21); ctx.lineTo(gx + 5, 21); ctx.lineTo(gx + 3, 55 + 22 * flame); ctx.lineTo(gx, 62 + 23 * flame); ctx.lineTo(gx - 3, 55 + 22 * flame); ctx.closePath(); ctx.fill();
      }
      if (speed > 390) for (let i = 0; i < 5; i++) { ctx.strokeStyle = `rgba(220,255,190,${.22 + Math.random() * .2})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(rnd(-100, 100), 10); ctx.lineTo(rnd(-120, 120), rnd(72, 120)); ctx.stroke(); }
    }
    // Tailplane and wing silhouette.
    const wingGrad = ctx.createLinearGradient(0, -10, 0, 23); wingGrad.addColorStop(0, '#eff4e9'); wingGrad.addColorStop(.55, '#c4d8d4'); wingGrad.addColorStop(1, '#738d91');
    ctx.fillStyle = wingGrad; ctx.strokeStyle = 'rgba(41,73,82,.65)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-12, 28); ctx.lineTo(-65, 43); ctx.lineTo(-73, 39); ctx.lineTo(-46, 19); ctx.lineTo(-24, 12); ctx.lineTo(-18, 23); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(12, 28); ctx.lineTo(65, 43); ctx.lineTo(73, 39); ctx.lineTo(46, 19); ctx.lineTo(24, 12); ctx.lineTo(18, 23); ctx.closePath(); ctx.fill(); ctx.stroke();
    // Wing accent panels and markings.
    ctx.fillStyle = '#78cbd0'; ctx.beginPath(); ctx.moveTo(-61, 38); ctx.lineTo(-34, 25); ctx.lineTo(-28, 28); ctx.lineTo(-57, 40); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(61, 38); ctx.lineTo(34, 25); ctx.lineTo(28, 28); ctx.lineTo(57, 40); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d7ff56'; ctx.fillRect(-55, 37, 8, 3); ctx.fillRect(47, 37, 8, 3);
    // Fuselage, nose toward the horizon.
    const body = ctx.createLinearGradient(-12, 0, 13, 0); body.addColorStop(0, '#8aa9ac'); body.addColorStop(.24, '#edf3e9'); body.addColorStop(.55, '#ffffff'); body.addColorStop(.82, '#dce8e2'); body.addColorStop(1, '#799397');
    ctx.fillStyle = body; ctx.strokeStyle = 'rgba(37,69,78,.66)'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(0, -58); ctx.bezierCurveTo(6, -51, 8, -30, 8, -7); ctx.lineTo(13, 25); ctx.lineTo(10, 45); ctx.lineTo(0, 52); ctx.lineTo(-10, 45); ctx.lineTo(-13, 25); ctx.lineTo(-8, -7); ctx.bezierCurveTo(-8, -30, -6, -51, 0, -58); ctx.closePath(); ctx.fill(); ctx.stroke();
    // Cockpit glazing, centerline and tail fin.
    ctx.fillStyle = '#345e68'; ctx.beginPath(); ctx.moveTo(0, -47); ctx.quadraticCurveTo(6, -40, 5, -29); ctx.lineTo(0, -24); ctx.lineTo(-5, -29); ctx.quadraticCurveTo(-6, -40, 0, -47); ctx.fill();
    ctx.fillStyle = '#70c9cc'; ctx.beginPath(); ctx.moveTo(0, -44); ctx.quadraticCurveTo(3, -38, 3, -31); ctx.lineTo(0, -29); ctx.lineTo(-3, -31); ctx.quadraticCurveTo(-3, -38, 0, -44); ctx.fill();
    ctx.strokeStyle = 'rgba(87,172,178,.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -22); ctx.lineTo(0, 40); ctx.stroke();
    ctx.fillStyle = '#d7ff56'; ctx.beginPath(); ctx.moveTo(0, 17); ctx.lineTo(-10, 42); ctx.lineTo(-6, 47); ctx.lineTo(0, 42); ctx.lineTo(6, 47); ctx.lineTo(10, 42); ctx.closePath(); ctx.fill();
    // Horizontal stabilizer and upright tail.
    ctx.fillStyle = '#d6e3df'; ctx.beginPath(); ctx.moveTo(-6, 36); ctx.lineTo(-27, 49); ctx.lineTo(-31, 48); ctx.lineTo(-16, 32); ctx.lineTo(-7, 30); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(6, 36); ctx.lineTo(27, 49); ctx.lineTo(31, 48); ctx.lineTo(16, 32); ctx.lineTo(7, 30); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#9fb9ba'; ctx.beginPath(); ctx.moveTo(-7, 35); ctx.lineTo(0, 20); ctx.lineTo(7, 35); ctx.lineTo(5, 48); ctx.lineTo(0, 52); ctx.lineTo(-5, 48); ctx.closePath(); ctx.fill();
    // Small wing-mounted engines.
    for (const side of [-1, 1]) { ctx.fillStyle = '#687f82'; ctx.beginPath(); ctx.ellipse(side * 27, 26, 5, 11, side * -.12, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#283d43'; ctx.beginPath(); ctx.ellipse(side * 27, 30, 3.3, 6, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (shake > 0) ctx.translate(rnd(-shake, shake), rnd(-shake / 2, shake / 2));
    drawSky(); drawAirport(); drawRunway(); drawObjects(); drawFlightClouds(); drawParticles(); drawPlane();
    ctx.restore();
  }
  function drawParticles() {
    for (const p of particles) { const alpha = p.life / p.max; ctx.globalAlpha = alpha; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.4 - alpha * .4), 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
  }
  function addBurst(x, y) {
    for (let i = 0; i < 36; i++) { const a = Math.random() * Math.PI * 2, v = rnd(45, 210); particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(.35, .85), max: .85, size: rnd(1.2, 4), color: Math.random() > .35 ? '#d7ff56' : '#86e5e9' }); }
  }
  function spawn() {
    spawnTimer -= 1;
    if (spawnTimer > 0) return;
    const type = Math.random() < .64 ? 'boost' : 'cart';
    const x = Math.round(rnd(-.72, .72) * 4) / 4;
    objects.push({ type, x, z: -.08, phase: Math.random() * 6, hit: false });
    spawnTimer = type === 'boost' ? rnd(98, 145) : rnd(90, 132);
    if (distance < 250) spawnTimer *= 1.18;
  }
  function collect(o) {
    o.hit = true; boostTime = 3.8; speed = 500; topSpeed = 500; boostGlow = .55; toastTimer = 1.3;
    ui.toast.classList.add('show'); ui.flash.classList.remove('active'); void ui.flash.offsetWidth; ui.flash.classList.add('active');
    const p = project(o.x, o.z); addBurst(p.x, p.y - 12);
    if (soundOn) tone(660, .09, 'sine', .045);
  }
  function crash() {
    if (gameState !== 'playing') return;
    gameState = 'crashed'; shake = 9; speed = 0;
    const x = W / 2 + planeX * runwayHalf(.82) * .62;
    addBurst(x, H * .79);
    setTimeout(() => {
      ui.finalDistance.textContent = `${Math.floor(distance)} m`;
      ui.finalSpeed.textContent = `${Math.floor(topSpeed)} km/h`;
      ui.end.classList.remove('hidden');
    }, 650);
  }
  function update(dt) {
    dt = Math.min(dt, .05); elapsed += dt;
    if (gameState === 'playing') {
      steering = (pointerKeys.right || keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) - (pointerKeys.left || keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
      planeX = clamp(planeX + steering * dt * (boostTime > 0 ? .92 : .8), -.86, .86);
      if (boostTime > 0) { boostTime = Math.max(0, boostTime - dt); speed = lerp(speed, 500, Math.min(1, dt * 8)); }
      else if (isFlying) speed = lerp(speed, 430, Math.min(1, dt * 1.2));
      else speed = lerp(speed, 245 + Math.min(65, distance * .04), dt * .21);
      if (isFlying || speed > 390) takeoffTime += dt;
      else takeoffTime = Math.max(0, takeoffTime - dt * 2);
      if (!isFlying && takeoffTime >= 1.2) {
        isFlying = true;
        objects = [];
      }
      distance += speed / 3.6 * dt;
      worldOffset += speed * dt;
      topSpeed = Math.max(topSpeed, speed);
      if (!isFlying) {
        spawn();
        for (const o of objects) {
          o.z += dt * (.14 + speed / 480 * .3);
          if (!o.hit && o.z > .72 && o.z < 1.04 && Math.abs(o.x - planeX * .62) < (o.type === 'boost' ? .25 : .2)) {
            if (o.type === 'boost') collect(o); else { o.hit = true; crash(); }
          } else if (!o.hit && o.z > 1.01) o.hit = true;
        }
        objects = objects.filter(o => o.z < 1.18 && (!o.hit || o.z < 1.1));
      }
    } else if (gameState === 'ready') { worldOffset += 32 * dt; }
    if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) ui.toast.classList.remove('show'); }
    boostGlow = Math.max(0, boostGlow - dt);
    shake = Math.max(0, shake - dt * 23);
    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 70 * dt; p.life -= dt; }
    particles = particles.filter(p => p.life > 0);
    const shownSpeed = Math.max(0, Math.round(speed));
    ui.speed.textContent = String(shownSpeed).padStart(3, '0'); ui.fill.style.width = `${shownSpeed / 5}%`;
    ui.mode.textContent = gameState === 'ready' ? 'READY FOR TAKEOFF' : gameState === 'crashed' ? 'FLIGHT ENDED' : isFlying ? '✦ AIRBORNE — CRUISING' : boostTime > 0 ? '✦ TURBO ENGAGED' : speed > 390 ? 'LIFT — CLIMBING' : 'FULL THROTTLE';
    ui.boost.innerHTML = boostTime > 0 ? `TURBO <b>${boostTime.toFixed(1)}s</b>` : 'TURBO <b>—</b>';
    ui.distance.textContent = Math.floor(distance).toLocaleString();
    ui.altitude.textContent = isFlying ? `${Math.round(clamp(80 + (takeoffTime - 1.2) * 95, 80, 12000)).toLocaleString()} FT` : speed > 390 ? 'LIFTING' : 'GROUND';
    if (Math.floor(distance) > best) { best = Math.floor(distance); localStorage.setItem('runwayRushBest', best); ui.best.textContent = best; }
  }
  let keys = new Set();
  function frame(now) { const dt = lastTime ? (now - lastTime) / 1000 : 0; lastTime = now; update(dt); draw(); requestAnimationFrame(frame); }
  requestAnimationFrame(frame);

  function startGame() {
    gameState = 'playing'; distance = 0; speed = 95; topSpeed = 95; planeX = 0; boostTime = 0; takeoffTime = 0; isFlying = false; objects = []; particles = []; spawnTimer = 50; elapsed = 0;
    ui.start.classList.add('hidden'); ui.end.classList.add('hidden');
  }
  $('startBtn').addEventListener('click', startGame); $('restartBtn').addEventListener('click', startGame);
  window.addEventListener('keydown', e => {
    if (['ArrowLeft', 'ArrowRight', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    if (e.code === 'Enter' && (gameState === 'ready' || gameState === 'crashed')) startGame();
    if (e.code === 'Space' && gameState === 'ready') startGame();
  });
  window.addEventListener('keyup', e => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); pointerKeys.left = pointerKeys.right = false; });
  function bindHold(id, key) {
    const el = $(id); el.addEventListener('pointerdown', e => { e.preventDefault(); pointerKeys[key] = true; el.setPointerCapture(e.pointerId); });
    const up = () => pointerKeys[key] = false; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
  }
  bindHold('leftBtn', 'left'); bindHold('rightBtn', 'right');
  let touchX = null;
  canvas.addEventListener('touchstart', e => { if (gameState === 'playing') touchX = e.touches[0].clientX; }, { passive: true });
  canvas.addEventListener('touchmove', e => { if (gameState !== 'playing' || touchX === null) return; const dx = e.touches[0].clientX - touchX; pointerKeys.left = dx < -18; pointerKeys.right = dx > 18; }, { passive: true });
  canvas.addEventListener('touchend', () => { touchX = null; pointerKeys.left = pointerKeys.right = false; }, { passive: true });
  $('soundBtn').addEventListener('click', e => { soundOn = !soundOn; e.currentTarget.innerHTML = soundOn ? '<span class="sound-on">♫</span>' : '<span style="opacity:.45">♫</span>'; });
  let audioCtx;
  function tone(freq, duration, type, volume) {
    try { audioCtx ||= new (window.AudioContext || window.webkitAudioContext)(); const osc = audioCtx.createOscillator(), gain = audioCtx.createGain(); osc.type = type; osc.frequency.value = freq; gain.gain.setValueAtTime(volume, audioCtx.currentTime); gain.gain.exponentialRampToValueAtTime(.001, audioCtx.currentTime + duration); osc.connect(gain); gain.connect(audioCtx.destination); osc.start(); osc.stop(audioCtx.currentTime + duration); } catch (_) {}
  }
})();
