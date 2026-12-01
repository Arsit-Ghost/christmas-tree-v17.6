/* 电子圣诞树 · WebGL2 实时 HDR · 单文件离线版（应用逻辑） */
(function () {
"use strict";
window.onerror = function (m, s, l, c) {
  var d = document.createElement('div');
  d.id = 'jserr';
  d.textContent = 'JSERR: ' + m + ' @' + l + ':' + c;
  d.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:999;color:#ff8a7a;font:11px monospace;background:#100e0d;padding:4px 8px;border:1px solid #5a2a22;';
  document.body.appendChild(d);
};
var $ = function (id) { return document.getElementById(id); };
function ss(a, b, x) { var t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

/* ============ 五套主题（HSV 最短弧插值 · 无发灰过渡） ============ */
function hex2hsv(hex) {
  var r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
  var max = Math.max(r, g, b), min = Math.min(r, g, b), v = max, d = max - min;
  var s = max === 0 ? 0 : d / max, h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return [h / 360 * Math.PI * 2, s, v];
}
function pal(arr) { return arr.map(hex2hsv); }
var THEMES = [
  { name: '极光秘境', pal: pal(['#A8F2E0', '#6FD9C8', '#7EE08A', '#C2F0C8', '#E6FFF8', '#B49BF2', '#4E8FB8', '#F4F7FB']), bgTop: '#0a1a18', bgBot: '#000000', accent: '#7EE08A', bloom: 1.15 },
  { name: '赛博霓虹', pal: pal(['#FF5CF2', '#B44CFF', '#4CE6FF', '#7C5CFF', '#FF8AD8', '#E0F7FF', '#5C7CFF', '#FFFFFF']), bgTop: '#120a1c', bgBot: '#000000', accent: '#4CE6FF', bloom: 1.35 },
  { name: '鎏金圣殿', pal: pal(['#F2D9A6', '#FFD98A', '#E8B34B', '#FFE9C2', '#D98A3E', '#F7EBD6', '#C9A227', '#FFFFFF']), bgTop: '#1c140a', bgBot: '#000000', accent: '#E8B34B', bloom: 1.1 },
  { name: '霜月星穹', pal: pal(['#CFE9FF', '#9BD1F2', '#7D9CC8', '#FFBBD9', '#F7A4CD', '#C9A9F2', '#F2D9A6', '#F4F7FB']), bgTop: '#1f101b', bgBot: '#000000', accent: '#FFBBD9', bloom: 1.2 },
  { name: '炽焰极夜', pal: pal(['#FF9A6B', '#FF6B4A', '#FFC27A', '#FFD9A6', '#E84A2A', '#FFE8D6', '#C9392A', '#FFFFFF']), bgTop: '#1c0a08', bgBot: '#000000', accent: '#FF9A6B', bloom: 1.25 }
];
var themePos = 3.0, themeFlow = false, themeTarget = 3.0;
var flowSpeed = 5 / 60; // 默认 60s 一周

/* ============ 基础场景 ============ */
var TREE_H = 4.35, TREE_R = 1.8;
var treeCenterY = TREE_H / 2 - 0.15;
var baseY = -treeCenterY;
var IS_MOBILE = window.innerWidth < 760;
var IS_TOUCH = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);

var tweak = {
  bloom: 1.2, tempo: 1.0, aurora: 0.8, snow: 1.0, flowPeriod: 60,
  fxaa: true, fireworks: true, polaroid: true, festive: true, dpr2: false
};
var colorState = { main: null, accent: null, giftA: '#E05A5A', giftB: '#4FA06A', ball: '#E8B34B' };

var renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' });
function pixelRatio() {
  var base = Math.min(window.devicePixelRatio || 1, IS_MOBILE ? 1.5 : 2);
  return tweak.dpr2 ? base * 2 : base;
}
renderer.setPixelRatio(pixelRatio());
renderer.setSize(window.innerWidth, window.innerHeight);
$('scene').appendChild(renderer.domElement);

/* 软件渲染检测：SwiftShader/llvmpipe 等自动降级画质，保证流畅 */
var IS_SOFT = false;
(function () {
  try {
    var dbg = renderer.getContext().getExtension('WEBGL_debug_renderer_info');
    var name = dbg ? renderer.getContext().getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '';
    IS_SOFT = /SwiftShader|llvmpipe|Software|Basic Render|Microsoft Basic/i.test(name);
  } catch (e) { }
})();

var scene = new THREE.Scene();
var bgCanvas = document.createElement('canvas'); bgCanvas.width = 512; bgCanvas.height = 512;
var bgTex = new THREE.CanvasTexture(bgCanvas);
bgTex.encoding = THREE.sRGBEncoding;
scene.background = bgTex;

var camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 140);
camera.position.set(0, 1.2, 10.5);
var orbitTarget = new THREE.Vector3(0, 0.6, 0);
var yaw = 0, phi = 1.5, distance = 10.5;
var autoRotate = true;
if (window.innerHeight > window.innerWidth) distance = 11.6;
function updateCamera() {
  var sp = Math.sin(phi), cp = Math.cos(phi);
  camera.position.set(
    orbitTarget.x + distance * sp * Math.sin(yaw),
    orbitTarget.y + distance * cp,
    orbitTarget.z + distance * sp * Math.cos(yaw)
  );
  camera.lookAt(orbitTarget);
}

scene.add(new THREE.AmbientLight(0x8899bb, 0.45));
var pointLight = new THREE.PointLight(0xffd8c8, 0.55, 30, 2);
pointLight.position.set(2, 3, 3);
scene.add(pointLight);

/* ============ 后期：MSAA RGBA16F → Bloom → 横拉光斑 → FXAA → ACES+sRGB+抖动 ============ */
var msaaSamples = (renderer.capabilities.isWebGL2 && !IS_MOBILE && !IS_SOFT) ? 4 : 0;
var rt = new THREE.WebGLRenderTarget(
  Math.floor(window.innerWidth * pixelRatio()), Math.floor(window.innerHeight * pixelRatio()),
  { type: THREE.HalfFloatType, format: THREE.RGBAFormat, samples: msaaSamples, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }
);
var composer = new THREE.EffectComposer(renderer, rt);
composer.addPass(new THREE.RenderPass(scene, camera));
var bloomPass = new THREE.UnrealBloomPass(
  new THREE.Vector2(innerWidth, innerHeight), 1.2, 0.6, 0.92
);
composer.addPass(bloomPass);
var streakPass = new THREE.ShaderPass({
  uniforms: { tDiffuse: { value: null }, uStep: { value: 0.0032 }, uStr: { value: 0.35 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; uniform float uStep; uniform float uStr; varying vec2 vUv; void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; vec3 s = vec3(0.0); for(int i=1;i<=7;i++){ float w = float(i)*uStep; float k = uStr*(0.085 - float(i)*0.009); s += texture2D(tDiffuse, vUv + vec2(w,0.0)).rgb*k; s += texture2D(tDiffuse, vUv - vec2(w,0.0)).rgb*k; } gl_FragColor = vec4(c + s, 1.0); }'
});
composer.addPass(streakPass);
var fxaaPass = new THREE.ShaderPass(THREE.FXAAShader);
fxaaPass.enabled = tweak.fxaa;
composer.addPass(fxaaPass);
var finalPass = new THREE.ShaderPass({
  uniforms: { tDiffuse: { value: null }, uExposure: { value: 1.06 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader:
    'uniform sampler2D tDiffuse; uniform float uExposure; varying vec2 vUv;\n' +
    'vec3 aces(vec3 x){ x *= uExposure; return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }\n' +
    'void main(){ vec4 c = texture2D(tDiffuse, vUv); vec3 col = aces(max(c.rgb, vec3(0.0))); col = pow(col, vec3(0.4545)); float d = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453) - 0.5; col += d*(1.5/255.0); gl_FragColor = vec4(col, c.a); }'
});
composer.addPass(finalPass);

var glowCanvas = document.createElement('canvas'); glowCanvas.width = glowCanvas.height = 128;
(function () {
  var g = glowCanvas.getContext('2d');
  var grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.4, 'rgba(255,255,255,.85)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
})();
var glowTex = new THREE.CanvasTexture(glowCanvas);

/* ============ 主题混合 ============ */
var curTheme = THEMES[3];
var themedMats = [];
var PAL_N = 8;
function mixHex(a, b, t) {
  var ra = parseInt(a.slice(1, 3), 16), ga = parseInt(a.slice(3, 5), 16), ba = parseInt(a.slice(5, 7), 16);
  var rb = parseInt(b.slice(1, 3), 16), gb = parseInt(b.slice(3, 5), 16), bb = parseInt(b.slice(5, 7), 16);
  function f(x, y) { return Math.round(x + (y - x) * t); }
  function h(n) { return ('0' + n.toString(16)).slice(-2); }
  return '#' + h(f(ra, rb)) + h(f(ga, gb)) + h(f(ba, bb));
}
function accentColor() {
  return colorState.accent ? new THREE.Color(colorState.accent) : new THREE.Color(curTheme.accent);
}
/* ---- CPU 粒子树着色（树色/点缀色/主题直接写入 instanceColor，r>1 走直色通道） ---- */
var _rgbTmp = new THREE.Color();
function shortArc(d) { while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
function hsvToRgbTmp(h01, s, v) {
  var c = v * s, x = c * (1 - Math.abs(((h01 * 6) % 2) - 1)), m = v - c;
  var r = 0, g = 0, b = 0;
  if (h01 < 1 / 6) { r = c; g = x; }
  else if (h01 < 2 / 6) { r = x; g = c; }
  else if (h01 < 3 / 6) { g = c; b = x; }
  else if (h01 < 4 / 6) { g = x; b = c; }
  else if (h01 < 5 / 6) { r = x; b = c; }
  else { r = c; b = x; }
  _rgbTmp.r = r + m; _rgbTmp.g = g + m; _rgbTmp.b = b + m;
}
function repaintTree() {
  var i0 = Math.floor(themePos) % 5, i1 = (i0 + 1) % 5;
  var f = themePos - Math.floor(themePos);
  f = f * f * (3 - 2 * f);
  var A = THEMES[i0], B = THEMES[i1];
  var main = colorState.main ? new THREE.Color(colorState.main) : null;
  var mr = 0, mg = 0, mb = 0;
  if (main) {
    var hv = hex2hsv(colorState.main);
    hsvToRgbTmp(hv[0] / (Math.PI * 2), Math.min(1, hv[1] * 1.35), Math.min(1.12, hv[2] * 1.1));
    mr = _rgbTmp.r; mg = _rgbTmp.g; mb = _rgbTmp.b;
  }
  var acc = accentColor();
  for (var s = 0; s < treeSystems.length; s++) {
    var sys = treeSystems[s];
    if (!sys.mesh.instanceColor) continue;
    var arr = sys.mesh.instanceColor.array;
    var bc = sys.baseCol;
    for (var i = 0; i < sys.count; i++) {
      var id = Math.round(bc[i * 3] * 7);
      if (id < 0) id = 0; if (id > 7) id = 7;
      var br = bc[i * 3 + 1];
      var pa = A.pal[id], pb = B.pal[id];
      var h = pa[0] + shortArc(pb[0] - pa[0]) * f;
      var _s = Math.min(1, (pa[1] + (pb[1] - pa[1]) * f) * 2.05);
      var _v = Math.min(1.08, (pa[2] + (pb[2] - pa[2]) * f) * 1.05);
      hsvToRgbTmp(h / (Math.PI * 2), _s, _v);
      var r, g, b;
      if (sys.phantom) {
        if (main) {
          var kp2 = (0.55 + 0.45 * br) * 0.8;
          r = (_rgbTmp.r * 0.03 + mr * 0.97) * kp2;
          g = (_rgbTmp.g * 0.03 + mg * 0.97) * kp2;
          b = (_rgbTmp.b * 0.03 + mb * 0.97) * kp2;
        } else {
          var kp = 0.5 + 0.5 * br;
          r = (_rgbTmp.r * 0.5 + acc.r * 0.5) * kp;
          g = (_rgbTmp.g * 0.5 + acc.g * 0.5) * kp;
          b = (_rgbTmp.b * 0.5 + acc.b * 0.5) * kp;
        }
      } else if (main) {
        var km = 0.7 + 0.3 * br;
        r = (_rgbTmp.r * 0.03 + mr * 0.97) * km;
        g = (_rgbTmp.g * 0.03 + mg * 0.97) * km;
        b = (_rgbTmp.b * 0.03 + mb * 0.97) * km;
      } else {
        r = _rgbTmp.r * br;
        g = _rgbTmp.g * br;
        b = _rgbTmp.b * br;
      }
      arr[i * 3] = 1 + r;
      arr[i * 3 + 1] = g;
      arr[i * 3 + 2] = b;
    }
    sys.mesh.instanceColor.needsUpdate = true;
  }
}
function applyMainColor() {
  repaintTree();
}
var _tmpAcc = new THREE.Color();
function applyAccentVisuals(acc) {
  if (needleMat) needleMat.color.copy(acc).lerp(new THREE.Color('#dce6ea'), 0.62);
  if (ribbons.length) {
    for (var r = 0; r < ribbons.length; r++) {
      var rb = ribbons[r];
      var col = rb.geometry.attributes.color.array;
      for (var p = 0; p < rb.count; p++) {
        var b = (0.55 + 0.45 * rb.br[p]) * ribbonRamp;
        col[p * 3] = acc.r * b; col[p * 3 + 1] = acc.g * b; col[p * 3 + 2] = acc.b * b;
      }
      rb.geometry.attributes.color.needsUpdate = true;
    }
  }
  if (auroraMat) { auroraMat.uniforms.uCol.value.copy(acc); }
  if (starGroup.starMat) {
    starGroup.starMat.emissive.copy(acc).lerp(new THREE.Color('#FFFFFF'), 0.5);
    starGroup.starHalo.material.color.copy(acc);
    starGroup.god.material.color.copy(acc);
    starGroup.tetMat.color.copy(acc).lerp(new THREE.Color('#FFFFFF'), 0.4);
  }
}
function paintBg() {
  var g = bgCanvas.getContext('2d');
  var grd = g.createRadialGradient(256, 170, 30, 256, 256, 430);
  grd.addColorStop(0, curTheme.bgTop);
  grd.addColorStop(0.45, curTheme.bgBot);
  grd.addColorStop(1, '#000000');
  g.fillStyle = grd; g.fillRect(0, 0, 512, 512);
  bgTex.needsUpdate = true;
}
function updateThemeBlend() {
  var i = Math.floor(themePos) % 5, j = (i + 1) % 5;
  var frac = themePos - Math.floor(themePos);
  var f = frac * frac * (3 - 2 * frac);
  var A = THEMES[i], B = THEMES[j];
  curTheme.bgTop = mixHex(A.bgTop, B.bgTop, f);
  curTheme.bgBot = mixHex(A.bgBot, B.bgBot, f);
  curTheme.accent = mixHex(A.accent, B.accent, f);
  curTheme.bloom = A.bloom + (B.bloom - A.bloom) * f;
  for (var m = 0; m < themedMats.length; m++) {
    var U = themedMats[m].userData.uniforms;
    if (!U) continue;
    for (var k = 0; k < PAL_N; k++) {
      var ha = A.pal[k], hb = B.pal[k];
      U.uPalA.value[k].set(ha[0], ha[1], ha[2]);
      U.uPalB.value[k].set(hb[0], hb[1], hb[2]);
    }
    U.uBlend.value = f;
  }
  bloomPass.strength = curTheme.bloom * tweak.bloom;
  applyAccentVisuals(accentColor());
  repaintTree();
  paintBg();
  var label = $('themeBtn');
  if (label) label.textContent = '主题 · ' + curThemeName();
}
function curThemeName() {
  var idx = Math.floor(themePos) % 5;
  var f = themePos - Math.floor(themePos);
  return f < 0.5 ? THEMES[idx].name : THEMES[(idx + 1) % 5].name;
}

/* ============ 主题着色材质（paletteID/bright/phase 编码进 instanceColor） ============ */
function themedMat(intensity, opts) {
  opts = opts || {};
  var mat = new THREE.MeshStandardMaterial({
    color: 0x000000, emissive: new THREE.Color(0xffffff), emissiveIntensity: intensity,
    roughness: 0.42, flatShading: !!opts.flat
  });
  var U = {
    uTime: { value: 0 }, uBlend: { value: 0 }, uWaveMode: { value: 0 }, uBeat: { value: 0 },
    uMainCol: { value: new THREE.Vector3(1, 1, 1) }, uMainMix: { value: 0 },
    uAccCol: { value: new THREE.Vector3(1, 1, 1) }, uAccMix: { value: 0 },
    uPalA: { value: [] }, uPalB: { value: [] }
  };
  for (var i = 0; i < PAL_N; i++) { U.uPalA.value.push(new THREE.Vector3(0, 0, 1)); U.uPalB.value.push(new THREE.Vector3(0, 0, 1)); }
  mat.userData.uniforms = U;
  mat.userData.baseIntensity = intensity;
  mat.onBeforeCompile = function (shader) {
    shader.uniforms.uTime = U.uTime;
    shader.uniforms.uBlend = U.uBlend;
    shader.uniforms.uWaveMode = U.uWaveMode;
    shader.uniforms.uBeat = U.uBeat;
    shader.uniforms.uMainCol = U.uMainCol;
    shader.uniforms.uMainMix = U.uMainMix;
    shader.uniforms.uAccCol = U.uAccCol;
    shader.uniforms.uAccMix = U.uAccMix;
    shader.uniforms.uPalA = U.uPalA;
    shader.uniforms.uPalB = U.uPalB;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vInstColor;\nvarying vec3 vWorldPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvec4 _wpos = modelMatrix * vec4(transformed, 1.0);\nvWorldPos = _wpos.xyz;')
      .replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\nvInstColor = vColor;\n#else\nvInstColor = vec3(1.0, 0.5, 0.0);\n#endif');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vInstColor;\nvarying vec3 vWorldPos;\nuniform float uTime;\nuniform float uBlend;\nuniform float uWaveMode;\nuniform float uBeat;\nuniform vec3 uMainCol;\nuniform float uMainMix;\nuniform vec3 uAccCol;\nuniform float uAccMix;\nuniform vec3 uPalA[8];\nuniform vec3 uPalB[8];\n' +
        'vec3 _hsv2rgb(vec3 c){ vec3 p = abs(fract(c.xxx + vec3(0.0, 0.6666667, 0.3333333)) * 6.0 - 3.0); return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y); }\n')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
        'float _idf = clamp(vInstColor.r * 7.0 + 0.5, 0.0, 7.0);\n' +
        'vec3 _ha = uPalA[int(_idf)];\nvec3 _hb = uPalB[int(_idf)];\n' +
        'float _dh = mod(_hb.x - _ha.x + 3.14159265, 6.28318531) - 3.14159265;\n' +
        'vec3 _hsv = vec3(mod(_ha.x + _dh * uBlend, 6.28318531), mix(_ha.y, _hb.y, uBlend), mix(_ha.z, _hb.z, uBlend));\n' +
        'vec3 _col;\n' +
        'if (vInstColor.r > 1.0) { _col = vec3(vInstColor.r - 1.0, vInstColor.g, vInstColor.b); }\n' +
        'else { _col = _hsv2rgb(vec3(_hsv.x / 6.28318531, _hsv.y, _hsv.z)) * vInstColor.g; }\n' +
        'float _tw = 0.8 + 0.2 * sin(uTime * (1.4 + vInstColor.b * 0.9) + vInstColor.b * 6.28318531);\n' +
        'float _wave = 1.0;\n' +
        'if(uWaveMode > 0.5 && uWaveMode < 1.5){ _wave = 0.8 + 0.2 * sin(vWorldPos.y * 3.0 - uTime * 2.0); }\n' +
        'else if(uWaveMode < 2.5){ _wave = 0.8 + 0.2 * sin(vWorldPos.y * 3.0 + uTime * 2.0); }\n' +
        'else if(uWaveMode < 3.5){ _wave = 0.8 + 0.2 * sin(vWorldPos.y * 4.0 + atan(vWorldPos.x, vWorldPos.z) * 3.0 - uTime * 2.2); }\n' +
        'else if(uWaveMode < 4.5){ _wave = 0.8 + 0.2 * sin(uTime * 1.7); }\n' +
        'totalEmissiveRadiance *= _col * (0.65 + 0.35 * _tw) * _wave * (1.0 + 0.22 * uBeat);\n');
    mat.userData.shader = shader;
  };
  themedMats.push(mat);
  return mat;
}

/* ============ 粒子树（55,000+，螺旋星系聚合开场） ============ */
var sphereGeo = new THREE.SphereGeometry(1, 12, 10);
var boxGeo = new THREE.BoxGeometry(1, 1, 1);
var tmpV = new THREE.Vector3();
var tmpT = new THREE.Vector3();
var tmpI = new THREE.Vector3();
var tmpDummy = new THREE.Object3D();
var tmpCol = new THREE.Color();
var PAL_IDS = { bottom: [2, 0, 5], mid: [0, 1, 3, 4], top: [3, 4, 5, 6] };
function heightId(h) {
  var r = Math.random();
  var arr = h < 0.4 ? PAL_IDS.bottom : (h < 0.75 ? PAL_IDS.mid : PAL_IDS.top);
  var id = arr[Math.floor(Math.random() * arr.length)];
  if (r < 0.025) id = 7;
  return id;
}
function createSystem(count, intensity, opts) {
  var mat = themedMat(intensity, {});
  var mesh = new THREE.InstancedMesh(sphereGeo, mat, count);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  var treePos = [], scatterPos = [], curPos = [], introStart = [], scales = [], phases = [];
  var introDelay = [], introDist = [], introH = [];
  for (var i = 0; i < count; i++) {
    var p = opts.posFn(i);
    treePos.push(new THREE.Vector3(p.x, p.y, p.z));
    var rr = 0.4 + Math.random() * 2.2, aa = Math.random() * Math.PI * 2;
    scatterPos.push(new THREE.Vector3(Math.cos(aa) * rr, 0.2 + Math.random() * 2.6, Math.sin(aa) * rr));
    curPos.push(treePos[i].clone());
    var arm = i % 3, r0 = 16 + Math.random() * 16, a0 = Math.random() * Math.PI * 2 + arm * 2.094;
    introStart.push(new THREE.Vector3(Math.cos(a0) * r0, (Math.random() - 0.5) * 10, Math.sin(a0) * r0));
    scales.push(p.scale);
    phases.push(Math.random() * 6.283);
    introDelay.push(Math.random() * 0.9);
    introDist.push(2.0 + Math.random() * 5);
    introH.push((p.y - baseY) / TREE_H);
    tmpDummy.position.copy(treePos[i]);
    tmpDummy.scale.setScalar(p.scale);
    tmpDummy.updateMatrix();
    mesh.setMatrixAt(i, tmpDummy.matrix);
    tmpCol.setRGB(heightId(p.h) / 7, 0.45 + Math.random() * 0.55, Math.random());
    mesh.setColorAt(i, tmpCol);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
  var sys = {
    mesh: mesh, treePos: treePos, scatterPos: scatterPos, curPos: curPos, introStart: introStart,
    scales: scales, phases: phases, count: count, introDelay: introDelay,
    introDist: introDist, introH: introH, sway: opts.sway, mat: mat,
    baseCol: new Float32Array(mesh.instanceColor.array), phantom: !!opts.phantom,
    dbgInitSample: Array.prototype.slice.call(mesh.instanceColor.array, 0, 12)
  };
  return sys;
}
var SPIRAL_N = 1000;
function spiralPosFn(i) {
  var h = i / SPIRAL_N;
  var y = h * TREE_H - treeCenterY;
  var r = TREE_R * Math.pow(1 - h, 0.92) + 0.03;
  var a = h * Math.PI * 2 * 3.5 + (Math.random() - 0.5) * 0.22;
  return { x: Math.cos(a) * r, y: y, z: Math.sin(a) * r, scale: 0.014 + Math.random() * 0.011, h: h };
}
function interiorPosFn() {
  var h = Math.random();
  var y = h * TREE_H - treeCenterY;
  var r = (TREE_R * Math.pow(1 - h, 0.95) + 0.03) * (0.12 + 0.85 * Math.sqrt(Math.random()));
  var a = Math.random() * Math.PI * 2;
  return { x: Math.cos(a) * r, y: y, z: Math.sin(a) * r, scale: 0.009 + Math.random() * 0.007, h: h };
}
function outerPosFn() {
  var h = 0.05 + Math.random() * 0.9;
  var y = h * TREE_H - treeCenterY;
  var r = (TREE_R * Math.pow(1 - h, 0.95) + 0.05) * (1.18 + Math.random() * 0.28);
  var a = Math.random() * Math.PI * 2;
  return { x: Math.cos(a) * r, y: y, z: Math.sin(a) * r, scale: 0.015 + Math.random() * 0.014, h: h };
}
function phantomPosFn() {
  var h = Math.random();
  var y = h * TREE_H - treeCenterY;
  var r = (TREE_R * Math.pow(1 - h, 0.95) + 0.02) * (1.03 + Math.random() * 0.1);
  var a = Math.random() * Math.PI * 2;
  return { x: Math.cos(a) * r, y: y, z: Math.sin(a) * r, scale: 0.021 + Math.random() * 0.018, h: h };
}
var treeSystems = [];
var PARTICLE_TOTAL = IS_MOBILE ? 17600 : (IS_SOFT ? 14000 : 55000);
function rebuildParticles(total) {
  PARTICLE_TOTAL = total;
  for (var i = 0; i < treeSystems.length; i++) {
    scene.remove(treeSystems[i].mesh);
    var idx = themedMats.indexOf(treeSystems[i].mat);
    if (idx >= 0) themedMats.splice(idx, 1);
    treeSystems[i].mesh.geometry.dispose();
    treeSystems[i].mat.dispose();
  }
  treeSystems = [];
  var interiorN = Math.round(total * 0.33);
  var phantomN = Math.round(total * 0.20);
  var outerN = Math.round(total * 0.17);
  var spiralN = Math.max(60, total - interiorN - phantomN - outerN);
  SPIRAL_N = spiralN;
  treeSystems.push(createSystem(spiralN, 2.1, { posFn: spiralPosFn, sway: 0.026 }));
  treeSystems.push(createSystem(interiorN, 2.1, { posFn: interiorPosFn, sway: 0.018 }));
  treeSystems.push(createSystem(outerN, 2.3, { posFn: outerPosFn, sway: 0.038 }));
  treeSystems.push(createSystem(phantomN, 1.6, { posFn: phantomPosFn, sway: 0.02, phantom: true }));
  repaintTree();
}
rebuildParticles(PARTICLE_TOTAL);
function introRamp() {
  var base = 0.22 + 0.78 * ss(0.25, 2.9, introT);
  var flash = Math.exp(-Math.pow(introT - 2.9, 2) * 6);
  return base * (1 + flash * 0.7);
}
function updateTreeSystem(sys, t, dt, alpha) {
  var m = sys.mesh;
  var assembling = !introDone;
  for (var i = 0; i < sys.count; i++) {
    if (assembling) {
      var wi = sys.introH[i] * 0.97 + sys.introDelay[i];
      var Ca = ss(wi, wi + 2.4, introT);
      var sp = 1 - Ca;
      tmpI.copy(sys.introStart[i]).lerp(sys.treePos[i], Ca);
      var swirl = sp * sp * 3.2;
      tmpI.x += Math.sin(t * 3 + sys.phases[i]) * swirl;
      tmpI.z += Math.cos(t * 2.6 + sys.phases[i]) * swirl;
      sys.curPos[i].lerp(tmpI, 1 - Math.exp(-dt * 8));
      tmpDummy.position.copy(sys.curPos[i]);
    } else {
      var tp;
      if (state === 'tree') {
        tp = (holdBloom > 0.001)
          ? tmpT.copy(sys.treePos[i]).lerp(sys.scatterPos[i], holdBloom)
          : sys.treePos[i];
      } else {
        tp = sys.scatterPos[i];
      }
      sys.curPos[i].lerp(tp, alpha);
      tmpV.copy(sys.curPos[i]);
      if (state === 'tree') {
        var sw = sys.sway;
        tmpV.x += Math.sin(t * 0.7 + sys.phases[i]) * sw;
        tmpV.y += Math.sin(t * 0.85 + sys.phases[i] * 1.7) * sw * 0.8;
        tmpV.z += Math.cos(t * 0.6 + sys.phases[i] * 0.9) * sw;
      } else {
        tmpV.y += Math.sin(t * 1.2 + sys.phases[i]) * 0.05;
      }
      tmpDummy.position.copy(tmpV);
    }
    tmpDummy.scale.setScalar(sys.scales[i] * (1 + holdBloom * 0.7));
    tmpDummy.updateMatrix();
    m.setMatrixAt(i, tmpDummy.matrix);
  }
  m.instanceMatrix.needsUpdate = true;
}

/* ============ 纤细半透明晶体松针骨架 ============ */
var needleMat = null, needleLines = null;
(function () {
  var pos = [];
  var RIBS = 18, SEGS = 14;
  for (var r = 0; r < RIBS; r++) {
    var a0 = r / RIBS * Math.PI * 2;
    for (var s = 0; s < SEGS; s++) {
      var h1 = s / SEGS, h2 = (s + 1) / SEGS;
      var y1 = h1 * TREE_H - treeCenterY, y2 = h2 * TREE_H - treeCenterY;
      var rad1 = TREE_R * Math.pow(1 - h1, 0.92), rad2 = TREE_R * Math.pow(1 - h2, 0.92);
      pos.push(Math.cos(a0) * rad1, y1, Math.sin(a0) * rad1, Math.cos(a0) * rad2, y2, Math.sin(a0) * rad2);
    }
  }
  var NH = 26;
  for (var n = 0; n < NH; n++) {
    var h = 0.05 + n / NH * 0.92;
    var y = h * TREE_H - treeCenterY;
    var rad = TREE_R * Math.pow(1 - h, 0.92);
    var ring = Math.max(4, Math.round(10 * (1 - h) + 3));
    for (var q = 0; q < ring; q++) {
      var a = Math.random() * Math.PI * 2;
      var len = 0.1 + Math.random() * 0.16 * (1 - h + 0.2);
      pos.push(Math.cos(a) * rad, y, Math.sin(a) * rad, Math.cos(a) * (rad + len), y + (Math.random() - 0.5) * 0.05, Math.sin(a) * (rad + len));
    }
  }
  var g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  needleMat = new THREE.LineBasicMaterial({ color: 0x9db8c8, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false });
  needleLines = new THREE.LineSegments(g, needleMat);
  needleLines.frustumCulled = false;
  scene.add(needleLines);
})();

/* ============ 14角星芒梅尔卡巴树顶星核 + 体积丁达尔光晕 ============ */
var starGroup = new THREE.Group();
starGroup.position.set(0, TREE_H - treeCenterY + 0.17, 0);
(function () {
  var s = new THREE.Shape();
  var POINTS = 28;
  for (var i = 0; i < POINTS; i++) {
    var r = (i % 2 === 0) ? 0.15 : 0.058;
    var a = -Math.PI / 2 + i * Math.PI / 14;
    var x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  s.closePath();
  var starMesh = new THREE.Mesh(
    new THREE.ShapeGeometry(s),
    new THREE.MeshStandardMaterial({ color: 0x000000, emissive: new THREE.Color('#FFE9C2'), emissiveIntensity: 2.2, side: THREE.DoubleSide })
  );
  var starHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xFFE9C2, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }));
  starHalo.scale.set(0.6, 0.6, 1);
  var tetVerts = [[0, 0.075, 0], [0.065, -0.05, 0], [-0.065, -0.05, 0], [0, -0.02, 0.075]];
  var tetPos = [];
  for (var a2 = 0; a2 < 4; a2++) for (var b = a2 + 1; b < 4; b++) { tetPos.push(tetVerts[a2][0], tetVerts[a2][1], tetVerts[a2][2], tetVerts[b][0], tetVerts[b][1], tetVerts[b][2]); }
  var tetMat = new THREE.LineBasicMaterial({ color: 0xFFF3D6, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
  var tet = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(tetPos, 3)), tetMat);
  var godCanvas = document.createElement('canvas'); godCanvas.width = 128; godCanvas.height = 512;
  (function () {
    var g = godCanvas.getContext('2d');
    var grd = g.createLinearGradient(0, 0, 0, 512);
    grd.addColorStop(0, 'rgba(255,240,210,0)');
    grd.addColorStop(0.5, 'rgba(255,240,210,0.35)');
    grd.addColorStop(1, 'rgba(255,240,210,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 512);
  })();
  var god = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(godCanvas), color: 0xFFF3D6, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  god.scale.set(1.5, 4.6, 1);
  god.position.y = -2.1;
  starGroup.add(starHalo); starGroup.add(starMesh); starGroup.add(tet); starGroup.add(god);
  starGroup.starMesh = starMesh;
  starGroup.starHalo = starHalo;
  starGroup.starMat = starMesh.material;
  starGroup.god = god;
  starGroup.tetMat = tetMat;
})();
scene.add(starGroup);

/* ============ 240 切面宝石挂饰 ============ */
var gemGroup = new THREE.Group();
var gemMesh = null, gemMat = null;
(function () {
  var count = 240;
  var geo = new THREE.IcosahedronGeometry(1, 0);
  gemMat = themedMat(0.6, { flat: true });
  gemMesh = new THREE.InstancedMesh(geo, gemMat, count);
  gemMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  gemMesh.frustumCulled = false;
  for (var i = 0; i < count; i++) {
    var h = 0.08 + Math.random() * 0.82;
    var y = h * TREE_H - treeCenterY;
    var r = (TREE_R + 0.04) * (1 - h) + 0.05;
    var a = Math.random() * Math.PI * 2;
    tmpDummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    tmpDummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    tmpDummy.scale.setScalar(0.035 + Math.random() * 0.03);
    tmpDummy.updateMatrix();
    gemMesh.setMatrixAt(i, tmpDummy.matrix);
    tmpCol.setRGB(heightId(h) / 7, 0.6 + Math.random() * 0.4, Math.random());
    gemMesh.setColorAt(i, tmpCol);
  }
  gemMesh.instanceMatrix.needsUpdate = true;
  gemGroup.add(gemMesh);
})();
scene.add(gemGroup);

/* ============ 7层天体浑仪星环与卫星 ============ */
var ringGroup = new THREE.Group();
var ringItems = [];
(function () {
  var conf = [
    { r: 1.75, tiltX: 0.5, tiltZ: 0.15, sp: 0.55 },
    { r: 1.95, tiltX: 1.0, tiltZ: -0.3, sp: -0.4 },
    { r: 2.15, tiltX: 0.2, tiltZ: 0.8, sp: 0.7 },
    { r: 2.4, tiltX: 1.25, tiltZ: 0.5, sp: -0.3 },
    { r: 2.6, tiltX: 0.7, tiltZ: -0.9, sp: 0.5 },
    { r: 2.85, tiltX: 1.45, tiltZ: 0.2, sp: 0.28 },
    { r: 3.1, tiltX: 0.35, tiltZ: 1.1, sp: -0.55 }
  ];
  for (var i = 0; i < conf.length; i++) {
    var c = conf[i];
    var g = new THREE.Group();
    g.position.y = 0.5;
    g.rotation.set(c.tiltX, 0, c.tiltZ);
    var torus = new THREE.Mesh(
      new THREE.TorusGeometry(c.r, 0.007, 6, 90),
      new THREE.MeshBasicMaterial({ color: 0x9db8c8, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    torus.frustumCulled = false;
    var sat = new THREE.Mesh(
      new THREE.SphereGeometry(0.02, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    g.add(torus); g.add(sat);
    ringGroup.add(g);
    ringItems.push({ g: g, r: c.r, sp: c.sp, ang: Math.random() * 6.28 });
  }
})();
scene.add(ringGroup);

/* ============ 4条螺旋流光丝带 ============ */
var ribbons = [];
var ribbonRamp = 0;
(function () {
  var conf = [
    { rMul: 1.12, turns: 2.2, phase: 0, n: 130 },
    { rMul: 1.2, turns: 2.2, phase: 1.57, n: 130 },
    { rMul: 1.28, turns: 2.6, phase: 3.14, n: 130 },
    { rMul: 1.34, turns: 2.6, phase: 4.71, n: 130 }
  ];
  for (var i = 0; i < conf.length; i++) {
    var c = conf[i];
    var pos = [], col = [], br = [];
    for (var k = 0; k < c.n; k++) {
      var h = k / c.n;
      var rad = c.rMul * (TREE_R * Math.pow(1 - h, 0.92) + 0.05);
      var a = h * Math.PI * 2 * c.turns + c.phase;
      pos.push(Math.cos(a) * rad, h * TREE_H - treeCenterY, Math.sin(a) * rad);
      br.push(Math.pow(Math.sin(h * Math.PI), 0.7) * (0.4 + 0.6 * Math.sin(k * 0.4)));
      col.push(1, 1, 1);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    var m = new THREE.PointsMaterial({ size: 0.05, map: glowTex, vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending });
    var pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    pts.count = c.n;
    pts.br = br;
    scene.add(pts);
    ribbons.push(pts);
  }
})();

/* ============ 体积极光穹顶 ============ */
var auroraMat = null;
(function () {
  var geo = new THREE.SphereGeometry(11, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.55);
  auroraMat = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color('#7EE08A') }, uTime: { value: 0 }, uOpacity: { value: 0.8 } },
    vertexShader: 'varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader:
      'varying vec3 vPos; uniform vec3 uCol; uniform float uTime; uniform float uOpacity;\n' +
      'void main(){\n' +
      ' vec3 n = normalize(vPos); float hgt = n.y;\n' +
      ' float band = sin(vPos.x*0.55 + uTime*0.05) * sin(vPos.y*0.4 - uTime*0.035) * sin(vPos.z*0.5 + uTime*0.02);\n' +
      ' float bn = band*0.5+0.5;\n' +
      ' float c1 = pow(max(0.0, 1.0 - abs(hgt-0.10)*13.0), 2.0);\n' +
      ' float c2 = pow(max(0.0, 1.0 - abs(hgt-0.30)*9.0), 3.0);\n' +
      ' float c3 = pow(max(0.0, 1.0 - abs(hgt-0.48)*7.0), 4.0);\n' +
      ' float a = (c1*0.5 + c2*0.8 + c3*0.4) * (0.25 + 0.75*bn) * 0.14 * uOpacity;\n' +
      ' gl_FragColor = vec4(uCol * (0.4 + 0.6*bn), a);\n' +
      '}',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  });
  var dome = new THREE.Mesh(geo, auroraMat);
  dome.frustumCulled = false;
  scene.add(dome);
})();

/* ============ 星空流星 ============ */
var meteorPool = [];
(function () {
  for (var i = 0; i < 3; i++) {
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(40 * 3), 3));
    var pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.03, map: glowTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    pts.frustumCulled = false;
    pts.userData = { life: -99, vx: 0, vy: 0, hx: 0, hy: 0, hz: 0 };
    scene.add(pts);
    meteorPool.push(pts);
  }
})();
function spawnMeteor() {
  for (var i = 0; i < meteorPool.length; i++) {
    var m = meteorPool[i];
    if (m.userData.life < 0) {
      var sp = 4.5 + Math.random() * 3;
      m.userData.life = 0;
      m.userData.vx = -sp * (0.6 + Math.random() * 0.5);
      m.userData.vy = -sp * (0.4 + Math.random() * 0.4);
      m.userData.hx = (Math.random() - 0.5) * 14;
      m.userData.hy = 4 + Math.random() * 5;
      m.userData.hz = (Math.random() - 0.5) * 8;
      m.position.set(m.userData.hx, m.userData.hy, m.userData.hz);
      return;
    }
  }
}
function updateMeteors(dt) {
  for (var i = 0; i < meteorPool.length; i++) {
    var m = meteorPool[i], ud = m.userData;
    if (ud.life < 0) continue;
    ud.life += dt;
    if (ud.life > 1.6) { m.material.opacity = 0; ud.life = -99; continue; }
    ud.hx += ud.vx * dt; ud.hy += ud.vy * dt;
    var arr = m.geometry.attributes.position.array;
    for (var k = 39; k > 0; k--) {
      arr[k * 3] = arr[(k - 1) * 3]; arr[k * 3 + 1] = arr[(k - 1) * 3 + 1]; arr[k * 3 + 2] = arr[(k - 1) * 3 + 2];
    }
    arr[0] = ud.hx; arr[1] = ud.hy; arr[2] = ud.hz;
    m.geometry.attributes.position.needsUpdate = true;
    m.material.opacity = Math.sin(Math.min(1, ud.life / 1.6) * Math.PI) * 0.7;
  }
}

/* ============ 双精灵彗星 ============ */
var cometGroup1 = new THREE.Group(), cometGroup2 = new THREE.Group();
function makeComet(color) {
  var g = new THREE.Group();
  var head = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  head.scale.set(0.22, 0.22, 1);
  var tailC = document.createElement('canvas'); tailC.width = 256; tailC.height = 64;
  (function () {
    var c = tailC.getContext('2d');
    var grd = c.createLinearGradient(0, 0, 256, 0);
    grd.addColorStop(0, 'rgba(255,255,255,0)');
    grd.addColorStop(0.25, 'rgba(255,255,255,0.9)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = grd; c.fillRect(0, 0, 256, 64);
  })();
  var tail = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(tailC), color: color, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
  tail.scale.set(1.6, 0.2, 1);
  tail.position.x = -0.8;
  g.add(head); g.add(tail);
  return g;
}
cometGroup1.add(makeComet('#BFE8FF'));
cometGroup2.add(makeComet('#FFE9C2'));
scene.add(cometGroup1); scene.add(cometGroup2);

/* ============ 多阶段高空烟花 ============ */
var fwPts = null;
var fwParts = [];
(function () {
  var geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(300 * 3), 3));
  fwPts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.09, map: glowTex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  fwPts.frustumCulled = false;
  for (var i = 0; i < 300; i++) { fwPts.geometry.attributes.position.array[i * 3 + 1] = -99; fwParts.push({ life: -1 }); }
  scene.add(fwPts);
})();
function spawnFirework() {
  var x = (Math.random() - 0.5) * 7, y = 4.5 + Math.random() * 2.5, z = (Math.random() - 0.5) * 4;
  var col = accentColor();
  var base = 0;
  while (base < 300 && fwParts[base].life >= 0) base++;
  if (base + 130 > 300) return;
  for (var i = 0; i < 80; i++) {
    var idx = base + i;
    if (idx >= 300) break;
    var a = Math.random() * Math.PI * 2, el = Math.random() * Math.PI - Math.PI / 2;
    var sp = 1.4 + Math.random() * 1.6;
    var p = fwParts[idx];
    p.life = 0; p.px = x; p.py = y; p.pz = z;
    p.vx = Math.cos(a) * Math.cos(el) * sp;
    p.vy = Math.sin(el) * sp + 0.6;
    p.vz = Math.sin(a) * Math.cos(el) * sp;
    p.stage = 1; p.cr = col.r; p.cg = col.g; p.cb = col.b;
  }
  for (var j = 0; j < 50; j++) {
    var idx2 = base + 80 + j;
    if (idx2 >= 300) break;
    var a2 = Math.random() * Math.PI * 2;
    var p2 = fwParts[idx2];
    p2.life = -0.45; p2.px = x; p2.py = y; p2.pz = z;
    p2.vx = Math.cos(a2) * 0.8; p2.vy = 0.3; p2.vz = Math.sin(a2) * 0.8;
    p2.stage = 2; p2.cr = 1; p2.cg = 1; p2.cb = 0.92;
  }
}
function updateFireworks(dt) {
  var arr = fwPts.geometry.attributes.position.array;
  var anyAlive = false;
  for (var i = 0; i < fwParts.length; i++) {
    var p = fwParts[i];
    if (p.life < 0) {
      if (p.life < -0.4) arr[i * 3 + 1] = -99;
      else p.life += dt;
      continue;
    }
    p.life += dt;
    if (p.life > 2.2) { p.life = -1; arr[i * 3 + 1] = -99; continue; }
    anyAlive = true;
    p.vx *= (1 - dt * 0.4); p.vy -= dt * 1.5; p.vz *= (1 - dt * 0.4);
    p.px += p.vx * dt; p.py += p.vy * dt; p.pz += p.vz * dt;
    arr[i * 3] = p.px; arr[i * 3 + 1] = p.py; arr[i * 3 + 2] = p.pz;
  }
  fwPts.geometry.attributes.position.needsUpdate = true;
  fwPts.material.opacity = anyAlive ? 0.85 : 0;
}

/* ============ 黑曜石冰面星轨罗盘（fwidth 抗锯齿）+ 平面镜面倒影 ============ */
var groundGroup = new THREE.Group();
groundGroup.position.y = baseY - 0.02;
var groundMat = null;
(function () {
  var compass = document.createElement('canvas'); compass.width = compass.height = 1024;
  (function () {
    var g = compass.getContext('2d');
    var grd = g.createRadialGradient(512, 512, 0, 512, 512, 512);
    grd.addColorStop(0, 'rgba(12,12,16,0.96)');
    grd.addColorStop(0.6, 'rgba(8,8,12,0.9)');
    grd.addColorStop(1, 'rgba(4,4,6,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 1024, 1024);
    g.strokeStyle = 'rgba(200,215,225,0.13)';
    g.lineWidth = 2;
    for (var r = 0; r < 3; r++) {
      g.beginPath();
      g.setLineDash([60, 26]);
      g.lineDashOffset = -r * 34;
      g.arc(512, 512, 240 + r * 150, 0, Math.PI * 2);
      g.stroke();
    }
    g.setLineDash([]);
    g.strokeStyle = 'rgba(200,215,225,0.2)';
    g.lineWidth = 1.5;
    g.beginPath(); g.arc(512, 512, 150, 0, Math.PI * 2); g.stroke();
    for (var t = 0; t < 60; t++) {
      var a = t / 60 * Math.PI * 2;
      var r1 = t % 10 === 0 ? 480 : 500;
      g.beginPath();
      g.moveTo(512 + Math.cos(a) * r1, 512 + Math.sin(a) * r1);
      g.lineTo(512 + Math.cos(a) * 516, 512 + Math.sin(a) * 516);
      g.stroke();
    }
  })();
  var compassTex = new THREE.CanvasTexture(compass);
  groundMat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: compassTex }, uOpacity: { value: 0.92 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader:
      'uniform sampler2D uMap; uniform float uOpacity; varying vec2 vUv;\n' +
      'void main(){ vec2 d = vUv - 0.5; float dist = length(d) * 2.0;\n' +
      'float aa = fwidth(dist) * 2.0;\n' +
      'float mask = 1.0 - smoothstep(0.90 - aa, 0.90 + aa, dist);\n' +
      'vec4 c = texture2D(uMap, vUv);\n' +
      'gl_FragColor = vec4(c.rgb, c.a * mask * uOpacity); }',
    transparent: true, depthWrite: false
  });
  var disc = new THREE.Mesh(new THREE.CircleGeometry(7.5, 64), groundMat);
  disc.rotation.x = -Math.PI / 2;
  disc.renderOrder = 1;
  groundGroup.add(disc);
})();
scene.add(groundGroup);
var reflector = null;
if (!IS_MOBILE && !IS_SOFT && typeof THREE.Reflector === 'function') {
  try {
    reflector = new THREE.Reflector(new THREE.CircleGeometry(3.6, 64), {
      clipBias: 0.003, textureWidth: 512, textureHeight: 512, color: 0x1a1c22
    });
    reflector.rotation.x = -Math.PI / 2;
    reflector.position.y = baseY + 0.01;
    scene.add(reflector);
  } catch (e) { reflector = null; }
}

/* ============ 装饰礼盒群 + 16个可点击礼盒 ============ */
var giftGroup = new THREE.Group();
scene.add(giftGroup);
var giftBoxMesh = null, giftRibbonMesh = null;
var giftData = [];
var GIFT_COUNT = 220;
function rebuildGifts(n) {
  GIFT_COUNT = n;
  if (giftBoxMesh) { giftGroup.remove(giftBoxMesh); giftBoxMesh.material.dispose(); }
  if (giftRibbonMesh) { giftGroup.remove(giftRibbonMesh); giftRibbonMesh.material.dispose(); }
  giftBoxMesh = new THREE.InstancedMesh(boxGeo, new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveIntensity: 0.42, roughness: 0.5 }), n);
  giftRibbonMesh = new THREE.InstancedMesh(boxGeo, new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.5 }), n);
  giftBoxMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
  giftRibbonMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
  giftBoxMesh.frustumCulled = false;
  giftRibbonMesh.frustumCulled = false;
  giftData = [];
  var cA = new THREE.Color(colorState.giftA), cB = new THREE.Color(colorState.giftB);
  for (var i = 0; i < n; i++) {
    var ang = Math.random() * Math.PI * 2;
    var rad = 1.55 + Math.random() * 1.2;
    var size = 0.14 + Math.random() * 0.11;
    var d = { x: Math.cos(ang) * rad, y: baseY - 0.02 + size * 0.5, z: Math.sin(ang) * rad, ry: Math.random() * Math.PI * 2, size: size };
    giftData.push(d);
    tmpDummy.position.set(d.x, d.y, d.z);
    tmpDummy.rotation.set(0, d.ry, 0);
    tmpDummy.scale.setScalar(size);
    tmpDummy.updateMatrix();
    giftBoxMesh.setMatrixAt(i, tmpDummy.matrix);
    tmpCol.copy(Math.random() < 0.5 ? cA : cB).multiplyScalar(0.8 + Math.random() * 0.4);
    giftBoxMesh.setColorAt(i, tmpCol);
    tmpDummy.scale.set(size * 1.02, size * 0.16, size * 0.44);
    tmpDummy.updateMatrix();
    giftRibbonMesh.setMatrixAt(i, tmpDummy.matrix);
    tmpCol.set('#F7E8C8');
    giftRibbonMesh.setColorAt(i, tmpCol);
  }
  giftBoxMesh.instanceMatrix.needsUpdate = true;
  giftRibbonMesh.instanceMatrix.needsUpdate = true;
  giftGroup.add(giftBoxMesh);
  giftGroup.add(giftRibbonMesh);
}
function applyGiftColors() {
  if (!giftBoxMesh) return;
  var cA = new THREE.Color(colorState.giftA), cB = new THREE.Color(colorState.giftB);
  for (var i = 0; i < GIFT_COUNT; i++) {
    tmpCol.copy(Math.random() < 0.5 ? cA : cB).multiplyScalar(0.8 + Math.random() * 0.4);
    giftBoxMesh.setColorAt(i, tmpCol);
  }
  if (giftBoxMesh.instanceColor) giftBoxMesh.instanceColor.needsUpdate = true;
}
function updateGiftsIntro() {
  var ramp = ss(3.0, 4.1, introT);
  for (var i = 0; i < GIFT_COUNT; i++) {
    var d = giftData[i];
    tmpDummy.position.set(d.x, d.y, d.z);
    tmpDummy.rotation.set(0, d.ry, 0);
    tmpDummy.scale.setScalar(d.size * ramp);
    tmpDummy.updateMatrix();
    giftBoxMesh.setMatrixAt(i, tmpDummy.matrix);
    tmpDummy.scale.set(d.size * 1.02 * ramp, d.size * 0.16 * ramp, d.size * 0.44 * ramp);
    tmpDummy.updateMatrix();
    giftRibbonMesh.setMatrixAt(i, tmpDummy.matrix);
  }
  giftBoxMesh.instanceMatrix.needsUpdate = true;
  giftRibbonMesh.instanceMatrix.needsUpdate = true;
}
var clickGifts = [];
var cardGift = null;
(function () {
  var boxMat = new THREE.MeshStandardMaterial({ color: 0x2b2320, emissive: 0x000000, roughness: 0.55, metalness: 0.1 });
  var ribMat = new THREE.MeshStandardMaterial({ color: 0xE8DCC0, emissive: 0x000000, roughness: 0.5 });
  var geo = boxGeo;
  var giftsPos = [];
  for (var i = 0; i < 8; i++) {
    var a = Math.random() * Math.PI * 2;
    var rad = 1.5 + Math.random() * 1.1;
    giftsPos.push({ x: Math.cos(a) * rad, y: baseY - 0.02, z: Math.sin(a) * rad, size: 0.2 + Math.random() * 0.08, isCard: false, name: '礼盒 · ' + (i + 1) });
  }
  for (var j = 0; j < 8; j++) {
    var h = 0.3 + j * 0.07 + Math.random() * 0.03;
    var y = h * TREE_H - treeCenterY;
    var r = (TREE_R + 0.02) * (1 - h) + 0.02;
    var a2 = Math.random() * Math.PI * 2;
    giftsPos.push({ x: Math.cos(a2) * r, y: y, z: Math.sin(a2) * r, size: 0.09 + Math.random() * 0.03, isCard: false, name: '树梢礼盒 · ' + (j + 1) });
  }
  giftsPos[7].isCard = true;
  giftsPos[7].name = '圣诞贺卡';
  for (var k = 0; k < giftsPos.length; k++) {
    var p = giftsPos[k];
    var g = new THREE.Group();
    var box = new THREE.Mesh(geo, boxMat);
    box.scale.set(p.size, p.size * 0.72, p.size);
    var rib = new THREE.Mesh(geo, ribMat);
    rib.scale.set(p.size * 1.02, p.size * 0.1, p.size * 0.42);
    rib.position.y = p.size * 0.36;
    g.add(box); g.add(rib);
    g.position.set(p.x, p.y, p.z);
    g.rotation.y = Math.random() * Math.PI * 2;
    scene.add(g);
    var cg = { g: g, box: box, pos: new THREE.Vector3(p.x, p.y, p.z), isCard: p.isCard, name: p.name };
    clickGifts.push(cg);
    if (p.isCard) cardGift = cg;
  }
})();

/* ============ 彩球 ============ */
var ballGroup = new THREE.Group();
scene.add(ballGroup);
var ballMesh = null;
var ballData = [];
var BALL_COUNT = 220;
function rebuildBalls(n) {
  BALL_COUNT = n;
  if (ballMesh) { ballGroup.remove(ballMesh); ballMesh.material.dispose(); }
  ballMesh = new THREE.InstancedMesh(sphereGeo, new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveIntensity: 0.45, roughness: 0.35 }), n);
  ballMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
  ballMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  ballMesh.frustumCulled = false;
  ballData = [];
  var c = new THREE.Color(colorState.ball);
  for (var i = 0; i < n; i++) {
    var h = 0.08 + Math.random() * 0.85;
    var y = h * TREE_H - treeCenterY;
    var r = (TREE_R + 0.02) * (1 - h) + 0.05;
    var a = Math.random() * Math.PI * 2;
    var orn = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    var da = Math.random() * Math.PI * 2, dr = 0.3 + Math.random() * 0.7;
    var drift = orn.clone().add(new THREE.Vector3(Math.cos(da) * dr, (Math.random() - 0.5) * 0.5, Math.sin(da) * dr));
    ballData.push({ orn: orn, drift: drift, cur: orn.clone(), scale: 0.045 + Math.random() * 0.035, phase: Math.random() * 6.283, dim: 0.75 + Math.random() * 0.25 });
    tmpDummy.position.copy(orn);
    tmpDummy.scale.setScalar(ballData[i].scale);
    tmpDummy.updateMatrix();
    ballMesh.setMatrixAt(i, tmpDummy.matrix);
    tmpCol.copy(c).multiplyScalar(ballData[i].dim);
    ballMesh.setColorAt(i, tmpCol);
  }
  ballMesh.instanceMatrix.needsUpdate = true;
  ballGroup.add(ballMesh);
}
function applyBallColors() {
  if (!ballMesh) return;
  var c = new THREE.Color(colorState.ball);
  for (var i = 0; i < BALL_COUNT; i++) {
    tmpCol.copy(c).multiplyScalar(ballData[i].dim);
    ballMesh.setColorAt(i, tmpCol);
  }
  if (ballMesh.instanceColor) ballMesh.instanceColor.needsUpdate = true;
}
function updateBalls(t, dt) {
  if (!ballMesh) return;
  var alpha = 1 - Math.exp(-dt * 3);
  var ramp = ss(2.9, 4.0, introT);
  for (var i = 0; i < BALL_COUNT; i++) {
    var b = ballData[i];
    tmpV.copy(b.cur);
    if (state === 'scatter') tmpV.lerp(b.drift, alpha);
    else tmpV.lerp(b.orn, alpha);
    tmpV.y += Math.sin(t * 1.3 + b.phase) * 0.03;
    b.cur.copy(tmpV);
    tmpDummy.position.copy(tmpV);
    tmpDummy.scale.setScalar(b.scale * ramp);
    tmpDummy.updateMatrix();
    ballMesh.setMatrixAt(i, tmpDummy.matrix);
  }
  ballMesh.instanceMatrix.needsUpdate = true;
}
rebuildGifts(GIFT_COUNT);
rebuildBalls(BALL_COUNT);

/* ============ 雪花 ============ */
var snowCount = IS_MOBILE ? 300 : (IS_SOFT ? 260 : 620);
var snowGeo = new THREE.BufferGeometry();
var snowPos = new Float32Array(snowCount * 3);
var snowVel = new Float32Array(snowCount);
var snowPh = new Float32Array(snowCount);
for (var n = 0; n < snowCount; n++) {
  snowPos[n * 3] = (Math.random() - 0.5) * 14;
  snowPos[n * 3 + 1] = -2.4 + Math.random() * 10.5;
  snowPos[n * 3 + 2] = (Math.random() - 0.5) * 10;
  snowVel[n] = -0.3 - Math.random() * 0.9;
  snowPh[n] = Math.random() * 6.283;
}
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
var snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({
  color: 0xffffff, size: 0.05, map: glowTex, transparent: true, opacity: 0.8,
  depthWrite: false, blending: THREE.AdditiveBlending
}));
scene.add(snow);
function updateSnow(t, dt) {
  var pos = snowGeo.attributes.position.array;
  for (var i = 0; i < snowCount; i++) {
    snowVel[i] -= 2.4 * dt;
    pos[i * 3 + 1] += snowVel[i] * dt;
    pos[i * 3] += Math.sin(t * 0.6 + snowPh[i]) * 0.45 * dt;
    if (pos[i * 3 + 1] < baseY - 0.6) {
      pos[i * 3 + 1] = 8.4;
      pos[i * 3] = (Math.random() - 0.5) * 14;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 10;
      snowVel[i] = -0.3 - Math.random() * 0.8;
    }
  }
  snowGeo.attributes.position.needsUpdate = true;
}

/* ============ 6张哑光棉纸拍立得 ============ */
var photos = [];
var PHOTO_W = 0.5, PHOTO_H = 0.625;
var photoIdx = 0;
function mulberry(a) {
  return function () {
    var t = a += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function drawPlaceholder(g, w, h, seed) {
  var rnd = mulberry(seed * 31 + 7);
  var skies = [
    ['#1b2030', '#3a3146'], ['#241a2a', '#4a2f3a'], ['#0e1a24', '#274b52'],
    ['#2a1f1a', '#5a3f2e'], ['#101820', '#243a50'], ['#1f1024', '#472a52']
  ];
  var s = skies[seed % skies.length];
  var grd = g.createLinearGradient(0, 0, 0, h);
  grd.addColorStop(0, s[0]); grd.addColorStop(1, s[1]);
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(w * (0.7 + rnd() * 0.2), h * 0.22, h * 0.05 + rnd() * h * 0.02, 0, Math.PI * 2); g.fill();
  for (var i = 0; i < 90; i++) {
    g.fillStyle = 'rgba(255,255,255,' + (0.25 + rnd() * 0.65) + ')';
    g.fillRect(rnd() * w, rnd() * h, 1.4, 1.4);
  }
  g.fillStyle = 'rgba(6,8,12,0.9)';
  for (var k = 0; k < 3; k++) {
    var cx = w * (0.1 + k * 0.42) + rnd() * w * 0.08;
    var bh = h * (0.5 + rnd() * 0.18);
    g.beginPath();
    g.moveTo(cx - w * 0.09, h * 0.86);
    g.lineTo(cx, bh);
    g.lineTo(cx + w * 0.09, h * 0.86);
    g.closePath();
    g.fill();
  }
  g.fillStyle = 'rgba(6,8,12,0.85)';
  g.fillRect(0, h * 0.82, w, h * 0.18);
}
function makePolaroidCanvas(img, seed) {
  var W = 512, H = 640;
  var c = document.createElement('canvas');
  c.width = W; c.height = H;
  var g = c.getContext('2d');
  g.fillStyle = '#F3EEE3';
  g.fillRect(0, 0, W, H);
  var rnd = mulberry(seed * 7 + 3);
  for (var i = 0; i < 2200; i++) {
    g.fillStyle = 'rgba(120,110,95,' + (0.012 + rnd() * 0.02) + ')';
    g.fillRect(rnd() * W, rnd() * H, 1, 1);
  }
  var px = 42, py = 46, pw = W - 84, ph = 428;
  g.save();
  g.shadowColor = 'rgba(60,50,40,0.55)';
  g.shadowBlur = 14;
  g.shadowOffsetY = 3;
  g.fillStyle = '#1a1714';
  g.fillRect(px + 6, py + 6, pw, ph);
  g.restore();
  g.fillStyle = '#fff';
  g.fillRect(px, py, pw, ph);
  var phc = document.createElement('canvas');
  phc.width = pw; phc.height = 428;
  var pg = phc.getContext('2d');
  if (img) {
    var iw = img.width || 1, ih = img.height || 1;
    var s = Math.max(pw / iw, 428 / ih);
    var dw = iw * s, dh = ih * s;
    pg.drawImage(img, (pw - dw) / 2, (428 - dh) / 2, dw, dh);
  } else {
    drawPlaceholder(pg, pw, 428, seed);
  }
  g.drawImage(phc, px, py);
  g.fillStyle = 'rgba(20,16,12,0.06)';
  g.fillRect(px, py, pw, 428);
  g.save();
  g.globalAlpha = 0.72;
  g.fillStyle = '#E4D7BC';
  var tapes = [[-6, 30, 0.35], [W - 84, 20, -0.3], [-4, H - 64, -0.22], [W - 90, H - 70, 0.3]];
  for (var t = 0; t < tapes.length; t++) {
    var tp = tapes[t];
    g.save();
    g.translate(tp[0] + 40, tp[1]);
    g.rotate(tp[2]);
    g.fillRect(-40, -11, 80, 22);
    g.restore();
  }
  g.restore();
  g.fillStyle = 'rgba(150,90,60,0.55)';
  g.font = '600 17px "Courier New", monospace';
  g.textAlign = 'right';
  g.fillText("DEC 25 '26", W - 52, H - 34);
  return c;
}
function addPhoto(file, seed) {
  if (photos.length >= 6) { setAlbumNote('最多 6 张'); return; }
  var url = URL.createObjectURL(file);
  var img = new Image();
  img.onload = function () {
    var seed2 = seed || (photoIdx++);
    var c = makePolaroidCanvas(img, seed2);
    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    var mat = new THREE.MeshBasicMaterial({ map: tex, color: 0xffffff, side: THREE.DoubleSide, transparent: true });
    var m = new THREE.Mesh(new THREE.PlaneGeometry(PHOTO_W, PHOTO_H), mat);
    var h = 0.25 + Math.random() * 0.55;
    var y = h * TREE_H - treeCenterY;
    var r = (TREE_R + 0.12) * (1 - h) + 0.08;
    var a = Math.random() * Math.PI * 2;
    m.userData = {
      tex: tex, canvas: c, seed: seed2, isUser: true,
      ornament: new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r),
      scatter: new THREE.Vector3((Math.random() - 0.5) * 4.4, 0.3 + Math.random() * 2.6, (Math.random() - 0.5) * 3.6),
      phase: Math.random() * 6.283,
      ornamentScale: 0.16 + Math.random() * 0.05,
      scatterScale: 0.5 + Math.random() * 0.2,
      tiltX: (Math.random() - 0.5) * 0.12, tiltZ: (Math.random() - 0.5) * 0.12
    };
    m.position.copy(m.userData.ornament);
    m.scale.setScalar(m.userData.ornamentScale);
    m.rotation.set(m.userData.tiltX, 0, m.userData.tiltZ);
    photos.push(m);
    scene.add(m);
    refreshAlbum();
  };
  img.src = url;
}
function removePhoto(p) {
  var idx = photos.indexOf(p);
  if (idx >= 0) photos.splice(idx, 1);
  scene.remove(p);
  if (p.material.map) p.material.map.dispose();
  p.material.dispose();
  p.geometry.dispose();
  refreshAlbum();
}
for (var d = 0; d < 6; d++) {
  var pc = makePolaroidCanvas(null, d);
  var ptex = new THREE.CanvasTexture(pc);
  ptex.encoding = THREE.sRGBEncoding;
  var pmat = new THREE.MeshBasicMaterial({ map: ptex, color: 0xffffff, side: THREE.DoubleSide, transparent: true });
  var pm = new THREE.Mesh(new THREE.PlaneGeometry(PHOTO_W, PHOTO_H), pmat);
  var ph = 0.2 + d * 0.13;
  var py = ph * TREE_H - treeCenterY;
  var pr = (TREE_R + 0.12) * (1 - ph) + 0.08;
  var pa = d / 6 * Math.PI * 2 + 0.5;
  pm.userData = {
    tex: ptex, canvas: pc, seed: d, isUser: false,
    ornament: new THREE.Vector3(Math.cos(pa) * pr, py, Math.sin(pa) * pr),
    scatter: new THREE.Vector3((Math.random() - 0.5) * 4.4, 0.3 + Math.random() * 2.6, (Math.random() - 0.5) * 3.6),
    phase: Math.random() * 6.283,
    ornamentScale: 0.16 + Math.random() * 0.05,
    scatterScale: 0.5 + Math.random() * 0.2,
    tiltX: (Math.random() - 0.5) * 0.12, tiltZ: (Math.random() - 0.5) * 0.12
  };
  pm.position.copy(pm.userData.ornament);
  pm.scale.setScalar(pm.userData.ornamentScale);
  pm.rotation.set(pm.userData.tiltX, 0, pm.userData.tiltZ);
  photos.push(pm);
  scene.add(pm);
}
function updatePhotos(t, dt) {
  var alpha = 1 - Math.exp(-dt * 3.6);
  for (var j = 0; j < photos.length; j++) {
    var p = photos[j];
    p.visible = tweak.polaroid;
    p.material.opacity += (1 - p.material.opacity) * alpha;
    if (p === pickedPhoto) {
      /* 被捏合摘下的照片：飞到镜头正前方 3.2 处，面向镜头 */
      tmpV.set(0, 0, -1).applyQuaternion(camera.quaternion);
      p.position.lerp(_pickTmp.copy(camera.position).addScaledVector(tmpV, 3.2), alpha * 2.4);
      p.scale.setScalar(p.scale.x + (1.15 - p.scale.x) * alpha * 2.4);
      p.lookAt(camera.position);
      continue;
    }
    if (state === 'tree') {
      p.position.lerp(p.userData.ornament, alpha);
      tmpV.set(p.position.x, 0, p.position.z).normalize();
      p.lookAt(p.position.x + tmpV.x, p.position.y, p.position.z + tmpV.z);
      var os = p.userData.ornamentScale;
      p.scale.setScalar(p.scale.x + (os - p.scale.x) * alpha);
    } else {
      tmpV.copy(p.userData.scatter);
      tmpV.y += Math.sin(t * 1.1 + p.userData.phase) * 0.07;
      p.position.lerp(tmpV, alpha);
      p.lookAt(camera.position);
      var ss2 = p.userData.scatterScale;
      p.scale.setScalar(p.scale.x + (ss2 - p.scale.x) * alpha);
    }
  }
}

/* ============ 星愿天灯 + 心愿彗星 ============ */
var lanterns = [];
function spawnLantern(fromPos) {
  if (lanterns.length > 30) return;
  var g = new THREE.Group();
  var paper = new THREE.Mesh(
    new THREE.BoxGeometry(0.15, 0.2, 0.15),
    new THREE.MeshBasicMaterial({ color: 0xFFD9A6, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
  );
  var glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xFFC98A, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.scale.set(0.5, 0.5, 1);
  g.add(paper); g.add(glow);
  g.position.copy(fromPos);
  g.userData = { life: 0, vy: 0.5 + Math.random() * 0.3, sway: Math.random() * 6.28, ox: fromPos.x, oz: fromPos.z };
  scene.add(g);
  lanterns.push(g);
}
function spawnWishComet(fromPos) {
  var pts = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(26 * 3), 3)),
    new THREE.PointsMaterial({ size: 0.05, map: glowTex, color: 0xFFE9C2, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  pts.frustumCulled = false;
  var head = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xFFF3D6, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  head.scale.set(0.3, 0.3, 1);
  pts.add(head);
  pts.position.copy(fromPos);
  pts.userData = { life: 0, hx: fromPos.x, hy: fromPos.y, hz: fromPos.z, a0: Math.random() * Math.PI * 2 };
  scene.add(pts);
  lanterns.push(pts);
}
function updateLanterns(dt) {
  for (var i = lanterns.length - 1; i >= 0; i--) {
    var l = lanterns[i], ud = l.userData;
    if (ud.hx !== undefined) {
      ud.life += dt;
      if (ud.life > 3.2) { scene.remove(l); lanterns.splice(i, 1); continue; }
      ud.a0 += dt * 4;
      ud.hx += Math.cos(ud.a0) * 0.3 * dt;
      ud.hy += dt * 1.3;
      ud.hz += Math.sin(ud.a0) * 0.3 * dt;
      l.position.set(ud.hx, ud.hy, ud.hz);
      var arr = l.geometry.attributes.position.array;
      for (var k = 25; k > 0; k--) { arr[k * 3] = arr[(k - 1) * 3]; arr[k * 3 + 1] = arr[(k - 1) * 3 + 1]; arr[k * 3 + 2] = arr[(k - 1) * 3 + 2]; }
      arr[0] = ud.hx; arr[1] = ud.hy; arr[2] = ud.hz;
      l.geometry.attributes.position.needsUpdate = true;
      l.material.opacity = Math.sin(Math.min(1, ud.life / 3.2) * Math.PI) * 0.8;
      continue;
    }
    ud.life += dt;
    if (ud.life > 8) {
      l.position.y += ud.vy * dt;
      ud.sway += dt * 0.8;
      l.position.x = ud.ox + Math.sin(ud.sway) * 0.3;
      l.position.z = ud.oz + Math.cos(ud.sway * 0.7) * 0.3;
      l.children[0].material.opacity *= (1 - dt * 0.4);
      l.children[1].material.opacity *= (1 - dt * 0.4);
      if (ud.life > 11) { scene.remove(l); lanterns.splice(i, 1); }
      continue;
    }
    l.position.y += ud.vy * dt;
    ud.sway += dt * 0.9;
    l.position.x = ud.ox + Math.sin(ud.sway) * 0.25;
    l.position.z = ud.oz + Math.cos(ud.sway * 0.6) * 0.25;
  }
}

/* ============ 状态机 ============ */
var state = 'tree';
function setState(s) { state = s; }

/* ============ 开场状态 ============ */
var introT = 0, introDone = false, introGone = false, hintShown = false, titleFade = 0;
var SKIP_INTRO = (function () { try { return new URLSearchParams(location.search).has('noIntro'); } catch (e) { return false; } })();
if (SKIP_INTRO) {
  introT = 99; introDone = true; introGone = true;
  $('intro').style.display = 'none';
  document.body.classList.add('entered');
  setTimeout(startCamera, 600);
}

/* ============ 2,400 星芒粒子拼 "Merry Christmas"（左上，微斜） ============ */
var titleGroup = new THREE.Group();
var titlePts = null, titleSpark = null;
var titleTargets = [], titleCur = [], titleDelay = [], titleStart = [];
var titleBuilt = false;
var titleBasePos = new THREE.Vector3(-2.55, 2.05, 0);
scene.add(titleGroup);
function buildTitle() {
  var cv = document.createElement('canvas');
  cv.width = 1200; cv.height = 300;
  var g = cv.getContext('2d');
  g.font = 'italic 500 170px Georgia, "Times New Roman", "Noto Serif SC", serif';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  g.fillText('Merry Christmas', 20, 158);
  var data = g.getImageData(0, 0, 1200, 300).data;
  var pts = [];
  for (var y = 0; y < 300; y += 2) {
    for (var x = 0; x < 1200; x += 2) {
      var a = data[(y * 1200 + x) * 4 + 3];
      if (a > 90) pts.push([x, 300 - y]);
    }
  }
  var cap = IS_MOBILE ? 950 : 2400;
  if (pts.length > cap) {
    var step = Math.ceil(pts.length / cap);
    var f = [];
    for (var q = 0; q < pts.length; q += step) f.push(pts[q]);
    pts = f;
  }
  var halfH = 6.3 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  var halfW = halfH * camera.aspect;
  var W = Math.min(5.2, halfW * 1.82);
  var S = W / 1200;
  var H = 300 * S;
  var cx = -halfW + W * 0.5 + halfW * 0.07;
  var cy = halfH * 0.62;
  titleBasePos.set(cx, cy, 0);
  titleTargets = []; titleCur = []; titleDelay = []; titleStart = [];
  for (var i = 0; i < pts.length; i++) {
    var lx = (pts[i][0] - 600) * S;
    var ly = (pts[i][1] - 150) * S;
    titleTargets.push(new THREE.Vector3(lx, ly, 0));
    var ang = Math.random() * Math.PI * 2;
    var rad = 7 + Math.random() * 7;
    var st = new THREE.Vector3(Math.cos(ang) * rad, (Math.random() - 0.5) * 10, Math.sin(ang) * rad - 3);
    titleCur.push(st.clone());
    titleStart.push(st.clone());
    titleDelay.push(0.4 + Math.random() * 1.4);
  }
  var pos = new Float32Array(titleTargets.length * 3);
  var col = new Float32Array(titleTargets.length * 3);
  for (var j = 0; j < titleTargets.length; j++) {
    pos[j * 3] = titleCur[j].x; pos[j * 3 + 1] = titleCur[j].y; pos[j * 3 + 2] = titleCur[j].z;
    var bb = 0.55 + Math.random() * 0.45;
    col[j * 3] = bb; col[j * 3 + 1] = bb; col[j * 3 + 2] = bb;
  }
  if (titlePts) { titleGroup.remove(titlePts); titlePts.material.dispose(); titlePts.geometry.dispose(); }
  var tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  titlePts = new THREE.Points(tg, new THREE.PointsMaterial({ size: 0.05, map: glowTex, color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
  titlePts.frustumCulled = false;
  titleGroup.add(titlePts);
  var spk = [];
  for (var s = 0; s < 150; s++) {
    var u = s / 150;
    var x = (u - 0.5) * W * 1.05;
    var y = -H * 0.52 + Math.sin(u * Math.PI) * H * 0.12 + Math.sin(u * 22) * H * 0.03;
    spk.push(x, y, 0);
  }
  var sgeo = new THREE.BufferGeometry();
  sgeo.setAttribute('position', new THREE.Float32BufferAttribute(spk, 3));
  if (titleSpark) { titleGroup.remove(titleSpark); titleSpark.material.dispose(); }
  titleSpark = new THREE.Points(sgeo, new THREE.PointsMaterial({ size: 0.028, map: glowTex, color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  titleSpark.frustumCulled = false;
  titleGroup.add(titleSpark);
  titleBuilt = true;
}
function updateTitle(t, dt) {
  if (!titleBuilt) return;
  titleGroup.position.set(0, 0, 0);
  titleGroup.quaternion.identity();
  titleGroup.rotation.z = -0.045; // 微斜
  titleGroup.visible = tweak.festive;
  if (!tweak.festive) return;
  var pos = titlePts.geometry.attributes.position.array;
  var gatherK = ss(0.5, 3.6, introT);
  var showK = gatherK * (1 - titleFade);
  for (var i = 0; i < titleTargets.length; i++) {
    var d = titleDelay[i];
    var k = ss(d, d + 1.3, introT);
    var target = titleTargets[i];
    var off = Math.sin(introT * 2.2 + i * 0.13) * (1 - k) * 2.2;
    tmpV.set(
      titleBasePos.x + target.x + Math.cos(i * 0.7) * off,
      titleBasePos.y + target.y + Math.sin(i * 0.9) * off * 0.7,
      -6.3 + Math.cos(i * 0.5) * (1 - k) * 4
    );
    titleCur[i].lerp(tmpV, 1 - Math.exp(-dt * 6));
    pos[i * 3] = titleCur[i].x;
    pos[i * 3 + 1] = titleCur[i].y;
    pos[i * 3 + 2] = titleCur[i].z;
  }
  titlePts.geometry.attributes.position.needsUpdate = true;
  var b = 0.5 + 0.5 * Math.sin(t * 1.1);
  titlePts.material.opacity = (0.55 + 0.35 * gatherK + 0.08 * b) * (1 - titleFade);
  titlePts.material.size = 0.05 - 0.006 * Math.sin(t * 2.3);
  titleSpark.material.opacity = 0.55 * showK;
}
camera.add(titleGroup);

/* ============ 开场交互 ============ */
var introEl = $('intro'), introHintEl = $('introHint');
var soundBlocked = false;
function finishIntro() {
  if (introGone) return;
  introGone = true;
  introT = Math.max(introT, 4.8);
  introDone = true;
  introEl.classList.add('hide');
  document.body.classList.add('entered');
  startMusic();
  setTimeout(startCamera, 500);
  setTimeout(function () { introEl.style.display = 'none'; }, 1400);
}
function replayGather() {
  introT = 0;
  introDone = false;
  titleFade = 0;
  hintShown = false;
  introHintEl.classList.remove('on');
  introHintEl.textContent = '';
  for (var i = 0; i < titleCur.length; i++) titleCur[i].copy(titleStart[i]);
  for (var s = 0; s < treeSystems.length; s++) {
    for (var k = 0; k < treeSystems[s].count; k++) treeSystems[s].curPos[k].copy(treeSystems[s].introStart[k]);
  }
  if (introGone) {
    introEl.style.display = 'flex';
    introEl.classList.remove('hide');
    introEl.style.background = 'rgba(0,0,0,1)';
  }
}
introEl.addEventListener('click', finishIntro);
$('skipBtn').addEventListener('click', function (e) { e.stopPropagation(); finishIntro(); });
$('replayBtn').addEventListener('click', function (e) { e.stopPropagation(); replayGather(); });
$('topReplay').addEventListener('click', function () { replayGather(); });

/* ============ Web Audio 水晶八音盒 + 节拍光效 ============ */
var NOTE = { D4: 293.66, E4: 329.63, Fs4: 369.99, G4: 392.00, A4: 440.00, B4: 493.88, C5: 523.25, D5: 587.33 };
var MELODY = [
  ['D4', 1], ['G4', 1], ['G4', 1], ['A4', 0.5], ['G4', 0.5], ['Fs4', 1], ['E4', 1], ['E4', 2],
  ['E4', 1], ['A4', 1], ['A4', 0.5], ['B4', 0.5], ['A4', 1], ['G4', 0.5], ['Fs4', 0.5], ['D4', 2],
  ['D4', 1], ['B4', 1], ['B4', 0.5], ['C5', 0.5], ['B4', 1], ['A4', 0.5], ['G4', 0.5], ['E4', 1], ['D4', 1],
  ['D4', 1], ['D4', 1], ['E4', 1], ['A4', 1], ['Fs4', 2], ['G4', 3]
];
var BEAT_BASE = 0.46;
var audioCtx = null, masterGain = null;
var analyser = null, freqData = null;
var playing = false;
var musicT = 0, nextNoteIdx = 0, nextNoteT = 0;
var beatUnit = BEAT_BASE * 0.5;
var currentTrack = 'synth';
var customBuffer = null, customSource = null, customName = '';
var musicLevel = 0;
function ensureAudio() {
  if (!audioCtx) {
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = 0.0001;
      masterGain.connect(audioCtx.destination);
    } catch (e) { }
  }
  if (audioCtx && !analyser) {
    try {
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      masterGain.connect(analyser);
      freqData = new Uint8Array(analyser.frequencyBinCount);
    } catch (e2) { analyser = null; }
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
}
/* 音乐实时响度（0~1），驱动星星/礼盒/灯光的绽放 */
function readMusicLevel() {
  var raw = 0;
  if (playing && analyser && freqData) {
    try {
      analyser.getByteFrequencyData(freqData);
      var n = freqData.length >> 1, s = 0;
      for (var fi = 2; fi < n; fi++) s += freqData[fi];
      raw = s / Math.max(1, n - 2) / 200;
      if (raw > 1) raw = 1;
    } catch (e3) { }
  } else if (playing) {
    raw = beatK * 0.6;
  }
  musicLevel += (raw - musicLevel) * 0.14;
  return musicLevel;
}
function musicBoxNote(freq, t0, vel) {
  if (!audioCtx) return;
  var partials = [[1, 1], [2.01, 0.26], [2.98, 0.13], [4.02, 0.05]];
  for (var i = 0; i < partials.length; i++) {
    var o = audioCtx.createOscillator();
    var g = audioCtx.createGain();
    o.type = 'sine';
    o.frequency.value = freq * partials[i][0] * (1 + (Math.random() - 0.5) * 0.003);
    var peak = vel * partials[i][1];
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.9);
    o.connect(g); g.connect(masterGain);
    o.start(t0); o.stop(t0 + 2.0);
  }
}
function scheduleMusic() {
  if (!audioCtx || !playing || currentTrack !== 'synth') return;
  var lookahead = musicT + 0.2;
  while (nextNoteT < lookahead) {
    var n = MELODY[nextNoteIdx];
    var dur = n[1] * BEAT_BASE * tweak.tempo * 0.5;
    musicBoxNote(NOTE[n[0]], Math.max(audioCtx.currentTime, nextNoteT), 0.42);
    nextNoteT += dur;
    nextNoteIdx = (nextNoteIdx + 1) % MELODY.length;
  }
}
function startMusic() {
  ensureAudio();
  if (!audioCtx) return;
  playing = true;
  var now = audioCtx.currentTime;
  masterGain.gain.cancelScheduledValues(now);
  masterGain.gain.setTargetAtTime(0.8, now, 0.05);
  if (currentTrack === 'custom') {
    if (customBuffer && !customSource) {
      customSource = audioCtx.createBufferSource();
      customSource.buffer = customBuffer;
      customSource.loop = true;
      customSource.connect(masterGain);
      customSource.start();
    }
  } else {
    if (nextNoteT < musicT - 0.1) { nextNoteT = musicT; nextNoteIdx = 0; }
  }
  updateMusicUI();
}
function stopMusic() {
  playing = false;
  if (customSource) { try { customSource.stop(); } catch (e) { } customSource = null; }
  if (audioCtx) {
    var now = audioCtx.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(0.0001, now, 0.03);
  }
  updateMusicUI();
}
function updateMusicUI() {
  var t1 = $('musicBtn'), t2 = $('musicToggle');
  if (t1) t1.textContent = playing ? '音乐 · 关' : '音乐 · 开';
  if (t2) { t2.textContent = playing ? '暂停音乐' : '播放音乐'; t2.classList.toggle('on', playing); }
}
setTimeout(function () {
  ensureAudio();
  if (audioCtx && audioCtx.state === 'running') startMusic();
  else soundBlocked = true;
}, 1600);

/* ============ 面板 / 抽屉 ============ */
function openDrawer(id) {
  $(id).classList.add('open');
  var bd = $(id + 'Back');
  if (bd) bd.classList.add('on');
}
function closeDrawer(id) {
  $(id).classList.remove('open');
  var bd = $(id + 'Back');
  if (bd) bd.classList.remove('on');
}
function openPanel(id) { $(id).classList.add('open'); }
function closePanel(id) { $(id).classList.remove('open'); }
function anyLayerOpen() {
  return $('tweakDrawer').classList.contains('open') || $('albumDrawer').classList.contains('open') ||
    $('lightboxPanel').classList.contains('open') || $('wishPanel').classList.contains('open') || $('cardPanel').classList.contains('open');
}
var closeBtns = document.querySelectorAll('.p-close');
for (var i = 0; i < closeBtns.length; i++) {
  (function (b) {
    b.addEventListener('click', function () {
      var id = b.getAttribute('data-close');
      closePanel(id);
      closeDrawer(id);
    });
  })(closeBtns[i]);
}
var modals = document.querySelectorAll('.modal');
for (var m = 0; m < modals.length; m++) {
  (function (md) {
    md.addEventListener('click', function (e) { if (e.target === md) md.classList.remove('open'); });
  })(modals[m]);
}
$('tweakBack').addEventListener('click', function () { closeDrawer('tweakDrawer'); });
$('albumBack').addEventListener('click', function () { closeDrawer('albumDrawer'); });
$('btnAlbum').addEventListener('click', function () { refreshAlbum(); openDrawer('albumDrawer'); });
$('btnTweak').addEventListener('click', function () { openDrawer('tweakDrawer'); });
var openOnLoad = (function () { try { return new URLSearchParams(location.search).get('panel'); } catch (e) { return null; } })();
if (openOnLoad === 'album') { refreshAlbum(); openDrawer('albumDrawer'); }
if (openOnLoad === 'tweak' || openOnLoad === 'settings') { openDrawer('tweakDrawer'); }

/* ---- 暗房影集抽屉 ---- */
function setAlbumNote(t) { var el = $('albumNote'); if (el) el.textContent = t; }
function refreshAlbum() {
  var g = $('albumGrid');
  g.innerHTML = '';
  var add = document.createElement('div');
  add.className = 'acell add';
  add.textContent = '＋';
  add.title = '上传照片';
  add.addEventListener('click', function () { $('albumInput').click(); });
  g.appendChild(add);
  photos.forEach(function (p) {
    var c = document.createElement('div');
    c.className = 'acell';
    c.style.backgroundImage = 'url("' + p.userData.canvas.toDataURL() + '")';
    var d = document.createElement('button');
    d.className = 'del';
    d.textContent = '×';
    d.title = '删除';
    d.addEventListener('click', function (e) { e.stopPropagation(); removePhoto(p); });
    c.appendChild(d);
    c.addEventListener('click', function () { openLightbox(p); });
    g.appendChild(c);
  });
  $('albumCount').textContent = photos.length + '张';
  setAlbumNote('');
}
$('albumInput').addEventListener('change', function (e) {
  var fs = e.target.files;
  for (var i = 0; i < fs.length; i++) addPhoto(fs[i]);
  e.target.value = '';
});
window.addEventListener('dragover', function (e) { e.preventDefault(); });
window.addEventListener('drop', function (e) {
  e.preventDefault();
  if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
    for (var i = 0; i < e.dataTransfer.files.length; i++) addPhoto(e.dataTransfer.files[i]);
  }
});

/* ---- 主题 / 光浪 / 模式 ---- */
var themeChipEls = document.querySelectorAll('#themeChips .chip2');
for (var t0 = 0; t0 < themeChipEls.length; t0++) {
  themeChipEls[t0].addEventListener('click', function () {
    var idx = parseInt(this.getAttribute('data-theme'), 10);
    var cur = Math.floor(themePos) % 5;
    var fwd = (idx - cur + 5) % 5;
    var bwd = (cur - idx + 5) % 5;
    themeTarget = fwd <= bwd ? themePos + fwd : themePos - bwd;
    themeFlow = false;
    $('flowToggle').textContent = '流光轮换 · 关';
    $('flowToggle').classList.remove('on');
  });
}
$('flowToggle').addEventListener('click', function () {
  themeFlow = !themeFlow;
  this.textContent = themeFlow ? '流光轮换 · 开' : '流光轮换 · 关';
  this.classList.toggle('on', themeFlow);
});
var waveChips = document.querySelectorAll('#waveChips .chip2');
var waveMode = 0;
for (var w0 = 0; w0 < waveChips.length; w0++) {
  waveChips[w0].addEventListener('click', function () {
    waveMode = parseInt(this.getAttribute('data-wave'), 10);
    for (var i = 0; i < waveChips.length; i++) waveChips[i].classList.toggle('active', waveChips[i] === this);
    var lb = $('waveBtn');
    if (lb) lb.textContent = '光浪 · ' + this.textContent;
  });
}
var segBtns = document.querySelectorAll('.seg button');
for (var s = 0; s < segBtns.length; s++) {
  segBtns[s].addEventListener('click', function () {
    var mode = this.getAttribute('data-mode');
    setState(mode);
    for (var i = 0; i < segBtns.length; i++) {
      segBtns[i].classList.toggle('active', segBtns[i].getAttribute('data-mode') === mode);
    }
  });
}

/* ---- 光影微调抽屉 ---- */
function bindSlider(id, labelId, key, fmt, apply) {
  var el = $(id), lb = $(labelId);
  if (!el) return;
  el.value = tweak[key];
  lb.textContent = fmt(tweak[key]);
  el.addEventListener('input', function () {
    var v = parseFloat(this.value);
    tweak[key] = v;
    lb.textContent = fmt(v);
    if (apply) apply(v);
  });
}
bindSlider('sBloom', 'sBloomV', 'bloom', function (v) { return v.toFixed(2); }, function () { updateThemeBlend(); });
bindSlider('sTempo', 'sTempoV', 'tempo', function (v) { return v.toFixed(2) + 'x'; });
bindSlider('sAurora', 'sAuroraV', 'aurora', function (v) { return v.toFixed(2); });
bindSlider('sSnow', 'sSnowV', 'snow', function (v) { return v.toFixed(2); });
bindSlider('sFlow', 'sFlowV', 'flowPeriod', function (v) { return v.toFixed(0) + 's'; }, function (v) { flowSpeed = 5 / Math.max(1, v); });
function bindToggle(id, key, label) {
  var el = $(id);
  if (!el) return;
  el.classList.toggle('on', tweak[key]);
  el.textContent = label + ' · ' + (tweak[key] ? '开' : '关');
  el.addEventListener('click', function () {
    tweak[key] = !tweak[key];
    el.classList.toggle('on', tweak[key]);
    el.textContent = label + ' · ' + (tweak[key] ? '开' : '关');
    if (key === 'fxaa') fxaaPass.enabled = tweak.fxaa;
    if (key === 'dpr2') { renderer.setPixelRatio(pixelRatio()); applySize(); }
    if (key === 'polaroid') { for (var i = 0; i < photos.length; i++) photos[i].visible = tweak.polaroid; }
    if (key === 'festive') { $('serifTitle').style.opacity = tweak.festive ? '' : '0'; }
  });
}
bindToggle('tFxaa', 'fxaa', 'FXAA');
bindToggle('tFw', 'fireworks', '自动烟花');
bindToggle('tPolaroid', 'polaroid', '拍立得');
bindToggle('tFestive', 'festive', '节日花体字');
bindToggle('tDpr', 'dpr2', '2×DPR 超清');

var ptTimer = null;
$('ptCount').value = PARTICLE_TOTAL;
$('ptCountLabel').textContent = PARTICLE_TOTAL;
$('ptCount').addEventListener('input', function () {
  var v = parseInt(this.value, 10);
  $('ptCountLabel').textContent = v;
  if (ptTimer) clearTimeout(ptTimer);
  ptTimer = setTimeout(function () { rebuildParticles(v); }, 200);
});
$('giftCount').value = GIFT_COUNT;
$('giftCountLabel').textContent = GIFT_COUNT;
$('giftCount').addEventListener('input', function () {
  var v = parseInt(this.value, 10);
  $('giftCountLabel').textContent = v;
  rebuildGifts(v);
});
$('ballCount').value = BALL_COUNT;
$('ballCountLabel').textContent = BALL_COUNT;
$('ballCount').addEventListener('input', function () {
  var v = parseInt(this.value, 10);
  $('ballCountLabel').textContent = v;
  rebuildBalls(v);
});

/* ---- 调色盘 ---- */
var activeColorRow = 'main';
var dotMap = { main: 'mainDot', accent: 'accentDot', giftA: 'giftADot', giftB: 'giftBDot', ball: 'ballDot' };
var autoChip = document.querySelector('#presets .auto-chip');
if (autoChip) autoChip.style.display = '';
var crowEls = document.querySelectorAll('.crow');
for (var c2 = 0; c2 < crowEls.length; c2++) {
  crowEls[c2].addEventListener('click', function () {
    activeColorRow = this.getAttribute('data-key');
    for (var i = 0; i < crowEls.length; i++) crowEls[i].classList.toggle('active', crowEls[i] === this);
    if (autoChip) autoChip.style.display = (activeColorRow === 'main') ? '' : 'none';
    drawWheel();
  });
}
if (crowEls.length && crowEls[0]) crowEls[0].classList.add('active');
var chips = document.querySelectorAll('#presets .chip');
for (var c3 = 0; c3 < chips.length; c3++) {
  chips[c3].addEventListener('click', function () {
    var v = this.getAttribute('data-v');
    colorState[activeColorRow] = (v === 'AUTO') ? null : v;
    refreshDots();
    applyColor(activeColorRow);
    drawWheel();
  });
}
function refreshDots() {
  var mainDot = $('mainDot');
  if (mainDot) {
    mainDot.className = 'cdot' + (colorState.main ? '' : ' auto');
    mainDot.style.background = colorState.main || '';
  }
  var keys = ['accent', 'giftA', 'giftB', 'ball'];
  for (var i = 0; i < keys.length; i++) {
    var el = $(dotMap[keys[i]]);
    if (el) el.style.background = colorState[keys[i]] || curTheme.accent;
  }
}
function applyColor(key) {
  if (key === 'giftA' || key === 'giftB') applyGiftColors();
  else if (key === 'ball') applyBallColors();
  else if (key === 'accent') { applyAccentVisuals(accentColor()); repaintTree(); }
  else if (key === 'main') applyMainColor();
}
function hsvToHex(h, s, v) {
  var c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c, r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; } else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
  function f2(n) { return ('0' + Math.round((n + m) * 255).toString(16)).slice(-2); }
  return '#' + f2(r) + f2(g) + f2(b);
}
function hexToHsv(hex) {
  var r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
  var max = Math.max(r, g, b), min = Math.min(r, g, b), v = max, d = max - min;
  var s = max === 0 ? 0 : d / max, h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return [h, s, v];
}
var wheelCv = $('wheel');
var wheelCtx = wheelCv.getContext('2d');
function drawWheel() {
  var R = 52, ctx = wheelCtx;
  ctx.clearRect(0, 0, 104, 104);
  if (ctx.createConicGradient) {
    var grad = ctx.createConicGradient(0, R, R);
    for (var h = 0; h < 360; h += 1) grad.addColorStop(h / 360, 'hsl(' + h + ',100%,55%)');
    grad.addColorStop(1, 'hsl(0,100%,55%)');
    ctx.beginPath();
    ctx.arc(R, R, R, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
  } else {
    for (var a = 0; a < 36; a++) {
      ctx.beginPath();
      ctx.moveTo(R, R);
      ctx.arc(R, R, R, a / 36 * Math.PI * 2, (a + 1) / 36 * Math.PI * 2);
      ctx.fillStyle = 'hsl(' + (a * 10) + ',100%,55%)';
      ctx.fill();
    }
  }
  var rg = ctx.createRadialGradient(R, R, 0, R, R, R);
  rg.addColorStop(0, 'rgba(255,255,255,0.95)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.beginPath();
  ctx.arc(R, R, R, 0, Math.PI * 2);
  ctx.fillStyle = rg;
  ctx.fill();
  var col = colorState[activeColorRow];
  if (!col && activeColorRow === 'accent') col = curTheme.accent;
  if (col) {
    var hv = hexToHsv(col);
    var ang = hv[0] * Math.PI / 180;
    var rad = hv[1] * R;
    var hx = R + Math.cos(ang) * rad, hy = R + Math.sin(ang) * rad;
    ctx.beginPath();
    ctx.arc(hx, hy, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#e8e2d8';
    ctx.stroke();
  }
}
function wheelPick(e) {
  var rect = wheelCv.getBoundingClientRect();
  var x = e.clientX - rect.left - 52, y = e.clientY - rect.top - 52;
  var dist = Math.sqrt(x * x + y * y);
  if (dist < 2) return;
  var hue = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  var sat = Math.min(1, dist / 52);
  colorState[activeColorRow] = hsvToHex(hue, sat, 0.9);
  refreshDots();
  applyColor(activeColorRow);
  drawWheel();
}
wheelCv.addEventListener('pointerdown', function (e) {
  e.preventDefault();
  try { wheelCv.setPointerCapture(e.pointerId); } catch (err) { }
  wheelPick(e);
  var move = function (ev) { wheelPick(ev); };
  var up = function () { wheelCv.removeEventListener('pointermove', move); wheelCv.removeEventListener('pointerup', up); };
  wheelCv.addEventListener('pointermove', move);
  wheelCv.addEventListener('pointerup', up);
});
window.__wheelPick = function (cx, cy) { wheelPick({ clientX: cx, clientY: cy }); };
refreshDots();
drawWheel();

/* ---- 音乐上传 ---- */
$('musicToggle').addEventListener('click', function () { if (playing) stopMusic(); else startMusic(); });
$('musicBtn').addEventListener('click', function () { if (playing) stopMusic(); else startMusic(); });
$('uploadMusicBtn').addEventListener('click', function () { $('musicInput').click(); });
$('musicInput').addEventListener('change', function (e) {
  var f = e.target.files[0];
  if (!f) return;
  ensureAudio();
  if (!audioCtx) return;
  var fr = new FileReader();
  fr.onload = function () {
    audioCtx.decodeAudioData(fr.result, function (buf) {
      stopMusic();
      customBuffer = buf;
      customName = f.name;
      currentTrack = 'custom';
      $('trackName').textContent = customName;
      startMusic();
    }, function () { $('trackName').textContent = '无法解码该音频文件'; });
  };
  fr.readAsArrayBuffer(f);
  e.target.value = '';
});

/* ---- 拍立得灯箱（3D 视差 + 四款胶片滤镜 + PNG 导出） ---- */
var lbPhoto = null;
var lbFilter = 'warm';
var lbCtx = $('lbCanvas').getContext('2d');
function openLightbox(p) {
  lbPhoto = p;
  lbFilter = 'warm';
  closeDrawer('albumDrawer');
  openPanel('lightboxPanel');
  renderLightbox();
}
function renderLightbox() {
  if (!lbPhoto) return;
  var g = lbCtx;
  var W = 640, H = 800;
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#F3EEE3';
  g.fillRect(0, 0, W, H);
  var pw = W - 110, ph = 540, px = 55, py = 52;
  g.save();
  g.shadowColor = 'rgba(60,50,40,0.5)';
  g.shadowBlur = 16;
  g.shadowOffsetY = 4;
  g.fillStyle = '#1a1714';
  g.fillRect(px + 7, py + 7, pw, ph);
  g.restore();
  g.fillStyle = '#fff';
  g.fillRect(px, py, pw, ph);
  var fl = {
    warm: 'sepia(0.32) saturate(1.2) contrast(1.05) brightness(1.02)',
    fuji: 'saturate(0.82) contrast(1.1) hue-rotate(-14deg) brightness(0.98)',
    gold: 'sepia(0.45) saturate(1.35) hue-rotate(-8deg) brightness(1.06)',
    bw: 'grayscale(1) contrast(1.18) brightness(0.98)'
  };
  g.save();
  try { g.filter = fl[lbFilter]; } catch (e) { }
  g.drawImage(lbPhoto.userData.canvas, 42, 46, 428, 428, px, py, pw, ph);
  g.restore();
  g.fillStyle = 'rgba(20,16,12,0.07)';
  g.fillRect(px, py, pw, ph);
  g.save();
  g.globalAlpha = 0.72;
  g.fillStyle = '#E4D7BC';
  var tapes = [[-6, 40, 0.35], [W - 110, 30, -0.3]];
  for (var t = 0; t < tapes.length; t++) {
    var tp = tapes[t];
    g.save();
    g.translate(tp[0] + 45, tp[1]);
    g.rotate(tp[2]);
    g.fillRect(-45, -12, 90, 24);
    g.restore();
  }
  g.restore();
  g.fillStyle = 'rgba(150,90,60,0.55)';
  g.font = '600 20px "Courier New", monospace';
  g.textAlign = 'right';
  g.fillText("DEC 25 '26", W - 62, H - 40);
}
var lbChips = document.querySelectorAll('#lightboxPanel .chip2');
for (var l0 = 0; l0 < lbChips.length; l0++) {
  lbChips[l0].addEventListener('click', function () {
    lbFilter = this.getAttribute('data-f');
    for (var i = 0; i < lbChips.length; i++) lbChips[i].classList.toggle('active', lbChips[i] === this);
    renderLightbox();
  });
}
$('lbUpload').addEventListener('click', function () { $('lbInput').click(); });
$('lbInput').addEventListener('change', function (e) {
  var f = e.target.files[0];
  if (!f || !lbPhoto) return;
  var img = new Image();
  img.onload = function () {
    lbPhoto.userData.canvas = makePolaroidCanvas(img, lbPhoto.userData.seed);
    lbPhoto.material.map = new THREE.CanvasTexture(lbPhoto.userData.canvas);
    lbPhoto.material.map.encoding = THREE.sRGBEncoding;
    lbPhoto.material.needsUpdate = true;
    refreshAlbum();
    renderLightbox();
  };
  img.src = URL.createObjectURL(f);
  e.target.value = '';
});
$('lbCard').addEventListener('click', function () {
  if (lbPhoto) cardPhoto = lbPhoto;
});
$('lbExport').addEventListener('click', function () {
  if (!lbPhoto) return;
  renderLightbox();
  var a = document.createElement('a');
  a.download = 'polaroid.png';
  a.href = $('lbCanvas').toDataURL('image/png');
  a.click();
});
var lbStage = $('lbStage');
lbStage.addEventListener('mousemove', function (e) {
  var r = lbStage.getBoundingClientRect();
  var rx = (e.clientX - r.left) / r.width - 0.5;
  var ry = (e.clientY - r.top) / r.height - 0.5;
  lbStage.style.transform = 'perspective(800px) rotateX(' + (-ry * 10) + 'deg) rotateY(' + (rx * 12) + 'deg)';
});
lbStage.addEventListener('mouseleave', function () { lbStage.style.transform = ''; });

/* ---- 许愿档案卡 ---- */
var wishFrom = null;
function openWish(cg) {
  wishFrom = cg;
  $('wishGiftName').textContent = cg.name;
  openPanel('wishPanel');
  $('wishText').value = '';
  setTimeout(function () { $('wishText').focus(); }, 300);
}
$('wishLaunch').addEventListener('click', function () {
  var txt = $('wishText').value.trim();
  if (!txt) { $('wishText').focus(); return; }
  if (wishFrom) {
    spawnWishComet(wishFrom.pos.clone().add(new THREE.Vector3(0, 0.3, 0)));
    spawnLantern(wishFrom.pos.clone().add(new THREE.Vector3(0, 0.35, 0)));
  }
  closePanel('wishPanel');
});

/* ---- 3D 贺卡 ---- */
var gcardInner = $('gcardInner');
var cardOpened = false;
var cardPhoto = null;
function buildCardCover() {
  var c = $('cardCover'), g = c.getContext('2d');
  var W = 640, H = 840;
  g.fillStyle = '#F6F1E4';
  g.fillRect(0, 0, W, H);
  var rnd = mulberry(11);
  for (var i = 0; i < 2600; i++) {
    g.fillStyle = 'rgba(120,110,95,' + (0.01 + rnd() * 0.02) + ')';
    g.fillRect(rnd() * W, rnd() * H, 1, 1);
  }
  g.strokeStyle = 'rgba(90,80,66,0.45)';
  g.lineWidth = 1.2;
  g.strokeRect(40, 40, W - 80, H - 80);
  g.strokeRect(48, 48, W - 96, H - 96);
  g.strokeStyle = 'rgba(70,85,70,0.55)';
  g.lineWidth = 1.4;
  var bx = W / 2, by = H * 0.52;
  for (var b = 0; b < 24; b++) {
    var ang = b / 24 * Math.PI * 2;
    var r1 = 90 + rnd() * 60;
    g.beginPath();
    g.moveTo(bx, by);
    g.lineTo(bx + Math.cos(ang) * r1, by + Math.sin(ang) * r1);
    g.stroke();
    for (var nn = 0; nn < 6; nn++) {
      var r2 = r1 * (0.5 + nn * 0.09);
      var ax = bx + Math.cos(ang) * r2, ay = by + Math.sin(ang) * r2;
      g.beginPath();
      g.moveTo(ax, ay);
      g.lineTo(ax + Math.cos(ang + 0.55) * 16, ay + Math.sin(ang + 0.55) * 16);
      g.lineTo(ax + Math.cos(ang - 0.55) * 16, ay + Math.sin(ang - 0.55) * 16);
      g.stroke();
    }
  }
  g.font = 'italic 500 44px Georgia, "Times New Roman", serif';
  g.fillStyle = 'rgba(70,62,50,0.85)';
  g.textAlign = 'center';
  g.fillText('Merry Christmas', W / 2, 110);
  var lp = $('cardLeft').getContext('2d');
  lp.fillStyle = '#F3EEE3';
  lp.fillRect(0, 0, 300, 420);
  if (cardPhoto) lp.drawImage(cardPhoto.userData.canvas, 30, 30, 240, 300);
  else if (photos.length) lp.drawImage(photos[0].userData.canvas, 30, 30, 240, 300);
  lp.strokeStyle = 'rgba(90,80,66,0.4)';
  lp.strokeRect(18, 18, 264, 324);
}
function openCard() {
  closeDrawer('albumDrawer');
  buildCardCover();
  openPanel('cardPanel');
}
$('sealBtn').addEventListener('click', function (e) {
  e.stopPropagation();
  cardOpened = !cardOpened;
  gcardInner.style.transform = cardOpened ? 'rotateY(-180deg)' : 'rotateY(0deg)';
});
$('cardLantern').addEventListener('click', function () {
  var from = cardGift ? cardGift.pos.clone().add(new THREE.Vector3(0, 0.4, 0)) : new THREE.Vector3(0, 1, 2);
  spawnLantern(from);
  spawnWishComet(from);
});
$('cardExport').addEventListener('click', function () {
  var out = document.createElement('canvas');
  out.width = 1200; out.height = 840;
  var g = out.getContext('2d');
  g.fillStyle = '#F6F1E4';
  g.fillRect(0, 0, 1200, 840);
  g.drawImage($('cardCover'), 0, 0, 600, 840);
  g.save();
  g.translate(600, 0);
  g.fillStyle = '#F3EEE3';
  g.fillRect(0, 0, 600, 840);
  g.drawImage($('cardLeft'), 0, 0, 300, 420);
  g.restore();
  g.strokeStyle = 'rgba(90,80,66,0.4)';
  g.lineWidth = 2;
  g.strokeRect(630, 60, 520, 700);
  for (var i = 0; i < 22; i++) {
    g.beginPath();
    g.moveTo(660, 120 + i * 28);
    g.lineTo(1120, 120 + i * 28);
    g.strokeStyle = 'rgba(120,150,150,0.25)';
    g.stroke();
  }
  g.fillStyle = 'rgba(60,55,45,0.85)';
  g.font = '500 26px Georgia, "Times New Roman", "Noto Serif SC", serif';
  var txt = $('letterText').value;
  var chars = 30, y = 128;
  for (var s = 0; s < txt.length; s += chars) {
    g.fillText(txt.slice(s, s + chars), 660, y);
    y += 30;
  }
  var a = document.createElement('a');
  a.download = 'christmas-card.png';
  a.href = out.toDataURL('image/png');
  a.click();
});

/* ============ 画布交互（拖拽环绕 / 缩放 / 按住绽放 / 拾取） ============ */
var dragging = false, lastX = 0, lastY = 0;
var activePointers = {};
var tapCandidate = false;
var pinchDist = 0;
var hoverMouse = null;
var holdTimer = null, holdActive = false, holdBloom = 0;
function clearHold() {
  if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
  holdActive = false;
}
function pointerIds() { return Object.keys(activePointers); }
renderer.domElement.addEventListener('pointerdown', function (e) {
  activePointers[e.pointerId] = { x: e.clientX, y: e.clientY };
  var ids = pointerIds();
  if (ids.length === 1) {
    dragging = true;
    lastX = e.clientX; lastY = e.clientY;
    tapCandidate = true;
    if (holdTimer) clearTimeout(holdTimer);
    holdTimer = setTimeout(function () { holdActive = true; }, 280);
  } else if (ids.length === 2) {
    dragging = false;
    tapCandidate = false;
    clearHold();
    var a = activePointers[ids[0]], b = activePointers[ids[1]];
    pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
  }
});
window.addEventListener('pointermove', function (e) {
  if (activePointers[e.pointerId]) {
    activePointers[e.pointerId].x = e.clientX;
    activePointers[e.pointerId].y = e.clientY;
  }
  hoverMouse = { x: e.clientX, y: e.clientY };
  var ids = pointerIds();
  if (ids.length === 2) {
    var a = activePointers[ids[0]], b = activePointers[ids[1]];
    var nd = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchDist > 0 && nd > 0) {
      distance = clamp(distance * pinchDist / nd, 5.5, 17);
      pinchDist = nd;
    }
    return;
  }
  if (!dragging) return;
  var dx = e.clientX - lastX, dy = e.clientY - lastY;
  if (tapCandidate && !holdActive && (dx * dx + dy * dy > 64)) {
    tapCandidate = false;
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
  }
  if (!holdActive) {
    lastX = e.clientX; lastY = e.clientY;
    yaw -= dx * 0.005;
    phi = clamp(phi - dy * 0.005, 0.25, 1.5);
  } else {
    lastX = e.clientX; lastY = e.clientY;
  }
});
window.addEventListener('pointerup', function (e) {
  delete activePointers[e.pointerId];
  var ids = pointerIds();
  if (ids.length === 1) {
    var p = activePointers[ids[0]];
    dragging = true;
    lastX = p.x; lastY = p.y;
    tapCandidate = false;
    clearHold();
    return;
  }
  dragging = false;
  var wasHold = holdActive;
  var wasTap = tapCandidate;
  tapCandidate = false;
  clearHold();
  if (wasTap && !wasHold) {
    ndc2.x = (e.clientX / window.innerWidth) * 2 - 1;
    ndc2.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(ndc2, camera);
    var hits = raycaster.intersectObjects(photos, false);
    if (hits.length) {
      openLightbox(hits[0].object);
    } else {
      tryGiftClick(e.clientX, e.clientY);
    }
  }
});
window.addEventListener('pointercancel', function (e) {
  delete activePointers[e.pointerId];
  if (pointerIds().length === 0) { dragging = false; tapCandidate = false; clearHold(); }
});
renderer.domElement.addEventListener('wheel', function (e) {
  e.preventDefault();
  distance = clamp(distance * (1 + e.deltaY * 0.001), 5.5, 17);
}, { passive: false });
var raycaster = new THREE.Raycaster();
var ndc2 = new THREE.Vector2();
var projectV = new THREE.Vector3();
var cornerFrame = $('cornerFrame');
var hoverGift = null;
function tryGiftClick(cx, cy) {
  var best = null, bestD = Infinity;
  for (var i = 0; i < clickGifts.length; i++) {
    projectV.copy(clickGifts[i].pos).project(camera);
    if (projectV.z > 1) continue;
    var sx = (projectV.x * 0.5 + 0.5) * window.innerWidth;
    var sy = (-projectV.y * 0.5 + 0.5) * window.innerHeight;
    var d = (sx - cx) * (sx - cx) + (sy - cy) * (sy - cy);
    if (d < bestD) { bestD = d; best = clickGifts[i]; }
  }
  if (best && bestD < 30 * 30) {
    if (best.isCard) openCard();
    else openWish(best);
  }
}
function updateGiftHover() {
  var hovering = false;
  if (!dragging && document.body.classList.contains('entered') && !anyLayerOpen() && hoverMouse) {
    var best = null, bestD = Infinity, bx = 0, by = 0;
    for (var i = 0; i < clickGifts.length; i++) {
      projectV.copy(clickGifts[i].pos).project(camera);
      if (projectV.z > 1) continue;
      var sx = (projectV.x * 0.5 + 0.5) * window.innerWidth;
      var sy = (-projectV.y * 0.5 + 0.5) * window.innerHeight;
      var d = (sx - hoverMouse.x) * (sx - hoverMouse.x) + (sy - hoverMouse.y) * (sy - hoverMouse.y);
      if (d < bestD) { bestD = d; best = clickGifts[i]; bx = sx; by = sy; }
    }
    if (best && bestD < 26 * 26) {
      hovering = true;
      cornerFrame.style.display = 'block';
      cornerFrame.style.left = bx + 'px';
      cornerFrame.style.top = by + 'px';
      hoverGift = best;
    }
  }
  if (!hovering) {
    cornerFrame.style.display = 'none';
    hoverGift = null;
  }
  autoRotate = !hovering && !anyLayerOpen();
}

/* ============ 纯净沉浸模式（H）与高清截图（S） ============ */
var immersed = false;
function toggleImmersion() {
  immersed = !immersed;
  document.body.classList.toggle('immersed', immersed);
  if (immersed) { closeDrawer('tweakDrawer'); closeDrawer('albumDrawer'); }
}
function takeScreenshot() {
  var oldPR = pixelRatio();
  var w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(2);
  renderer.setSize(w, h);
  composer.setPixelRatio(2);
  composer.setSize(w, h);
  bloomPass.setSize(Math.floor(w * 2), Math.floor(h * 2));
  fxaaPass.material.uniforms.resolution.value.set(1 / (w * 2), 1 / (h * 2));
  composer.render();
  var a = document.createElement('a');
  a.download = 'christmas-tree-hd.png';
  a.href = renderer.domElement.toDataURL('image/png');
  a.click();
  renderer.setPixelRatio(oldPR);
  renderer.setSize(w, h);
  composer.setPixelRatio(oldPR);
  composer.setSize(w, h);
  bloomPass.setSize(Math.floor(w * oldPR), Math.floor(h * oldPR));
  fxaaPass.material.uniforms.resolution.value.set(1 / (w * oldPR), 1 / (h * oldPR));
  composer.render();
}
window.addEventListener('keydown', function (e) {
  var tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  var k = e.key.toLowerCase();
  if (k === 'h') { toggleImmersion(); }
  else if (k === 's') { takeScreenshot(); }
  else if (k === 'r') { replayGather(); }
});

/* ============ 圣诞倒计时 ============ */
function pad2(x) { return (x < 10 ? '0' : '') + x; }
function tickCountdown() {
  var now = new Date();
  var target = new Date(now.getFullYear(), 11, 25, 0, 0, 0);
  if (now > target) target = new Date(now.getFullYear() + 1, 11, 25, 0, 0, 0);
  var diff = Math.max(0, target - now);
  var d = Math.floor(diff / 86400000); diff -= d * 86400000;
  var hh = Math.floor(diff / 3600000); diff -= hh * 3600000;
  var mm = Math.floor(diff / 60000); diff -= mm * 60000;
  var ss = Math.floor(diff / 1000);
  $('cdD').textContent = pad2(d);
  $('cdH').textContent = pad2(hh);
  $('cdM').textContent = pad2(mm);
  $('cdS').textContent = pad2(ss);
}
tickCountdown();
setInterval(tickCountdown, 1000);

/* ============ 摄像头 + MediaPipe 手势（懒加载 · 断网仅提示） ============ */
var camVideo = $('camVideo');
var hands = null, handsBusy = false, handsFailed = false, handsLoaded = false;
var gestureNow = null, lastHandSend = 0;
function setGestureStatus(t) { var el = $('gestureStatus'); if (el) el.textContent = t; }
function startCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    var ct = $('camTag'); if (ct) ct.textContent = '摄像头不可用';
    setGestureStatus('摄像头不可用');
    return;
  }
  navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240, facingMode: 'user' }, audio: false })
    .then(function (stream) {
      camVideo.srcObject = stream;
      camVideo.play().then(initHands).catch(initHands);
    })
    .catch(function () {
      var ct2 = $('camTag'); if (ct2) ct2.textContent = '摄像头不可用';
      setGestureStatus('摄像头不可用');
    });
}
function initHands() {
  if (handsLoaded || handsFailed) return;
  setGestureStatus('手势引擎加载中…');
  var s = document.createElement('script');
  s.src = 'https://fastly.jsdelivr.net/npm/@mediapipe/hands/hands.js';
  s.onload = function () {
    try {
      hands = new window.Hands({
        locateFile: function (f) { return 'https://fastly.jsdelivr.net/npm/@mediapipe/hands/' + f; }
      });
      hands.setOptions({ maxNumHands: 1, modelComplexity: 1, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
      hands.onResults(onHandResults);
      handsLoaded = true;
      setGestureStatus('请将手放入画面');
    } catch (e) { handsFailed = true; setGestureStatus('手势引擎初始化失败'); }
  };
  s.onerror = function () { handsFailed = true; setGestureStatus('手势引擎需联网加载'); };
  document.head.appendChild(s);
}
function dist3(a, b) {
  var dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
function classifyGesture(lm) {
  if (!lm || lm.length < 21) return null;
  var wrist = lm[0];
  var handSize = dist3(wrist, lm[9]) || 0.001;
  function ext(tip, pip) { return dist3(lm[tip], wrist) > dist3(lm[pip], wrist) * 1.18; }
  var index = ext(8, 6), middle = ext(12, 10), ring = ext(16, 14), pinky = ext(20, 18);
  var n = (index ? 1 : 0) + (middle ? 1 : 0) + (ring ? 1 : 0) + (pinky ? 1 : 0);
  var pinch = dist3(lm[4], lm[8]) < handSize * 0.34;
  if (pinch && (middle || ring)) return 'pinch';
  if (n >= 4) return 'open';
  if (n <= 1) return 'fist';
  return null;
}
function setActiveGesture(g) {
  var items = document.querySelectorAll('.g-item');
  for (var i = 0; i < items.length; i++) {
    items[i].classList.toggle('active', items[i].getAttribute('data-g') === g);
  }
}
function setModeUI(mode) {
  setState(mode);
  for (var i = 0; i < segBtns.length; i++) {
    segBtns[i].classList.toggle('active', segBtns[i].getAttribute('data-mode') === mode);
  }
}

/* ---- 手势连续量（掌旋转 / 远近缩放 / 捏合摘照片） ---- */
var palmX = 0.5, palmY = 0.5, handSpan = 0, handLive = false;
var palmPrevX = null, zoomBaseSpan = null, zoomBaseDist = null;
var pickedPhoto = null;
var gesturePulse = 0;
var _pickRay = new THREE.Raycaster();
var _pickNdc = new THREE.Vector2();
var _pickTmp = new THREE.Vector3();
var _pickSub = new THREE.Vector3();
var _pickCross = new THREE.Vector3();
var _pickDir = new THREE.Vector3();
function distToRaySq(origin, dir, p) {
  _pickSub.subVectors(p, origin);
  var t = _pickSub.dot(dir);
  if (t < 0) return _pickSub.lengthSq();
  _pickDir.copy(dir).multiplyScalar(t);
  _pickCross.subVectors(_pickSub, _pickDir);
  return _pickCross.lengthSq();
}
/* 掌心指向的照片：射线最近者（容差 0.55 世界单位，更易命中） */
function palmToPhoto() {
  _pickNdc.set(palmX * 2 - 1, -(palmY * 2 - 1));
  _pickRay.setFromCamera(_pickNdc, camera);
  var best = null, bestD = 0.55 * 0.55;
  for (var i = 0; i < photos.length; i++) {
    var p = photos[i];
    if (!p.visible || p === pickedPhoto) continue;
    p.getWorldPosition(_pickTmp);
    var d = distToRaySq(_pickRay.ray.origin, _pickRay.ray.direction, _pickTmp);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}
function releasePhoto() { pickedPhoto = null; }
function updateGestureProbe(g, lm) {
  var el = $('gestureProbe');
  if (!el) return;
  if (!lm) { el.textContent = '等待手势…'; return; }
  var te = handSpan ? dist3(lm[4], lm[8]) / handSpan : 0;
  el.textContent = '手势 ' + (g || '—') + ' · 捏合 ' + te.toFixed(2) + ' · 掌心X ' + palmX.toFixed(2) + ' · 镜头 ' + distance.toFixed(1);
}
document.addEventListener('keydown', function (e) {
  if ((e.key || '').toLowerCase() === 'g') {
    var el2 = $('gestureProbe');
    if (el2) el2.classList.toggle('off');
  }
});
function onHandResults(results) {
  var lm = results.multiHandLandmarks && results.multiHandLandmarks.length ? results.multiHandLandmarks[0] : null;
  var g = null;
  if (lm && lm.length >= 21) {
    g = classifyGesture(lm);
    setGestureStatus('手势识别中');
    handSpan = dist3(lm[0], lm[9]) || 0.001;
    palmX = 1 - lm[8].x;
    palmY = lm[8].y;
    handLive = true;
    if (g === 'open') {
      /* 掌左右平移 → 树旋转；手远近 → 缩放（首次掌宽为基准） */
      if (palmPrevX === null) palmPrevX = palmX;
      yaw += (palmX - palmPrevX) * 2.4;
      palmPrevX = palmX;
      if (zoomBaseSpan === null) { zoomBaseSpan = handSpan; zoomBaseDist = distance; }
      var kk = clamp(Math.pow(handSpan / zoomBaseSpan, 1.25), 0.55, 1.8);
      distance += (clamp(zoomBaseDist / kk, 5.5, 17) - distance) * 0.12;
    } else {
      palmPrevX = null; zoomBaseSpan = null;
    }
    updateGestureProbe(g, lm);
  } else {
    handLive = false;
    palmPrevX = null; zoomBaseSpan = null;
    setGestureStatus('请将手放入画面');
    updateGestureProbe(null, null);
  }
  var cb = $('cameraBox');
  if (cb) cb.classList.toggle('live', !!g);
  if (g !== gestureNow) {
    gestureNow = g;
    setActiveGesture(g);
    if (g === 'pinch') {
      /* 捏合：指向树上照片 → 摘下放大；否则打开暗房影集 */
      var hit = palmToPhoto();
      if (hit) pickedPhoto = hit;
      else openDrawer('albumDrawer');
    } else if (g === 'fist') {
      setModeUI('tree');
    } else {
      releasePhoto();
    }
  }
}
$('camToggle').addEventListener('click', function (e) {
  e.stopPropagation();
  var box = $('cameraBox');
  box.classList.toggle('collapsed');
  this.textContent = box.classList.contains('collapsed') ? '⌄' : '⌃';
  this.title = box.classList.contains('collapsed') ? '展开' : '收起';
});
if (IS_TOUCH) {
  var hb = $('hintbar');
  if (hb) hb.textContent = '滑动旋转 · 双指缩放 · 长按让星光绽放';
}
if (IS_MOBILE) {
  var cb2 = $('cameraBox');
  if (cb2) {
    cb2.classList.add('collapsed');
    var ct3 = $('camToggle');
    if (ct3) { ct3.textContent = '⌄'; ct3.title = '展开'; }
  }
}

/* ============ resize ============ */
function applySize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setPixelRatio(pixelRatio());
  composer.setSize(window.innerWidth, window.innerHeight);
  bloomPass.setSize(Math.floor(window.innerWidth * pixelRatio()), Math.floor(window.innerHeight * pixelRatio()));
  fxaaPass.material.uniforms.resolution.value.set(1 / (window.innerWidth * pixelRatio()), 1 / (window.innerHeight * pixelRatio()));
  if (titleBuilt) buildTitle();
}
window.addEventListener('resize', applySize);

/* ============ 主循环 ============ */
var clock = new THREE.Clock();
var meteorTimer = 4, fwTimer = 3, accTick = 0;
var beatK = 0;
function animate() {
  requestAnimationFrame(animate);
  var dt = Math.min(clock.getDelta(), 0.05);
  var t = clock.elapsedTime;

  if (!introDone) {
    introT += dt;
    if (introT >= 4.8) introDone = true;
    if (introT >= 4.4 && !hintShown && !introGone) {
      hintShown = true;
      introHintEl.textContent = soundBlocked ? '点击任意处 · 进入并开启音乐' : '点击任意处 · 进入璀璨圣诞树';
      introHintEl.classList.add('on');
    }
    introEl.style.background = 'rgba(0,0,0,' + (1 - ss(0.3, 1.9, introT)) + ')';
    updateGiftsIntro();
  }
  if (introDone && introGone) {
    titleFade = Math.min(1, titleFade + dt / 1.2);
  }

  /* 音乐节拍 */
  if (playing && currentTrack === 'synth') {
    musicT += dt;
    scheduleMusic();
    beatUnit = BEAT_BASE * tweak.tempo * 0.5;
    var ph = (musicT % beatUnit) / beatUnit;
    beatK = Math.exp(-ph * 5) * (playing ? 1 : 0);
  } else if (playing && currentTrack === 'custom') {
    beatK = Math.max(0, Math.sin(t * 2.1)) * 0.5;
  } else {
    beatK = 0;
  }
  var ml = readMusicLevel();

  /* 主题推进 */
  if (themeFlow) {
    themePos += dt * flowSpeed;
  } else if (Math.abs(themeTarget - themePos) > 0.001) {
    var step = dt * 0.9;
    if (themeTarget > themePos) themePos = Math.min(themeTarget, themePos + step);
    else themePos = Math.max(themeTarget, themePos - step);
  }
  if (themePos >= 5) themePos -= 5;
  if (themePos < 0) themePos += 5;
  accTick += dt;
  if (accTick > 0.1) {
    accTick = 0;
    updateThemeBlend();
    var curIdx = Math.round(themePos) % 5;
    for (var ti = 0; ti < themeChipEls.length; ti++) {
      themeChipEls[ti].classList.toggle('active', parseInt(themeChipEls[ti].getAttribute('data-theme'), 10) === curIdx);
    }
  }

  var ramp = introRamp();
  for (var um = 0; um < themedMats.length; um++) {
    var U2 = themedMats[um].userData.uniforms;
    U2.uTime.value = t;
    U2.uWaveMode.value = waveMode;
    U2.uBeat.value = beatK;
    themedMats[um].emissiveIntensity = themedMats[um].userData.baseIntensity * ramp;
  }
  if (needleMat) needleMat.opacity = 0.16 * ss(2.6, 3.6, introT);
  if (gemMesh) gemGroup.scale.setScalar(ss(2.9, 4.0, introT));
  if (auroraMat) {
    auroraMat.uniforms.uTime.value = t;
    auroraMat.uniforms.uOpacity.value = tweak.aurora * ss(3.0, 4.6, introT);
  }
  snow.material.opacity = 0.8 * tweak.snow;

  var alpha = 1 - Math.exp(-dt * 4.2);
  for (var i = 0; i < treeSystems.length; i++) updateTreeSystem(treeSystems[i], t, dt, alpha);

  /* 按住绽放 + 手势脉冲（掌/捏合时星光涌起） */
  holdBloom += ((holdActive ? 1 : 0) - holdBloom) * Math.min(1, dt * 5);
  gesturePulse += (((gestureNow === 'open' || gestureNow === 'pinch') ? 1 : 0) - gesturePulse) * Math.min(1, dt * 4);
  bloomPass.strength = curTheme.bloom * tweak.bloom * (1 + holdBloom * 0.55 + gesturePulse * 0.3 + ml * 0.4);

  /* 星核：随音乐绽放（旋转 + 膨胀 + 光芒增强） */
  var starRamp = ss(2.8, 4.3, introT);
  starGroup.starMat.emissiveIntensity = (2.0 + 0.5 * Math.sin(t * 1.1) + 0.3 * beatK + ml * 1.8) * (0.25 + 0.75 * starRamp) * (1 + holdBloom * 0.6 + gesturePulse * 0.3);
  starGroup.starHalo.material.opacity = (0.26 + 0.08 * Math.sin(t * 1.1) + 0.1 * beatK + ml * 0.28) * starRamp;
  starGroup.starMesh.scale.setScalar((1 + Math.sin(t * 3) * 0.05 + ml * 0.32) * starRamp);
  starGroup.starHalo.scale.setScalar(starRamp * 0.6 * (1 + ml * 0.3));
  starGroup.god.material.opacity = 0.55 * starRamp * (0.8 + 0.2 * beatK + ml * 0.35);
  starGroup.starMesh.lookAt(camera.position);
  starGroup.starMesh.rotateY(dt * 0.8);

  /* 浑仪星环 */
  var ringRamp = ss(3.1, 4.2, introT);
  for (var r0 = 0; r0 < ringItems.length; r0++) {
    var rm = ringItems[r0];
    rm.ang += rm.sp * dt;
    rm.g.children[1].position.set(Math.cos(rm.ang) * rm.r, Math.sin(rm.ang) * rm.r, 0);
    rm.g.scale.setScalar(ringRamp);
  }
  ringGroup.rotation.y += dt * 0.02;
  ringGroup.position.y = 0.5 * ringRamp;

  /* 丝带 */
  ribbonRamp = ss(1.2, 3.6, introT);
  for (var rb0 = 0; rb0 < ribbons.length; rb0++) {
    var rb = ribbons[rb0];
    var spd = [0.1, -0.08, 0.13, -0.09][rb0];
    rb.rotation.y += spd * dt;
    rb.material.opacity = 0.6 * ribbonRamp * (1 + 0.15 * beatK);
  }
  applyAccentVisuals(accentColor());

  /* 地面 */
  var gndRamp = ss(1.8, 3.2, introT);
  groundMat.uniforms.uOpacity.value = 0.92 * gndRamp;
  groundGroup.rotation.y += dt * 0.02;
  if (reflector) reflector.visible = gndRamp > 0.05;

  /* 宝石自旋 */
  gemGroup.rotation.y += dt * 0.03;

  /* 彗星 */
  var a1 = t * 0.15, a2 = t * 0.11 + 2.4;
  cometGroup1.position.set(Math.cos(a1) * 5.5, 3.2 + Math.sin(t * 0.4) * 0.5, Math.sin(a1) * 5.5);
  cometGroup2.position.set(Math.cos(a2) * 7, 3.9 + Math.cos(t * 0.3) * 0.5, Math.sin(a2) * 7);
  cometGroup1.lookAt(orbitTarget);
  cometGroup2.lookAt(orbitTarget);

  /* 流星 / 烟花 */
  meteorTimer -= dt;
  if (meteorTimer <= 0) { spawnMeteor(); meteorTimer = 7 + Math.random() * 7; }
  updateMeteors(dt);
  if (tweak.fireworks) {
    fwTimer -= dt;
    if (fwTimer <= 0) { spawnFirework(); fwTimer = 8 + Math.random() * 5; }
  }
  updateFireworks(dt);

  updateBalls(t, dt);
  updatePhotos(t, dt);
  updateSnow(t, dt);
  updateLanterns(dt);
  updateTitle(t, dt);
  updateGiftHover();
  pointLight.intensity = 0.55 + Math.sin(t * 3.1) * 0.1 + beatK * 0.3 + ml * 0.9 + gesturePulse * 0.25;
  giftGroup.scale.setScalar(1 + ml * 0.18 + gesturePulse * 0.08);
  ballGroup.scale.setScalar(1 + ml * 0.18 + gesturePulse * 0.08);

  if (autoRotate && !dragging && !holdActive) yaw += dt * 0.35;
  updateCamera();

  /* 手势识别（MediaPipe，节流 120ms） */
  if (hands && handsLoaded && !handsFailed && camVideo && camVideo.readyState >= 2 && !handsBusy) {
    var nowMs = performance.now();
    if (nowMs - lastHandSend > 120) {
      lastHandSend = nowMs;
      handsBusy = true;
      hands.send({ image: camVideo }).then(function () { handsBusy = false; }).catch(function () { handsBusy = false; });
    }
  }
  composer.render();
}
animate();
window.__treeDbg = function () {
  var sys0 = treeSystems[0];
  var out = {
    main: colorState.main,
    themePos: themePos,
    i0: Math.floor(themePos) % 5,
    f: themePos - Math.floor(themePos),
    hasInstColor: !!(sys0 && sys0.mesh.instanceColor)
  };
  if (out.hasInstColor) {
    var arr = sys0.mesh.instanceColor.array;
    var bc = sys0.baseCol;
    var id = Math.round(bc[0] * 7);
    out.instSample = Array.prototype.slice.call(arr, 0, 12);
    out.baseSample = Array.prototype.slice.call(bc, 0, 12);
    out.id0 = id;
    var A = THEMES[out.i0], B = THEMES[(out.i0 + 1) % 5];
    out.palA0 = A.pal[id].slice();
    out.palB0 = B.pal[id].slice();
    out.br0 = bc[1];
  }
  if (themedMats[0] && themedMats[0].defines) out.defines = themedMats[0].defines;
  if (themedMats[0]) out.matCount = themedMats.length;
  out.dbgInitSample = sys0.dbgInitSample;
  if (themedMats[0] && themedMats[0].userData.shader) {
    var vs = themedMats[0].userData.shader.vertexShader;
    var i2 = vs.lastIndexOf('vInstColor');
    out.vertSnippet = vs.slice(Math.max(0, i2 - 400), i2 + 220);
    var i3 = vs.indexOf('#ifdef USE_INSTANCING_COLOR');
    out.instancingDefineInTemplate = i3 >= 0;
    out.templateHasUSE_INSTANCING = vs.indexOf('USE_INSTANCING') >= 0;
  }
  repaintTree();
  out.instSample_after = Array.prototype.slice.call(sys0.mesh.instanceColor.array, 0, 12);
  return out;
};
window.__pickPhoto = function (i) { pickedPhoto = photos[parseInt(i, 10) || 0] || null; };
window.__releasePhoto = function () { releasePhoto(); };
window.__gestureSim = function (g) {
  if (g === 'open') {
    palmX = 0.5; palmY = 0.5; handSpan = 0.3; handLive = true;
    if (gestureNow !== 'open') {
      gestureNow = 'open';
      setActiveGesture('open');
      if (palmPrevX === null) palmPrevX = palmX;
      if (zoomBaseSpan === null) { zoomBaseSpan = handSpan; zoomBaseDist = distance; }
    }
  } else if (g === 'pinch') {
    var hit = palmToPhoto();
    if (gestureNow !== 'pinch') {
      gestureNow = 'pinch';
      setActiveGesture('pinch');
      if (hit) pickedPhoto = hit; else openDrawer('albumDrawer');
    }
  } else {
    if (gestureNow === 'pinch') releasePhoto();
    gestureNow = null;
    palmPrevX = null; zoomBaseSpan = null;
    setActiveGesture(null);
  }
};

/* 加载画面淡出 */
setTimeout(function () { $('loading').classList.add('hide'); }, 1100);
if (SKIP_INTRO) document.body.classList.add('entered');

/* 字体就绪后重建粒子标题（离线用系统衬线） */
try {
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { buildTitle(); });
  }
} catch (e) { }
setTimeout(function () { if (!titleBuilt) buildTitle(); }, 600);
buildTitle();

/* 顶部功能条按钮 */
$('btnShot').addEventListener('click', takeScreenshot);
$('btnImmerse').addEventListener('click', toggleImmersion);
$('themeBtn').addEventListener('click', function () {
  var cur = Math.floor(themePos) % 5;
  themeTarget = themePos + 1;
  themeFlow = false;
  $('flowToggle').textContent = '流光轮换 · 关';
  $('flowToggle').classList.remove('on');
  this.textContent = '主题 · ' + THEMES[(cur + 1) % 5].name;
});
$('waveBtn').addEventListener('click', function () {
  waveMode = (waveMode + 1) % 5;
  for (var i = 0; i < waveChips.length; i++) waveChips[i].classList.toggle('active', waveChips[i].getAttribute('data-wave') == waveMode);
  var names = ['关', '上行', '下行', '螺旋', '呼吸'];
  this.textContent = '光浪 · ' + names[waveMode];
});
})();
