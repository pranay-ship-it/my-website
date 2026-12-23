(() => {
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const ease = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
root.classList.add('js');
if (!still) root.classList.add('live');

/* How far a tall section has scrolled past, 0 to 1 */
const progress = el => { const r = el.getBoundingClientRect(); return clamp(-r.top / Math.max(1, r.height - innerHeight)); };

/* Chapter titles fill the width of the page */
const fits = $$('.fit');
function fit(el) {
  const box = el.parentElement, cs = getComputedStyle(box);
  let room = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const own = getComputedStyle(el);
  if (own.position === 'absolute') room = box.clientWidth - parseFloat(own.left) - parseFloat(own.right);
  // offsetWidth ignores transforms, so this holds while a scene is mid-animation
  el.style.fontSize = '200px'; el.style.width = 'max-content';
  const w = el.offsetWidth / 2; el.style.width = '';
  // Italics overhang their box, so they get a little less room
  el.style.fontSize = (100 * room / w * (el.classList.contains('slant') ? 1.0 : .995)).toFixed(2) + 'px';
}

/* ---------- WebGL helper ---------- */
function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, '#version 300 es\nprecision highp float;\n' + src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
  gl.useProgram(p);
  return u;
}

/* Runs draw(t) only while el is near the screen */
function loop(el, draw) {
  let on = false, id = 0;
  const tick = t => { id = 0; if (!on) return; draw(t / 1000); if (!still) id = requestAnimationFrame(tick); };
  new IntersectionObserver(e => { on = e[e.length - 1].isIntersecting; if (on && !id) id = requestAnimationFrame(tick); }).observe(el);
  return () => { if (on && !id) id = requestAnimationFrame(tick); };
}

/* ---------- Opening: the stage ----------
   Three layers from one photo: the lit room, the name, the figure. The name stands
   between the lights and the figure, and throws shafts of light toward the viewer. */
const stage = $('#stage'), hero = $('.hero'), tagline = $('.tagline'), note = $('.stage-note');
let redrawStage = () => {};
function heroText(s) {
  tagline.style.opacity = 1 - ease(.12, .32, s);
  note.style.opacity = still ? 0 : ease(.62, .82, s);
}
async function startStage() {
  const cv = $('#lights'), gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return stage.classList.add('plain');
  const plate = $('.plate'), figure = $('.figure');
  await Promise.all([plate.decode(), figure.decode(), document.fonts.load('900 extra-condensed 100px Archivo', 'PRANAY JAIN').catch(() => {})]);
  const u = program(gl, `
    void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`, `
    uniform vec2 R, O, C; uniform vec4 B, G, on; uniform float t, sep, dpr;
    uniform sampler2D P, F, T; out vec4 o;
    vec2 mir(vec2 u){ u = abs(u); return 1. - abs(1. - u); }
    float rnd(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float hash(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
    float room(vec2 u){
      vec4 w; vec2 a = vec2(1., 1.5);
      vec2 d = (u - vec2(.135,.108)) * a; w.x = 1. / (.004 + dot(d,d));
      d = (u - vec2(.315,.104)) * a; w.y = 1. / (.004 + dot(d,d));
      d = (u - vec2(.738,.092)) * a; w.z = 1. / (.004 + dot(d,d));
      d = (u - vec2(.975,.080)) * a; w.w = 1. / (.004 + dot(d,d));
      return dot(w, on) / dot(w, vec4(1.));
    }
    float name(vec2 p){ vec2 q = (p - O) / R; return (q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1.) ? 0. : textureLod(T, q, 0.).r; }
    void main(){
      vec2 p = vec2(gl_FragCoord.x, R.y - gl_FragCoord.y);
      vec2 u = (p - B.xy) / B.zw;
      float L = room(u), all = dot(on, vec4(.25)), n = hash(gl_FragCoord.xy + fract(t) * 61.);
      vec3 col = pow(texture(P, mir(u)).rgb, vec3(1.75,1.6,1.4)) * mix(.012, 1.06, L);
      float a = name(p); vec2 tq = clamp((p - O) / R, 0., 1.);
      float near = max(textureLod(T, tq, 4.5).r, textureLod(T, tq, 6.).r); col *= 1. - sep * smoothstep(.02, .55, near);
      col = mix(col, vec3(1.) * mix(.015, 1., L), a);
      vec2 g = (p - G.xy) / G.zw; vec4 f = vec4(0.);
      if (g.x > 0. && g.x < 1. && g.y > 0. && g.y < 1.) f = texture(F, g);
      f.rgb = f.a * pow(f.rgb / max(f.a, .004), vec3(2.1,1.9,1.65)) * mix(.012, 1.1, L);
      vec2 d = (C - p) / 40. * .62; vec2 q = p + d * n; float s = 0., k = 1.;
      for (int i = 0; i < 40; i++){ s += name(q) * k; k *= .957; q += d; }
      s /= 23.;
      col += vec3(.36,.55,1.) * s * all * (1. - a) * 1.0;
      col = f.rgb + col * (1. - f.a);
      col += vec3(.30,.48,1.) * s * all * f.a * .30;
      vec2 m = p / dpr / 74.; m.y += t * .16; m.x += sin(t * .21 + floor(m.y)) * .25; vec2 c = floor(m), h = vec2(rnd(c), rnd(c + 41.3));
      float mote = smoothstep(mix(.012, .034, h.y), .0, length(fract(m) - .1 - .8 * h)) * step(.5, rnd(c + 7.7));
      col += vec3(.7,.82,1.) * mote * L * .4;
      col += (n - .5) / 90.;
      o = vec4(col, 1.);
    }`);
  const tex = (unit, src, name, pre) => {
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!pre);
    if (src) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D); }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(u[name], unit);
  };
  tex(0, plate, 'P'); tex(1, figure, 'F', true); tex(2, null, 'T');

  const ink = document.createElement('canvas'), cx = ink.getContext('2d');
  let W, H, d, wide, w0, x0, y0;
  function layout() {
    W = stage.clientWidth; H = stage.clientHeight; d = Math.min(devicePixelRatio || 1, W > 900 ? 1.5 : 2);
    cv.width = ink.width = Math.round(W * d); cv.height = ink.height = Math.round(H * d);
    gl.viewport(0, 0, cv.width, cv.height);
    wide = W / H > .92;
    cx.setTransform(d, 0, 0, d, 0, 0); cx.fillStyle = '#000'; cx.fillRect(0, 0, W, H); cx.fillStyle = '#fff';
    const face = s => `900 extra-condensed ${s}px Archivo, "Arial Narrow", sans-serif`;
    cx.font = face(100); cx.textBaseline = 'alphabetic';
    const m = s => cx.measureText(s).width / 100, pad = W * .028;
    // Head centre sits at 43.75% across the photo and 11.7% to 20% down it
    if (wide) {
      w0 = Math.max(W, H * .92);
      const a = m('PRANAY'), b = m('JAIN'), gap = w0 * .15, fs = (W - pad * 2 - gap) / (a + b);
      x0 = pad + a * fs + gap / 2 - w0 * .4375;
      y0 = Math.min(0, H * .60 - w0 * 1.5 * .235);
      const base = y0 + w0 * 1.5 * .222;
      cx.font = face(fs); cx.textAlign = 'left'; cx.fillText('PRANAY', pad, base);
      cx.textAlign = 'right'; cx.fillText('JAIN', W - pad, base);
    } else {
      w0 = Math.max(H * .7, W * 1.2); x0 = W / 2 - w0 * .4375; y0 = H * .125;
      const fs = Math.min((W - pad * 2) / m('PRANAY'), H * .2), gap = w0 * .15, cap = fs * .7;
      const line2 = y0 + w0 * 1.5 * .215;
      cx.font = face(fs); cx.textAlign = 'center'; cx.fillText('PRANAY', W / 2, Math.max(56 + cap + 12, line2 - cap - fs * .13));
      cx.textAlign = 'right'; cx.fillText('JA', W / 2 - gap / 2, line2);
      cx.textAlign = 'left'; cx.fillText('IN', W / 2 + gap / 2, line2);
    }
    gl.activeTexture(gl.TEXTURE2); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ink); gl.generateMipmap(gl.TEXTURE_2D);
  }
  let px = 0, py = 0, tx = 0, ty = 0, born = 0;
  addEventListener('pointermove', e => { if (e.pointerType !== 'touch') { tx = e.clientX / innerWidth - .5; ty = e.clientY / innerHeight - .5; } }, { passive: true });
  // Each lamp strikes, dips, then holds
  const lamp = (t, at) => { t -= at; return t < 0 ? 0 : t < .06 ? .8 : t < .13 ? .12 : t < .19 ? .6 : t < .24 ? .3 : mix(.55, 1, ease(.24, .7, t)); };
  const draw = now => {
    born = born || now;
    const age = still ? 9 : now - born, s = still ? 0 : progress(hero), k = ease(0, 1, s);
    px += (tx - px) * .06; py += (ty - py) * .06;
    const w = w0 * (wide ? 1 : mix(1, 1.22, k)), h = w * 1.5;
    const xs = wide ? mix(x0, Math.min(0, W * .5 - w * .4375), k) : W / 2 - w * .4375;
    const ys = wide ? mix(y0, Math.min(0, H * .52 - h * .68), k) : mix(y0, H - h * .93, k);
    const far = 7, near = 16, b = [xs - px * far, ys - py * far, w, h];
    gl.uniform2f(u.R, cv.width, cv.height); gl.uniform1f(u.t, now % 600); gl.uniform1f(u.dpr, d);
    gl.uniform4f(u.B, ...b.map(v => v * d));
    gl.uniform4f(u.G, (xs + px * near) * d, (ys + py * near * .5) * d, w * d, h * d);
    gl.uniform2f(u.O, (xs - x0) * .9 * d, (ys - y0) * (wide ? .86 : 1.5) * d);
    gl.uniform2f(u.C, (xs + w * .53 + (px * .55 + Math.sin(now * .35) * .04) * W) * d, (ys + h * .07 + py * .22 * H) * d);
    gl.uniform4f(u.on, lamp(age, .35), lamp(age, .85), lamp(age, 1.3), lamp(age, 1.65));
    gl.uniform1f(u.sep, wide ? .5 : .86);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    heroText(s);
  };
  layout(); draw(performance.now() / 1000); born = 0;
  stage.classList.add('gl');
  redrawStage = loop(stage, draw);
  addEventListener('resize', () => { layout(); redrawStage(); });
}

/* ---------- 1, 5, 30, 400, 20,000 ----------
   One point per person, placed like seeds in a sunflower so every crowd is to scale. */
const crowd = $('#crowd'), count = $('#count'), steps = $$('#steps li');
const stops = [1, 5, 30, 400, 20000];
let headcount = 1;
function crowdText(s) {
  // Hold on each number, then travel to the next on a log scale
  const seg = clamp(s * 1.06, 0, .9999) * 5, i = Math.min(4, Math.floor(seg)), f = i === 4 ? 0 : ease(.5, 1, seg - i);
  const n = Math.exp(mix(Math.log(stops[i]), Math.log(stops[Math.min(4, i + 1)]), f));
  headcount = n;
  const at = f > .5 ? i + 1 : i, round = Math.round(n);
  count.textContent = round.toLocaleString('en-US') + (round >= 20000 ? '+' : '');
  count.style.fontStretch = mix(62, 112, Math.log(n) / Math.log(20000)).toFixed(1) + '%';
  steps.forEach((li, j) => li.classList.toggle('on', still || j === at));
}
function startCrowd() {
  const cv = $('#people'), gl = cv.getContext('webgl2', { antialias: false, alpha: false });
  if (!gl) return () => {};
  const u = program(gl, `
    uniform float n, t, asp, H, party, D, tilt; out vec3 c; out float al, sz;
    float h(float x){ return fract(sin(x * 12.9898) * 43758.5453); }
    void main(){
      float i = float(gl_VertexID), r = i < .5 ? 0. : .62 * sqrt(i + .35), a = i * 2.3999632, q = h(i);
      vec3 w = vec3(r * cos(a), 0., r * sin(a)); if (i > .5) w.xz += (vec2(q, h(i + 7.)) - .5) * mix(.42, 1.15, party);
      w.y += party * abs(sin(t * 5.2 + q * 1.4)) * .5 * step(.35, h(i + 3.));
      float y = t * .05, cy = cos(y), sy = sin(y); w.xz = vec2(w.x * cy - w.z * sy, w.x * sy + w.z * cy);
      float z = D + w.z * cos(tilt) - w.y * sin(tilt);
      gl_Position = vec4(1.6 * w.x / asp, 1.6 * (w.y * cos(tilt) + w.z * sin(tilt)) - .13 * z, 0., z);
      if (z < .8) gl_Position = vec4(9., 9., 9., 1.);
      sz = max(1.6, .40 * H / z) * (1. + .5 * party); if (i < .5) sz = max(sz, H * mix(.012, .024, party));
      gl_PointSize = sz;
      float wave = .5 + .5 * sin(r * .22 - t * 2.4 + sin(a * 3.) * .6), twinkle = step(.985, h(i + floor(t * 1.4 + q * 5.)));
      vec3 calm = mix(vec3(.62,.72,1.), vec3(1.), q * .7), show = mix(vec3(.07,.13,.95), vec3(.58,.72,1.), pow(wave, 3.)) + twinkle;
      c = i < .5 ? vec3(1.,.72,.38) : mix(calm, show, party);
      al = clamp(n - i, 0., 1.) * smoothstep(.8, 3., z + 1.2);
    }`, `
    in vec3 c; in float al, sz; out vec4 o;
    void main(){ float d = length(gl_PointCoord - .5) * 2.;
      float core = 1. - smoothstep(.42, .42 + 2.5 / sz + .04, d), glow = exp(-d * d * 5.) * (1. - smoothstep(.8, 1., d));
      float a = sz < 5. ? 1. - smoothstep(.7, 1., d) : max(core, glow * .55);
      o = vec4(c * a * al, a * al); }`);
  const dots = gl.getParameter(gl.CURRENT_PROGRAM);
  // Sweeping stage beams behind the crowd, only once the show is on
  const v = program(gl, `
    void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`, `
    uniform vec2 R; uniform float t, party; out vec4 o;
    void main(){ vec2 p = gl_FragCoord.xy / R.y; float asp = R.x / R.y, hor = .535; vec3 c = vec3(0.);
      for (int i = 0; i < 9; i++){ float k = float(i), x = asp * (k + .5) / 9.; vec2 d = p - vec2(x, hor); 
        float a = sin(t * (.32 + .05 * k) + k * 1.7) * .75, b = atan(d.x, d.y) - a, w = .035 + .03 * fract(k * .37);
        float s = exp(-b * b / (w * w)) * smoothstep(-.01, .05, d.y) * exp(-d.y * 1.5);
        c += s * mix(vec3(.10,.18,1.), vec3(.5,.66,1.), fract(k * .618)); }
      c += vec3(.12,.2,.9) * exp(-abs(p.y - hor) * 13.) * .8;
      o = vec4(c * party * .62, 1.); }`);
  const beams = gl.getParameter(gl.CURRENT_PROGRAM);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.clearColor(5 / 255, 7 / 255, 15 / 255, 1);
  let W, H, d;
  const size = () => { d = Math.min(devicePixelRatio || 1, 2); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * d; cv.height = H * d; gl.viewport(0, 0, cv.width, cv.height); };
  size();
  const redraw = loop(cv, now => {
    const n = still ? 20000 : headcount, g = Math.log(n) / Math.log(20000), asp = W / H;
    const party = still ? .6 : ease(.7, 1, g);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (party > 0) { gl.useProgram(beams); gl.uniform2f(v.R, cv.width, cv.height); gl.uniform1f(v.t, still ? 1 : now % 1000); gl.uniform1f(v.party, party); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.useProgram(dots);
    gl.uniform1f(u.n, n); gl.uniform1f(u.t, still ? 1 : now % 1000); gl.uniform1f(u.asp, asp); gl.uniform1f(u.H, cv.height);
    gl.uniform1f(u.party, party); gl.uniform1f(u.tilt, mix(1.15, .27, ease(.1, 1, g)));
    gl.uniform1f(u.D, (.66 * Math.sqrt(n) + 1.9) * mix(asp < 1 ? 1.5 : 1.15, 1, g));
    gl.drawArrays(gl.POINTS, 0, Math.ceil(n));
  });
  addEventListener('resize', () => { size(); redraw(); });
}

/* ---------- Battle pass ----------
   Twenty pieces hang from one rail that climbs in a circle. Scrolling turns the rail:
   the next piece comes to the front and unlocks, and the points climb with it. */
function startPass() {
  const pass = $('#pass'); if (still || !pass) return;
  const pin = $('.pass-pin', pass), pieces = $$('li', pass), words = $$('h3', pass), rails = $$('.pole', pass), pens = rails.map(c => c.getContext('2d'));
  if (!pens[0]) return;
  pass.classList.add('climb');
  const tag = $('.price-tag', pass), card = $('.card', tag), total = $('.score b', pass), stand = $('.stand', pass), string = $('.string path', pass), last = pieces.length - 1, turn = Math.PI * 2 / 8;
  // Points needed for each piece: 100, 300, 600 … 21,000
  const need = i => 50 * (i + 1) * (i + 2);
  const names = words.map(e => e.textContent.trim());
  let w, h, small, piece, tagW, radius, front, rise, cx, dpr;
  const size = () => {
    w = pin.clientWidth; h = pin.clientHeight; small = w < 860; dpr = Math.min(devicePixelRatio || 1, 1.5);
    // Clear of the sentence above, and on a phone of the price card and points below
    front = small ? Math.max(182, h * .235) : Math.max(172, h * .195);
    piece = small ? Math.min(w * .78, (h - 246 - front) / 1.27) : Math.min(h * .46, w * .32); tagW = small ? w - 36 : Math.min(270, w * .24);
    radius = small ? w * .84 : Math.min(w * .5, h * 1.05); rise = h * (small ? .1 : .125); cx = w / 2;
    pass.style.setProperty('--piece', piece + 'px'); pass.style.setProperty('--tag', tagW + 'px');
    rails.forEach(c => { c.width = w * dpr; c.height = h * dpr; });
    words.forEach(e => { const t = e.firstElementChild; e.style.setProperty('--word', '100px'); e.style.setProperty('--word', 100 * w * .95 / t.offsetWidth + 'px'); });
  };
  // Where a point on the rail lands on screen; d is how many pieces ahead of the front it is
  const place = d => { const a = d * turn, z = Math.cos(a), s = 1 / (1 + .55 * (1 - z)); return { x: cx + radius * Math.sin(a) * s, y: h * .3 + (front - d * rise - h * .3) * s, z, s, a }; };
  let at = -1, was = -1, tilt = 0, push = 0, clock = 0, shown = -1;
  const draw = t => {
    const dt = Math.min(.05, t - clock || .016); clock = t;
    // Each piece rests at the front for a moment, then the rail moves on
    const raw = Math.min(last, -1 + progress(pass) * (last + 1.5)), step = Math.floor(raw), goal = step + ease(.12, .88, raw - step);
    at += (goal - at) * (1 - Math.exp(-dt * 13)); if (Math.abs(goal - at) < .0004) at = goal;
    const speed = (at - was) / dt; was = at;
    push += (-tilt * 90 - push * 6 - speed * 34) * dt; tilt = clamp(tilt + push * dt, -16, 16);

    pieces.forEach((e, i) => {
      const d = i - at, hide = Math.abs(d) > 6.4;
      if (hide) { if (!e.off) { e.off = true; e.style.visibility = 'hidden'; } return; }
      if (e.off !== false) { e.off = false; e.style.visibility = 'visible'; }
      const p = place(d), near = Math.max(0, 1 - Math.abs(d)), locked = ease(.1, .55, d), glow = mix(.34, 1, ease(-1, .85, p.z)) * (1 - locked), s = p.s * (1 + near * .12);
      e.style.transform = `translate(${p.x.toFixed(1)}px,${(p.y - piece * .012).toFixed(1)}px) translateX(-50%) perspective(1100px) rotateY(${(Math.sin(p.a) * 46).toFixed(1)}deg) rotate(${(tilt * (1 - near * .45)).toFixed(2)}deg) scale(${s.toFixed(4)})`;
      e.style.filter = `brightness(${glow.toFixed(2)}) invert(${(locked * mix(.09, .17, (p.z + 1) / 2)).toFixed(3)})`;
      e.style.opacity = (1 - ease(5.2, 6.4, Math.abs(d))).toFixed(2);
      e.style.zIndex = Math.round(50 + p.z * 45) + (p.z > 0 ? 60 : 0);
    });

    // The rail: mint as far as you have climbed, grey beyond
    pens.forEach(g => { g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); g.lineCap = 'round'; });
    let a = place(-6.6);
    for (let n = -66; n < 66; n++) {
      // The rail begins just below the first piece and ends just past the last
      const d = n / 10, b = place(d + .1); if (d + at < -1.6 || d + at > last + .5) { a = b; continue; }
      const g = pens[a.z > 0 ? 1 : 0], lit = n < 0, k = mix(.34, 1, ease(-1, .85, a.z)) * (1 - ease(5.2, 6.6, Math.abs(d)));
      g.globalAlpha = k; g.lineWidth = (small ? 6 : 9) * a.s; g.strokeStyle = lit ? '#3cc9b1' : '#4a4a4a';
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); a = b;
    }
    const tip = place(0), g = pens[1]; g.globalAlpha = 1; g.fillStyle = '#eafffa'; g.shadowColor = '#3cc9b1'; g.shadowBlur = 24 * dpr;
    g.beginPath(); g.arc(tip.x, tip.y, small ? 6 : 9, 0, 7); g.fill(); g.shadowBlur = 0;

    // The string runs from the piece to the hole in its tag
    const inn = ease(-.75, -.2, at), tx = cx + piece * .63, ty = h * .47;
    if (!small) {
      const sx = cx + piece * .1, sy = front + piece * .5, ex = tx + tagW / 2, ey = ty + 21;
      string.setAttribute('d', `M${sx.toFixed(1)},${sy.toFixed(1)}C${(sx + (ex - sx) * .5).toFixed(1)},${(sy - piece * .16).toFixed(1)} ${(ex - tilt * 2).toFixed(1)},${(ey - piece * .3).toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}`); string.style.opacity = inn;
    }

    // One word per level, passing behind the rail as you climb
    words.forEach((e, i) => {
      const v = Math.max((at - (i * 5 + 2)) / 5, i ? -9 : -.3), y = (ease(.38, .62, v) - ease(.38, .62, -v)) * 1.05 + v * .1, on = Math.abs(v) < .66;
      e.style.visibility = on ? 'visible' : 'hidden'; if (on) e.style.transform = `translateY(${(y * h).toFixed(1)}px)`;
    });

    // The swing tag turns over between pieces
    const now = clamp(Math.round(at), 0, last), half = at < 0 ? 0 : at - now;
    if (now !== shown) { shown = now; card.innerHTML = $('.info', pieces[now]).innerHTML; const s = $('s', card), k = s.textContent.length; s.removeAttribute('title'); s.innerHTML = '$'.repeat(k) + `<u>${'$'.repeat(4 - k)}</u>`; }
    tag.style.opacity = inn; tag.style.transform = small ? `translate(18px,${(front + piece * 1.27).toFixed(1)}px)` : `translate(${tx.toFixed(1)}px,${ty.toFixed(1)}px) rotate(${(4 + tilt * .8).toFixed(2)}deg)`;
    card.style.transform = small ? `rotateX(${(half * -180).toFixed(1)}deg)` : `rotateY(${(half * 180).toFixed(1)}deg)`;

    const base = Math.floor(at), pts = at <= -1 ? 0 : mix(base < 0 ? 0 : need(base), need(Math.min(last, base + 1)), at - base);
    const text = (Math.round(pts / 10) * 10).toLocaleString('en-US'); if (total.textContent !== text) total.textContent = text;
    const open = clamp(Math.floor(at + .5) + 1, 0, last + 1), line = open ? `${names[Math.floor((open - 1) / 5)]} level, ${open} of ${last + 1} unlocked` : `0 of ${last + 1} unlocked`;
    if (stand.textContent !== line) stand.textContent = line;
  };
  size(); draw(0);
  new ResizeObserver(size).observe(pin); document.fonts?.ready.then(size);
  loop(pass, draw);
}

/* ---------- Professor's letter: words light up as they are read ---------- */
const letter = $('#letter'), words = [];
if (!still) $$('.say', letter).forEach(p => {
  const parts = p.textContent.split(' '); p.textContent = '';
  parts.forEach((w, i) => { const s = document.createElement('span'); s.className = 'w'; s.textContent = w; words.push(s); p.append(i ? ' ' : '', s); });
});
let lit = -1;
function readLetter() {
  if (still) return;
  const r = letter.getBoundingClientRect(); if (r.top > innerHeight * 1.2 || r.bottom < -200) return;
  const at = Math.round(clamp((innerHeight * .82 - r.top) / (r.height * .92)) * (words.length + 14));
  if (at === lit) return; lit = at;
  words.forEach((w, i) => w.style.setProperty('--o', clamp(.42 + (at - i) / 12, .42, 1).toFixed(2)));
}

/* ---------- The four lights turn to face you, and the room becomes a whiteboard ---------- */
const next = $('#whats-next'), pin = $('#next'), n1 = $('.n1'), n2 = $('.n2'), hand = $('.hand'), suns = $$('.suns i');
function flood() {
  if (still) return;
  const s = progress(next), f = ease(.3, .62, s);
  suns.forEach((e, i) => { const on = ease(.02 + i * .05, .07 + i * .05, s); e.style.transform = `scale(${on * (.8 + f * f * 9)})`; e.style.opacity = on; });
  pin.style.setProperty('--flood', ease(.46, .6, s));
  const c = ease(.32, .58, s), up = (lo, hi, k) => Math.round(mix(lo, hi, Math.pow(c, k)));
  pin.style.background = `rgb(${up(5, 241, 2.6)},${up(7, 243, 2)},${up(15, 241, .8)})`;
  n1.style.opacity = 1 - ease(.32, .42, s); n1.style.visibility = s > .43 ? 'hidden' : '';
  // The name is written left to right, at the pace you scroll
  const w = clamp((s - .58) / .34) * 118; n2.style.visibility = w ? '' : 'hidden';
  hand.style.clipPath = `polygon(-5% -5%,${w}% -5%,${w - 14}% 105%,-5% 105%)`;
  const lit = s > .5; next.dataset.bg = lit ? '#f1f3f1' : '#05070f'; next.dataset.fg = lit ? '#14130f' : '#fff';
}

/* ---------- March 2026: scrolling down moves the photos sideways ---------- */
const strip = $('#strip'), rail = $('#rail'); let travel = 0;
function sizeStrip() {
  travel = 0; strip.style.height = ''; rail.style.transform = '';
  if (still || innerWidth <= 860) return;
  travel = Math.max(0, rail.offsetWidth - root.clientWidth); strip.style.height = innerHeight + travel + 'px';
}
function moveStrip() { if (travel) rail.style.transform = `translate3d(${-progress(strip) * travel}px,0,0)`; }
rail.addEventListener('focusin', e => {
  if (!travel || !e.target.matches(':focus-visible')) return;
  const f = e.target.getBoundingClientRect(), r = rail.getBoundingClientRect(), at = clamp((f.left - r.left - (innerWidth - f.width) / 2) / travel);
  scrollTo({ top: scrollY + strip.getBoundingClientRect().top + at * travel, behavior: 'instant' });
});

/* ---------- A sentence arrives as a voice, and becomes something to read ---------- */
const voice = $('#voice'), letters = [];
if (!still) {
  const text = voice.textContent, full = document.createElement('span'), show = document.createElement('span');
  full.className = 'sr'; full.textContent = text; show.setAttribute('aria-hidden', 'true');
  for (const ch of text) {
    if (ch === ' ') { show.append(' '); continue; }
    const l = document.createElement('span'), i = letters.length; l.className = 'l'; l.textContent = ch;
    l.style.setProperty('--a', (.16 + .84 * Math.abs(Math.sin(i * .83) * Math.sin(i * .19 + .6))).toFixed(2)); letters.push(l); show.append(l);
  }
  voice.replaceChildren(full, show);
}
let heard = -1;
function speak() {
  if (still) return;
  const r = voice.getBoundingClientRect(); if (r.top > innerHeight * 1.3 || r.bottom < -200) return;
  const at = Math.round(clamp((innerHeight * .74 - r.top) / (innerHeight * .42)) * (letters.length + 22));
  if (at === heard) return; heard = at;
  letters.forEach((l, i) => l.style.setProperty('--k', clamp((at - i) / 20).toFixed(2)));
}

/* ---------- December 2026: inside the maze, then above it ----------
   Everyone sees only the stretch around them. Scrolling lifts you out until the whole maze shows. */
const whole = $('#whole'), maze = $('#maze'), says = $$('.w-text li'), gaps = $$('.gaps li'), veil = $('.veil');
function startMaze() {
  if (still) return;
  const gl = maze.getContext('webgl2', { antialias: true, alpha: false }); if (!gl) return;
  const N = 11, HALF = N / 2, TALL = .62, id = (i, j) => j * N + i, X = c => c % N - (N - 1) / 2, Z = c => (c / N | 0) - (N - 1) / 2;
  let seed = 23; const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  // Carve the maze, starting with a straight walk in from the entrance
  const open = Array.from({ length: N * N }, () => new Set()), link = (a, b) => { open[a].add(b); open[b].add(a); };
  const near = c => { const i = c % N, j = c / N | 0; return [[i, j - 1], [i + 1, j], [i, j + 1], [i - 1, j]].filter(([x, y]) => x >= 0 && y >= 0 && x < N && y < N).map(([x, y]) => id(x, y)); };
  const start = id(5, N - 1), goal = id(8, 0), seen = new Set([start]), trail = [start];
  for (let j = N - 2; j > N - 6; j--) { link(id(5, j + 1), id(5, j)); seen.add(id(5, j)); trail.push(id(5, j)); }
  while (trail.length) { const c = trail[trail.length - 1], go = near(c).filter(n => !seen.has(n)); if (!go.length) { trail.pop(); continue; } const n = go[rnd() * go.length | 0]; link(c, n); seen.add(n); trail.push(n); }
  const ahead = { [goal]: -1 }, queue = [goal]; for (const c of queue) for (const n of open[c]) if (!(n in ahead)) { ahead[n] = c; queue.push(n); }
  const route = c => { const r = []; for (; c !== -1; c = ahead[c]) r.push([X(c), Z(c)]); r.push([X(goal), -HALF - 1.1]); return r; };
  // Walls, joined into straight runs: x, z, width, depth
  const walls = [], T = .13, runs = (has, add) => { for (let j = 0; j <= N; j++) for (let i = 0, a = -1; i <= N; i++) { const w = i < N && has(i, j); if (w && a < 0) a = i; if (!w && a >= 0) { add(a, i, j); a = -1; } } };
  runs((i, j) => j === 0 ? id(i, 0) !== goal : j === N ? id(i, N - 1) !== start : !open[id(i, j)].has(id(i, j - 1)), (a, b, j) => walls.push([(a + b) / 2 - HALF, j - HALF, b - a + T, T]));
  runs((i, j) => j === 0 || j === N || !open[id(j, i)].has(id(j - 1, i)), (a, b, j) => walls.push([j - HALF, (a + b) / 2 - HALF, T, b - a + T]));
  // Four groups of people, one in each quarter, each stuck on one of the problems
  const taken = new Set(), pick = (x, z, ok) => { let best = 0, d = 1e9; for (let c = 0; c < N * N; c++) { const e = Math.hypot(X(c) - x, Z(c) - z); if (e < d && !taken.has(c) && ok(c)) { d = e; best = c; } } taken.add(best); return best; };
  const dead = c => open[c].size === 1 && c !== start && c !== goal, people = [], spots = [], add = (c, col, dx = 0, dz = 0, beat = people.length * 1.7) => people.push({ c, col, dx, dz, beat });
  const AMBER = [.96, .69, .05], TEAL = [.07, .6, .62], VIOLET = [.47, .4, .93], INK = [.08, .075, .06];
  add(start, INK);
  const a = pick(-3, -3, c => c % N && !open[c].has(c - 1) && !taken.has(c - 1)); taken.add(a - 1); add(a, AMBER, 0, 0, 0); add(a - 1, AMBER, 0, 0, 0); spots.push([X(a) - .5, Z(a)]);
  const b = pick(3, -3, c => open[c].size > 1 && c % N < N - 1 && open[c].has(c + 1)); taken.add(b + 1); add(b, TEAL); add(b + 1, VIOLET); spots.push([X(b) + .5, Z(b)]);
  const d = pick(-3.8, 3.3, dead); add(d, VIOLET); spots.push([X(d), Z(d)]);
  const e = pick(3.8, 3.3, dead); add(e, TEAL, -.2, -.24); add(e, AMBER, .21, -.2); add(e, VIOLET, 0, .1); spots.push([X(e), Z(e)]);
  const P = people.length, along = (way, q) => { for (let i = 1; i < way.length; i++) { const l = Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]); if (q <= l || i === way.length - 1) { const k = Math.min(1, q / l); return [mix(way[i - 1][0], way[i][0], k), mix(way[i - 1][1], way[i][1], k)]; } q -= l; } };
  // Everyone joins the best path and spreads out along it
  const best = []; for (let c = start; c !== -1; c = ahead[c]) best.push(c);
  people.forEach(p => { p.off = []; let c = p.c; while (!best.includes(c)) { p.off.push(c); c = ahead[c]; } p.joins = best.indexOf(c); });
  [...people].sort((p, q) => p.joins - q.joins).forEach((p, i) => {
    const end = Math.round(best.length * mix(.3, .93, i / (P - 1))), on = []; for (let k = p.joins; k !== end; k += Math.sign(end - k)) on.push(best[k]);
    p.way = [...p.off, ...on, best[end]].map(c => [X(c), Z(c)]); p.far = p.way.length - 1;
  });
  // The best path, with its corners rounded off by hand
  let line = [[0, HALF + .75], ...route(start)]; line[line.length - 1][1] = -HALF - .75;
  for (let k = 0; k < 3; k++) { const o = [line[0]]; for (let i = 0; i < line.length - 1; i++) { const [p, q] = [line[i], line[i + 1]]; o.push([mix(p[0], q[0], .25), mix(p[1], q[1], .25)], [mix(p[0], q[0], .75), mix(p[1], q[1], .75)]); } o.push(line[line.length - 1]); line = o; }
  const ink = []; let len = 0;
  line.forEach((p, i) => { const q = line[Math.max(0, i - 1)], r = line[Math.min(line.length - 1, i + 1)], dx = r[0] - q[0], dz = r[1] - q[1], l = Math.hypot(dx, dz) || 1; len += Math.hypot(p[0] - q[0], p[1] - q[1]); for (const s of [-.095, .095]) ink.push(p[0] - dz / l * s, .02, p[1] + dx / l * s, len, 0, 0); });
  const tip = line[line.length - 1], head = []; for (const [x, z] of [[-.34, .06], [.34, .06], [0, -.52]]) head.push(tip[0] + x, .025, tip[1] + z, len, 0, 0);

  const u = program(gl, `
    layout(location=0) in vec3 pos; layout(location=1) in vec3 nor; layout(location=2) in vec3 at; layout(location=3) in vec3 size; layout(location=4) in vec3 col;
    uniform mat4 view; uniform vec2 shift; uniform highp int kind; uniform highp float up; out vec3 w, n, c; out vec2 l;
    void main(){ w = kind == 3 ? pos : pos * size + at; if (kind == 0) w.y *= up; n = nor; c = col; l = pos.xz * size.xz; gl_Position = view * vec4(w, 1.); gl_Position.xy += shift * gl_Position.w; }`, `
    in vec3 w, n, c; in vec2 l; out vec4 o;
    uniform highp int kind; uniform highp float up; uniform float rise, clear, drawn, now; uniform vec3 who[${P}];
    float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
    float v(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
    void main(){
      vec3 board = vec3(241, 243, 241) / 255., b = board; float al = 1.;
      if (kind == 0) { b = n.y > .5 ? vec3(.141, .2, .651) * (.95 + .12 * v(w.xz * vec2(9, 3))) : (abs(n.x) > .5 ? vec3(.835, .872, .945) : vec3(.905, .925, .955)) * mix(.88, 1.03, min(1., w.y / ${TALL})); if (n.y < .5 && w.y > ${TALL} * up - .035) b = mix(b, vec3(.141, .2, .651), rise); }
      if (kind == 1) b = c * (.66 + .42 * max(0., dot(normalize(n), normalize(vec3(-.4, .8, .45)))));
      if (kind == 3) { if (n.x > drawn) discard; b = vec3(.812, .2, .161); }
      float puff = v(w.xz * 1.1 + now * .05) * .6 + v(w.xz * 2.7 - now * .04) * .4, see = 0.;
      for (int i = 0; i < ${P}; i++) see = max(see, 1. - smoothstep(who[i].z - .55, who[i].z + .55, distance(w.xz, who[i].xy) + (puff - .5) * 1.1 * rise));
      see = max(see, 1. - smoothstep(clear - 1.6, clear, distance(w.xz, vec2(0, 5.5)) + (puff - .5) * 2.4));
      float edge = max(abs(w.x), abs(w.z)) + (puff - .5) * 1.3;
      vec3 cloud = mix(board, mix(vec3(.93, .945, .965), vec3(.745, .795, .865), puff), rise * (1. - smoothstep(4.9, 6.1, edge)));
      if (kind == 4) { vec2 q = abs(l) - (c.xy - .17); al = .2 * see * (1. - smoothstep(0., .17, length(max(q, 0.)))); o = vec4(.12, .16, .3, al); return; }
      o = vec4(mix(cloud, b, see), 1.);
    }`);
  const buf = (d, kind = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(kind, b); gl.bufferData(kind, d, gl.STATIC_DRAW); return b; };
  const shape = (verts, inst) => { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); buf(new Float32Array(verts)); for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12); }
    let ib = null; if (inst) { ib = buf(new Float32Array(inst)); for (const i of [0, 1, 2]) { gl.enableVertexAttribArray(i + 2); gl.vertexAttribPointer(i + 2, 3, gl.FLOAT, false, 36, i * 12); gl.vertexAttribDivisor(i + 2, 1); } } return { vao, ib, n: verts.length / 6 }; };
  const cube = []; for (const [nx, ny, nz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]]) { const s = [ny || nz ? 1 : 0, 0, nx ? 1 : 0], t = [0, ny ? 0 : 1, ny ? 1 : 0]; for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) cube.push(...[0, 1, 2].map(i => ([nx, ny, nz][i] + s[i] * p + t[i] * q) / 2), nx, ny, nz); }
  const flat = []; for (const [p, q] of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, -.5], [.5, .5], [-.5, .5]]) flat.push(p, 0, q, 0, 1, 0);
  const side = [[.21, 0], [.2, .05], [.1, .24], [.08, .32]]; for (let i = 0; i <= 8; i++) { const g = -1.1 + i / 8 * 2.67; side.push([Math.cos(g) * .135, .44 + Math.sin(g) * .135]); }
  const pawn = [], S = 20, ring = (i, k) => { const [r, y] = side[i], g = k / S * 6.2832, [q, z] = side[Math.min(i + 1, side.length - 1)], [q0, z0] = side[Math.max(i - 1, 0)], up = q0 - q, out = z - z0; return [Math.cos(g) * r, y, Math.sin(g) * r, Math.cos(g) * out, up, Math.sin(g) * out]; };
  for (let i = 0; i < side.length - 1; i++) for (let k = 0; k < S; k++) pawn.push(...ring(i, k), ...ring(i + 1, k), ...ring(i + 1, k + 1), ...ring(i, k), ...ring(i + 1, k + 1), ...ring(i, k + 1));
  const boxes = shape(cube, walls.flatMap(([x, z, w, d]) => [x, TALL / 2, z, w, TALL, d, 0, 0, 0])), floor = shape(flat, [0, 0, 0, 60, 1, 60, 0, 0, 0]);
  const shade = shape(flat, walls.flatMap(([x, z, w, d]) => [x + .06, .004, z + .07, w + .34, 1, d + .34, w / 2 + .17, d / 2 + .17, 0])), team = new Float32Array(P * 9), pawns = shape(pawn, team), path = shape(ink), arrow = shape(head);
  gl.enable(gl.DEPTH_TEST); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(241 / 255, 243 / 255, 241 / 255, 1);
  const who = new Float32Array(P * 3), M = new Float32Array(16);
  function look(eye, to, fov, asp) { // projection times view, written out
    let f = [0, 1, 2].map(i => to[i] - eye[i]); const fl = Math.hypot(...f); f = f.map(v => v / fl); const rl = Math.hypot(f[0], f[2]), r = [-f[2] / rl, 0, f[0] / rl], up = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], y = 1 / Math.tan(fov / 2), x = y / asp, a = .03, b = 90, dot = v => v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2];
    for (let i = 0; i < 3; i++) { M[i * 4] = r[i] * x; M[i * 4 + 1] = up[i] * y; M[i * 4 + 2] = f[i] * (b + a) / (b - a); M[i * 4 + 3] = f[i]; }
    M[12] = -dot(r) * x; M[13] = -dot(up) * y; M[14] = -dot(f) * (b + a) / (b - a) - 2 * a * b / (b - a); M[15] = -dot(f);
  }
  whole.classList.add('gl'); let step = -1;
  loop(whole, t => {
    const s = progress(whole), cw = maze.clientWidth, ch = maze.clientHeight, dpr = Math.min(devicePixelRatio, 2), wide = cw > 860;
    if (maze.width !== Math.round(cw * dpr) || maze.height !== Math.round(ch * dpr)) { maze.width = Math.round(cw * dpr); maze.height = Math.round(ch * dpr); }
    gl.viewport(0, 0, maze.width, maze.height);
    const rise = ease(.3, .52, s), tilt = mix(.05, 1.33, ease(.28, .46, s)), away = ease(.36, .54, s), clear = ease(.65, .8, s) * 15, go = ease(.8, .97, s);
    const size = wide ? Math.min(cw * .54, ch * .8) : Math.min(cw * .9, ch - 350), fov = mix(wide ? 1.1 : 1.25, .55, rise), top = (HALF + .75) / (size / ch * Math.tan(.275));
    const walk = HALF + mix(1.5, -2.3, clamp(s / .36)), D = Math.exp(mix(Math.log(1.6), Math.log(top), away)), sway = Math.sin(t * .5) * .035 * (1 - rise);
    const to = [mix(Math.sin(sway) * 1.6, 0, away), mix(.4, 0, away), mix(walk - 1.6, 0, away)], eye = [to[0] - Math.sin(sway) * D * Math.cos(tilt), to[1] + Math.sin(tilt) * D, to[2] + Math.cos(tilt) * D];
    look(eye, to, fov, cw / ch);
    const sx = wide ? rise * (2 * (cw * .965 - size / 2) / cw - 1) : 0, sy = wide ? rise * -.05 : rise * -((310 + ch) / ch - 1);
    people.forEach((p, i) => {
      const next = p.way[1] || p.way[0], pace = p.dx || p.dz ? 0 : .22 * (.5 + .5 * Math.sin(t * .8 + p.beat)), [ax, az] = along(p.way, go * p.far), k = ease(0, .12, go);
      let x = mix(p.way[0][0] + p.dx + (next[0] - p.way[0][0]) * pace, ax, k), z = mix(p.way[0][1] + p.dz + (next[1] - p.way[0][1]) * pace, az, k), big = 1.15;
      if (!i) { const w = clamp(walk, -HALF, HALF + 2); z = mix(w, z, ease(.46, .56, s)); big *= ease(.4, .5, s); }
      team.set([x, 0, z, big, big, big, ...p.col], i * 9); who.set([x, z, i ? 1.25 : mix(5.2, 1.25, rise)], i * 3);
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, pawns.ib); gl.bufferSubData(gl.ARRAY_BUFFER, 0, team);
    gl.uniformMatrix4fv(u.view, false, M); gl.uniform2f(u.shift, sx, sy); gl.uniform1f(u.rise, rise); gl.uniform1f(u.up, mix(3.4, 1, ease(.27, .47, s))); veil.style.opacity = ease(.25, .31, s) * (1 - ease(.56, .6, s)); gl.uniform1f(u.clear, clear); gl.uniform1f(u.now, t); gl.uniform1f(u.drawn, ease(.79, .95, s) * (len + .1) - .05); gl.uniform3fv(u['who[0]'], who);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const put = (m, kind, n) => { gl.uniform1i(u.kind, kind); gl.bindVertexArray(m.vao); n ? gl.drawArraysInstanced(gl.TRIANGLES, 0, m.n, n) : gl.drawArrays(m === path ? gl.TRIANGLE_STRIP : gl.TRIANGLES, 0, m.n); };
    put(boxes, 0, walls.length); put(pawns, 1, P); put(floor, 2, 1); gl.enable(gl.BLEND); gl.depthMask(false); put(shade, 4, walls.length); gl.depthMask(true); gl.disable(gl.BLEND);
    if (s > .78) { put(path, 3); if (s > .94) put(arrow, 3); }
    // The problems sit under the people who have them
    gaps.forEach((g, i) => {
      const [x, z] = [spots[i][0], spots[i][1] + (wide ? .85 : 1)], q = M[3] * x + M[11] * z + M[15], on = ease(.5 + i * .025, .54 + i * .025, s) * (1 - ease(.64, .68, s)), w = g.offsetWidth / 2;
      const mid = wide ? cw * .965 - size / 2 : cw / 2, at = ((M[0] * x + M[8] * z + M[12]) / q + sx + 1) / 2 * cw, gap = i < 2 ? 5 : wide ? 26 : 14, px = i % 2 ? Math.max(at, mid + w + gap) : Math.min(at, mid - w - gap), py = (1 - (M[1] * x + M[9] * z + M[13]) / q - sy) / 2 * ch;
      g.style.opacity = on; g.style.visibility = on ? 'visible' : 'hidden'; if (on) g.style.transform = `translate(${clamp(px, w + 8, cw - w - 8) - w}px,${py}px)`;
    });
    const at = s < .19 ? 0 : s < .36 ? 1 : s < .65 ? 2 : s < .8 ? 3 : 4; if (at !== step) { step = at; says.forEach((l, i) => l.classList.toggle('on', i === at)); }
  });
}

/* ---------- The apps: one switch drives both screens and the theme ---------- */
const now = $('#now'), shots = [['mac', $('#mac'), 'Mac'], ['iphone', $('#phone'), 'iPhone']], app = { view: 'manage', mode: 'dark' };
function showApp(change) {
  Object.assign(app, change); const { view, mode } = app;
  document.body.dataset.au = mode; now.dataset.bg = mode === 'dark' ? '#141716' : '#eef0ee'; now.dataset.fg = mode === 'dark' ? '#eef0ef' : '#1c1f1e';
  $$('.seg button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.view || b.dataset.mode) === (b.dataset.view ? view : mode))));
  shots.forEach(async ([key, img, name]) => {
    const pic = new Image(); pic.src = `assets/audria/${key}-${view}-${mode}.webp`;
    try { await pic.decode(); } catch { return; }
    if (app.view !== view || app.mode !== mode) return;
    const old = img.cloneNode(); old.removeAttribute('id'); old.alt = ''; img.after(old);
    img.src = pic.src; img.alt = `Audria for ${name}, ${view[0].toUpperCase() + view.slice(1)} screen`;
    const fade = old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: still ? 0 : 260, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'forwards' });
    fade.finished.finally(() => old.remove());
  });
  ask();
}
now.addEventListener('click', e => { const b = e.target.closest('.seg button'); if (b) showApp(b.dataset.view ? { view: b.dataset.view } : { mode: b.dataset.mode }); });

/* ---------- Chapter bar ---------- */
const bar = $('.bar'), age = $('#age'), links = $$('.bar li a'), grounds = $$('[data-bg]'), ages = $$('[data-age]'), grow = $('#grow');
let growAt = 0;
function chapterBar() {
  let g = grounds[0];
  for (const e of grounds) if (e.getBoundingClientRect().top <= 30) g = e;
  bar.classList.toggle('clear', g === hero || (g === next && !still));
  bar.classList.toggle('shade', g === hero);
  bar.classList.toggle('opening', g === hero && (still || progress(hero) < .3));
  bar.style.setProperty('--bg', g.dataset.bg); bar.style.setProperty('--fg', g.dataset.fg);
  let sec = null;
  for (const e of ages) if (e.getBoundingClientRect().top <= innerHeight * .4) sec = e;
  if (sec && sec.dataset.age !== 'all') {
    const [a, b] = sec.dataset.age.split(',').map(Number), r = sec.getBoundingClientRect();
    age.textContent = Math.min(b, Math.floor(mix(a, b + 1, clamp((innerHeight * .4 - r.top) / r.height))));
  } else age.textContent = sec ? 'All' : 14;
  links.forEach(l => { const on = !!sec && l.hash === '#' + (sec.dataset.nav || sec.id); l.classList.toggle('on', on); on ? l.setAttribute('aria-current', 'true') : l.removeAttribute('aria-current'); });
  bar.style.setProperty('--p', clamp(scrollY / (root.scrollHeight - innerHeight)));
}

/* "Leadership" widens as the chapter opens */
function growTitle() {
  if (still) return;
  const r = grow.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return;
  const w = Math.round(mix(62, 125, ease(1, .15, r.top / innerHeight)));
  if (w === growAt) return; growAt = w; grow.style.fontStretch = w + '%';
  // Width changes, height holds, so the page below never jumps
  grow.style.transform = 'none'; const range = document.createRange(); range.selectNodeContents(grow);
  const cs = getComputedStyle(grow.parentElement), room = grow.parentElement.clientWidth - parseFloat(cs.paddingLeft) * 2;
  grow.style.fontSize = parseFloat(getComputedStyle(grow).fontSize) * room / range.getBoundingClientRect().width * .995 + 'px';
}

let queued = false;
function frame() {
  queued = false;
  if (!stage.classList.contains('gl')) heroText(still ? 0 : progress(hero));
  if (!still) crowdText(progress(crowd));
  growTitle(); readLetter(); flood(); moveStrip(); speak(); chapterBar();
}
const ask = () => { if (!queued) { queued = true; requestAnimationFrame(frame); } };
addEventListener('scroll', ask, { passive: true });
addEventListener('resize', () => { growAt = 0; fits.forEach(fit); holdTitle(); sizeStrip(); ask(); });
// Reserve the tallest state of the growing title
function holdTitle() { if (still) return; grow.style.height = ''; grow.style.fontStretch = '62%'; fit(grow); grow.style.height = grow.getBoundingClientRect().height + 'px'; growAt = 0; }

/* ---------- Videos play only when seen, with sound one tap away ---------- */
const watch = new IntersectionObserver(es => es.forEach(e => {
  const v = e.target; if (e.isIntersecting) v.play().catch(() => {}); else { v.pause(); }
}), { rootMargin: '120px', threshold: .1 });
$$('video[data-auto]').forEach(v => {
  if (still) { v.controls = true; return; }
  watch.observe(v);
  if ('silent' in v.dataset) return;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'sound'; b.textContent = 'Sound on';
  b.onclick = () => { const on = v.muted; $$('video[data-auto]').forEach(o => { o.muted = true; o.parentElement.querySelector('.sound').textContent = 'Sound on'; }); v.muted = !on; b.textContent = on ? 'Sound off' : 'Sound on'; };
  v.after(b);
});

/* ---------- Photo viewer ---------- */
const box = $('#box'), big = $('img', box);
$$('[data-zoom]').forEach(i => {
  i.tabIndex = 0; i.setAttribute('role', 'button'); i.setAttribute('aria-label', 'Enlarge photo: ' + i.alt);
  const open = () => { big.src = i.dataset.zoom || i.currentSrc || i.src; big.alt = i.alt; box.showModal(); };
  i.addEventListener('click', open);
  i.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
});
box.addEventListener('click', () => box.close());

/* ---------- Go ---------- */
fits.forEach(fit); holdTitle(); sizeStrip(); startPass();
if (still) { next.dataset.bg = '#f1f3f1'; next.dataset.fg = '#14130f'; count.textContent = '20,000+'; steps.forEach(s => s.classList.add('on')); }
frame();
document.fonts.ready.then(() => { fits.forEach(fit); holdTitle(); sizeStrip(); ask(); });
startStage().catch(e => { stage.classList.add('plain'); console.warn('Stage lights unavailable, showing the photo instead.', e); heroText(0); });
try { startMaze(); } catch (e) { whole.classList.remove('gl'); console.warn('Maze scene unavailable, showing the picture instead.', e); }
try { startCrowd(); } catch (e) { console.warn('Crowd scene unavailable.', e); }
})();
