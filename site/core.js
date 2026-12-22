/* TRUEGAMERS ARENA v8 — куб из настоящих осколков, ядро, объёмный туман, пролёт камеры по слайдам.
   Всё считается в шейдерах из статичных буферов: кадр не создаёт объектов и не грузит буферы.
   Качество подстраивается: high (десктоп) → mid → low (замер FPS, ?q=high|mid|low для проверки). */
(function () {
  "use strict";

  var canvas = document.getElementById("core");
  if (!canvas) return;

  var mm = function (q) { return window.matchMedia(q).matches; };
  var reduce = mm("(prefers-reduced-motion: reduce)");
  var phone = mm("(max-width: 820px)") || (mm("(pointer: coarse)") && mm("(max-width: 1100px)"));
  var cores = navigator.hardwareConcurrency || 8;
  var mem = navigator.deviceMemory || 8;
  var saveData = !!(navigator.connection && navigator.connection.saveData);
  var weakHw = saveData || mem <= 4 || cores <= 2;
  var forced = (location.search.match(/[?&]q=(high|mid|low)/) || [])[1];

  // Уровни качества. Количества — доли от MAX (буферы строятся один раз под максимум).
  var TIERS = [
    { name: "high", dpr: 1.75,              fog: 1,    dust: 1,    sparks: 1,    shell: 1,    oct: 1, orbits: 3 },
    { name: "mid",  dpr: phone ? 1.5 : 1.0, fog: 0.6,  dust: 0.5,  sparks: 0.6,  shell: 0.6,  oct: 1, orbits: 2 },
    { name: "low",  dpr: phone ? 1.0 : 0.8, fog: 0.35, dust: 0.25, sparks: 0.35, shell: 0.35, oct: 0, orbits: 1 }
  ];
  var tier = forced ? { high: 0, mid: 1, low: 2 }[forced] : ((phone || weakHw) ? 1 : 0);
  var MAX = {
    fog: phone ? 22 : 64,
    beams: phone ? 4 : 10,
    dust: phone ? 520 : 1700,
    sparks: phone ? 380 : 1200,
    shell: phone ? 900 : 2600,
    shardN: phone ? 3 : 5,
    ico: phone ? 2 : 3
  };

  var API = window.TRUEGAMERS_CORE = {
    ok: false,
    ready: false,
    version: "9.1-flight",
    paused: true,
    draws: 0,
    burst: 0,
    slide: 0,
    fps: 0,
    phone: phone,
    reduce: reduce,
    tier: TIERS[tier].name,
    setSlide: function (i) { pendingSlide = i || 0; },
    previewBurst: function () {}
  };
  var pendingSlide = 0;

  function markTier() {
    API.tier = TIERS[tier].name;
    if (document.body) document.body.setAttribute("data-fx", API.tier);
  }
  markTier();

  function boot() {
    if (API.booting) return;
    API.booting = true;

    var opts = {
      alpha: false,
      antialias: tier === 0,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      powerPreference: (phone || weakHw) ? "low-power" : "high-performance"
    };
    var gl = canvas.getContext("webgl", opts) || canvas.getContext("experimental-webgl", opts);
    if (!gl) return;

    var hp = gl.getShaderPrecisionFormat && gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    var FPREC = (hp && hp.precision > 0) ? "precision highp float;\n" : "precision mediump float;\n";
    var ptRange = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE);
    var maxPt = ptRange ? ptRange[1] : 64;

    /* ---------- шейдеры ---------- */
    function sh(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        window.console.warn("arena shader:", gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    }
    function prog(vs, fs) {
      var v = sh(gl.VERTEX_SHADER, vs);
      var f = sh(gl.FRAGMENT_SHADER, FPREC + fs);
      if (!v || !f) return null;
      var p = gl.createProgram();
      gl.attachShader(p, v);
      gl.attachShader(p, f);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        window.console.warn("arena link:", gl.getProgramInfoLog(p));
        return null;
      }
      var o = { p: p, a: {}, u: {} }, i, n;
      n = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
      for (i = 0; i < n; i++) {
        var aa = gl.getActiveAttrib(p, i);
        o.a[aa.name] = gl.getAttribLocation(p, aa.name);
      }
      n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (i = 0; i < n; i++) {
        var uu = gl.getActiveUniform(p, i);
        o.u[uu.name.replace(/\[0\]$/, "")] = gl.getUniformLocation(p, uu.name);
      }
      return o;
    }

    var NOISE = [
      "float hash(vec3 p){ p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }",
      "float vnoise(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);",
      "  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),",
      "             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }"
    ].join("\n");
    var ROT = "vec3 rotAx(vec3 v, vec3 k, float a){ float c = cos(a); float s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }";

    // Фон: тёмное небо, свечение горизонта и ядра. Без смешивания.
    var BG_VS = [
      "attribute vec2 aPos;",
      "varying vec2 vUv;",
      "void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }"
    ].join("\n");
    var BG_FS = [
      "uniform float uHorizon;",
      "uniform vec2 uCore;",
      "uniform float uCoreGlow;",
      "uniform float uAspect;",
      "varying vec2 vUv;",
      "void main(){",
      "  vec3 col = vec3(0.018, 0.025, 0.050);",
      "  float h = vUv.y - uHorizon;",
      "  col += vec3(0.020, 0.060, 0.170) * exp(-h * h * 30.0);",
      "  col += vec3(0.010, 0.020, 0.050) * exp(-max(h, 0.0) * 3.0) * step(0.0, h);",
      "  vec2 d = (vUv - uCore) * vec2(uAspect, 1.0);",
      "  col += vec3(0.040, 0.110, 0.320) * exp(-dot(d, d) * 4.5) * uCoreGlow;",
      "  gl_FragColor = vec4(col, 1.0);",
      "}"
    ].join("\n");

    // Пол: сетка из ячеек. Каждая волна поднимает гребень, клики складываются.
    var GRID_VS = [
      "attribute vec2 aPos;",
      "uniform mat4 uVP;",
      "uniform vec3 uOrigin;",
      "uniform float uTime;",
      "uniform float uWaveT[6];",
      "varying vec3 vW;",
      "varying float vWave;",
      "void main(){",
      "  vec2 p = aPos;",
      "  float r = length(p - uOrigin.xz);",
      "  float h = 0.0;",
      "  float wave = 0.0;",
      "  for (int i = 0; i < 6; i++) {",
      "    float age = uTime - uWaveT[i];",
      "    if (age > 0.0 && age < 2.8) {",
      "      float rad = age * 9.0;",
      "      float amp = (1.0 - age / 2.8) * smoothstep(0.0, 0.12, age);",
      "      float ring = exp(-pow((r - rad) * 1.05, 2.0)) * amp;",
      "      h += sin((r - rad) * 2.2) * ring * 0.72;",
      "      wave += ring;",
      "    }",
      "  }",
      "  vW = vec3(p.x, h, p.y);",
      "  vWave = wave;",
      "  gl_Position = uVP * vec4(vW, 1.0);",
      "}"
    ].join("\n");
    var GRID_FS = [
      "uniform vec3 uCam;",
      "uniform vec3 uOrigin;",
      "uniform float uTime;",
      "uniform float uAlpha;",
      "varying vec3 vW;",
      "varying float vWave;",
      "void main(){",
      "  float dist = length(vW - uCam);",
      "  vec2 p = vW.xz;",
      "  float w = 0.012 + dist * 0.0024;",
      "  vec2 dM = abs(fract(p * 0.5 + 0.5) - 0.5) * 2.0;",
      "  float lM = 1.0 - smoothstep(0.0, w * 1.5, min(dM.x, dM.y));",
      "  vec2 dm = abs(fract(p * 2.0 + 0.5) - 0.5) * 0.5;",
      "  float lm = (1.0 - smoothstep(0.0, w * 0.8, min(dm.x, dm.y))) * exp(-dist * 0.11);",
      "  float r = length(p - uOrigin.xz);",
      "  float wave = clamp(vWave, 0.0, 1.6);",
      "  float pool = exp(-r * 0.5);",
      "  float run = smoothstep(0.94, 1.0, fract(p.y * 0.06 + uTime * 0.12)) * 0.7;",
      "  float fade = exp(-dist * 0.03);",
      "  float e = clamp(wave + pool * 0.7 + run * 0.5, 0.0, 1.0);",
      "  vec3 lc = mix(vec3(0.10, 0.30, 0.90), vec3(0.62, 0.88, 1.0), e);",
      "  float a = (lM * 0.5 + lm * 0.18) * (0.55 + 1.8 * wave + 1.1 * pool + run) * fade * uAlpha;",
      "  vec3 col = lc * a + vec3(0.05, 0.14, 0.42) * (pool * 0.4 + wave * 0.3) * fade * uAlpha;",
      "  gl_FragColor = vec4(col, 1.0);",
      "}"
    ].join("\n");

    // Туман и световые колонны: билборды в мире, шум внутри, подсветка от ядра.
    var FOG_VS = [
      "attribute vec3 aCenter;",
      "attribute vec2 aCorner;",
      "attribute vec4 aData;",
      "uniform mat4 uVP;",
      "uniform vec3 uCam;",
      "uniform vec3 uRight;",
      "uniform vec3 uUp;",
      "uniform float uTime;",
      "varying vec2 vUv;",
      "varying float vSeed;",
      "varying float vKind;",
      "varying vec3 vW;",
      "varying float vDist;",
      "void main(){",
      "  vec3 c = aCenter;",
      "  float s = aData.z;",
      "  vec3 R = uRight;",
      "  vec3 U = uUp;",
      "  if (aData.w > 0.5) {",
      "    U = vec3(0.0, 1.0, 0.0);",
      "    vec3 v = normalize(vec3(uCam.x - c.x, 0.0, uCam.z - c.z) + vec3(0.0001, 0.0, 0.0));",
      "    R = vec3(v.z, 0.0, -v.x);",
      "  } else {",
      "    c.x += sin(uTime * 0.05 + s * 6.283) * 0.9;",
      "    c.y += sin(uTime * 0.07 + s * 3.1) * 0.18;",
      "    c.z += cos(uTime * 0.04 + s * 5.0) * 0.6;",
      "  }",
      "  vec3 w = c + R * aCorner.x * aData.x + U * aCorner.y * aData.y;",
      "  vUv = aCorner; vSeed = s; vKind = aData.w; vW = w; vDist = min(length(w - uCam), length(c - uCam) + 1.0);",
      "  gl_Position = uVP * vec4(w, 1.0);",
      "}"
    ].join("\n");
    var FOG_FS = [
      "uniform float uTime;",
      "uniform float uAlpha;",
      "uniform float uOct;",
      "uniform vec3 uLight;",
      "uniform float uLightAmp;",
      "varying vec2 vUv;",
      "varying float vSeed;",
      "varying float vKind;",
      "varying vec3 vW;",
      "varying float vDist;",
      NOISE,
      "void main(){",
      "  float dens;",
      "  if (vKind > 0.5) {",
      "    float across = 1.0 - smoothstep(0.0, 1.0, abs(vUv.x));",
      "    float along = smoothstep(-1.0, -0.75, vUv.y) * (1.0 - smoothstep(-0.3, 1.0, vUv.y));",
      "    float fl = 0.65 + 0.35 * vnoise(vec3(vUv.x * 2.0, vUv.y * 2.5 - uTime * 0.25, vSeed * 9.0));",
      "    dens = across * across * along * fl * 0.5;",
      "  } else {",
      "    float r = length(vUv);",
      "    float soft = 1.0 - smoothstep(0.1, 1.0, r);",
      "    float n = vnoise(vec3(vUv * 1.7 + vSeed * 13.0, uTime * 0.05 + vSeed * 4.0));",
      "    n += uOct * 0.5 * vnoise(vec3(vUv * 3.9 - vSeed * 7.0, uTime * 0.08));",
      "    dens = soft * soft * smoothstep(0.2, 1.0 + 0.5 * uOct, n);",
      "  }",
      "  float light = exp(-length(vW - uLight) * 0.2) * uLightAmp;",
      "  float near = smoothstep(0.8, 4.0, vDist);",
      "  float far = exp(-vDist * 0.022);",
      "  vec3 col = mix(vec3(0.05, 0.11, 0.30), vec3(0.38, 0.72, 1.0), clamp(light + vKind * 0.25, 0.0, 1.0));",
      "  float a = dens * uAlpha * near * far;",
      "  gl_FragColor = vec4(col * a, a);",
      "}"
    ].join("\n");

    // Осколки куба. Каждый треугольник — кусок грани; в покое они плотно собраны в куб.
    var SHARD_VS = [
      "attribute vec3 aCenter;",
      "attribute vec3 aOffset;",
      "attribute vec3 aNormal;",
      "attribute vec4 aRand;",
      "attribute float aEdge;",
      "uniform mat4 uVP;",
      "uniform mat3 uRot;",
      "uniform vec3 uOrigin;",
      "uniform vec3 uCam;",
      "uniform float uScale;",
      "uniform float uBurst;",
      "uniform float uTime;",
      "uniform float uSpread;",
      "uniform float uFollow;",
      "uniform float uSettle;",
      "uniform float uForm;",
      "uniform vec3 uEye;",
      "uniform vec3 uRight;",
      "uniform vec3 uUp;",
      "uniform vec3 uFwd;",
      "uniform float uAspK;",
      "uniform float uAspect;",
      "uniform vec3 uMouse;",
      "uniform vec3 uClick;",
      "varying float vEdge;",
      "varying float vT;",
      "varying vec3 vN;",
      "varying vec3 vV;",
      "varying float vFog;",
      "varying float vSet;",
      "varying float vPulse;",
      ROT,
      // Фигуры, в которые осколки собираются после разлёта: координаты от камеры
      // (x вправо, y вверх, z вперёд), k — номер слайда.
      "vec3 formAt(float k, vec4 r, float tm){",
      "  if (k < 1.5) {",
      "    float a = r.x * 6.2832 + tm * 0.10;",
      "    float R = 7.5 + (r.y - 0.5) * 2.2;",
      "    return vec3(cos(a) * R * uAspK, -0.6 + sin(a) * R * 0.32 + (r.z - 0.5) * 0.9, 17.0 + sin(a) * 5.0);",
      "  }",
      "  if (k < 2.5) {",
      "    float col = floor(r.x * 6.0);",
      "    float y = (fract(r.y + tm * 0.04) - 0.5) * 13.0;",
      "    return vec3((col - 2.5) * 3.6 * uAspK + (r.z - 0.5) * 0.5, y, 18.0 + (r.w - 0.5) * 2.4);",
      "  }",
      "  if (k < 3.5) {",
      "    float u = fract(r.x - tm * 0.025);",
      "    float side = r.w < 0.5 ? 1.0 : -1.0;",
      "    float y = side * (5.4 + sin(u * 14.0 + tm * 0.6) * 0.8) + (r.y - 0.5) * 1.4;",
      "    return vec3((u - 0.5) * 40.0 * uAspK, y, 16.0 + (r.z - 0.5) * 5.0);",
      "  }",
      "  if (k < 4.5) {",
      "    float gx = floor(r.x * 14.0) - 6.5;",
      "    float gz = floor(r.y * 8.0);",
      "    float w = sin(gx * 0.7 + gz * 0.9 - tm * 1.6);",
      "    return vec3(gx * 1.7 * uAspK, -4.8 + w * 0.35, 9.0 + gz * 2.0);",
      "  }",
      "  if (k < 5.5) {",
      "    float u = fract(r.x + tm * 0.04);",
      "    float side = r.w < 0.5 ? 1.0 : -1.0;",
      "    float a = u * 22.0 + r.y * 0.5 + tm * 0.3;",
      "    return vec3((side * 10.5 + cos(a) * 2.0) * uAspK, (u - 0.5) * 18.0, 17.0 + sin(a) * 2.0);",
      "  }",
      "  if (k < 6.5) {",
      "    return vec3((r.x - 0.5) * 44.0 * uAspK, (r.y - 0.5) * 24.0 + sin(tm * 0.2 + r.w * 6.0) * 0.6, 26.0 + r.z * 14.0);",
      "  }",
      "  float a = r.y * 6.2832 + tm * 0.45;",
      "  vec3 c = vec3(9.0 * uAspK, 0.0, 16.0);",
      "  if (r.w < 0.6) {",
      "    float h = r.x;",
      "    return c + vec3(cos(a) * h * 2.0, -4.0 + h * 5.2, sin(a) * h * 2.0);",
      "  }",
      "  float b = r.x * 3.1416;",
      "  return c + vec3(cos(a) * sin(b) * 2.1, 2.6 + cos(b) * 2.1, sin(a) * sin(b) * 2.1);",
      "}",
      "void main(){",
      "  vec3 hit = normalize(vec3(0.55, 0.45, 0.7));",
      "  float face = dot(normalize(aCenter), hit) * 0.5 + 0.5;",
      "  float delay = (1.0 - face) * 0.28 + aRand.w * 0.2;",
      // 0..0.12 — фаза трещин: швы светятся, грани дрожат и чуть вздуваются; дальше — разлёт
      "  float t = clamp((uBurst - 0.12) * 1.7 - delay, 0.0, 1.0);",
      "  float e = 1.0 - pow(1.0 - t, 2.6);",
      "  float pre = smoothstep(0.0, 0.12, uBurst) * (1.0 - smoothstep(0.0, 0.15, t));",
      "  vec3 axis = normalize(aRand.xyz * 2.0 - 1.0 + vec3(0.0, 0.001, 0.0));",
      "  float ang = e * (1.5 + aRand.y * 4.5) + e * uTime * (0.15 + aRand.x * 0.35);",
      "  vec3 dir = normalize(aCenter * 1.1 + aNormal * 0.7 + (aRand.zxy - 0.5) * 1.2);",
      "  float dist = e * (1.6 + aRand.z * 3.8) * (1.0 + uSpread * 1.4);",
      "  float s = smoothstep(0.0, 1.0, clamp(uSettle * 1.5 - aRand.w * 0.5, 0.0, 1.0));",
      "  vec3 off = rotAx(aOffset * (1.0 - 0.12 * smoothstep(0.0, 0.2, t)), axis, ang);",
      "  vec3 lp = aCenter + dir * dist + off;",
      "  lp += aNormal * pre * (0.045 + 0.02 * sin(uTime * 38.0 + aRand.x * 40.0));",
      "  lp.y += sin(uTime * 0.5 + aRand.w * 6.283) * 0.18 * e;",
      "  vec3 wp = uRot * (lp * uScale) + uOrigin;",
      "  wp.z += uFollow * e * (0.35 + aRand.z * 1.1);",
      "  if (s > 0.0) {",
      "    float kf = clamp(uForm, 1.0, 7.0);",
      "    float k0 = floor(kf);",
      "    float fs = smoothstep(0.0, 1.0, clamp((kf - k0) * 1.6 - aRand.w * 0.6, 0.0, 1.0));",
      "    vec3 loc = mix(formAt(k0, aRand, uTime), formAt(min(k0 + 1.0, 7.0), aRand, uTime), fs);",
      "    vec3 fp = uEye + uRight * loc.x + uUp * loc.y + uFwd * loc.z + uRot * (off * uScale * 0.55);",
      "    wp = mix(wp, fp, s);",
      "  }",
      // курсор расталкивает осколки, клик пускает кольцевую волну (в плоскости экрана)
      "  vec4 cp = uVP * vec4(wp, 1.0);",
      "  vec2 nd = cp.xy / max(cp.w, 0.001);",
      "  vec2 dm = nd - uMouse.xy; dm.x *= uAspect;",
      "  float lm = length(dm);",
      "  float push = (1.0 - smoothstep(0.0, 0.34, lm)) * uMouse.z;",
      "  vec2 dc = nd - uClick.xy; dc.x *= uAspect;",
      "  float lc = length(dc);",
      "  float band = exp(-pow((lc - uClick.z * 1.3) * 6.0, 2.0)) * exp(-uClick.z * 1.3);",
      "  vec2 sh = (lm > 1e-4 ? dm / lm : vec2(0.0)) * push * 0.9 + (lc > 1e-4 ? dc / lc : vec2(0.0)) * band * 1.5;",
      "  wp += (uRight * sh.x + uUp * sh.y) * cp.w * 0.09 * s;",
      "  vSet = s;",
      "  vPulse = (band + push * 0.45) * s;",
      "  vN = uRot * rotAx(aNormal, axis, ang);",
      "  vV = uCam - wp;",
      "  vFog = exp(-0.03 * max(0.0, length(vV) - 3.0));",
      "  vEdge = aEdge; vT = t;",
      "  gl_Position = uVP * vec4(wp, 1.0);",
      "}"
    ].join("\n");
    var SHARD_FACE_FS = [
      "uniform float uAlpha;",
      "uniform float uFormA;",
      "varying float vEdge;",
      "varying float vT;",
      "varying vec3 vN;",
      "varying vec3 vV;",
      "varying float vFog;",
      "varying float vSet;",
      "varying float vPulse;",
      "void main(){",
      "  vec3 n = normalize(vN);",
      "  vec3 v = normalize(vV);",
      "  float ndv = abs(dot(n, v));",
      "  float fres = pow(1.0 - ndv, 2.0);",
      "  float spec = pow(ndv, 24.0);",
      "  float flash = vT * (1.0 - vT) * 2.4;",
      "  vec3 col = mix(vec3(0.06, 0.20, 0.62), vec3(0.62, 0.88, 1.0), fres) + vec3(0.8, 0.92, 1.0) * spec * 0.6;",
      "  col = mix(col, vec3(0.75, 0.93, 1.0), clamp(vPulse, 0.0, 1.0));",
      "  float a = (0.045 + 0.30 * fres + spec * 0.35 * smoothstep(0.0, 0.3, vT) + flash * 0.22) * uAlpha * vFog;",
      "  a *= mix(1.0, uFormA, vSet) * (1.0 + vPulse * 3.0);",
      "  gl_FragColor = vec4(col * a, a);",
      "}"
    ].join("\n");
    var SHARD_LINE_FS = [
      "uniform float uAlpha;",
      "uniform float uFormA;",
      "uniform float uCrack;",
      "uniform float uTime;",
      "varying float vEdge;",
      "varying float vT;",
      "varying vec3 vN;",
      "varying vec3 vV;",
      "varying float vFog;",
      "varying float vSet;",
      "varying float vPulse;",
      "void main(){",
      "  float seam = 0.08 + 0.05 * sin(uTime * 1.3);",
      "  float lit = max(vEdge, max(uCrack * 0.85, smoothstep(0.02, 0.3, vT)));",
      "  float a = mix(seam, 1.0, lit) * uAlpha * vFog;",
      "  a *= mix(1.0, uFormA, vSet) * (1.0 + vPulse * 2.0);",
      "  vec3 col = mix(vec3(0.30, 0.62, 1.0), vec3(0.80, 0.95, 1.0), clamp(lit * (1.0 - vT * 0.5) + vPulse, 0.0, 1.0));",
      "  gl_FragColor = vec4(col * a, a);",
      "}"
    ].join("\n");

    // Искры — крошка с линий раскола того же куба.
    var SPARK_VS = [
      "attribute vec3 aPos;",
      "attribute vec3 aDir;",
      "attribute vec4 aRand;",
      "uniform mat4 uVP;",
      "uniform mat3 uRot;",
      "uniform vec3 uOrigin;",
      "uniform vec3 uCam;",
      "uniform float uScale;",
      "uniform float uBurst;",
      "uniform float uTime;",
      "uniform float uSpread;",
      "uniform float uFollow;",
      "uniform float uSize;",
      "uniform float uMaxPt;",
      "uniform float uSettle;",
      "varying float vA;",
      "varying float vS;",
      "void main(){",
      "  float t = clamp((uBurst - 0.1) * 1.6 - aRand.w * 0.3, 0.0, 1.0);",
      "  float e = 1.0 - pow(1.0 - t, 2.2);",
      "  vec3 lp = aPos + normalize(aDir) * e * (2.0 + aRand.x * 7.0) * (1.0 + uSpread * 0.8);",
      "  lp.y += sin(uTime * 0.6 + aRand.y * 6.283) * 0.22 * e;",
      "  vec3 wp = uRot * (lp * uScale) + uOrigin;",
      "  wp.z += uFollow * e * (0.4 + aRand.z);",
      "  float d = length(wp - uCam);",
      "  gl_Position = uVP * vec4(wp, 1.0);",
      "  vA = smoothstep(0.0, 0.04, t) * (0.45 + 0.9 * (1.0 - e)) * (0.6 + 0.4 * sin(uTime * 3.0 + aRand.x * 20.0)) * exp(-d * 0.03) * (1.0 - uSettle);",
      "  gl_PointSize = min(uSize * (0.7 + aRand.y) * (1.0 + 1.8 * (1.0 - e)) * 8.0 / max(d, 0.8), uMaxPt);",
      "  vS = aRand.z;",
      "}"
    ].join("\n");
    var DOT_FS = [
      "uniform float uGain;",
      "varying float vA;",
      "varying float vS;",
      "void main(){",
      "  vec2 c = gl_PointCoord - 0.5;",
      "  float r = length(c);",
      "  if (r > 0.5) discard;",
      "  float a = smoothstep(0.5, 0.0, r) * vA * uGain;",
      "  vec3 col = mix(vec3(0.32, 0.62, 1.0), vec3(0.86, 0.96, 1.0), fract(vS * 5.3));",
      "  gl_FragColor = vec4(col * a, a);",
      "}"
    ].join("\n");

    // Ядро: голографическая сфера с френелем, бегущими поясами и шумом поверхности.
    var CORE_VS = [
      "attribute vec3 aPos;",
      "uniform mat4 uVP;",
      "uniform mat3 uRot;",
      "uniform vec3 uOrigin;",
      "uniform vec3 uCam;",
      "uniform float uRadius;",
      "uniform float uTime;",
      "varying vec3 vN;",
      "varying vec3 vV;",
      "varying vec3 vL;",
      "varying float vNoise;",
      NOISE,
      "void main(){",
      "  vec3 n = normalize(aPos);",
      "  float nz = vnoise(n * 2.4 + vec3(0.0, uTime * 0.18, 0.0));",
      "  vec3 lp = n * uRadius * (1.0 + (nz - 0.5) * 0.08);",
      "  vec3 wp = uRot * lp + uOrigin;",
      "  vN = uRot * n; vV = uCam - wp; vL = n; vNoise = nz;",
      "  gl_Position = uVP * vec4(wp, 1.0);",
      "}"
    ].join("\n");
    var CORE_FS = [
      "uniform float uTime;",
      "uniform float uAlpha;",
      "uniform float uEnergy;",
      "varying vec3 vN;",
      "varying vec3 vV;",
      "varying vec3 vL;",
      "varying float vNoise;",
      "void main(){",
      "  vec3 n = normalize(vN);",
      "  vec3 v = normalize(vV);",
      "  float ndv = max(dot(n, v), 0.0);",
      "  float fres = pow(1.0 - ndv, 2.4);",
      "  float band = smoothstep(0.86, 1.0, sin(vL.y * 26.0 - uTime * 1.6)) * (0.4 + 0.6 * vNoise);",
      "  float sweep = exp(-pow((vL.y - sin(uTime * 0.6) * 0.9) * 6.0, 2.0));",
      "  float core = pow(ndv, 3.0) * 0.18;",
      "  vec3 deep = vec3(0.04, 0.12, 0.42);",
      "  vec3 hi = vec3(0.55, 0.86, 1.0);",
      "  vec3 col = deep * (0.5 + core * 4.0) + hi * (fres * 1.1 + band * 0.35 + sweep * 0.25) * (0.7 + 0.5 * uEnergy);",
      "  float a = (0.10 + fres * 0.85 + band * 0.22 + sweep * 0.18 + core) * uAlpha;",
      "  gl_FragColor = vec4(col * a, a);",
      "}"
    ].join("\n");

    // Точечная оболочка вокруг ядра.
    var SHELL_VS = [
      "attribute vec3 aPos;",
      "uniform mat4 uVP;",
      "uniform mat3 uRot;",
      "uniform vec3 uOrigin;",
      "uniform vec3 uCam;",
      "uniform float uRadius;",
      "uniform float uTime;",
      "uniform float uSize;",
      "uniform float uAlpha;",
      "varying float vA;",
      "varying float vS;",
      "void main(){",
      "  vec3 n = uRot * aPos;",
      "  vec3 wp = n * uRadius + uOrigin;",
      "  vec3 v = normalize(uCam - wp);",
      "  float rim = pow(1.0 - abs(dot(n, v)), 2.0);",
      "  float pulse = 0.55 + 0.45 * sin(uTime * 1.4 + aPos.y * 5.0);",
      "  gl_Position = uVP * vec4(wp, 1.0);",
      "  gl_PointSize = uSize * (1.0 + 0.6 * rim);",
      "  vA = uAlpha * (0.18 + rim + 0.15 * pulse) * (dot(n, v) > 0.0 ? 1.0 : 0.45);",
      "  vS = fract(aPos.x * 13.1 + aPos.z * 7.7);",
      "}"
    ].join("\n");

    // Кольца: орбиты ядра и разметка пола, пунктир в шейдере.
    var RING_VS = [
      "attribute vec3 aPos;",
      "attribute float aU;",
      "uniform mat4 uVP;",
      "uniform mat4 uModel;",
      "uniform vec3 uCam;",
      "varying float vU;",
      "varying float vFog;",
      "void main(){",
      "  vec4 w = uModel * vec4(aPos, 1.0);",
      "  vU = aU;",
      "  vFog = exp(-0.03 * max(0.0, length(w.xyz - uCam) - 3.0));",
      "  gl_Position = uVP * w;",
      "}"
    ].join("\n");
    var RING_FS = [
      "uniform vec3 uColor;",
      "uniform float uAlpha;",
      "uniform float uDash;",
      "uniform float uTime;",
      "varying float vU;",
      "varying float vFog;",
      "void main(){",
      "  float d = uDash > 0.0 ? step(0.45, fract(vU * uDash - uTime * 0.05)) : 1.0;",
      "  float a = uAlpha * vFog * d;",
      "  gl_FragColor = vec4(uColor * a, a);",
      "}"
    ].join("\n");

    // Пыль в объёме: размер по глубине, вблизи — мягкое боке.
    var DUST_VS = [
      "attribute vec4 aP;",
      "uniform mat4 uVP;",
      "uniform vec3 uCam;",
      "uniform float uTime;",
      "uniform float uSize;",
      "uniform float uMaxPt;",
      "varying float vA;",
      "varying float vS;",
      "void main(){",
      "  vec3 p = aP.xyz;",
      "  float s = aP.w;",
      "  p.x += sin(uTime * 0.21 + s * 40.0) * 0.35;",
      "  p.y += sin(uTime * 0.27 + s * 23.0) * 0.25;",
      "  p.z += cos(uTime * 0.17 + s * 31.0) * 0.3;",
      "  float d = length(p - uCam);",
      "  gl_Position = uVP * vec4(p, 1.0);",
      "  float sz = uSize * (0.5 + fract(s * 13.7)) * 9.0 / max(d, 0.5);",
      "  gl_PointSize = min(sz, min(uMaxPt, uSize * 18.0));",
      "  vA = exp(-d * 0.035) * smoothstep(0.3, 1.5, d) / (1.0 + sz * 0.05);",
      "  vS = s;",
      "}"
    ].join("\n");

    var P = {
      bg: prog(BG_VS, BG_FS),
      grid: prog(GRID_VS, GRID_FS),
      fog: prog(FOG_VS, FOG_FS),
      face: prog(SHARD_VS, SHARD_FACE_FS),
      line: prog(SHARD_VS, SHARD_LINE_FS),
      spark: prog(SPARK_VS, DOT_FS),
      core: prog(CORE_VS, CORE_FS),
      shell: prog(SHELL_VS, DOT_FS),
      ring: prog(RING_VS, RING_FS),
      dust: prog(DUST_VS, DOT_FS)
    };
    for (var key in P) {
      if (!P[key]) { API.ok = false; return; }
    }
    API.ok = true;

    /* ---------- геометрия ---------- */
    var seed = 1337;
    function rnd() {
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    function norm(v) {
      var l = Math.hypot(v[0], v[1], v[2]) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    }
    function buf(data) {
      var b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      return b;
    }

    // Куб единичного полуразмера: каждая грань — сетка N×N с дрожанием внутренних узлов,
    // каждая ячейка режется по диагонали на два треугольных осколка.
    // Внешний силуэт остаётся идеальным кубом, внутри — рисунок трещин.
    function buildShards(N) {
      var F = [
        [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
        [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
        [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]
      ];
      var cell = 2 / N;
      var tris = [];
      F.forEach(function (f) {
        var n = f[0], u = f[1], v = f[2], g = [], i, j;
        for (i = 0; i <= N; i++) {
          g[i] = [];
          for (j = 0; j <= N; j++) {
            var a = -1 + i * cell, b = -1 + j * cell;
            if (i > 0 && i < N && j > 0 && j < N) {
              a += (rnd() - 0.5) * 0.62 * cell;
              b += (rnd() - 0.5) * 0.62 * cell;
            }
            g[i][j] = [n[0] + u[0] * a + v[0] * b, n[1] + u[1] * a + v[1] * b, n[2] + u[2] * a + v[2] * b];
          }
        }
        for (i = 0; i < N; i++) {
          for (j = 0; j < N; j++) {
            var q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
            var pair = rnd() < 0.5 ? [[q[0], q[1], q[2]], [q[0], q[2], q[3]]] : [[q[0], q[1], q[3]], [q[1], q[2], q[3]]];
            pair.forEach(function (t) { tris.push({ n: n, idx: t, g: g }); });
          }
        }
      });
      function border(p, q) {
        return (p[0] === q[0] && (p[0] === 0 || p[0] === N)) || (p[1] === q[1] && (p[1] === 0 || p[1] === N));
      }
      var face = new Float32Array(tris.length * 3 * 14);
      var line = new Float32Array(tris.length * 6 * 14);
      var fo = 0, lo = 0;
      var edgesForSparks = [];
      tris.forEach(function (t) {
        var V = t.idx.map(function (ij) { return t.g[ij[0]][ij[1]]; });
        var c = [(V[0][0] + V[1][0] + V[2][0]) / 3, (V[0][1] + V[1][1] + V[2][1]) / 3, (V[0][2] + V[1][2] + V[2][2]) / 3];
        var r = [rnd(), rnd(), rnd(), rnd()];
        function put(arr, o, p, edge) {
          arr[o] = c[0]; arr[o + 1] = c[1]; arr[o + 2] = c[2];
          arr[o + 3] = p[0] - c[0]; arr[o + 4] = p[1] - c[1]; arr[o + 5] = p[2] - c[2];
          arr[o + 6] = t.n[0]; arr[o + 7] = t.n[1]; arr[o + 8] = t.n[2];
          arr[o + 9] = r[0]; arr[o + 10] = r[1]; arr[o + 11] = r[2]; arr[o + 12] = r[3];
          arr[o + 13] = edge;
          return o + 14;
        }
        for (var k = 0; k < 3; k++) fo = put(face, fo, V[k], 0);
        for (k = 0; k < 3; k++) {
          var k2 = (k + 1) % 3;
          var b = border(t.idx[k], t.idx[k2]) ? 1 : 0;
          lo = put(line, lo, V[k], b);
          lo = put(line, lo, V[k2], b);
          edgesForSparks.push([V[k], V[k2], t.n]);
        }
      });
      return { face: face, faceCount: tris.length * 3, line: line, lineCount: tris.length * 6, edges: edgesForSparks };
    }

    function buildSparks(edges, count) {
      var out = new Float32Array(count * 10);
      for (var i = 0; i < count; i++) {
        var e = edges[Math.floor(rnd() * edges.length)];
        var t = rnd();
        var p = [e[0][0] + (e[1][0] - e[0][0]) * t, e[0][1] + (e[1][1] - e[0][1]) * t, e[0][2] + (e[1][2] - e[0][2]) * t];
        var d = norm([p[0] + e[2][0] * 0.6 + (rnd() - 0.5), p[1] + e[2][1] * 0.6 + (rnd() - 0.5), p[2] + e[2][2] * 0.6 + (rnd() - 0.5)]);
        var o = i * 10;
        out[o] = p[0]; out[o + 1] = p[1]; out[o + 2] = p[2];
        out[o + 3] = d[0]; out[o + 4] = d[1]; out[o + 5] = d[2];
        out[o + 6] = rnd(); out[o + 7] = rnd(); out[o + 8] = rnd(); out[o + 9] = rnd();
      }
      return out;
    }

    function icosphere(sub) {
      var t = (1 + Math.sqrt(5)) / 2;
      var v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm);
      var f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
        [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
      for (var s = 0; s < sub; s++) {
        var cache = {}, nf = [];
        var mid = function (a, b) {
          var k = a < b ? a + "_" + b : b + "_" + a;
          if (cache[k] === undefined) {
            v.push(norm([(v[a][0] + v[b][0]) / 2, (v[a][1] + v[b][1]) / 2, (v[a][2] + v[b][2]) / 2]));
            cache[k] = v.length - 1;
          }
          return cache[k];
        };
        f.forEach(function (tr) {
          var a = mid(tr[0], tr[1]), b = mid(tr[1], tr[2]), c = mid(tr[2], tr[0]);
          nf.push([tr[0], a, c], [tr[1], b, a], [tr[2], c, b], [a, b, c]);
        });
        f = nf;
      }
      var out = new Float32Array(f.length * 9), o = 0;
      f.forEach(function (tr) {
        var A = v[tr[0]], B = v[tr[1]], C = v[tr[2]];
        var ab = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], ac = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
        var cr = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
        var outward = cr[0] * (A[0] + B[0] + C[0]) + cr[1] * (A[1] + B[1] + C[1]) + cr[2] * (A[2] + B[2] + C[2]) > 0;
        var list = outward ? [A, B, C] : [A, C, B];
        list.forEach(function (p) { out[o++] = p[0]; out[o++] = p[1]; out[o++] = p[2]; });
      });
      return { data: out, count: f.length * 3 };
    }

    function fibShell(n) {
      var pts = [];
      for (var i = 0; i < n; i++) {
        var y = 1 - 2 * (i + 0.5) / n;
        var r = Math.sqrt(1 - y * y);
        var ph = i * 2.399963;
        pts.push([Math.cos(ph) * r, y, Math.sin(ph) * r]);
      }
      for (i = pts.length - 1; i > 0; i--) {
        var j = Math.floor(rnd() * (i + 1));
        var tmp = pts[i]; pts[i] = pts[j]; pts[j] = tmp;
      }
      var out = new Float32Array(n * 3);
      pts.forEach(function (p, k) { out[k * 3] = p[0]; out[k * 3 + 1] = p[1]; out[k * 3 + 2] = p[2]; });
      return out;
    }

    function ringGeo(segs) {
      var out = new Float32Array(segs * 2 * 4), o = 0;
      for (var i = 0; i < segs; i++) {
        var a0 = i / segs, a1 = (i + 1) / segs;
        out[o++] = Math.cos(a0 * 6.2832); out[o++] = 0; out[o++] = Math.sin(a0 * 6.2832); out[o++] = a0;
        out[o++] = Math.cos(a1 * 6.2832); out[o++] = 0; out[o++] = Math.sin(a1 * 6.2832); out[o++] = a1;
      }
      return { data: out, count: segs * 2 };
    }

    // Туман: сначала колонны, потом клубы. Клубы чередуются «у ядра / вдоль пути»,
    // поэтому любой префикс буфера (слабый профиль) распределён равномерно.
    function buildFog() {
      var quads = [];
      for (var b = 0; b < MAX.beams; b++) {
        var side = b % 2 ? 1 : -1;
        var hgt = 3.4 + rnd() * 1.8;
        quads.push([side * (5.5 + rnd() * 7), hgt, -2 - b * 5.2 - rnd() * 2, 0.7 + rnd() * 0.7, hgt, rnd(), 1]);
      }
      for (var f = 0; f < MAX.fog; f++) {
        var nearCore = f % 4 === 0;
        var size = nearCore ? 2.2 + rnd() * 2.2 : 3 + rnd() * 5;
        quads.push([
          nearCore ? (rnd() - 0.5) * 7 : (rnd() - 0.5) * 28,
          nearCore ? 0.4 + rnd() * 2.4 : 0.3 + rnd() * 2.8,
          nearCore ? (rnd() - 0.5) * 6 : 8 - rnd() * 66,
          size, size, rnd(), 0
        ]);
      }
      var corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
      var out = new Float32Array(quads.length * 6 * 9), o = 0;
      quads.forEach(function (q) {
        corners.forEach(function (c) {
          out[o++] = q[0]; out[o++] = q[1]; out[o++] = q[2];
          out[o++] = c[0]; out[o++] = c[1];
          out[o++] = q[3]; out[o++] = q[4]; out[o++] = q[5]; out[o++] = q[6];
        });
      });
      return out;
    }

    function buildDust(n) {
      var out = new Float32Array(n * 4);
      for (var i = 0; i < n; i++) {
        out[i * 4] = (rnd() - 0.5) * 32;
        out[i * 4 + 1] = rnd() * 7.5;
        out[i * 4 + 2] = 12 - rnd() * 74;
        out[i * 4 + 3] = rnd();
      }
      return out;
    }

    var shards = buildShards(MAX.shardN);
    var ico = icosphere(MAX.ico);
    var ring = ringGeo(phone ? 72 : 128);
    function buildGrid(nx, nz) {
      var out = new Float32Array(nx * nz * 12), o = 0;
      for (var iz = 0; iz < nz; iz++) {
        for (var ix = 0; ix < nx; ix++) {
          var xa = -70 + 140 * ix / nx, xb = -70 + 140 * (ix + 1) / nx;
          var za = 26 - 176 * iz / nz, zb = 26 - 176 * (iz + 1) / nz;
          out[o++] = xa; out[o++] = za; out[o++] = xb; out[o++] = za; out[o++] = xb; out[o++] = zb;
          out[o++] = xa; out[o++] = za; out[o++] = xb; out[o++] = zb; out[o++] = xa; out[o++] = zb;
        }
      }
      return out;
    }
    var gridMesh = buildGrid(phone ? 48 : 96, phone ? 56 : 112);
    var gridCount = gridMesh.length / 2;
    var B = {
      bg: buf(new Float32Array([-1, -1, 3, -1, -1, 3])),
      grid: buf(gridMesh),
      fog: buf(buildFog()),
      face: buf(shards.face),
      line: buf(shards.line),
      spark: buf(buildSparks(shards.edges, MAX.sparks)),
      core: buf(ico.data),
      shell: buf(fibShell(MAX.shell)),
      ring: buf(ring.data),
      dust: buf(buildDust(MAX.dust))
    };
    var SHARD_LAYOUT = [["aCenter", 3, 0], ["aOffset", 3, 12], ["aNormal", 3, 24], ["aRand", 4, 36], ["aEdge", 1, 52]];

    /* ---------- математика ---------- */
    function perspective(fovy, aspect, near, far) {
      var f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
      return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
    }
    function lookAt(e, t) {
      var zx = e[0] - t[0], zy = e[1] - t[1], zz = e[2] - t[2];
      var zl = Math.hypot(zx, zy, zz) || 1; zx /= zl; zy /= zl; zz /= zl;
      var xx = zz, xy = 0, xz = -zx;
      var xl = Math.hypot(xx, xy, xz) || 1; xx /= xl; xy /= xl; xz /= xl;
      var yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      return new Float32Array([
        xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
        -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1
      ]);
    }
    function mul(a, b) {
      var o = new Float32Array(16);
      for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) {
        o[i * 4 + j] = a[j] * b[i * 4] + a[4 + j] * b[i * 4 + 1] + a[8 + j] * b[i * 4 + 2] + a[12 + j] * b[i * 4 + 3];
      }
      return o;
    }
    function rot3(x, y) {
      var cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y);
      return new Float32Array([cy, 0, -sy, sx * sy, cx, sx * cy, cx * sy, -sx, cx * cy]);
    }
    function model(r, s, t) {
      return new Float32Array([r[0] * s, r[1] * s, r[2] * s, 0, r[3] * s, r[4] * s, r[5] * s, 0, r[6] * s, r[7] * s, r[8] * s, 0, t[0], t[1], t[2], 1]);
    }
    function project(m, p) {
      var x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
      var y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
      var w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
      if (w <= 0.0001) return null;
      return [x / w * 0.5 + 0.5, y / w * 0.5 + 0.5];
    }
    function cr(a, b, c, d, t) {
      var t2 = t * t, t3 = t2 * t;
      return 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
    }

    /* ---------- камера по слайдам ---------- */
    // [позиция, цель, fov]. Слайд: 0 главная, 1 залы, 2 цены, 3 игры, 4 бронь, 5 бонусы, 6 правила, 7 контакты.
    var KEYS = [
      [[-2.75, 2.3, 8.6], [-2.75, 1.45, 0.0], 44],
      [[-0.8, 7.6, 4.6], [0.6, 0.0, -4.5], 56],
      [[0.4, 4.2, 0.2], [-0.2, 0.6, -10.0], 58],
      [[1.6, 1.5, -3.5], [-1.4, 1.7, -16], 60],
      [[-2.4, 2.3, -11.5], [1.0, 1.2, -22], 56],
      [[2.2, 3.2, -19.5], [-1.0, 0.9, -30], 54],
      [[0.0, 5.0, -25.5], [0.0, 0.4, -36], 54],
      [[-1.4, 1.7, -31.5], [0.4, 1.5, -44], 50]
    ];
    if (phone) {
      KEYS = KEYS.map(function (k, i) {
        if (i === 0) return window.innerHeight < 760
          ? [[0, 3.45, 12.8], [0, 2.4, 0], 44]
          : [[0, 3.7, 12.6], [0, 2.15, 0], 42];
        // дальше первого слайда камеру не отодвигаем: иначе она влезает в сферу у куба
        return [[k[0][0] * 0.3, k[0][1], k[0][2] + (i === 1 ? 2.2 : 0.4)], [k[1][0] * 0.3, k[1][1], k[1][2]], k[2] + 6];
      });
    }
    function camAt(s) {
      var n = KEYS.length;
      s = Math.max(0, Math.min(n - 1, s));
      var i = Math.floor(s), f = s - i;
      if (i >= n - 1) { i = n - 2; f = 1; }
      var k0 = KEYS[Math.max(0, i - 1)], k1 = KEYS[i], k2 = KEYS[i + 1], k3 = KEYS[Math.min(n - 1, i + 2)];
      var pos = [], tgt = [];
      for (var c = 0; c < 3; c++) {
        pos[c] = cr(k0[0][c], k1[0][c], k2[0][c], k3[0][c], f);
        tgt[c] = cr(k0[1][c], k1[1][c], k2[1][c], k3[1][c], f);
      }
      return { pos: pos, tgt: tgt, fov: k1[2] + (k2[2] - k1[2]) * f };
    }

    /* ---------- состояние ---------- */
    var cur = null, enabled = [];
    function use(p) { if (cur !== p) { gl.useProgram(p.p); cur = p; } }
    function bind(p, b, layout, stride) {
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      for (var i = 0; i < layout.length; i++) {
        var loc = p.a[layout[i][0]];
        if (loc === undefined || loc < 0) continue;
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, layout[i][1], gl.FLOAT, false, stride, layout[i][2]);
        enabled.push(loc);
      }
    }
    function unbind() {
      for (var i = 0; i < enabled.length; i++) gl.disableVertexAttribArray(enabled[i]);
      enabled.length = 0;
    }
    function u1(p, n, x) { var l = p.u[n]; if (l) gl.uniform1f(l, x); }
    function u1v(p, n, v) { var l = p.u[n]; if (l) gl.uniform1fv(l, v); }
    function u2(p, n, x, y) { var l = p.u[n]; if (l) gl.uniform2f(l, x, y); }
    function u3(p, n, v) { var l = p.u[n]; if (l) gl.uniform3f(l, v[0], v[1], v[2]); }
    function m3(p, n, m) { var l = p.u[n]; if (l) gl.uniformMatrix3fv(l, false, m); }
    function m4(p, n, m) { var l = p.u[n]; if (l) gl.uniformMatrix4fv(l, false, m); }

    var mx = 0, my = 0, tmx = 0, tmy = 0, mouseOn = 0, mouseOnT = 0;
    window.addEventListener("pointermove", function (e) {
      if (e.pointerType === "touch") return;
      tmx = (e.clientX / window.innerWidth) * 2 - 1;
      tmy = (e.clientY / window.innerHeight) * 2 - 1;
      mouseOnT = 1;
    }, { passive: true });
    document.addEventListener("pointerleave", function () { mouseOnT = 0; });
    // Клик по фону или тексту (не по кнопкам и карточкам) пускает волну по осколкам.
    var click = [0, 0, 99];
    window.addEventListener("pointerdown", function (e) {
      if (e.target.closest && e.target.closest("a, button, input, select, textarea, label, .zcard, .gcard, [data-map-view]")) return;
      click = [(e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2, 0];
      if (slideTarget === 0) { pushWave(); kickT = time; }
      startLoop();
    }, { passive: true });

    var time = 0;
    var angX = 0.42, angY = 0.65;
    var slide = pendingSlide, slideTarget = pendingSlide;
    var burstTarget = slideTarget > 0 ? 1 : 0;
    // На главной куб при заходе собирается из осколков.
    var burst = reduce ? burstTarget : 1, burstHold = null;
    var slideFrom = slide, kickT = -100;
    var settle = reduce ? burstTarget : 0;
    // Яркость фигуры по слайдам: на «Правилах» тише всего — там читают.
    // Яркость фигуры: на 3–8 умеренно — фон живой, но не жрёт FPS
    var FORM_A = [1, 0.7, 0.48, 0.62, 0.55, 0.66, 0.34, 0.58];
    var waves = [];
    var wavePack = new Float32Array(6);
    function pushWave() {
      if (reduce) return;
      waves.push(time);
      if (waves.length > 6) waves.shift();
    }
    var CORE = [0, 1.3, 0];

    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, TIERS[tier].dpr);
      var w = Math.max(1, Math.round(window.innerWidth * dpr));
      var h = Math.max(1, Math.round(window.innerHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
    }
    window.addEventListener("resize", resize);
    resize();

    function setTier(t) {
      tier = Math.max(0, Math.min(2, t));
      markTier();
      resize();
    }
    API.setTier = function (name) {
      var t = { high: 0, mid: 1, low: 2 }[name];
      if (t !== undefined) { forced = name; setTier(t); draw(); }
    };

    /* ---------- кадр ---------- */
    function draw() {
      var T = TIERS[tier];
      var aspect = canvas.width / canvas.height;
      var cam = camAt(slide);
      var par = reduce ? 0 : 1;
      var eye = cam.pos.slice();
      // узкий экран: отодвигаем камеру, чтобы сцена не обрезалась
      if (aspect < 1) {
        var back = (1 / aspect - 1) * 2.2;
        var dx = eye[0] - cam.tgt[0], dy = eye[1] - cam.tgt[1], dz = eye[2] - cam.tgt[2];
        var dl = Math.hypot(dx, dy, dz) || 1;
        eye = [eye[0] + dx / dl * back, eye[1] + dy / dl * back, eye[2] + dz / dl * back];
      }
      // пролёт: на середине перехода камера отъезжает и поднимается, fov раскрывается
      var span = Math.abs(slideTarget - slideFrom);
      var prog = span > 0.001 ? Math.max(0, Math.min(1, 1 - Math.abs(slideTarget - slide) / span)) : 1;
      var fly = Math.sin(Math.PI * prog) * Math.min(1, span) * par;
      if (fly > 0.001) {
        var fx = eye[0] - cam.tgt[0], fy = eye[1] - cam.tgt[1], fz = eye[2] - cam.tgt[2];
        var fd = Math.hypot(fx, fy, fz) || 1;
        var pull = fly * 2.4;
        eye = [eye[0] + fx / fd * pull, eye[1] + fy / fd * pull + fly * 0.9, eye[2] + fz / fd * pull];
      }
      var pos = [eye[0] + mx * 0.45 * par, eye[1] - my * 0.25 * par, eye[2]];
      var view = lookAt(pos, cam.tgt);
      var proj = perspective((cam.fov + fly * 8) * Math.PI / 180, aspect, 0.1, 160);
      var vp = mul(proj, view);
      var right = [view[0], view[4], view[8]];
      var up = [view[1], view[5], view[9]];
      var dpr = canvas.width / window.innerWidth;

      var e = 1 - Math.pow(1 - Math.min(1, burst), 3);
      var bob = reduce ? 0 : Math.sin(time * 0.7) * 0.06;
      var origin = [CORE[0], CORE[1] + bob, CORE[2]];
      var rot = rot3(angX + my * 0.3 * par * (1 - settle), angY + mx * 0.55 * par * (1 - settle));
      var spread = Math.max(0, Math.min(1, slide / 3));
      var fwdV = [-view[2], -view[6], -view[10]];
      var si = Math.max(0, Math.min(FORM_A.length - 1, slide));
      var sf = Math.floor(si), sc = Math.min(FORM_A.length - 1, sf + 1);
      var formA = FORM_A[sf] + (FORM_A[sc] - FORM_A[sf]) * (si - sf);
      var follow = Math.min(0, cam.tgt[2] + 4) * 0.9;
      var crack = Math.min(1, burst * 9);
      var kage = time - kickT;
      var kick = kage >= 0 ? Math.exp(-kage * 3.2) * Math.min(1, kage * 30) : 0;
      var coreR = 0.62 * (1 + 0.3 * e + 0.26 * kick);
      for (var wi = 0; wi < 6; wi++) wavePack[wi] = wi < waves.length ? waves[wi] : -100;

      gl.disable(gl.BLEND);
      // фон
      var p = P.bg;
      use(p);
      var fwd = [cam.tgt[0] - pos[0], 0, cam.tgt[2] - pos[2]];
      var fl = Math.hypot(fwd[0], fwd[2]) || 1;
      var hz = project(vp, [pos[0] + fwd[0] / fl * 300, 0, pos[2] + fwd[2] / fl * 300]);
      var cs = project(vp, origin);
      u1(p, "uHorizon", hz ? hz[1] : -1);
      u2(p, "uCore", cs ? cs[0] : -5, cs ? cs[1] : -5);
      u1(p, "uCoreGlow", cs ? 0.55 + 0.6 * e + 1.1 * kick : 0);
      u1(p, "uAspect", aspect);
      bind(p, B.bg, [["aPos", 2, 0]], 8);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      unbind();

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);

      // пол
      p = P.grid;
      use(p);
      m4(p, "uVP", vp);
      u3(p, "uCam", pos);
      u3(p, "uOrigin", origin);
      u1(p, "uTime", time);
      u1v(p, "uWaveT", wavePack);
      u1(p, "uAlpha", phone ? 0.8 : 1);
      bind(p, B.grid, [["aPos", 2, 0]], 8);
      gl.drawArrays(gl.TRIANGLES, 0, gridCount);
      unbind();

      // туман и колонны
      p = P.fog;
      use(p);
      m4(p, "uVP", vp);
      u3(p, "uCam", pos);
      u3(p, "uRight", right);
      u3(p, "uUp", up);
      u1(p, "uTime", time);
      u1(p, "uAlpha", phone ? 0.42 : 0.5);
      u1(p, "uOct", T.oct);
      u3(p, "uLight", origin);
      u1(p, "uLightAmp", 0.55 + 0.8 * e + 1.6 * kick);
      bind(p, B.fog, [["aCenter", 3, 0], ["aCorner", 2, 12], ["aData", 4, 20]], 36);
      gl.drawArrays(gl.TRIANGLES, 0, (MAX.beams + Math.round(MAX.fog * T.fog)) * 6);
      unbind();

      // кольца
      p = P.ring;
      use(p);
      m4(p, "uVP", vp);
      u3(p, "uCam", pos);
      u1(p, "uTime", time);
      bind(p, B.ring, [["aPos", 3, 0], ["aU", 1, 12]], 16);
      var rings = [
        [rot3(0, time * 0.1), 2.3, [0, 0.01, 0], [0.35, 0.72, 1.0], 0.5, 0],
        [rot3(0, -time * 0.06), 3.1, [0, 0.01, 0], [0.22, 0.50, 1.0], 0.34, 120],
        [rot3(0, time * 0.05), 3.4, [0, 0.01, -18], [0.30, 0.62, 1.0], 0.4, 64],
        [rot3(0, -time * 0.05), 3.0, [0, 0.01, -38], [0.30, 0.62, 1.0], 0.4, 64],
        [rot3(time * 0.4 + 0.5, time * 0.55), coreR * 1.6, origin, [0.55, 0.86, 1.0], 0.5, 0],
        [rot3(-time * 0.28 + 1.2, time * 0.8), coreR * 1.8, origin, [0.32, 0.66, 1.0], 0.42, 48],
        [rot3(1.1, -time * 0.3), coreR * 2.05, origin, [0.22, 0.50, 1.0], 0.3, 90]
      ];
      var ringCount = 4 + T.orbits;
      for (var ri = 0; ri < ringCount; ri++) {
        var R = rings[ri];
        m4(p, "uModel", model(R[0], R[1], R[2]));
        u3(p, "uColor", R[3]);
        u1(p, "uAlpha", R[4]);
        u1(p, "uDash", R[5]);
        gl.drawArrays(gl.LINES, 0, ring.count);
      }
      unbind();

      // ядро
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      p = P.core;
      use(p);
      m4(p, "uVP", vp);
      m3(p, "uRot", rot3(-angX * 0.6, angY * 1.3));
      u3(p, "uOrigin", origin);
      u3(p, "uCam", pos);
      u1(p, "uRadius", coreR);
      u1(p, "uTime", time);
      u1(p, "uAlpha", 0.85);
      u1(p, "uEnergy", e + kick * 1.4);
      bind(p, B.core, [["aPos", 3, 0]], 12);
      gl.drawArrays(gl.TRIANGLES, 0, ico.count);
      unbind();
      gl.disable(gl.CULL_FACE);

      p = P.shell;
      use(p);
      m4(p, "uVP", vp);
      m3(p, "uRot", rot3(angX * 0.3, -angY * 0.7));
      u3(p, "uOrigin", origin);
      u3(p, "uCam", pos);
      u1(p, "uRadius", coreR * 1.3);
      u1(p, "uTime", time);
      u1(p, "uSize", (phone ? 2.0 : 1.7) * dpr);
      u1(p, "uAlpha", 0.6 + 0.3 * e + 0.6 * kick);
      u1(p, "uGain", 1);
      bind(p, B.shell, [["aPos", 3, 0]], 12);
      gl.drawArrays(gl.POINTS, 0, Math.round(MAX.shell * T.shell));
      unbind();

      // осколки куба: грани и рёбра одним и тем же шейдером движения
      var shardU = function (sp) {
        m4(sp, "uVP", vp);
        m3(sp, "uRot", rot);
        u3(sp, "uOrigin", origin);
        u3(sp, "uCam", pos);
        u1(sp, "uScale", 1.25);
        u1(sp, "uBurst", burst);
        u1(sp, "uTime", time);
        u1(sp, "uSpread", spread);
        u1(sp, "uFollow", follow);
        u1(sp, "uSettle", settle);
        u1(sp, "uForm", slide);
        u3(sp, "uEye", eye);
        u3(sp, "uRight", right);
        u3(sp, "uUp", up);
        u3(sp, "uFwd", fwdV);
        u1(sp, "uAspK", Math.min(1, aspect / 1.6));
        u1(sp, "uAspect", aspect);
        u3(sp, "uMouse", [mx, -my, reduce ? 0 : mouseOn]);
        u3(sp, "uClick", click);
        u1(sp, "uFormA", formA);
      };
      p = P.face;
      use(p);
      shardU(p);
      u1(p, "uAlpha", 1);
      bind(p, B.face, SHARD_LAYOUT, 56);
      gl.drawArrays(gl.TRIANGLES, 0, shards.faceCount);
      unbind();

      p = P.line;
      use(p);
      shardU(p);
      u1(p, "uAlpha", 0.95);
      u1(p, "uCrack", crack);
      bind(p, B.line, SHARD_LAYOUT, 56);
      gl.drawArrays(gl.LINES, 0, shards.lineCount);
      unbind();

      if (burst > 0.001) {
        p = P.spark;
        use(p);
        shardU(p);
        u1(p, "uSize", (phone ? 2.4 : 2.0) * dpr);
        u1(p, "uMaxPt", maxPt);
        u1(p, "uGain", 1);
        bind(p, B.spark, [["aPos", 3, 0], ["aDir", 3, 12], ["aRand", 4, 24]], 40);
        gl.drawArrays(gl.POINTS, 0, Math.round(MAX.sparks * T.sparks));
        unbind();
      }

      // пыль
      p = P.dust;
      use(p);
      m4(p, "uVP", vp);
      u3(p, "uCam", pos);
      u1(p, "uTime", time);
      u1(p, "uSize", (phone ? 2.2 : 1.8) * dpr);
      u1(p, "uMaxPt", maxPt);
      u1(p, "uGain", 0.8);
      bind(p, B.dust, [["aP", 4, 0]], 16);
      gl.drawArrays(gl.POINTS, 0, Math.round(MAX.dust * T.dust));
      unbind();

      API.draws += 1;
      API.burst = burst;
      API.slide = slide;
      API.settle = settle;
      if (!API.ready) {
        API.ready = true;
        canvas.classList.add("ready");
        document.body.classList.add("webgl-ready");
      }
    }

    /* ---------- цикл ---------- */
    var last = 0, rafId = 0, onScreen = true;
    var fpsAcc = 0, fpsFrames = 0, warm = 0;

    function shouldRun() { return !document.hidden && onScreen; }

    function adapt(dt) {
      warm += dt;
      if (warm < 1.2) return;          // старт и компиляция шейдеров не в счёт
      fpsAcc += dt;
      fpsFrames++;
      if (fpsAcc < 1.5) return;
      var fps = fpsFrames / fpsAcc;
      API.fps = Math.round(fps);
      fpsAcc = 0;
      fpsFrames = 0;
      if (!forced && fps < 45 && tier < 2) {
        setTier(tier + 1);
        warm = 0.6;
      }
    }

    function step(dt) {
      time += dt;
      mx += (tmx - mx) * Math.min(1, dt * 3.5);
      my += (tmy - my) * Math.min(1, dt * 3.5);
      angY += dt * (0.32 - 0.2 * burst);
      angX += dt * 0.07;
      slide += (slideTarget - slide) * (1 - Math.exp(-dt * 3.0));
      if (Math.abs(slideTarget - slide) < 0.0005) slide = slideTarget;
      var before = burst;
      if (burstHold == null) {
        if (burst < burstTarget) burst = Math.min(burstTarget, burst + dt / 2.2);
        else if (burst > burstTarget) burst = Math.max(burstTarget, burst - dt / 1.6);
      }
      if ((before < 0.12 && burst >= 0.12) || (before > 0.12 && burst <= 0.12)) pushWave();
      // после разлёта осколки собираются в фигуру слайда; к главной — сначала распускаются
      var settleTarget = slideTarget > 0 && burst >= 0.999 && burstHold == null ? 1 : 0;
      if (settle < settleTarget) settle = Math.min(1, settle + dt / 1.8);
      else if (settle > settleTarget) settle = Math.max(0, settle - dt / 1.1);
      mouseOn += (mouseOnT - mouseOn) * Math.min(1, dt * 4);
      click[2] += dt;
    }

    function frame(now) {
      rafId = 0;
      if (!shouldRun()) { API.paused = true; return; }
      API.paused = false;
      rafId = requestAnimationFrame(frame);
      if (!last) last = now;
      var dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      step(dt);
      adapt(dt);
      draw();
    }

    function startLoop() {
      if (reduce) { resize(); draw(); API.paused = true; return; }
      if (!shouldRun() || rafId) return;
      last = 0;
      rafId = requestAnimationFrame(frame);
    }
    function stopLoop() {
      API.paused = true;
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    }

    API.setSlide = function (index) {
      if ((index || 0) !== slideTarget) slideFrom = slide;
      slideTarget = index || 0;
      burstTarget = slideTarget > 0 ? 1 : 0;
      burstHold = null;
      if (reduce) {
        slide = slideTarget;
        burst = burstTarget;
        settle = burstTarget;
        draw();
      } else {
        startLoop();
      }
    };
    // Для проверки: зафиксировать фазу разлёта (0..1); null — вернуть управление слайдам.
    API.previewBurst = function (t) {
      if (t == null) { burstHold = null; return; }
      burstHold = Math.max(0, Math.min(1, t));
      burst = burstHold;
      draw();
    };

    window.addEventListener("resize", function () { if (reduce) draw(); });
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) stopLoop(); else startLoop();
    });
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        onScreen = !!(entries[0] && entries[0].isIntersecting);
        if (onScreen) startLoop(); else stopLoop();
      }, { threshold: 0.01 }).observe(canvas);
    }

    startLoop();
  }

  function schedule() {
    var run = function () { boot(); };
    if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 600 });
    else setTimeout(run, 60);
  }
  if (document.readyState === "complete") requestAnimationFrame(schedule);
  else window.addEventListener("load", function () { requestAnimationFrame(schedule); });
  setTimeout(function () {
    if (!API.ready && !API.booting) boot();
  }, 900);
})();
