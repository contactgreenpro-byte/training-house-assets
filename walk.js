// Training house walk (2026-09-08). Loads the six house GLBs, drops every default placement from placements.json at its socket
// (socket world matrix x rotY(yaw) x translate(offset)), loads the four pipe layers, and lets you walk through it with pointer
// lock controls. Collision is a handful of rays against the col_ meshes; the floor is a ray straight down. Plain three r128 global build.
(function () {
  const T = THREE;
  const FT = 0.3048;
  let HOUSE_FIRST = ['house_site', 'house_floor1', 'house_attic', 'house_crawl'], HOUSE_REST = ['house_furniture', 'house_framing'];     // round 60: what you need to stand in the house, and what can arrive behind you
  let bootFinished; const bootDone = new Promise(r => { bootFinished = r; });
  const HOUSE_FILES = ['house_site', 'house_floor1', 'house_attic', 'house_crawl', 'house_furniture', 'house_framing'];     // framing: attic joists, batts, rafters and headers (build_framing.py)
  let PIPE_FILES = ['pipes_supply', 'pipes_dwv', 'pipes_gas', 'pipes_hvac', 'pipes_alternates'];     // the alternates file was never loaded at all, so its runs did not exist in any layout
  // round 99 (speed lever 1, SPEED_2026-10-01.md 4.7): a layer may ship as PARTS, one file per layout tag plus a common one, listed in
  // pipes_groups.json (tools/gltf_pack/split_layers.mjs writes it at publish time). A layout fetches a layer's common part and every part
  // whose tag inConfig() accepts; the parts load under one Group per layer, so everything that walks `pipes` or toggles a layer is
  // unchanged. No manifest, or a layer missing from it: that layer is fetched whole, as before. pipeParts holds the file stems loaded.
  let PIPE_GROUPS = null, J_groups = null; const pipeParts = new Set();
  // round 109: smoke_test.json for the house that is up (SMOKE), and its fetch in flight (J_smoke); see the smoke test section
  let SMOKE = null, J_smoke = null;
  // r100a4zc (Jake 2026-12-01, check mode): a check link from Comms puts the tech in front of one unit with a scenario's faults on it.
  // The shell reads the scenario (scenarios/<id>.json) and hands walk.js what it needs before it runs, as window.__WALK_CHECK: the
  // unit's placement (it stands in for the placements named in replaces) and house pipe nodes to hide (house_hide, regular expressions
  // on node names: the gas tank layout's gas drop and flue when an electric tank stands on its stand). No __WALK_CHECK: none of the
  // check lines below does anything.
  const CHECK = window.__WALK_CHECK || null;
  const CHECK_HIDE = ((CHECK && CHECK.house_hide) || []).map(s_ => new RegExp(s_));
  function checkHides(o) { return CHECK_HIDE.length > 0 && CHECK_HIDE.some(r_ => r_.test(nodeName(o))); }
  const MODEL_DIRS = ['../models/', './little/', './'];
  const status = document.getElementById('status'), loadEl = document.getElementById('load'), labelEl = document.getElementById('label');
  const view = document.getElementById('view');
  const renderer = new T.WebGLRenderer({ antialias: true }); const PHONE = matchMedia('(pointer: coarse)').matches; let sharp = Math.min(devicePixelRatio, PHONE ? 1.75 : 2); const SHARPEST = sharp; renderer.setPixelRatio(sharp);
  // 2026-12-29 (Jake, on his phone: "the app's a little laggy now"): when pictures come too slowly it draws fewer dots, a quarter step at a time, and takes them back when there is time to spare
  const pace = { n: 0, slow: 0, quick: 0, last: 0 };
  function keepPace(ms) {
    if (ms > 250 || document.hidden) return; pace.n++; if (ms > 38) pace.slow++; if (ms < 19) pace.quick++; if (pace.n < 60) return;
    const least = Math.min(1, SHARPEST), was = sharp, t = performance.now(); if (pace.slow > 40 && sharp > least) sharp = Math.max(least, sharp - 0.25); else if (pace.quick > 56 && sharp < SHARPEST && t - pace.last > 20000) sharp = Math.min(SHARPEST, sharp + 0.25);
    pace.n = pace.slow = pace.quick = 0; if (sharp !== was) { pace.last = t; renderer.setPixelRatio(sharp); renderer.setSize(innerWidth, innerHeight); }
  } renderer.setSize(innerWidth, innerHeight); renderer.outputEncoding = T.sRGBEncoding; view.appendChild(renderer.domElement);
  // 2026-12-28: a real sky (deep blue overhead, haze at the horizon, a few clouds) drawn once into a picture. The haze is the fog's own colour, so
  // the far land and the tree line fade into it with no edge.
  const HAZE = 0xc3d6e6;
  const scene = new T.Scene(); scene.background = new T.Color(HAZE); scene.fog = new T.Fog(HAZE, 70, 190);
  function skyPicture() {
    const W = 1536, H = 768, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, H / 2); gr.addColorStop(0, '#3f78bd'); gr.addColorStop(0.45, '#74a5d8'); gr.addColorStop(0.85, '#b1cce4'); gr.addColorStop(1, '#c3d6e6');
    g.fillStyle = '#c3d6e6'; g.fillRect(0, 0, W, H); g.fillStyle = gr; g.fillRect(0, 0, W, H / 2);
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 24; k++) {     // clouds: heaps of soft puffs, flat underneath, smaller and flatter toward the horizon; each drawn again a turn over so the seam never cuts one
      const cx = rnd() * W, up = 0.12 + 0.62 * rnd(), cy = H / 2 * (1 - up), size = 22 + 70 * up * rnd(), n = 16 + Math.floor(rnd() * 14);
      for (let i = 0; i < n; i++) {
        const t = rnd() * 2 - 1, px = cx + t * size * 2.1, r = size * (0.22 + 0.36 * rnd()) * (1 - 0.55 * Math.abs(t)), py = cy - r * 0.45 * rnd();
        for (const ox of [-W, 0, W]) {
          if (px + ox < -200 || px + ox > W + 200) continue;
          const q = g.createRadialGradient(px + ox, py, 0, px + ox, py, r); q.addColorStop(0, 'rgba(255,255,255,0.30)'); q.addColorStop(0.6, 'rgba(250,252,255,0.13)'); q.addColorStop(1, 'rgba(245,249,255,0)');
          g.fillStyle = q; g.save(); g.translate(0, py); g.scale(1, 0.55); g.translate(0, -py); g.beginPath(); g.arc(px + ox, py, r, 0, 6.3); g.fill(); g.restore();
        }
      }
    }
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.generateMipmaps = false; t.minFilter = T.LinearFilter; return t;
  }
  // The picture is on a dome that goes where the camera goes. As the scene's own background three.js left flat wedges in it, depending on where you looked.
  const skyDome = new T.Mesh(new T.SphereGeometry(40, 48, 24), new T.MeshBasicMaterial({ map: skyPicture(), side: T.BackSide, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
  skyDome.name = 'sky_dome'; skyDome.frustumCulled = false; skyDome.renderOrder = -1000; skyDome.raycast = () => { }; scene.add(skyDome);
  skyDome.onBeforeRender = function (r, s, cam) { this.matrixWorld.makeTranslation(cam.matrixWorld.elements[12], cam.matrixWorld.elements[13], cam.matrixWorld.elements[14]); };
  // Round 20: metals need something to reflect. Chrome and brass (metalness 1) rendered BLACK here, which is what Jake read as a
  // black thing stubbed up on the sink deck (the air gap and the RO faucet). A soft room: a graded sky sphere and four white
  // panels, prefiltered once into scene.environment.
  (() => {
    const pm = new T.PMREMGenerator(renderer), env = new T.Scene();
    const sg = new T.SphereGeometry(40, 32, 16), cols = [], pa = sg.attributes.position;
    for (let i = 0; i < pa.count; i++) { const t = (pa.getY(i) / 40 + 1) / 2; cols.push(0.22 + 0.22 * t, 0.24 + 0.22 * t, 0.28 + 0.24 * t); }
    sg.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
    env.add(new T.Mesh(sg, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })));
    { const f = new T.Mesh(new T.CircleGeometry(38, 40), new T.MeshBasicMaterial({ color: 0x2c2a27 })); f.rotation.x = -Math.PI / 2; f.position.y = -7; env.add(f); }
    for (const [x, y, z, w, h, c] of [[-24, 5, 9, 4, 13, 0xffffff], [-24, 5, -3, 4, 13, 0xffffff], [25, 2, -8, 9, 3, 0xe9d8bd], [6, 19, 4, 13, 2.2, 0xffffff], [-6, 19, -7, 13, 2.2, 0xffffff]]) { const p = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: c })); p.position.set(x, y, z); p.lookAt(0, 0, 0); env.add(p); }
    for (const [x, z] of [[20, 0], [-20, 0], [0, 20], [0, -20]]) { const p = new T.Mesh(new T.PlaneGeometry(9, 7), new T.MeshBasicMaterial({ color: 0xffffff })); p.position.set(x, 11, z); p.lookAt(0, 6, 0); env.add(p); }
    scene.environment = pm.fromScene(env, 0.04).texture;
  })();
  // The environment is for the METALS. It lit every painted wall and floor as well (Jake: stupid washed out and bright), so
  // a material only takes it in proportion to its metalness; matte things keep the sun and the fixtures they had.
  // 2026-12-28: mirrors that reflect. Every glass (material mat_mirror*, and the framed one in the foyer) gets a sheet that shows the room from the
  // other side. Only ONE is drawn at a time: the nearest you stand in front of, within 4.5 m and in view, every other frame at 512 px. A
  // mirror nobody is looking at costs nothing.
  const mirrors = [], MR = { rt: null, cam: new T.PerspectiveCamera(), tick: 0, on: null };
  function mirrorSheet(host, geo, pos, normal) {
    const m = new T.ShaderMaterial({ uniforms: { pic: { value: null }, tm: { value: new T.Matrix4() } },
      vertexShader: 'uniform mat4 tm; varying vec4 q; void main() { vec4 w = modelMatrix * vec4(position, 1.0); q = tm * w; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'uniform sampler2D pic; varying vec4 q; void main() { gl_FragColor = vec4(texture2DProj(pic, q).rgb * vec3(0.93, 0.96, 0.95), 1.0); }' });
    const s = new T.Mesh(geo, m); s.name = 'mirror_sheet'; s.position.copy(pos); s.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), normal); s.visible = false; s.raycast = () => { }; host.add(s); mirrors.push(s);
  }
  function findMirrors(root) {
    root.traverse(o => {
      if (!o.isMesh || Array.isArray(o.material) || !o.material || o.children.some(c => c.name === 'mirror_sheet')) return;
      const n = o.material.name || '', kit = /ornate_mirror/.test(n); if (!kit && !/^mat_mirror/.test(n)) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox, d = b.getSize(new T.Vector3()), c = b.getCenter(new T.Vector3());
      if (kit) {     // the arched one: the glass inside its frame, square at the bottom, half an oval on top
        const w = 0.212, sh = new T.Shape(); sh.moveTo(-w, 0.035); sh.lineTo(w, 0.035); sh.lineTo(w, 0.545); sh.absellipse(0, 0.545, w, 0.150, 0, Math.PI, false); sh.lineTo(-w, 0.035);
        const r = new T.Raycaster(new T.Vector3(0, 0.3, 1).applyMatrix4(o.matrixWorld), new T.Vector3(0, 0, -1).transformDirection(o.matrixWorld)), h = r.intersectObject(o, false)[0];
        mirrorSheet(o, new T.ShapeGeometry(sh, 24), new T.Vector3(0, 0, (h ? o.worldToLocal(h.point.clone()).z : b.max.z) + 0.004), new T.Vector3(0, 0, 1)); return;
      }
      const ax = d.x < d.y && d.x < d.z ? 'x' : d.z < d.y ? 'z' : null; if (!ax) return; const wide = ax === 'x' ? d.z : d.x; if (wide * d.y < 0.15) return;
      // the front is the side the vanity (the rest of its own model) stands on; a mirror on its own faces its +
      const box = new T.Box3(); if (o.parent) for (const k of o.parent.children) if (k.isMesh && k !== o) { if (!k.geometry.boundingBox) k.geometry.computeBoundingBox(); box.union(k.geometry.boundingBox); }
      const mid = box.isEmpty() ? c[ax] + 1 : box.getCenter(new T.Vector3())[ax], sg = Math.abs(mid - c[ax]) < 0.05 || mid > c[ax] ? 1 : -1, nv = new T.Vector3(); nv[ax] = sg;
      const at = c.clone(); at[ax] = (sg > 0 ? b.max[ax] : b.min[ax]) + sg * 0.0015; mirrorSheet(o, new T.PlaneGeometry(wide, d.y), at, nv);
    });
  }
  const _mp = new T.Vector3(), _mn = new T.Vector3(), _mc = new T.Vector3(), _mv = new T.Vector3(), _ml = new T.Vector3(), _mq = new T.Matrix4(), _mpl = new T.Plane(), _m4 = new T.Vector4(), _mk = new T.Vector4(), _mf = new T.Frustum(), _ms = new T.Sphere();
  function mirrorsDraw() {
    if (!mirrors.length || (MR.tick++ & 1)) return;
    camera.updateMatrixWorld(); _mc.setFromMatrixPosition(camera.matrixWorld); _mf.setFromProjectionMatrix(_mq.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); let best = null, bd = 4.5;
    for (let i = mirrors.length - 1; i >= 0; i--) {
      const s = mirrors[i]; let top = s, vis = true; while (top.parent) { top = top.parent; if (!top.visible) vis = false; } if (top !== scene) { if (!s.userData.gone) s.userData.gone = performance.now(); else if (performance.now() - s.userData.gone > 60000) mirrors.splice(i, 1); continue; } s.userData.gone = 0; if (!vis) continue;
      _mp.setFromMatrixPosition(s.matrixWorld); const d = _mp.distanceTo(_mc); if (d >= bd) continue; _mn.set(0, 0, 1).transformDirection(s.matrixWorld); if (_mv.subVectors(_mc, _mp).dot(_mn) < 0.05) continue; _ms.set(_mp, 0.6); if (!_mf.intersectsSphere(_ms)) continue; best = s; bd = d;
    }
    if (MR.on && MR.on !== best) MR.on.visible = false; MR.on = best; if (!best) return;
    if (!MR.rt) { MR.rt = new T.WebGLRenderTarget(512, 512, { minFilter: T.LinearFilter, magFilter: T.LinearFilter, format: T.RGBAFormat }); MR.rt.texture.encoding = renderer.outputEncoding; }
    // the camera on the other side of the glass, and its near plane 4 mm in front of the glass, or the mirror shows its own back
    const v = MR.cam; _mp.setFromMatrixPosition(best.matrixWorld); _mn.set(0, 0, 1).transformDirection(best.matrixWorld); _mv.subVectors(_mp, _mc).reflect(_mn).negate().add(_mp); camera.getWorldDirection(_ml).add(_mc); const tg = _ml.subVectors(_mp, _ml).reflect(_mn).negate().add(_mp);
    v.position.copy(_mv); v.up.set(0, 1, 0).applyQuaternion(camera.quaternion).reflect(_mn); v.lookAt(tg); v.far = camera.far; v.updateMatrixWorld(); v.matrixWorldInverse.copy(v.matrixWorld).invert(); v.projectionMatrix.copy(camera.projectionMatrix);
    best.material.uniforms.tm.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    _mpl.setFromNormalAndCoplanarPoint(_mn, _ml.copy(_mp).addScaledVector(_mn, 0.004)).applyMatrix4(v.matrixWorldInverse); _m4.set(_mpl.normal.x, _mpl.normal.y, _mpl.normal.z, _mpl.constant); const P = v.projectionMatrix.elements;
    _mk.set((Math.sign(_m4.x) + P[8]) / P[0], (Math.sign(_m4.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); _m4.multiplyScalar(2 / _m4.dot(_mk)); P[2] = _m4.x; P[6] = _m4.y; P[10] = _m4.z + 1; P[14] = _m4.w;
    best.visible = false; const was = renderer.getRenderTarget(); const held = camera.children.filter(c => c.visible && !c.isLight); for (const c of held) c.visible = false; renderer.setRenderTarget(MR.rt); renderer.clear(); renderer.render(scene, v); renderer.setRenderTarget(was); for (const c of held) c.visible = true;     // the gloves hang on the camera: two loose hands in the glass look wrong
    best.material.uniforms.pic.value = MR.rt.texture; best.visible = true;
  }
  // 2026-12-29 (Jake: "make pipes look like pipe, give it the shiny"): what a pipe, a valve or a fixture is made of decides how it shines, in one place for every building: [name, metal, roughness, how much
  // of the room it mirrors, its colour when the file's own was mixed for a duller finish]. Bare metal mirrors; plastic and enamel have a soft sheen; paint and wood are left alone.
  const FINISH = [
    [/copper/, 1, 0.24, 1.25, 0xe08a5c], [/brass|gold/, 1, 0.27, 1.2, 0xdcae58], [/chrome|polished|mirror_steel/, 1, 0.07, 1.25, 0xdfe2e6], [/nickel/, 1, 0.24, 1.1, 0], [/bronze/, 0.8, 0.38, 0.9, 0],
    [/stainless|brushed|steel/, 1, 0.31, 1.05, 0], [/galv|alu|conduit/, 0.9, 0.42, 1, 0], [/cpvc|pvc|abs_|pex/, 0, 0.27, 0.34, 0], [/porcelain|ceramic|vitreous|enamel|china/, 0, 0.1, 0.42, 0], [/cast_iron|iron|blackpipe|black_pipe/, 0.45, 0.46, 0.6, 0] ];
  const NOT_BARE = /paint|door|wall|roof|siding|sign|label|frame|sheet_music|counter|tile|floor|brick|wood|cloth|fabric|glass|water|ladder_far/;
  function finish(m) {
    const n = (m.name || '').toLowerCase(); if (m.userData.hpFinish || m.transparent || NOT_BARE.test(n)) return; m.userData.hpFinish = true;
    for (const [re, metal, rough, mirror, colour] of FINISH) if (re.test(n)) { m.metalness = metal; if (!m.roughnessMap) m.roughness = rough; m.envMapIntensity = mirror; if (colour && !m.map) m.color.lerp(new T.Color(colour).convertSRGBToLinear(), 0.7); return; }
  }
  function tuneMaterials(root) { findMirrors(root); root.traverse(o => { if (!o.isMesh) return; for (const m of (Array.isArray(o.material) ? o.material : [o.material])) { if (!m || m.envMapIntensity === undefined) continue; const k = m.metalness === undefined ? 0 : m.metalness; m.envMapIntensity = k > 0.5 ? 1.0 : 0.06 + 0.3 * k; finish(m); m.needsUpdate = true; } }); }
  const camera = new T.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 400);
  // Daylight, backed off from 0.9/0.9. Nothing here casts a shadow, so the sun reaches every interior surface as if
  // there were no roof, and at full strength it drowns anything the fixtures add. This is the level where a lit room
  // reads as lit and an unlit one still reads as a room.
  const sky = new T.HemisphereLight(0xdfe8f5, 0x5a5040, 0.52); scene.add(sky);
  const sun = new T.DirectionalLight(0xffffff, 0.72); sun.position.set(30, 60, 20); scene.add(sun);
  // 2026-12-28: the sun throws shadows on the YARD only (lawn, drive, walks, road, beds): the house, the trees and what stands outside throw them,
  // and nothing indoors takes one, so the rooms keep exactly the light above. The yard does not move, so the shadow picture is drawn once
  // when things have loaded or the layout changed (shadowsDirty), never every frame.
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
  sun.castShadow = true; { const px = PHONE ? 2048 : 4096; sun.shadow.mapSize.set(px, px); } sun.shadow.bias = -0.0007; sun.shadow.normalBias = PHONE ? 0.075 : 0.045;
  { const c = sun.shadow.camera; c.left = -40; c.right = 40; c.top = 40; c.bottom = -40; c.near = 1; c.far = 170; sun.position.set(30, 60, 24).add(new T.Vector3(0, 0, -2)); sun.target.position.set(0, 0, -2); scene.add(sun.target); }
  // 2026-12-29: a footing's top lay at the very height of the grass and the two flickered as a white strip along the wall, and a stoop's sides stopped level with it and let the sky through. Both go into the ground a little.
  function footIn(root) {
    root.updateMatrixWorld(true); const v = new T.Vector3(), low = [], sink = [];
    root.traverse(o => { if (o.isMesh && /^fix_footing/.test(o.name)) sink.push(o); else if (o.isMesh && /^floor_(oh_)?(back_)?stoop/.test(o.name)) low.push(o); });
    for (const o of sink) o.position.y -= 0.014;
    for (const o of low) { const p = o.geometry.attributes.position; let m = 1e9; for (let i = 0; i < p.count; i++) m = Math.min(m, v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).y);
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (v.y > m + 0.004) continue; v.y -= 0.05; o.worldToLocal(v); p.setXYZ(i, v.x, v.y, v.z); } p.needsUpdate = true; o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere(); }
  }
  const SHADE_ON = /^(floor_(lot|driveway|walkway|walkup|sidewalk|street|patch_lawn|terrain|porch|stoop)|site_(mow|beds)|trim_(road|sidewalk))/;
  const SHADE_FROM = /^(roof|wall_1_main|wall_crawl_stem|site_(tree|shrub|forest)|fix_(van|mailbox|porch|column|rail)|trim_(eave|rake|porch|corner)|porch|rail|gable|fix_play|site_play)/;
  // 2026-12-29 (Jake: "give it the right shadowing ... really make it pop"): the whole town takes the sun's shadow, not one yard. Where you are is where the shadow picture is taken (SHADE below).
  // A place's outside throws and takes one; what is inside its walls does neither (its roof shades it), and nothing smaller than a hand throws one.
  const LEAFY = /kit_bk_|leaf|leaves|tuft|grass_blade|needle/;
  function markPlace(root, inside) {
    if (inside) return; const s = new T.Vector3();
    root.traverse(o => { if (!o.isMesh || /^col_/.test(nodeName(o))) return; const m = [].concat(o.material)[0] || {}; if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); o.getWorldScale(s);
      o.castShadow = !m.transparent && o.geometry.boundingSphere.radius * Math.max(s.x, s.y, s.z) > 0.12; o.receiveShadow = !m.transparent && !LEAFY.test(m.name || ''); });
  }
  const SHADE = { x: 0, z: -2, half: 40 };
  // Out under the sky the sun is strong and warm and the shade is cool. Under a ceiling it goes back to the light the rooms were made in: nothing in a room takes the sun's shadow, so there it would only wash the walls out.
  const DAY = { t: 0, next: 0, roofed: false, ray: new T.Raycaster(), up: new T.Vector3(0, 1, 0), sunOut: new T.Color(0xfff0dc), sunIn: new T.Color(0xffffff), skyOut: new T.Color(0xcfe0f7), skyIn: new T.Color(0xdfe8f5) };
  function dayStep(dt) {
    if ((DAY.next -= dt) <= 0) { DAY.next = 0.35; DAY.ray.set(pos, DAY.up); DAY.ray.far = 12; const h = DAY.ray.intersectObjects(overhead, false)[0]; DAY.roofed = !!h && (h.distance < 3 || /^(ceil_|floor_)/.test(nodeName(h.object))); }
    const to = DAY.roofed ? 0 : 1; if (DAY.t === to) return; DAY.t += Math.max(-dt * 1.4, Math.min(dt * 1.4, to - DAY.t));
    sun.intensity = 0.72 + 0.53 * DAY.t; sky.intensity = 0.52 - 0.10 * DAY.t; sun.color.copy(DAY.sunIn).lerp(DAY.sunOut, DAY.t); sky.color.copy(DAY.skyIn).lerp(DAY.skyOut, DAY.t);
  }
  function shadeStep() {
    const d = Math.hypot(pos.x - SHADE.x, pos.z - SHADE.z); if (d < (pacing.v > 12 ? 20 : 11)) return;
    // a whole number of the shadow picture's own dots at a time, or every edge would crawl as it moves
    const k = 2 * SHADE.half / 2048 * 64; SHADE.x = Math.round(pos.x / k) * k; SHADE.z = Math.round(pos.z / k) * k;
    const y = pos.y - 1.5; sun.target.position.set(SHADE.x, y, SHADE.z); sun.position.set(SHADE.x + 30, y + 60, SHADE.z + 26); sun.target.updateMatrixWorld(); sun.updateMatrixWorld(); renderer.shadowMap.needsUpdate = true;
  }
  function markShadows(root, outdoors) {
    root.traverse(o => { if (!o.isMesh) return; const n = nodeName(o);
      if (SHADE_ON.test(n) || (o.parent && SHADE_ON.test(nodeName(o.parent)))) o.receiveShadow = true;
      else if (outdoors || SHADE_FROM.test(n) || (o.parent && SHADE_FROM.test(nodeName(o.parent)))) o.castShadow = true; });
    shadowsDirty();
  }
  let shadowT = 0; function shadowsDirty() { clearTimeout(shadowT); shadowT = setTimeout(() => { renderer.shadowMap.needsUpdate = true; }, 250); }
  // ------------------------------------------------------------ the fixtures are ON
  // The 12 ceiling fixtures and the 5 table lamps were shape only: a chrome canopy and a plain globe, nothing
  // emissive, and the whole scene had exactly two lights in it, so the rooms were lit like an open field and a
  // fixture read as a lump on the ceiling (Jake: "make them look lit, give some light to the room, the lamp on the
  // table can be on"). Blender ships the domes and the shades emissive now. The light itself comes from here.
  //
  // A fixed POOL of point lights, not one per fixture: three compiles a separate shader for every light count, so
  // adding and removing lights as you walk recompiles every material in the house and hitches. The pool size never
  // changes; the fixtures nearest you are assigned into it.
  const POOL = 8, fixtures = [], pool = [];
  for (let i = 0; i < POOL; i++) { const L = new T.PointLight(0xfff1da, 0, 9, 1.5); L.position.set(0, -60, 0); scene.add(L); pool.push(L); }
  let lightsOn = true;
  function collectFixtures() {
    const by = {};
    house.traverse(o => {
      if (!o.isMesh) return;
      const n = nodeName(o); if (!/^furn_(light|lamp)_/.test(n)) return;
      const f = by[n] || (by[n] = { name: n, ceiling: n.startsWith('furn_light_'), box: new T.Box3(), mats: [] });
      f.box.union(new T.Box3().setFromObject(o));
      for (const m of (Array.isArray(o.material) ? o.material : [o.material]))
        if (m && m.emissive && m.emissive.getHex() && f.mats.indexOf(m) < 0) f.mats.push(m);
    });
    for (const k in by) {
      const f = by[k], c = f.box.getCenter(new T.Vector3());
      // the emitter sits at the glass, not at the middle of the fitting: just under the dome, inside the shade
      c.y = f.ceiling ? f.box.min.y - 0.04 : f.box.max.y - 0.09;
      fixtures.push({ pos: c, ceiling: f.ceiling, mats: f.mats, name: f.name });
    }
  }
  function updateLights() {
    if (!lightsOn) { for (const L of pool) L.intensity = 0; return; }
    const near = fixtures.map(f => ({ f: f, d: f.pos.distanceTo(pos) })).sort((a, b) => a.d - b.d).slice(0, POOL);
    for (let i = 0; i < POOL; i++) {
      const L = pool[i], n = near[i];
      if (!n || n.d > 11) { L.intensity = 0; continue; }
      L.position.copy(n.f.pos);
      L.color.setHex(n.f.ceiling ? 0xfff0d6 : 0xffdfa8);
      // Short range on purpose. Nothing in this scene casts a shadow, so a fixture two rooms away shines straight
      // through the walls and they stack: in a small room like the laundry, four of them together blew the walls to
      // white. The reach is about one room.
      L.distance = n.f.ceiling ? 5.5 : 3.2;
      L.decay = n.f.ceiling ? 1.3 : 1.3;
      L.intensity = n.f.ceiling ? 0.52 : 0.38;
    }
  }
  const house = new T.Group(), pipes = new T.Group(), equip = new T.Group(); scene.add(house, pipes, equip);
  // 2026-12-29: three.js worked out where every one of nine thousand parts stands for every picture, moved or not, shown or not. Now only what is shown and has moved, or whose parent has.
  { const plain = T.Object3D.prototype.updateMatrixWorld, P = '_hpAt'; let tick_ = 1;
    const go = o => {
      if (!o.visible) return; if (o.updateMatrixWorld !== plain && o !== scene) { o.updateMatrixWorld(true); return; }
      let c = o[P]; if (!c) { c = { v: 0, pv: -1, p: null, a: new Float64Array(10).fill(NaN) }; Object.defineProperty(o, P, { value: c, enumerable: false, configurable: true, writable: true }); }
      const p = o.parent, pc = p && p[P], a = c.a, q = o.position, r = o.quaternion, s = o.scale; let ch = c.p !== p || (pc ? c.pv !== pc.v : !!p) || o.matrixWorldNeedsUpdate;
      if (o.matrixAutoUpdate) { if (a[0] !== q.x || a[1] !== q.y || a[2] !== q.z || a[3] !== r.x || a[4] !== r.y || a[5] !== r.z || a[6] !== r.w || a[7] !== s.x || a[8] !== s.y || a[9] !== s.z) { a[0] = q.x; a[1] = q.y; a[2] = q.z; a[3] = r.x; a[4] = r.y; a[5] = r.z; a[6] = r.w; a[7] = s.x; a[8] = s.y; a[9] = s.z; o.updateMatrix(); ch = true; } } else ch = true;
      if (ch) { if (p) o.matrixWorld.multiplyMatrices(p.matrixWorld, o.matrix); else o.matrixWorld.copy(o.matrix); o.matrixWorldNeedsUpdate = false; c.v = tick_++; c.p = p; c.pv = pc ? pc.v : 0; }
      const k = o.children; for (let i = 0; i < k.length; i++) go(k[i]);
    };
    scene.updateMatrixWorld = function (force) { if (force) plain.call(this, true); else go(this); }; }
  const colliders = [], floors = [], sockets = {}, waypoints = {}, houseByName = {}, layers = {}, labels = {};
  let placements = null, pipesMeta = null; const mixers = []; const flows = [];
  // Round 60 (Jake, on his phone: a minute and a half on "Building the house", "no one's going to use it"). The eleven files the
  // house needs before you can walk in were 73 MB of raw 32 bit geometry, sent uncompressed and one at a time. They ship meshopt
  // compressed now (tools/compress_walk_glbs.mjs, 73.6 MB to about a third), which needs this decoder; a plain GLB still loads the same.
  const loader = new T.GLTFLoader(); const cache = {};
  if (window.MeshoptDecoder && loader.setMeshoptDecoder) loader.setMeshoptDecoder(window.MeshoptDecoder);
  // 2026-12-29 (Jake: "Definitely do compressed pictures"): a picture in a model is a .ktx2 now (harness/ktx_pack.mjs). It is turned into the graphics chip's own packed form, on two threads of
  // its own, and stays packed there: a quarter to an eighth of the room a jpeg takes once it is on the chip. basis_transcoder.js/.wasm is the Khronos one that comes with three.js.
  const packed = (() => {
    const gl = renderer.getContext(), has = n => !!(gl.getExtension(n) || gl.getExtension('WEBKIT_' + n));
    const can = { astc: has('WEBGL_compressed_texture_astc'), etc: has('WEBGL_compressed_texture_etc'), s3: has('WEBGL_compressed_texture_s3tc'), bc7: has('EXT_texture_compression_bptc') };
    // [the transcoder's number, three's number]
    const ASTC = [10, 37808], ETC = [0, 37492], ETCA = [1, 37496], BC1 = [2, 33776], BC3 = [3, 33779], BC7 = [6, 36492], RAW = [13, 0];
    const pick = (fine, alpha) => fine ? (can.astc ? ASTC : can.bc7 ? BC7 : can.etc ? (alpha ? ETCA : ETC) : can.s3 ? (alpha ? BC3 : BC1) : RAW) : can.etc ? (alpha ? ETCA : ETC) : can.s3 ? (alpha ? BC3 : BC1) : can.astc ? ASTC : RAW;
    const table = {}; for (const f of [0, 1]) for (const a of [0, 1]) table[f + '' + a] = pick(f, a);
    const work = `let M; onmessage = async e => { const d = e.data; if (d.wasm) { M = new Promise(ok => BASIS({ wasmBinary: d.wasm }).then(m => { m.initializeBasis(); ok(m); })); return; } try { const m = await M, k = new m.KTX2File(new Uint8Array(d.bytes)); if (!k.isValid()) throw new Error('not a ktx2');
      const w = k.getWidth(), h = k.getHeight(), a = k.getHasAlpha() ? 1 : 0, f = k.isUASTC() ? 1 : 0, [to, as] = d.table[f + '' + a], n = k.getLevels(); if (!k.startTranscoding()) throw new Error('would not start'); const out = [], give = []; let from = 0; while (from < n - 1 && Math.max(w, h) >> from > d.most) from++;
      for (let i = from; i < n; i++) { const L = k.getImageLevelInfo(i, 0, 0), b = new Uint8Array(k.getImageTranscodedSizeInBytes(i, 0, 0, to)); if (!k.transcodeImage(b, i, 0, 0, to, 0, -1, -1)) throw new Error('level ' + i); out.push({ data: b, width: L.origWidth, height: L.origHeight }); give.push(b.buffer); }
      k.close(); k.delete(); postMessage({ id: d.id, out, as }, give); } catch (x) { postMessage({ id: d.id, bad: String(x && x.message || x) }); } };`;
    let team = null, id = 0; const wait = {};
    const hands = () => team || (team = (async () => {
      const at = n => (window.__resolveAsset ? window.__resolveAsset('./' + n).url : './' + n), get = window.__realFetch || fetch;
      const good = r => { if (!r.ok) throw new Error('unpacker ' + r.status); return r; }, both = () => Promise.all([get(at('basis_transcoder.js')).then(good).then(r => r.text()), get(at('basis_transcoder.wasm')).then(good).then(r => r.arrayBuffer())]);
      let got = null; for (let k = 1; !got; k++) { try { got = await both(); } catch (e) { if (k > 4) { team = null; throw e; } await new Promise(r => setTimeout(r, 700 * k)); } } const [js, wasm] = got;
      const u = URL.createObjectURL(new Blob([js, '\n', work], { type: 'text/javascript' }));
      return [0, 1].map(() => { const w = new Worker(u); w.postMessage({ wasm }); w.onmessage = e => { const q = wait[e.data.id]; delete wait[e.data.id]; if (q) q(e.data); }; w.onerror = () => { team = null; for (const k in wait) { wait[k]({ bad: 'the thread stopped' }); delete wait[k]; } }; return w; });
    })());
    const stats = { n: 0, bytes: 0, bad: 0, table };
    return { stats, load(url, done, _p, fail) {
      fetch(url).then(r => r.arrayBuffer()).then(async bytes => { const T2 = await hands(), k = ++id; const d = await new Promise(ok => { wait[k] = ok; T2[k & 1].postMessage({ id: k, bytes, table, most: PHONE ? 1024 : 4096 }, [bytes]); });
        if (d.bad) throw new Error(d.bad); const [top] = d.out; let t; if (d.as) { t = new T.CompressedTexture(d.out, top.width, top.height, d.as, T.UnsignedByteType); } else { t = new T.DataTexture(top.data, top.width, top.height, T.RGBAFormat); t.generateMipmaps = true; }
        t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.needsUpdate = true; stats.n++; for (const l of d.out) stats.bytes += l.data.length; done(t);
      }).catch(e => { stats.bad++; console.warn('picture', e); if (fail) fail(e); });
    } };
  })();
  if (loader.setKTX2Loader) loader.setKTX2Loader(packed);
  // cache buster on every model: the page is reloaded right after a rebuild, and a browser holding a stale GLB shows old
  // geometry and old clips, which reads as a bug that was already fixed
  const CB = '?v=' + Date.now();
  // 2026-12-29 (Jake: "nothing on the inside is rendering when i walk in"): one pipe file that did not come down stopped the whole start up, and no fixture, heater or appliance was ever placed. Every file is asked for
  // up to five times now; only one the site does not have is given up on at once.
  async function loadRaw(url) { for (let k = 1; ; k++) { try { return await loadOnce(url); } catch (e) { if (k > 4 || /not uploaded/.test(e && e.message || '') || e && e.target && e.target.status === 404) throw e; await new Promise(r => setTimeout(r, 500 * k * k)); } } }
  function loadOnce(url) { return new Promise((res, rej) => loader.load(url + CB, g => { if (PHONE) try { smaller(g.scene); } catch (e) { console.warn('smaller', e); } res(g); }, undefined, e => rej(e))); }
  // a picture on the graphics chip takes the same room however small its file is. On a phone none is over 1024 across (2026-12-29)
  function smaller(root) {
    const done = new Set(); root.traverse(o => { if (!o.isMesh) return; for (const m of [].concat(o.material)) for (const k in m) { const t = m[k]; if (!t || !t.isTexture || !t.image || t.isCompressedTexture || done.has(t)) continue; done.add(t); const i = t.image, W = i.width, H = i.height, f = 1024 / Math.max(W, H); if (!(f < 1) || i.data) continue;
      if (!i.hpSmall) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(W * f)); c.height = Math.max(1, Math.round(H * f)); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); i.hpSmall = c; } t.image = i.hpSmall; t.needsUpdate = true; } });
  }
  // round 98 (speed lever 4, SPEED_2026-10-01.md section 4.4): the files a start up is about to ask for one by one are fetched ahead,
  // in parallel, so the network is never idle while the loader parses the file before. load() hands back the fetch already in
  // flight when there is one; nothing about how a file is loaded, or what happens to it after, changes.
  const FETCH_PIPE_WITH_HOUSE = false;     // the first pipe file alongside the house's own four files (measured: see 4.4)
  const HOLD_STEP_DURING_BOOT = true;     // stepPlacements() waits while the boot's placeNearest(6) runs, so ready means the six nearest
  const prefetched = {};
  function prefetch(urls) { for (const u of urls) if (!prefetched[u]) { prefetched[u] = loadRaw(u); prefetched[u].catch(() => { }); } }
  function load(url) { if (prefetched[url]) { const p = prefetched[url]; delete prefetched[url]; return p; } return loadRaw(url); }
  // a manifest fetch started now and awaited later, so several can be in flight at once; a failure is for the await's own catch
  function jsonLater(url) { const go = async () => { for (let k = 1; ; k++) { try { const r = await fetch(url + CB); if (!r.ok && r.status !== 404) throw new Error(url + ' ' + r.status); return await r.json(); } catch (e) { if (k > 4) throw e; await new Promise(q => setTimeout(q, 500 * k * k)); } } }, p = go(); p.catch(() => { }); return p; }
  function loadModel(file) {
    if (!cache[file]) cache[file] = (async () => { for (const d of MODEL_DIRS) { try { return await load(d + file); } catch (e) { } } throw new Error('missing ' + file); })();
    return cache[file];
  }
  function base(n) { return n.replace(/\.\d+$/, ''); }
  // A glTF node with several materials becomes one mesh per primitive, and three names those children after the
  // MESH, not the node: the two halves of the node tank_section come through as tank_shell005 and tank_shell005_1.
  // Everything here that matches by part name (cutaways, sections, elevation) was blind to those, which is why
  // clicking the septic tank never cut it open. The loader knows the node names, so stamp each mesh with the node it
  // came from and match on that.
  function stampParts(g, root) {
    const nodes = new Set(((g.parser && g.parser.json && g.parser.json.nodes) || []).map(x => x.name).filter(Boolean));
    root.traverse(o => {
      const b = base(o.name);
      o.userData.part = nodes.has(b) ? b : ((o.parent && o.parent.userData && o.parent.userData.part) || b);
    });
  }
  function partName(o) { return (o.userData && o.userData.part) || nodeName(o); }
  // a node with several materials loads as a group with children named <node>_0, <node>_1: the children answer to the node's name
  // Round 18: a placed model's meshes carry the glTF NODE they belong to (stampParts). The name matching below (placement
  // hide, states and show, the fault patterns, cutaways, section swaps) used the three.js object name, which for a node with
  // several materials is the MESH's name (bowl005, ballcock002, wall001): so the toilet's own wall, its old ballcock and its
  // warped flapper all showed in the house, and its bowl and its section stood there together.
  function nodeName(o) { if (o.userData && o.userData.part) return o.userData.part; const b = base(o.name); if (o.parent && o.parent.name) { const pb = base(o.parent.name); if (b.startsWith(pb + '_') && /^\d+$/.test(b.slice(pb.length + 1))) return pb; } return b; }
  // ---------------------------------------------------------------- house
  // the pine and bush kits come blended: every needle card was sorted and laid over the others, and a card cannot throw its own shadow that way. Cut out instead.
  function cutLeaves(root) { root.traverse(o => { if (!o.isMesh) return; for (const m of (Array.isArray(o.material) ? o.material : [o.material])) if (m && m.transparent && /kit_bk_(pine|bush|oak)/.test(m.name || '')) { m.transparent = false; m.alphaTest = 0.45; m.depthWrite = true; m.needsUpdate = true; } }); }
  // the tree line past the lot is one pine, many times: drawn as instances, 9 draws instead of 468, which a phone feels
  function batchFar(root) {
    const T_ = []; root.traverse(o => { if (/^site_far_pine/.test(o.name) && !/^site_far_pine/.test((o.parent && o.parent.name) || '')) T_.push(o); });
    for (let i = T_.length - 1; i > 0; i--) if (i % 2) { const o = T_[i]; o.parent.remove(o); T_.splice(i, 1); }     // half of them (Jake, 2026-12-28: they do not all have to be there)
    // 2026-12-29: the grocery store took the ground two of them stood on: those go back to the line behind it
    for (const o of T_) if (o.position.x > 274 && o.position.z > 28 && o.position.z < 114) o.position.z += 42;
    for (let i = T_.length - 1; i >= 0; i--) if (T_[i].position.x > 252 && T_[i].position.z < 14) { T_[i].parent.remove(T_[i]); T_.splice(i, 1); }      // our hill has its own woods
    // 2026-12-29: School Road, the ball fields and the school stand where these did; campus_land brings its own trees
    for (let i = T_.length - 1; i >= 0; i--) { const p = T_[i].position; if (p.x > -26 && p.x < 254 && p.z < -92 && p.z > -116 || p.x > 32 && p.x < 49 && p.z < -56 && p.z > -78) { T_[i].parent.remove(T_[i]); T_.splice(i, 1); } }
    for (let i = T_.length - 1; i >= 0; i--) if (T_[i].position.z > 200 || T_[i].position.x > 78 && T_[i].position.z > 99) { T_[i].parent.remove(T_[i]); T_.splice(i, 1); }      // south_land's hill is over the line behind Second Street: one of them came up through the valve vault's floor
    if (T_.length < 2) return 0;
    root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), parts = o => { const l = []; o.traverse(q => { if (q.isMesh) l.push(q); }); return l; }, P0 = parts(T_[0]);
    P0.forEach((m, k) => { const im = new T.InstancedMesh(m.geometry, m.material, T_.length); im.name = 'site_far_trees'; im.frustumCulled = false; if (!k) im.userData.trunks = T_.map(o => [o.matrixWorld.elements[12], o.matrixWorld.elements[14]]);     // Comms makes the trunks solid to the excavator
      T_.forEach((o, i) => im.setMatrixAt(i, inv.clone().multiply(parts(o)[k].matrixWorld))); im.instanceMatrix.needsUpdate = true; root.add(im); });
    T_.forEach(o => o.parent.remove(o)); return T_.length;
  }
  // ---------------------------------------------------------------- the street (2026-12-28, Jake: the slab house beside this one, with a big yard, and the street goes on)
  // house_street.glb is all the land that is not somebody's lot, in the crawl house's metres. Each house has a light file of its outside too
  // (scripts/build_outsides.py). The house you are in is always at the origin, exactly as it was when there was only one, so nothing that
  // knows where things stand had to change: the STREET moves. Walk past the creek and the next house loads in full while you walk, and the
  // one you left becomes its outside. LOTS: how far along the street a house is, and how far under its floor the crawl house's floor is.
  const LOTS = { crawl: { x: 0, up: 0, out: 'house_outside' }, slab: { x: 121.92, up: 0.75, out: 'slab_house_outside' } };
  const street = new T.Group(); street.name = 'street'; house.add(street);
  const outsides = {}, streetFloors = [], farTrees = []; let crossing = false, booted = false; bootDone.then(() => { booted = true; });
  // 2026-12-29: the land stopped at x 330, two steps past the grocery store. The road, the walk and the grass run on from there: every corner on that line goes out to
  // EAST, its picture with it, so nothing is added to draw. New float arrays, since the packed ones cannot hold a longer reach
  const EAST = 470;
  function stretchEast(root) {
    root.updateMatrixWorld(true); const v = new T.Vector3(), w = new T.Matrix4();
    root.traverse(o => { if (!o.isMesh || !/^(floor_|trim_road_far)/.test(o.name || '') && !/^(floor_|trim_road_far)/.test((o.parent && o.parent.name) || '')) return; const g0 = o.geometry, p = g0.attributes.position, uv = g0.attributes.uv; let hit = false;
      const P = new Float32Array(p.count * 3), U = uv ? new Float32Array(p.count * 2) : null; w.copy(root.matrixWorld).invert().multiply(o.matrixWorld); const back = w.clone().invert();
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(w); let u = uv ? uv.getX(i) : 0; if (v.x > 329.9) { hit = true; u *= EAST / v.x; v.x = EAST; } v.applyMatrix4(back); P.set([v.x, v.y, v.z], i * 3); if (U) U.set([u, uv.getY(i)], i * 2); }
      if (!hit) return; const g = o.geometry = g0.clone(); g.setAttribute('position', new T.BufferAttribute(P, 3)); if (U) g.setAttribute('uv', new T.BufferAttribute(U, 2)); g.computeBoundingBox(); g.computeBoundingSphere(); });
  }
  // 2026-12-29 (Jake: "we'll actually recreate our full facility"): our real hill falls 32 feet behind the shop, and flat ground lay where it goes. The pieces east of x 256 and
  // north of the street are taken out, whole ones by name and the two long ones by the triangle; facility.glb brings the real ground. The north curb and its white line go too: campus_land has them, open where School Road comes in
  const HILL_X = 256.5;
  function openHill(root) {
    root.updateMatrixWorld(true); const gone = [], v = new T.Vector3();
    root.traverse(o => { const n = o.name || ''; if (/^(fix_curb_far_[wme]0|trim_road_far_[wme]3|floor_lot_far_east2[en]|(floor|trim|site|fix|col)_(lot_|drive_)?sh_|fix_curb_far_e[23])/.test(n)) { gone.push(o); return; } if (!o.isMesh || !/^floor_(terrain_far_north2|lot_far_seam_n2)/.test(n)) return;
      const g = o.geometry = o.geometry.clone(), p = g.attributes.position, I = g.index ? g.index.array : [...Array(p.count).keys()], K = []; for (let i = 0; i < I.length; i += 3) { let x = 0; for (let k = 0; k < 3; k++) x += v.fromBufferAttribute(p, I[i + k]).applyMatrix4(o.matrixWorld).x / 3; if (x < HILL_X) K.push(I[i], I[i + 1], I[i + 2]); } g.setIndex(K); });
    for (const o of gone) if (o.parent) o.parent.remove(o);
  }
  async function loadStreet() {
    let g; try { g = await load('./house_street.glb'); } catch (e) { return false; }     // a site without the street is the one lot it always was
    const land_ = g.scene; land_.name = 'house_street'; stretchEast(land_); openHill(land_); street.add(land_); placeStreet(CONFIG.foundation); tuneMaterials(land_); cutLeaves(land_); batchFar(land_); markShadows(land_, false);
    land_.traverse(o => { if (!o.isMesh) return; if (/^floor_/.test(nodeName(o))) streetFloors.push(o); if (o.userData.trunks) farTrees.push([o, o.userData.trunks.map(t => [t[0] - street.position.x, t[1]])]); for (const m of [].concat(o.material)) m.side = T.DoubleSide; });
    for (const o of streetFloors) floors.push(o);
    for (const f of Object.keys(LOTS)) if (f !== CONFIG.foundation) await outside(f, true);
    bootDone.then(() => { town.left = Object.keys(EXTRA); townNext(); }); shadowsDirty(); return true;
  }
  // What stands on the street and is never swapped (Jake 2026-12-28: a double-wide past the slab house, a store across from it, our shop at the end). x along the street, y back from the houses' own line, up over the crawl house's
  // floor. The shell is always there; the inside
  // loads when you walk up to it (Jake, 2026-12-28: "They're just shells ... not until you approach the door") and rests when you are well away. From a driver's seat it takes pulling right in.
  const EXTRA = { double_wide: { x: 172, y: 0, up: 0.10, w: 18.3 }, convenience_store: { x: 165, y: -65.92, up: -0.76, w: 24 }, shop: { x: 327.09, y: 19.87, up: -0.86, w: 18.29, yaw: 69.49 },
    // our real place (store-wt/facility/scripts/fa_plan.py has every spot, turn and height)
    facility: { x: 0, y: 0, up: 0, w: 0, land: true }, office_trailer: { x: 329.82, y: 75.08, up: -6.37, w: 18.3, yaw: 92 }, connexes: { x: 331.17, y: 134.17, up: -9.43, w: 27.8, yaw: 90 }, fuel_yard: { x: 347.97, y: 138.67, up: -9.43, w: 8.2, yaw: -85 },
    // 2026-12-29, Jake: "build a town hall, high school, football field, soccer fields, locker rooms". campus_land is School Road and the ground they all stand on
    campus_land: { x: 0, y: 0, up: 0, w: 0, land: true }, ball_fields: { x: 101, y: 117.5, up: -0.88, w: 0, land: true }, high_school: { x: 212, y: 86, up: -0.75, w: 92 }, field_house: { x: 102, y: 69, up: -0.73, w: 26 }, town_hall: { x: 78.5, y: 6, up: -0.45, w: 28 },
    // 2026-12-28, Jake: "beside the service station, let us put in a shopping center ... a townhome ... on the other side of the shop ... a single wide trailer home"
    strip_center: { x: 212, y: -65.92, up: -0.76, w: 60 }, townhome: { x: -112, y: 0, up: -0.80, w: 18.3 }, single_wide: { x: 208, y: 0, up: 0.10, w: 23.2 }, grocery: { x: 278, y: -62, up: -0.76, w: 50 },   // 2026-12-29, Jake: "build a town hall, high school, football field ... Yeah, grocery store"
    // 2026-12-28, Jake: "maybe you want to do 2nd Street, a turn ... topographical changes ... a small subdivision ... a really big house ... a really old house".
    // The spots, turns and floors are store-wt/_lib/ridge.py's. yaw: degrees, the front of a house at 0 looks at the main street's side, south. file: one house that
    // stands twice, the second in its own paint. second_street is the hill itself: land, no inside
    second_street: { x: 0, y: 0, up: 0, w: 0, land: true }, old_house: { x: 61, y: -78, up: 3.91, w: 11, yaw: 90 }, ranch_a: { x: 90, y: -100, up: 5.65, w: 19, yaw: -90, file: 'ridge_ranch' },
    walkout_a: { x: 18, y: -171, up: 12.19, w: 15, yaw: 180, file: 'ridge_walkout' }, walkout_b: { x: -42, y: -171, up: 11.87, w: 15, yaw: 180, file: 'ridge_walkout', paint: { siding: 0x8a5a44, door: 0x23405c, shutter: 0x2a2420 } },
    ranch_b: { x: -12, y: -139, up: 12.63, w: 19, yaw: 0, file: 'ridge_ranch', paint: { siding: 0x6f7f6a, door: 0x7a2a22, shutter: 0x2c332b } }, big_house: { x: -110, y: -155, up: 11.13, w: 30, yaw: 90 },
    // 2026-12-29, Jake: "probably need water tower with the wells and pumps". south_land is the hill behind Second Street that it stands on; what it took the place of is out of second_street.glb (harness/cut_land.mjs)
    south_land: { x: 0, y: 0, up: 0, w: 0, land: true }, water_works: { x: 32, y: -232, up: 14.20, w: 50, yaw: 180 },
    // Jake: "a long driveway through woods and like a mountainous type feel ... a friggin' mansion up there", "behind the school ... a wastewater treatment plant". north_land is the mountain, both roads and their ground
    north_land: { x: 0, y: 0, up: 0, w: 0, land: true }, mansion: { x: -50, y: 242, up: 26.5, w: 60, yaw: 180 }, wastewater: { x: 172, y: 212, up: -0.90, w: 90 },
    // Jake: "we need a tennis court, swimming pools at the school. I'd like a spa. Somewhere like uphill, like in the woods ... We need a movie theater ... a clinic, a doctor's office in the shopping center"
    school_pools: { x: 231, y: 140, up: -0.88, w: 80 }, spa: { x: -58, y: -232, up: 11.90, w: 36 }, movie_theater: { x: 242, y: -138.4, up: -0.66, w: 48 },
    // Jake: "We need probably a hospital", "a helicopter pad ... by the hospital wing helicopter". hospital_land is Hospital Drive off Second Street, both lots and the theater's ground
    hospital_land: { x: 0, y: 0, up: 0, w: 0, land: true }, street_mains: { x: 0, y: 0, up: 0, w: 0, land: true }, hospital: { x: 198, y: -172, up: -0.60, w: 60, yaw: 180 }, clinic: { x: 212, y: -65.92, up: -0.76, w: 60 } }, extras = {};
  const fileOf = n => (EXTRA[n] && EXTRA[n].file) || n, twins = {};
  // a file that stands twice is fetched once: the second takes a copy (the shapes are shared), its paint its own
  const loadFor = (n, part) => { const u = './' + fileOf(n) + part + '.glb', p = twins[u] || (twins[u] = load(u).then(g => ({ g, used: false })));
    p.catch(() => { delete twins[u]; });
    return p.then(t => { const root = t.used ? t.keep.clone(true) : t.g.scene; if (!t.used) { t.used = true; if (EXTRA[n].file) t.keep = t.g.scene.clone(true); }
      const P = EXTRA[n].paint; if (P) root.traverse(o => { if (!o.isMesh) return; const one = m => { const k = Object.keys(P).find(w => (m.name || '').startsWith('mat_paint_' + w)); if (!k) return m; const c = m.clone(); c.color.setHex(P[k]); c.color.convertSRGBToLinear(); return c; }; o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material); });
      return root; }); };
  // 2026-12-29 (Jake: "nothing on the inside is rendering when i walk in"): all thirty-odd places were asked for at the same moment, and the inside of the one he was walking into waited its turn
  // behind them. Now: the land, then the nearest, four at a time, and none is begun while an inside is on its way.
  const town = { left: [], on: 0, hold: 0 };
  function townNext(first) {
    if (first) { const i = town.left.indexOf(first); if (i >= 0) { town.left.splice(i, 1); townGo(first); } return; }
    const far = n => EXTRA[n].land ? -1 : Math.hypot(EXTRA[n].x - (pos.x - street.position.x), -EXTRA[n].y - pos.z);
    while (town.left.length && town.on < 4 && !town.hold) { let b = 0; for (let i = 1; i < town.left.length; i++) if (far(town.left[i]) < far(town.left[b])) b = i; townGo(town.left.splice(b, 1)[0]); }
  }
  function townGo(n) { town.on++; loadExtra(n).catch(e => console.warn('place', n, e)).then(() => { town.on--; townNext(); }); }
  // a download that fails is asked for again, not given up on
  async function loadExtra(n) {
    let g; for (let k = 1; !g; k++) { try { g = await loadFor(n, ''); } catch (e) { if (k > 5) return; await new Promise(r => setTimeout(r, 1500 * k)); } } await unitsLater;
    const x = extras[n] = { root: new T.Group(), floors: [], overhead: [], colliders: [], doors: [], lids: [], kits: [], taps: [], wet: {}, units: [], panels: [], power: {}, main: true, inside: null, key: fileOf(n) }; x.root.name = n; x.root.position.set(EXTRA[n].x, EXTRA[n].up, -EXTRA[n].y); x.root.rotation.y = (EXTRA[n].yaw || 0) * Math.PI / 180; street.add(x.root); if (EXTRA[n].land) { x.land = true; cutLeaves(g); } takeExtra(x, g); shadowsDirty(); standIn(n, x, g);
  }
  // 2026-12-29 (Jake: "They're just shells. They're seen in the distance"): from down the street a building is one light piece (<name>_far.glb, harness/far_pack.mjs), and the real one is drawn when you
  // are close and not flying by. Second Street's poles, trees and boxes the same, a block at a time. What you walk on and into is the real one's, always: only the drawing changes.
  const blocks = [];
  async function standIn(n, x, shell) {
    let g; try { g = (await load('./' + (EXTRA[n].paint ? n : fileOf(n)) + '_far.glb')).scene; } catch (e) { return; }
    tuneMaterials(g); g.traverse(o => { o.raycast = () => { }; }); g.name = n + '_far'; x.root.add(g); x.root.updateMatrixWorld(true);
    if (!x.land) { blocks.push({ x, real: [shell], far: g, near: true, box: null }); return; }
    const by = {}; shell.traverse(o => { const k = plainName(o.name); (by[k] || (by[k] = [])).push(o); });
    const B = []; g.traverse(o => { if (o.userData.nodes) B.push(o); }); for (const o of B) { const real = [...new Set(o.userData.nodes.flatMap(k => by[plainName(k)] || []))].filter(q => !/^(floor_|stair_|col_)/.test(q.name)), b = new T.Box3().setFromObject(o); b.min.sub(street.position); b.max.sub(street.position); blocks.push({ x, real, far: o, near: true, box: b }); }
  }
  const pacing = { x: 0, z: 0, v: 0 };
  function stepStandIns(dt) {
    const dx = pos.x - pacing.x, dz = pos.z - pacing.z, d = Math.hypot(dx, dz); pacing.x = pos.x; pacing.z = pos.z; if (d < 12) pacing.v += (d / Math.max(dt, 0.004) - pacing.v) * Math.min(1, dt * 4);
    for (const b of blocks) {
      const X = pos.x - street.position.x, far = b.box ? Math.hypot(Math.max(b.box.min.x - X, X - b.box.max.x, 0), Math.max(b.box.min.z - pos.z, pos.z - b.box.max.z, 0)) : awayFrom(b.x);
      const near = far < (b.box ? (b.near ? 16 : 10) : (b.near ? 52 : 42)) && (pacing.v < (b.near ? 27 : 18)) || !!elev; if (near === b.near && b.set) continue; b.near = near; b.set = true; b.far.visible = !near; for (const o of b.real) o.visible = near;
    }
  }
  // Machines that run: spin_<name>_ax, _ay or _az turns about that line of its builder's (Blender's: z is up). Only while he is close enough to see it
  const SPEED = [[/clarifier/, 0.05], [/rotor_main/, 0], [/rotor_tail/, 0], [/motor/, 24], [/blower/, 15], [/pump/, 11], [/fan/, 9]];
  // The helicopter on the hospital's pad: a tap on it starts it, another shuts it down. The blades come up to speed and run down the way they do, over some seconds
  function takeHeli(x, root) {
    const M = root.getObjectByName('fix_hp_heli_rotor_main'), R = root.getObjectByName('fix_hp_heli_rotor_tail'); if (!M) return; const h = x.heli = { M, R, on: false, w: 0 };
    const run = () => { h.on = !h.on; return h.on ? 'Helicopter: starting up. Stay clear of the tail. Tap it to shut it down' : 'Helicopter: shut down, blades slowing. Tap it to start it'; };
    for (const n of ['fix_hp_heli_rotor_main', 'fix_hp_heli_rotor_tail', 'fix_hp_heli_body', 'fix_hp_heli_skids']) { const o = root.getObjectByName(n); if (o) { o.userData.climbOf = { x, o, run }; climbs.push(o); } }
  }
  function stepHeli(h, dt) {
    const to = h.on ? 26 : 0; if (!h.on && !h.w) return; dt = Math.min(dt, 0.05); h.w += Math.sign(to - h.w) * Math.min(Math.abs(to - h.w), dt * (h.on ? 3.2 : 2.4));
    h.M.rotation.y = (h.M.rotation.y + h.w * dt) % (Math.PI * 2); h.M.updateMatrix(); h.M.updateMatrixWorld(true); if (h.R) { h.R.rotation.x = (h.R.rotation.x + h.w * 2.2 * dt) % (Math.PI * 2); h.R.updateMatrix(); h.R.updateMatrixWorld(true); }
  }
  // The water and sewer mains (Jake: "the pipes all laid under the streets"): drawn when there is something to see them through, the ground turned off or an excavator at work. The stretch in front of the
  // house you are in is the house's own
  let mainsAre = '', mainsOut = false;
  function stepMains() {
    const x = extras.street_mains; if (!x || !x.mains) return; const on = !groundOn || mainsOut, k = on + CONFIG.foundation; if (k === mainsAre) return; mainsAre = k;
    for (const o of x.mains) o.visible = on && !new RegExp('_at_' + CONFIG.foundation).test(o.name);
  }
  function stepSpins(dt) {
    stepMains();
    for (const k in extras) if (extras[k].heli) stepHeli(extras[k].heli, dt);
    for (const k in extras) { const L = extras[k].spins; if (!L || awayFrom(extras[k]) > 45) continue;
      for (const o of L) { const n = nodeName(o), w = (SPEED.find(r => r[0].test(n)) || [0, 3])[1]; if (!w || o.visible === false) continue; const a = /_ax$/.test(n) ? 'x' : /_ay$/.test(n) ? 'z' : 'y'; o.rotation[a] = (o.rotation[a] + w * Math.min(dt, 0.05)) % (Math.PI * 2); o.updateMatrix(); o.updateMatrixWorld(true); } }
  }
  function takeExtra(x, root) {
    x.root.add(root); x.root.updateMatrixWorld(true); tuneMaterials(root); markPlace(root, x.inside === root); shadowsDirty(); const at = {}; for (const k of ['floors', 'overhead', 'colliders', 'doors', 'lids', 'taps']) at[k] = x[k].length; const wets = [];
    root.traverse(o => { const n = nodeName(o);
      if (/^door_/.test(n) && !/^door_/.test(nodeName(o.parent))) { Object.assign(o.userData, { isDoor: true, open: false, target: 0, dir: /outside/.test(n) ? -1 : 1 }); x.doors.push(o); if (/^door_roll_/.test(n)) rollUp(o, x); }
      if (/^slide_roll_/.test(n) && !/^slide_roll_/.test(nodeName(o.parent))) { const g = new T.Group(); g.position.copy(o.position); o.parent.add(g); (x.slides = x.slides || []).push([n.replace(/^slide_/, 'door_'), g, o]); }
      if (/^kit_/.test(n) && !/^kit_/.test(nodeName(o.parent))) x.kits.push(o);
      if (WET.test(n) && !WET.test(nodeName(o.parent))) wets.push(o);
      if (/^spin_/.test(n)) (x.spins = x.spins || []).push(o);
      if (!o.isMesh) return;
      if (/^col_shut_/.test(n)) (x.shuts = x.shuts || []).push(o);
      if (/^col_/.test(n)) { o.visible = false; x.colliders.push(o); x.floors.push(o); }
      else if (/^(floor_(?!joists)|stair_)/.test(n)) x.floors.push(o);
      if (/^(floor_|ceil_|roof_|fix_dw_frame)/.test(n)) x.overhead.push(o);
      if (/^lid_/.test(n)) x.lids.push(o);
      for (const m of [].concat(o.material)) m.side = T.DoubleSide; });
    for (const [, g, o] of x.slides || []) if (o.parent !== g) g.attach(o); for (const r of rolls) if (r.userData.slides !== undefined || x.doors.includes(r)) { r.userData.slides = (x.slides || []).filter(q => q[0] === nodeName(r)).map(q => q[1]); poseRoll(r); }
    for (const o of wets) takeWet(x, o); takeUnits(x, root); takeClimbs(x, root); if (x.key === 'hospital') takeHeli(x, root); if (x.key === 'street_mains') { x.mains = []; root.traverse(o => { if (o.isMesh && /^pipe_sm/.test(o.name)) x.mains.push(o); }); mainsAre = ''; }
    for (const o of x.shuts || []) { const k = 'door_' + nodeName(o).slice(9), leaves = x.doors.filter(d => nodeName(d).startsWith(k)); for (const d of leaves) { d.userData.swing = /_cx_.*cargo/.test(k) ? 1 : 0.64; d.userData.shut = { block: o, leaves }; } }
    listExtra(x, at); if (x.kits.length) shopShelves(x);
  }
  // Ladders that stay where they are (Jake, 2026-12-29: "I couldn't use the ladder in the facility"). A tap on one climbs it, and a tap on it from up there comes back down. In the building's
  // own meters: foot and top are where his feet go, land is where he steps off, to is what he turns to look at, deck is what he walks on up there.
  const CLIMBS = {
    shop: { furn_shop_ladder: { foot: [7.10, 0, -6.70], top: [6.27, 2.66, -6.70], land: [5.45, 2.66, -5.45], off: [7.45, 0, -6.70], say: 'Storage deck. Tap the ladder to go down', down: 'You are back on the shop floor' } },
    strip_center: { fix_sc_roof_ladder: { roof: /^roof_sc_deck$/, say: 'On the roof. Tap the ladder to go down', down: 'You are back on the ground' } },
    town_hall: { fix_ct_roof_ladder: { roof: /^roof_ct_deck$/, say: 'On the roof. Tap the ladder to go down', down: 'You are back on the ground' } },
    hospital: { fix_hp_roof_ladder: { roof: /^roof_hp_deck$/, say: 'On the roof. Tap the ladder to go down', down: 'You are back on the ground' } },
    movie_theater: { fix_mv_roof_ladder: { roof: /^roof_mv_deck$/, say: 'On the roof. Tap the ladder to go down', down: 'You are back on the ground' } },
    grocery: { fix_gr_roof_ladder: { roof: /^roof_gr_deck$/, say: 'On the roof. Tap the ladder to go down', down: 'You are back on the ground' } },
    water_works: {
      fix_wk_tower_ladder: { foot: [-12.5, 0.15, -26.58], top: [-12.5, 22.6, -26.58], land: [-12.5, 22.6, -27.95], off: [-12.5, 0.15, -25.0], say: 'On the tower balcony. Tap the ladder to go down', down: 'You are back in the tower base' },
      fix_wk_vault_ladder: { foot: [7.5, -2.2, -10.75], top: [7.5, 0, -10.75], land: [7.5, 0, -12.0], off: [7.5, -2.2, -10.3], say: 'Out of the vault. Tap the ladder to go down', down: 'You are in the valve vault' },
      fix_wk_well_pit_ladder: { foot: [-17, -4.4, -7.65], top: [-17, 0.12, -7.65], land: [-17, 0, -6.5], off: [-17, -4.4, -8.3], say: 'Out of the pit. Tap the ladder to go down', down: 'You are at the bottom, next to the well' } },
    fuel_yard: { fix_fy_tank_ladder: { foot: [2.95, 0.07, -3.05], top: [2.95, 3.42, -3.05], land: [2.95, 3.52, -4.30], off: [2.95, 0.08, -2.35], say: 'On top of the fuel tank. Tap the ladder to go down', down: 'You are back on the ground' } },
  };
  let climbing = null; const climbs = [];
  function takeClimbs(x, root) {
    const C = CLIMBS[x.root.name]; if (!C) return;
    root.traverse(o => { const c = C[nodeName(o)]; if (c && !(o.parent && C[nodeName(o.parent)])) { o.userData.climbOf = { x, o, ...c };
        if (c.roof) { const b = new T.Box3().setFromObject(o), a = x.root.worldToLocal(b.min.clone()), d = x.root.worldToLocal(b.max.clone()), X = (a.x + d.x) / 2, y = Math.max(a.y, d.y) - 1.05, k = []; root.traverse(q => { if (q.isMesh && c.roof.test(nodeName(q))) k.push(q); }); const deck = new T.Box3(); for (const q of k) deck.expandByObject(q); const mid = x.root.worldToLocal(deck.getCenter(new T.Vector3())).z, S = mid > (a.z + d.z) / 2 ? 1 : -1, z = S > 0 ? Math.min(a.z, d.z) : Math.max(a.z, d.z);      // S: which way the roof lies from the ladder
          Object.assign(o.userData.climbOf, { foot: [X, 0, z - 0.42 * S], top: [X, y - 0.1, z - 0.42 * S], land: [X, y, z + 1.6 * S], off: [X, 0, z - 0.9 * S] }); }
        o.updateMatrixWorld(true); const b = new T.Box3().setFromObject(o), s = b.getSize(new T.Vector3()).addScalar(0.06), m = new T.Mesh(new T.BoxGeometry(s.x, s.y, s.z), new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false })); m.position.copy(o.worldToLocal(b.getCenter(new T.Vector3()))); m.name = 'climb_pad'; o.add(m); climbs.push(o); }      // between the rungs is the ladder too
      if (o.isMesh) for (const k in C) if (C[k].roof && C[k].roof.test(nodeName(o))) x.floors.push(o); });
  }
  const climbUp = c => c.x.root.worldToLocal(pos.clone()).y - eye > (c.top[1] + c.foot[1]) / 2;      // nearer its top than its foot: a roof can lie well under the ladder's top
  function climbTap(c) { if (c.run) return c.run();
    if (climbing) return ''; if (fly || seated()) return 'Get out first'; const up = !climbUp(c), W_ = q => c.x.root.localToWorld(new T.Vector3(...q)), a = W_(up ? c.off : c.land), from = pos.clone(); from.y -= eye;
    if (Math.hypot(from.x - a.x, from.z - a.z) > 3.4) return 'Walk up to the ladder to climb it'; if (held) return 'You need both hands on the ladder. Set that down first';
    eye = EYE; const L = up ? [from, W_(c.foot), W_(c.top), W_(c.land)] : [from, W_(c.top), W_(c.foot), W_(c.off)], g = floorBelow(L[3].x, L[3].z, L[3].y + 0.8); if (g !== null) L[3].y = g; const g2 = up ? null : floorBelow(L[2].x, L[2].z, L[2].y + 0.8); if (g2 !== null) L[2].y = g2;
    const f = W_(c.foot), t = W_(c.land); climbing = { c, L, up, i: 0, t: 0, yaw: Math.atan2(f.x - t.x, f.z - t.z) }; if (c.roof) climbing.yaw = Math.atan2(f.x - t.x, f.z - t.z); return up ? 'Climbing. Keep three points on it' : 'Coming down';
  }
  function stepClimb(dt) {
    const k = climbing; if (!k) return false; const a = k.L[k.i], b = k.L[k.i + 1], rung = k.i === 1, d = Math.max(0.05, a.distanceTo(b)); k.t += dt * (rung ? 1.15 : 1.9) / d; const t = Math.min(1, k.t); pos.lerpVectors(a, b, t); if (k.i === 2 && k.up) pos.y += Math.sin(t * Math.PI) * 0.18; pos.y += eye + (rung ? Math.abs(Math.sin(k.t * d / 0.305 * Math.PI)) * 0.03 : 0);
    let w = k.yaw - yaw; w = Math.atan2(Math.sin(w), Math.cos(w)); yaw += w * Math.min(1, dt * 6); pitch += ((rung ? (k.up ? 0.25 : -0.45) : -0.12) - pitch) * Math.min(1, dt * 4);
    if (t >= 1) { k.i++; k.t = 0; if (k.i > 2) { climbing = null; if (k.up) { labelEl.textContent = k.c.say; } else labelEl.textContent = k.c.down; labelEl.style.display = 'block'; } } return true;
  }
  // Water in the street's buildings (Jake, 2026-12-28: "no way for water to be in it, so it'd be good if that could be turned on"). It goes by the names the
  // builder gives (_lib/plumb_kit.py): tap_ and stop_ handles, flush_ handles, main_ for the whole building; stream_ and swirl_ are the water itself, hidden
  // till it runs. The last letter is the axis a handle turns on.
  const WET = /^(tap|stop|flush|main|gasvalve|stream|swirl)_/, HANDLE = /^(tap|stop|flush|main|gasvalve)_(.+?)(?:_(h|c))?_a([xyz])$/, tapAnim = [], flushing = [];
  // in the shopping center each suite has its own heater: shut the water to it and that suite's hot is gone
  const HEATS = { sc_dental_heater: /^sc_dental/, sc_salon_heater: /^sc_(salon|shampoo|color)/, sc_tankless: /^sc_(three|pre_rinse|kitchen|pizza)/ };
  const wetName = id => { const t = id.replace(/^(th|sw|sc|dw|oh|bh|rw|rr|ss|sh|cs|gr|ct|hs|fh|bf|ot|cx|bn|fy|wk|ww|hp|mn|pl|mv|cl|sz)_/, '').replace(/_/g, ' ').replace(/mens\b/, "men's"); return t[0].toUpperCase() + t.slice(1); };
  function takeWet(x, o) {
    const n = nodeName(o), m = HANDLE.exec(n);
    if (!m) { o.visible = false; x.wet[n] = o; return; }
    const p = { x, o, kind: m[1], id: m[2], side: m[3] || '', ax: m[4], on: m[1] !== 'tap' && m[1] !== 'flush', a: 0, to: 0 }; o.userData.tapOf = p; x.taps.push(o);
    // a finger is bigger than a lever: an unseen box round the handle takes the tap too
    o.updateMatrixWorld(true); const b = new T.Box3().setFromObject(o), c = b.getCenter(new T.Vector3()), d = b.getSize(new T.Vector3()).addScalar(p.kind === 'tap' ? 0.035 : 0.07);
    const pad = new T.Mesh(new T.BoxGeometry(d.x, d.y, d.z), new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false })); pad.position.copy(o.worldToLocal(c)); pad.name = 'tap_pad'; o.add(pad);
  }
  // the valves at the heaters: hot stops when every heater of the house has one closed (a pair of tanklesses shares the load)
  const heatersShut = T_ => { const M = new Map(); for (const p of T_) if (p.kind === 'stop' && !HEATS[p.id] && /_(water_heater|tankless(_\d)?)$/.test(p.id)) M.set(p.id, M.get(p.id) || !p.on); return M.size > 0 && [...M.values()].every(Boolean); };
  function runWater(x) {
    const T_ = x.taps.map(o => o.userData.tapOf), flows = (id, side) => !T_.some(p => p.kind === 'stop' && !p.on && ((p.id === id && (!p.side || p.side === side)) || /_backflow_(in|out)$/.test(p.id) || (side === 'h' && (p.id === 'water_heater' || HEATS[p.id]?.test(id))))) && !(side === 'h' && heatersShut(T_));
    // one handle for both (a kitchen faucet, a shower) or cold only (a hose bib): it runs while any side it has a stop for still flows
    const sidesOf = id => { const has = s => T_.some(p => p.kind === 'stop' && p.id === id && p.side === s); return has('h') ? (has('c') ? ['h', 'c'] : ['h']) : ['c']; }, open = (id, side) => side ? flows(id, side) : sidesOf(id).some(s => flows(id, s));
    open.only = id => { const S = sidesOf(id); if (S.length < 2) return ''; const h = flows(id, 'h'), c = flows(id, 'c'); return h && !c ? 'h' : c && !h ? 'c' : ''; };
    for (const k of Object.keys(x.wet)) if (/^stream_/.test(k)) { const id = k.slice(7); x.wet[k].visible = x.main && T_.some(p => p.kind === 'tap' && p.id === id && p.on && open(id, p.side)); }
    return open;
  }
  // a fire goes out with its gas, and comes back with it (2026-12-28). The burner in a fireplace is on its own shut off and on the building's main gas
  // a fire glows. Happy Plaza's sprinkler pipes are painted with the same name, and went out with the gas
  function firesOf(x) { const T_ = x.taps.map(o => o.userData.tapOf), main = !T_.some(p => p.kind === 'gasvalve' && !p.on && !GAS_TO.test(p.id)), own = !T_.some(p => /fireplace_gas$/.test(p.id) && !p.on);
    for (const g of [x.root, x.inside]) if (g && g.isObject3D) g.traverse(o => { if (!o.isMesh || o.material.name !== 'mat_fire' || !(o.material.emissive && o.material.emissive.getHex())) return; const lit = main && (own || !/fireplace/.test(nodeName(o))); if (o.visible !== lit) { o.visible = lit; shadowsDirty(); } }); }
  function tapTurn(p) { const say = turnTap(p); if (/gas/.test(p.kind + p.id)) firesOf(p.x); return say; }
  function turnTap(p) {
    const x = p.x, deg = Math.PI / 180, nm = wetName(p.id), hc = p.side === 'h' ? ' hot' : p.side === 'c' ? ' cold' : '', go = a => { p.to = a; if (!tapAnim.includes(p)) tapAnim.push(p); };
    if (p.kind === 'gasvalve') { p.on = !p.on; go(p.on ? 0 : 90 * deg); const w = GAS_TO.exec(p.id); return (w ? wetName(p.id).replace(/ gas$/, '') + ' gas' : 'Gas') + ' shut off: ' + (p.on ? 'open' : 'closed') + gasCut(x); }
    if (p.kind === 'main') { p.on = x.main = !p.on; go(p.on ? 0 : 90 * deg); runWater(x); return p.on ? 'Main water: ON. The whole building has water' : 'Main water: OFF. Nothing runs until you open it again'; }
    if (p.kind === 'stop' && /_gas$/.test(p.id)) { p.on = !p.on; go(p.on ? 0 : 90 * deg); return wetName(p.id) + ' shut off: ' + (p.on ? 'open' : 'closed') + gasCut(x); }
    if (p.kind === 'stop') { p.on = !p.on; go(p.on ? 0 : 90 * deg); runWater(x); return nm + hc + ' shut off: ' + (p.on ? 'open' : 'closed'); }
    const open = runWater(x), dry = !x.main ? 'no water, the main is shut off' : !open(p.id, p.side) ? 'no water, a shut off to it is closed' : '';
    if (p.kind === 'flush') {
      p.a = 16 * deg; go(0); if (dry) return nm + ': ' + dry;
      for (const k of ['swirl_' + p.id, 'swirl_' + p.id + '_sheet']) { const w = x.wet[k]; if (!w) continue; w.visible = true; const f = flushing.find(q => q.w === w); if (f) f.t = 0; else flushing.push({ w, t: 0, spin: !/_sheet$/.test(k), y: w.position.y }); }
      return nm + ': flushed';
    }
    p.on = !p.on; go(p.on ? (p.ax === 'x' ? 12 : 70) * deg * (p.side === 'h' ? 1 : -1) : 0); runWater(x); return nm + hc + ': ' + (p.on ? dry || (p.side === 'h' && coldHot(x, p.id) ? 'water ON, but it runs cold: the water heater is off' : !p.side && open.only(p.id) ? (open.only(p.id) === 'h' ? 'water ON, hot only: the cold is shut off' : 'water ON, cold only: the hot is shut off') : 'water ON') : 'off');
  }
  function stepTaps(dt) {
    for (let i = tapAnim.length - 1; i >= 0; i--) { const p = tapAnim[i]; p.a += (p.to - p.a) * Math.min(1, dt * 9); if (Math.abs(p.to - p.a) < 0.01) { p.a = p.to; tapAnim.splice(i, 1); } if (p.ax === 'x') p.o.rotation.x = p.a; else if (p.ax === 'z') p.o.rotation.y = p.a; else p.o.rotation.z = -p.a; }
    for (let i = flushing.length - 1; i >= 0; i--) { const f = flushing[i]; f.t += dt; if (f.spin) { const k = Math.min(1, f.t / 3.2); f.w.rotation.y -= dt * 9; f.w.scale.set(1 - 0.55 * k, 1, 1 - 0.55 * k); f.w.position.y = f.y + 0.02 * Math.sin(Math.min(1, f.t / 0.7) * Math.PI) - 0.05 * k; } if (f.t > 3.4) { f.w.visible = false; f.w.scale.set(1, 1, 1); f.w.position.y = f.y; flushing.splice(i, 1); } }
  }
  // ---------------------------------------------------------------- the REAL units in the street's buildings
  // (2026-12-28, Jake: "you're really rendering shells ... When we come up to the tankless water heater and we click on it, we can go ahead and choose to render it
  // then on the inside and load it ... be able to turn stuff off, turn stuff on"). Every heater, toilet, panel and condenser out there is the outside of one of our
  // finished models. street_units.json (made from the builders' <name>.units.json) says which one and where it stands. Tap it and the whole model goes in on top
  // of it, through the same place() the house uses, so everything a unit does at the house it does here: cutaway, take apart, run, panel, meters. The shell comes
  // back when you walk off. Its water is the building's (the main, its own stops) and its power is the building's own panel, never the house's.
  const UNITS = {}, unitsLater = jsonLater('./street_units.json').then(j => { Object.assign(UNITS, j); }, () => { });
  const plainName = n => String(n || '').replace(/[^\w-]/g, ''), PANEL_NODE = /^(?:hw|fix)_[a-z]{2,4}_(?:([a-z]+)_)?panel(?:_[a-z0-9]+)?$/, NOT_PANEL = /alarm|lift|access|riser|solar|wiring/;
  let streetSeq = 0;
  function takeUnits(x, root) {
    const by = {}; root.traverse(o => { (by[plainName(o.name)] || (by[plainName(o.name)] = [])).push(o); const m = PANEL_NODE.exec(o.name || ''); if (m && !NOT_PANEL.test(o.name) && !(UNITS[x.key] || []).some(u => plainName(u.node) === plainName(o.name) || plainName(u.node) === plainName(o.name).replace(/_\d+$/, ''))) { o.userData.streetPanel = { x, suite: m[1] || '' }; x.panels.push(o); } });
    for (const u of UNITS[x.key] || []) {
      const nodes = by[plainName(u.node)]; if (!nodes) continue;
      const id = u.model + '@' + u.at.map(v => v.toFixed(2)).join(',') + '/' + u.yaw;      // two shells of one model in one spot (a basin and its gear) are one unit
      let q = x.units.find(k => k.id === id); if (!q) x.units.push(q = { x, id, model: u.model, at: u.at, yaw: u.yaw, suite: u.suite || '', with: u.with || '', name: u.node, parts: new Set(), nodes: [], inst: null, handles: [] });
      for (const n of u.parts) q.parts.add(n); q.nodes.push(...nodes); for (const o of nodes) o.userData.shellOf = q;
    }
  }
  // small things the builders did not draw (a thermostat on the wall): the model itself hangs there, and is its own shell. harness/street_extra.json has the list
  function hangReal(x, root) {
    for (const u of UNITS[x.key] || []) if (u.add) load('./' + u.model + '.glb').then(async g => { await bootDone;
      const name = siteModel(u.model), src = placements.placements.find(p => p.model === name) || {}, off = new Set(src.hide || []), s = new T.Group(), parts = new Set(); s.name = u.node; s.add(g.scene);
      g.scene.traverse(o => { if (off.has(o.name)) o.visible = false; }); g.scene.traverse(o => { if (!o.isMesh) return; for (let p = o; p && p !== s; p = p.parent) if (!p.visible) return; parts.add(o.name.replace(/_\d+$/, '')); });
      s.position.set(u.at[0], u.at[2], -u.at[1]); s.rotation.y = u.yaw * Math.PI / 180; root.add(s); s.updateMatrixWorld(true);
      const q = { x, id: u.node, model: u.model, at: u.at, yaw: u.yaw, suite: u.suite || '', with: '', name: u.node, parts, nodes: [s], inst: null, handles: [] }; s.traverse(o => { o.userData.shellOf = q; }); x.units.push(q); }, () => { });
  }
  const shellMeshes = () => { const A = []; for (const x of Object.values(extras)) { if (x.inside && x.inside.isObject3D === true && !x.inside.visible && !x.units.length) continue; for (const q of x.units) if (!q.inst) for (const o of q.nodes) if (shownInTree(o)) A.push(o); for (const o of x.panels) if (shownInTree(o)) A.push(o); } return A; };
  // a shell drawn from a model the site does not carry under that name: the one it does carry, and what to show or put away on it
  const ALT_MODEL = { whole_house_spd: { hide: ['hub_section', 'leds_dark', 'spd_body_section', 'spd_internals_burnt', 'spd_leads_loose', 'surge_bolt', 'surge_bolt_ground', 'ctx_can', 'ctx_wall'] }, kitchen_sink_ro: { file: 'kitchen_sink', show: ['ro_system', 'ro_tank', 'ro_tubing', 'ro_faucet', 'ro_feed_valve', 'ro_drain_saddle'], hide: ['deck_plug_ro'] } };
  const siteModel = n => { n = (ALT_MODEL[n] || {}).file || n; const has = f => placements.placements.some(p => p.model && p.model.replace(/^little\//, '') === f); return [n + '.glb', n + '_house.glb'].find(has) || n + '.glb'; };
  // is there water to it, is there power to it: at the house the house's, out here the building's
  const STOPS = /^(stop_(hot|cold)_handle|angle_stop_handle)/;
  const stopsShut = inst => { const A = inst && inst.userData.anim; if (A && A.state && A.state.stops_off && A.state.stops_off.open) return true; const s = inst && inst.userData.stops; return !!s && (s.n === 1 ? s.one : s.hot && s.cold); };
  function stopTap(m, inst) {      // a stop turns a quarter and holds; with every stop on a fixture shut it has no water (Jake, 2026-12-29: "turn on any valve")
    const k = STOPS.exec(nodeName(m)); if (!k) return null; const side = k[2] || 'one', s = inst.userData.stops = inst.userData.stops || { n: side === 'one' ? 1 : 2 }; s[side] = !s[side];
    const h = m.userData.stopQ ? m : (m.userData.stopQ = m.quaternion.clone(), m); h.quaternion.copy(h.userData.stopQ); if (s[side]) h.quaternion.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), Math.PI / 2));
    refreshStreams(inst); showFlows(); shadowsDirty(); const dry = stopsShut(inst); return (side === 'one' ? 'Toilet stop: ' : side === 'hot' ? 'Hot stop: ' : 'Cold stop: ') + (s[side] ? 'closed' : 'open') + (dry ? '. No water to it now' : '');
  }
  const wetOn = inst => { const q = inst && inst.userData.st; if (!q) return waterOn && !stopsShut(inst); const dead = {}; for (const o of q.x.taps) { const p = o.userData.tapOf; if (p.kind === 'stop' && q.ids.has(p.id)) { const d = dead[p.id] = dead[p.id] || {}; d[p.side] = d[p.side] || !p.on; } } return q.x.main && !Object.values(dead).some(d => d[''] || Object.values(d).every(Boolean)); };   // a sink with only its hot shut still runs cold
  const brkKey = (q, k) => k + (q.suite ? ':' + q.suite : ''), brkOn = (inst, k) => { const q = inst && inst.userData.st; return q ? q.x.power[brkKey(q, k)] !== false : !!breakers[k]; };
  // a tank or a basin opened up: the street's grass runs on under every lot, and would be seen inside it. The ground is left out right over the hole, no more
  function openGround(q) {
    if (!/grease|lift_station_duplex$|lift_station_r12|septic|pump_tank/.test(q.model) || !q.inst) return; const b = new T.Box3(), v = new T.Vector3(), W = []; q.inst.traverse(o => { if (o.isMesh && o.visible && /^(basin|tank|wet_well|interceptor)/.test(nodeName(o))) W.push(o); });
    if (W.length) W.forEach(o => b.union(new T.Box3().setFromObject(o))); else b.copy(q.box); b.expandByScalar(-0.04); b.max.y = Math.max(b.max.y, q.box.max.y); const round = /lift_station/.test(q.model); q.pits = [];
    const G = []; for (const o of new Set([...streetFloors, ...Object.values(extras).flatMap(x => x.floors)])) if (o.isMesh && !q.nodes.includes(o) && /^floor_/.test(o.name)) { const g = new T.Box3().setFromObject(o); if (g.intersectsBox(b)) G.push(o); }
    const rc = new T.Raycaster(), down = new T.Vector3(0, -1, 0), c = b.getCenter(new T.Vector3()); const under = new Set(), pad = new Set();
    for (const [i, j] of [[0, 0], [-.4, 0], [.4, 0], [0, -.4], [0, .4]]) { rc.set(v.set(c.x + i * (b.max.x - b.min.x), b.max.y + 0.3, c.z + j * (b.max.z - b.min.z)), down); rc.far = b.max.y - b.min.y + 0.3; const top = new Set(); for (const h of rc.intersectObjects(G, false)) { if (top.has(h.object)) continue; top.add(h.object); if (h.point.y < q.box.max.y - 0.06) under.add(h.object); else pad.add(h.object); } }
    for (const o of pad) under.delete(o);      // the pad its lids sit in stays
    for (const o of under) { const P = o.userData.pits || (o.userData.pits = { list: [], was: o.material, A: { value: [0, 1, 2, 3].map(() => new T.Vector4()) }, R: { value: [0, 0, 0, 0] } });
      if (o.material === P.was) { const cut = m => { const k = m.clone(), old = m.onBeforeCompile; k.customProgramCacheKey = () => 'pit' + (old ? old.toString().length : 0); k.onBeforeCompile = (s, r) => { if (old) old.call(m, s, r); s.uniforms.pitA = P.A; s.uniforms.pitR = P.R;
          s.vertexShader = 'varying vec3 vPit;\n' + s.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n  vPit = (modelMatrix * vec4(transformed, 1.0)).xyz;');
          s.fragmentShader = 'varying vec3 vPit; uniform vec4 pitA[4]; uniform float pitR[4];\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  for (int i = 0; i < 4; i++) { vec2 d = abs(vPit.xz - pitA[i].xy) / max(pitA[i].zw, vec2(1e-4)); if (pitR[i] > 1.5 ? dot(d, d) < 1.0 : pitR[i] > 0.5 && max(d.x, d.y) < 1.0) discard; }'); }; return k; };
        o.material = Array.isArray(P.was) ? P.was.map(cut) : cut(P.was); }
      P.list.push({ q, a: [c.x, c.z, (b.max.x - b.min.x) / 2, (b.max.z - b.min.z) / 2], r: round ? 2 : 1 }); setPits(o); q.pits.push(o); }
  }
  function setPits(o) { const P = o.userData.pits; if (!P.list.length) { for (const m of [].concat(o.material)) m.dispose(); o.material = P.was; delete o.userData.pits; return; }
    for (let i = 0; i < 4; i++) { const k = P.list[i]; P.R.value[i] = k ? k.r : 0; if (k) P.A.value[i].set(...k.a); } }
  function closeGround(q) { for (const o of q.pits || []) { const P = o.userData.pits; if (!P) continue; P.list = P.list.filter(k => k.q !== q); setPits(o); } q.pits = []; }
  async function standUp(q) {
    if (q.inst) return q.inst; if (q.busy) return null; q.busy = true;
    try {
      await bootDone; const name = siteModel(q.model), src = placements.placements.find(p => p.model && p.model.replace(/^little\//, '') === name) || {};
      const sk = new T.Object3D(); sk.name = 'sock_street_' + (++streetSeq); q.x.root.updateWorldMatrix(true, false);
      sk.matrixWorld.copy(q.x.root.matrixWorld).multiply(new T.Matrix4().makeTranslation(q.at[0], q.at[2], -q.at[1])).multiply(new T.Matrix4().makeRotationY(q.yaw * Math.PI / 180));
      const alt = ALT_MODEL[q.model] || {}; for (const n of alt.show || []) q.parts.add(n); for (const n of alt.hide || []) q.parts.delete(n);
      const parts = [...q.parts], pl = Object.assign({ pack: name.replace(/\.glb$/, '') }, src, { model: src.model || name, socket: sk.name, yaw: 0, offset: [0, 0, 0], replaces: [], street: q,
        hide: [...(src.hide || []), ...(alt.hide || [])].filter(n => !q.parts.has(n)), show: [...(src.show || []), ...parts], addon: Object.fromEntries(Object.entries(src.addon || {}).filter(([k]) => k.indexOf('=') > 0)) });
      q.ids = new Set(); sockets[sk.name] = sk; try { await place(pl); } finally { delete sockets[sk.name]; }
      q.inst = equip.children.find(c => c.userData.pl === pl) || null; if (!q.inst) return null;
      if (alt.hide) q.inst.traverse(o => { if (o.isMesh && alt.hide.includes(nodeName(o))) { o.visible = false; o.userData.placeHidden = true; } });
      for (const o of q.nodes) o.visible = false; openGround(q); if (/electric_panel/.test(q.model)) for (const k of ['hvac', 'wh', 'septic', 'ahu']) if (!brkOn(q.inst, k)) playNamed(q.inst, 'breaker_' + k, true); shadowsDirty(); return q.inst;
    } finally { q.busy = false; }
  }
  // called by place() before anything of the model is made solid: what the builder left off because the building brings its own (a stub, a pad, a wall) stays off,
  // and the building's handles that the model has its own of step aside
  function fitStreet(inst, q) {
    for (const n of [...q.parts]) if (/^floor_/.test(n)) q.parts.delete(n);      // the lot has its own pad: two in one place shimmer
    inst.traverse(o => { if (o.isMesh && /^floor_/.test(nodeName(o))) { o.visible = false; o.userData.placeHidden = true; } });
    inst.userData.st = q; const box = new T.Box3(), b = new T.Box3(); for (const o of q.nodes) { o.updateWorldMatrix(true, true); box.union(b.setFromObject(o)); } q.box = box.clone(); const big = box.clone().expandByScalar(0.03); q.trimmed = [];
    // a part the shell shows is shown, also when the house's settings put its whole group away (the expansion tank): the rest of that group stays away
    const mine = o => { for (let p = o; p && p !== inst; p = p.parent) if (q.parts.has(nodeName(p))) return true; return false; };
    inst.traverse(o => { if (!o.isMesh || !mine(o)) return; for (let p = o.parent; p && p !== inst; p = p.parent) if (!p.visible) { p.traverse(k => { if (k.isMesh && !mine(k)) { k.visible = false; k.userData.placeHidden = true; } }); p.visible = true; } });
    // what stands in the wall behind a shower is there, but only once its wall is opened
    if (inst.userData.reveal) { const inWall = /^(riser_|shower_riser|spout_drop|valve_body)/, add = new Set(); inst.traverse(o => { if (o.isMesh && o.visible && inWall.test(nodeName(o)) && !mine(o)) { o.visible = false; add.add(nodeName(o)); } }); inst.userData.reveal = Object.assign({}, inst.userData.reveal, { show: [...(inst.userData.reveal.show || []), ...add] }); }
    inst.traverse(o => { if (!o.isMesh || !o.visible) return; const n = nodeName(o); if (q.parts.has(n) || o.userData.isStream) return; let p = o.parent; while (p && p !== inst) { if (q.parts.has(nodeName(p))) return; p = p.parent; }
      if (/water|flow|flame|glow|air$|_lit$|sediment|^dose_|^take_up|_spike_|scum|solids|grease_cap/.test(n)) return; if (!big.containsBox(b.setFromObject(o))) { o.visible = false; o.userData.placeHidden = true; q.trimmed.push(n); } });
    const names = new Set(); inst.traverse(o => { if (o.isMesh && o.visible) names.add(nodeName(o)); }); const has = re => [...names].some(n => re.test(n)), near = box.clone().expandByScalar(0.05), c = new T.Vector3(); q.handles = [];
    for (const o of q.x.taps) { const p = o.userData.tapOf; b.setFromObject(o).getCenter(c); if (!near.containsPoint(c)) continue; q.ids.add(p.id);
      if ((p.kind === 'tap' && has(/faucet|handle|lever|knob/)) || (p.kind === 'flush' && has(/lever|flush/)) || (p.kind === 'stop' && has(/^(angle_)?stop_|supply_stop|_stop$|stop_valve/))) q.handles.push(o); }
    for (const o of q.handles) { const p = o.userData.tapOf; o.visible = false; if (p.kind === 'tap' && p.on) tapTurn(p); }
  }
  function sitDown(q) {      // the shell again
    closeGround(q); const u = q.inst; q.inst = null; if (u && heating.has(u)) callHeat(u, false); if (u) { if (blown && blown.inst === u) explodeUnit(u); if (held && held.obj && unitOf(held.parent || held.obj) === u) putBack(); if (u.parent) unplace(u); }
    for (const o of q.nodes) o.visible = true; for (const o of q.handles) o.visible = true; q.handles = []; shadowsDirty();
  }
  function stepUnits() {
    for (const x of Object.values(extras)) for (const q of x.units) { if (!q.inst) continue;
      if (q.inst.parent !== equip) { sitDown(q); continue; }                          // the house was changed under us: every placed unit went
      const b = q.box, d = Math.hypot(Math.max(b.min.x - pos.x, 0, pos.x - b.max.x), Math.max(b.min.z - pos.z, 0, pos.z - b.max.z)); if (d > (elev ? 60 : 11)) sitDown(q); }
  }
  // a tap on a shell: load it, and answer the tap as if the real one had been there all along
  function tapShell(q, ndc) {
    const say = t => { labelEl.textContent = t; labelEl.style.display = 'block'; }, nm = siteModel(q.model), src = placements.placements.find(p => p.model && p.model.replace(/^little\//, '') === nm) || {};
    const title = src.title || ((INFO.packs || {})[src.pack || ''] || {}).name || pretty(q.model); say('Loading the ' + title.replace(/^(The|A) /, '') + ' ...');
    const all = [q, ...q.x.units.filter(k => k !== q && /lift_station_duplex/.test(k.model) && /lift_station_duplex/.test(q.model))];      // a basin and its panel are one machine
    return Promise.all(all.map(standUp)).then(() => { if (!q.inst) { say('That one did not load. Tap it again'); return null; } atUnit = q.inst; atSpot = pos.clone(); pickNDC = ndc; pick(); return q.inst; }, () => { say('That one did not load. Tap it again'); return null; });
  }
  // the building's own panel: a breaker for each unit it feeds, and its main
  function streetPanel(sp) {
    const { x, suite } = sp, C = new Map(); for (const q of x.units) { if (q.suite !== suite) continue; const k = stBreaker(siteModel(q.model)); if (k) C.set(brkKey(q, k), k); }
    const draw = said => { infoEl.innerHTML = ''; panelFor = null; const h = document.createElement('div'); h.className = 'ititle'; h.textContent = (suite ? wetName(suite) + ' panel' : 'Electric panel'); const xb = document.createElement('button'); xb.className = 'iclose'; xb.textContent = '×'; xb.title = 'close'; xb.onclick = () => { infoEl.style.display = 'none'; }; h.insertBefore(xb, h.firstChild); infoEl.appendChild(h);
      const w = document.createElement('div'); w.className = 'iwhat'; w.textContent = said || (C.size ? 'Read the label, then flip the breaker. What it feeds is dead till it is back on.' : 'Nothing we work on is fed from this one.'); infoEl.appendChild(w); const bar = document.createElement('div'); bar.className = 'itabs iverbs brk'; infoEl.appendChild(bar);
      for (const [key, k] of C) { const on = x.power[key] !== false, b = document.createElement('button'); b.className = on ? 'itab' : 'itab off'; b.textContent = ({ hvac: 'HVAC', wh: 'Water heater', septic: x.units.some(q => /lift_station/.test(q.model)) ? 'Lift station' : 'Septic' }[k] || BREAKER_LABEL[k].charAt(0) + BREAKER_LABEL[k].slice(1).toLowerCase()) + ': ' + (on ? 'ON' : 'OFF'); b.onclick = () => draw(streetBreaker(x, key, k, !on)); bar.appendChild(b); }
      infoEl.style.display = 'block'; }; draw(); return (suite ? wetName(suite) + ' panel' : 'Electric panel') + ': ' + (C.size ? C.size + (C.size > 1 ? ' breakers' : ' breaker') + ' to work' : 'nothing we work on is on it');
  }
  // a building with a lift station has its pumps on that breaker, not a septic one
  const brkWord = (x, k) => k === 'septic' && x && x.units.some(q => /lift_station/.test(q.model)) ? 'LIFT STATION' : BREAKER_LABEL[k];
  function streetBreaker(x, key, k, on) {
    x.power[key] = on;
    if (!on) for (const q of x.units) if (q.inst && stBreaker(q.inst.userData.model) === k && brkKey(q, k) === key) { if (heating.has(q.inst)) callHeat(q.inst, false); applianceStop(q.inst); const A = q.inst.userData.anim; if (A) for (const [n, st] of Object.entries(A.state)) if (st.open && CLIP_WORK.test(n)) playNamed(q.inst, n, false); }
    return brkWord(x, k) + ' breaker ' + (on ? 'ON: the circuit is live' : 'OFF: what it feeds is dead till it is back on');
  }
  // out here a gas tankless is on the water heater's breaker (its board and its igniter are electric), and a gas burner is on the building's gas valves
  const OWN_BREAKER = [[/sump_pump/, 'sump'], [/(^|\/)erv/, 'erv'], [/condensate_pump/, 'ahu'], [/(^|\/)washer(\.|$)/, 'washer'], [/(^|\/)dryer(\.|$)/, 'dryer'], [/(^|\/)range(\.|$)/, 'range']];
  const stBreaker = m => /gas_tankless/.test(m || '') ? 'wh' : /minisplit/.test(m || '') ? 'hvac' : (OWN_BREAKER.find(([re]) => re.test(m || '')) || [])[1] || breakerOf(m);
  // a gas valve with an appliance's name on it feeds that appliance alone; any other one feeds the building (or its suite)
  const GAS_TO = /(furnace|water_heater|tankless(?:_\d)?|range|fireplace|grill|dryer|package|boiler)(_gas)?$/, GAS_FIRED = /^gas_|furnace|gaspack/;
  const gasShut = q => q.x.taps.map(o => o.userData.tapOf).find(p => { if (p.on || !(p.kind === 'gasvalve' || (p.kind === 'stop' && /_gas$/.test(p.id)))) return false; const w = GAS_TO.exec(p.id); if (w) return ('_' + q.name + '_').includes('_' + w[1] + '_'); return !q.suite || p.id.replace(/^[a-z]{2}_/, '').startsWith(q.suite); });
  // a burner that is lit goes out when its gas is closed
  function gasCut(x) { let n = ''; for (const q of x.units) { if (!q.inst || !GAS_FIRED.test(q.inst.userData.model || '') || !gasShut(q)) continue; const A = q.inst.userData.anim; if (A) for (const [k, st] of Object.entries(A.state)) if (st.open && /^fire_up/.test(k)) { playNamed(q.inst, k, false); n = '. The burner goes out'; } } return n; }
  const isHeater = q => /water_heater/.test(siteModel(q.model)) && !/furn_|_show_/.test(q.name);
  const heaterDead = q => { const m = siteModel(q.model); return isHeater(q) && ((stBreaker(m) === 'wh' && q.x.power[brkKey(q, 'wh')] === false) || (/^gas_/.test(m) && !!gasShut(q))); };
  // why a street unit will not run, in words; '' when it will
  function streetDead(inst, clip) {
    const q = inst && inst.userData.st; if (!q) return ''; const m = inst.userData.model || '';
    if (/^fire_up/.test(clip || '')) {
      const g = GAS_FIRED.test(m) && gasShut(q); if (g) return 'no gas: the shut off for this ' + (GAS_TO.test(g.id) ? 'unit' : q.suite ? 'suite' : 'building') + ' is closed, so the burner cannot light';
      if (/tankless/.test(m) && !wetOn(inst)) return 'no water moving through it, so it does not fire: the water to it is shut off';
    }
    return '';
  }
  // an electric tank calling for heat: the upper element first, then the lower one, never both at once
  const heating = new Map();
  function callHeat(inst, on) {
    const el = n => { const A = []; inst.traverse(o => { if (o.isMesh && nodeName(o) === n) A.push(o); }); return A; }, glow = (n, k) => el(n).forEach(o => { if (!o.userData.ownMat) { o.material = o.material.clone(); o.userData.ownMat = true; } if (o.material.emissive) { o.material.emissive.setHex(0xff3a08); o.material.emissiveIntensity = k; } });
    const t = heating.get(inst); if (t) { clearTimeout(t); heating.delete(inst); } glow('upper_heating_element', 0); glow('lower_heating_element', 0);
    if (!on) return 'heating stopped: the thermostats are satisfied';
    if (!powered(inst)) return noPower(inst);
    if (!wetOn(inst)) return 'do not heat it: the water to this tank is shut off, and an element out of water burns up in seconds';
    glow('upper_heating_element', 1.4); heating.set(inst, setTimeout(() => { if (!heating.has(inst)) return; glow('upper_heating_element', 0); glow('lower_heating_element', 1.4); heating.set(inst, setTimeout(() => { }, 0)); }, 7000));
    return 'calling for heat: the upper element heats the top of the tank first, then the upper thermostat hands the power to the lower one. Open it up to see them';
  }
  // ---------------------------------------------------------------- the washer, the dryer and the range (2026-12-28, Jake: "be able to act on stuff, be able to turn stuff off, turn stuff on")
  // Their models carry no motion of their own. A tap on the door swings it on its hinge. A tap anywhere else runs it: the drum turns, or the burners light. An open
  // door stops it, and so does its breaker, its water or its gas.
  const appliances = new Map(), APPLIANCE = /(?:^|\/)(washer|dryer|range)(?:\.glb)?$/;
  function applianceOf(inst) {
    const k = inst && APPLIANCE.exec(inst.userData.model || ''); if (!k) return null; if (appliances.has(inst)) return appliances.get(inst);
    inst.updateWorldMatrix(true, true); const kind = k[1], inv = inst.matrixWorld.clone().invert(), named = n => { const L = []; inst.traverse(o => { if (o.isMesh && nodeName(o) === n) L.push(o); }); return L; };
    const boxOf = L => { const b = new T.Box3(), t = new T.Box3(), m = new T.Matrix4(); for (const o of L) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); b.union(t.copy(o.geometry.boundingBox).applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld))); } return b; };
    const V = () => new T.Vector3(), door = named(kind === 'range' ? 'oven_door' : kind + '_door'), body = named(kind === 'range' ? 'range_body' : kind + '_cabinet'); if (!door.length || !body.length) return null;
    const D = boxOf(door), B = boxOf(body), dc = D.getCenter(V()), bc = B.getCenter(V()), ds = D.getSize(V()), ax = ds.x < ds.z ? 'x' : 'z', f = V(); f[ax] = Math.sign(dc[ax] - bc[ax]) || 1; const up_ = new T.Vector3(0, 1, 0), right = f.clone().negate().cross(up_);
    const wide = ax === 'x' ? ds.z : ds.x, back = dc.clone().addScaledVector(f, -ds[ax] / 2), a = { inst, kind, open: false, t: 0, run: false, v: 0, drum: null, fire: null };
    const hang = (L, at, name) => { const g = new T.Group(); g.name = name; g.position.copy(at); inst.add(g); g.updateWorldMatrix(true, false); for (const o of L) { o.userData.part = name; g.attach(o); o.updateMatrix(); } g.updateMatrixWorld(true); return g; };
    if (kind === 'range') { a.axis = up_.clone().cross(f).normalize(); a.most = 1.42; a.door = hang(door, back.clone().setY(D.min.y), 'oven_door'); }
    else { const side = kind === 'washer' ? -1 : 1; a.axis = up_; a.most = side * 1.9; a.door = hang(door, back.clone().addScaledVector(right, side * wide / 2), kind + '_door'); const L = named(kind + '_drum'); if (L.length) { a.drum = hang(L, boxOf(L).getCenter(V()), kind + '_drum'); a.spin = f; } }
    if (kind === 'range') { const L = named('burners'), P = [[], [], [], []], v = V(), b = boxOf(L), c = b.getCenter(V()), m = new T.Matrix4();
      for (const o of L) { const q = o.geometry.attributes.position, A = q.array, k_ = q.normalized ? (A instanceof Int16Array ? 1 / 32767 : A instanceof Int8Array ? 1 / 127 : A instanceof Uint16Array ? 1 / 65535 : 1) : 1; m.multiplyMatrices(inv, o.matrixWorld); for (let i = 0; i < q.count; i += 3) { v.set(q.getX(i) * k_, q.getY(i) * k_, q.getZ(i) * k_).applyMatrix4(m); P[(v.x > c.x ? 1 : 0) + (v.z > c.z ? 2 : 0)].push(v.x, v.z); } }
      const N = 22, at = P.filter(l => l.length).map(l => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < l.length; i += 2) { x0 = Math.min(x0, l[i]); x1 = Math.max(x1, l[i]); z0 = Math.min(z0, l[i + 1]); z1 = Math.max(z1, l[i + 1]); } return [(x0 + x1) / 2, (z0 + z1) / 2]; });
      const g = new T.ConeGeometry(0.0065, 0.026, 7); g.translate(0, 0.013, 0); a.fire = new T.InstancedMesh(g, new T.MeshBasicMaterial({ color: 0x3f86ff, transparent: true, opacity: 0.82, depthWrite: false }), N * at.length); a.fire.raycast = () => { }; a.fire.frustumCulled = false; a.fire.visible = false; a.at = at; a.N = N; a.top = b.max.y - 0.006; a.fire.name = 'burner_flame'; inst.add(a.fire); }
    appliances.set(inst, a); return a;
  }
  const APPLIANCE_SAY = { washer: ['The washer is running', 'The washer has stopped'], dryer: ['The dryer is running', 'The dryer has stopped'], range: ['The burners are lit', 'The burners are off'] };
  function applianceStop(inst) { const a = appliances.get(inst); if (a) a.run = false; }
  function applianceDoor(a) { a.open = !a.open; const stop = a.open && a.run && a.kind !== 'range'; if (stop) a.run = false; return (a.kind === 'range' ? 'Oven' : a.kind === 'washer' ? 'Washer' : 'Dryer') + ' door: ' + (a.open ? 'open' : 'shut') + (stop ? '. It stops when the door is opened' : ''); }
  function applianceRun(a) {
    const q = a.inst.userData.st, say = APPLIANCE_SAY[a.kind]; if (a.run) { a.run = false; return say[1]; }
    if (!powered(a.inst)) return 'The ' + a.kind + ' has ' + noPower(a.inst); if (a.open && a.kind !== 'range') return 'Shut the door first. It will not start with the door open';
    if (a.kind === 'washer' && !wetOn(a.inst)) return 'The washer has no water. The water to it is shut off'; if (a.kind === 'range' && q && gasShut(q)) return 'No gas. The shut off to the range is closed, so the burners will not light';
    a.run = true; return say[0];
  }
  function applianceTap(o, run) { const a = applianceOf(o && o.userData.inst); if (!a) return ''; const n = nodeName(o); if (/toe_panel|drawer|power_cord|hose|gas_|drain_outlet|lint/.test(n)) return ''; return !run && /door(?!_boot)/.test(n) ? applianceDoor(a) : applianceRun(a); }
  function applianceActs(inst) { const a = applianceOf(inst); return a ? [[a.run ? (a.kind === 'range' ? 'Turn the burners off' : 'Stop it') : (a.kind === 'range' ? 'Light the burners' : 'Run it'), () => applianceRun(a)], [(a.open ? 'Shut the ' : 'Open the ') + (a.kind === 'range' ? 'oven' : 'door'), () => applianceDoor(a)]] : []; }
  const _am = new T.Matrix4(), _aq = new T.Quaternion(), _ap = new T.Vector3(), _as = new T.Vector3();
  function stepAppliances(dt) {
    for (const a of appliances.values()) {
      if (!a.inst.parent) { appliances.delete(a.inst); continue; }
      const to = a.open ? 1 : 0; if (a.t !== to) { a.t += (to - a.t) * Math.min(1, dt * 6); if (Math.abs(to - a.t) < 0.004) { a.t = to; shadowsDirty(); } a.door.quaternion.setFromAxisAngle(a.axis, a.most * a.t); a.door.updateMatrix(); a.door.updateMatrixWorld(true); }
      if (a.run && !powered(a.inst)) a.run = false;
      if (a.drum) { a.v += ((a.run ? (a.kind === 'washer' ? 7.5 : 5) : 0) - a.v) * Math.min(1, dt * 1.4); if (a.v > 0.02) { a.drum.rotateOnAxis(a.spin, a.v * dt); a.drum.updateMatrix(); a.drum.updateMatrixWorld(true); } }
      if (a.fire) { if (a.run && a.inst.userData.st && gasShut(a.inst.userData.st)) a.run = false; a.fire.visible = a.run; if (a.run) { const t = performance.now() * 0.012; let i = 0; for (const [x, z] of a.at) for (let n = 0; n < a.N; n++) { const w = n / a.N * Math.PI * 2; _ap.set(x + Math.cos(w) * 0.043, a.top, z + Math.sin(w) * 0.043); _as.set(1, 0.85 + 0.25 * Math.sin(t + n * 2.4 + x * 9), 1); a.fire.setMatrixAt(i++, _am.compose(_ap, _aq, _as)); } a.fire.instanceMatrix.needsUpdate = true; } }
    }
  }
  const coldHot = (x, id) => { const H = x.units.filter(q => isHeater(q) && (!q.suite || new RegExp('_' + q.suite).test('_' + id) || Object.entries(HEATS).some(([k, re]) => re.test(id) && (k.includes(q.suite) || q.name === 'fix_' + k)))); return H.length > 0 && H.every(heaterDead); };
  const taps = [];
  // a pull up roll door: the curtain goes straight up and is cut off at its head, where it winds onto the coil. Down, it stops you, unlike a leaf
  const rolls = [];
  function rollUp(o, x) {
    const bb = new T.Box3(); o.updateMatrixWorld(true); bb.setFromObject(o); o.userData.rollH = bb.max.y - bb.min.y; o.userData.rollT = 0; o.userData.rollY = o.position.y; o.userData.head = new T.Plane(new T.Vector3(0, -1, 0), 0); rolls.push(o);
    o.traverse(m => { if (!m.isMesh) return; m.material = Array.isArray(m.material) ? m.material.map(q => q.clone()) : m.material.clone(); for (const q of [].concat(m.material)) { q.clippingPlanes = [o.userData.head]; q.side = T.DoubleSide; } x.colliders.push(m); }); poseRoll(o);
  }
  function poseRoll(o) { const u = o.userData; o.position.y = u.rollY + u.rollT * (u.rollH - 0.10); o.updateMatrixWorld(true); u.head.constant = o.parent.getWorldPosition(new T.Vector3()).y + u.rollY + u.rollH; for (const g of u.slides || []) { g.visible = u.rollT > 0.03; g.scale.z = Math.max(0.03, u.rollT); } }
  // into the page's own tables; a house switch empties those, so it lists them all again
  function listExtra(x, from) { for (const [k, A] of [['floors', floors], ['overhead', overhead], ['colliders', colliders], ['doors', doors], ['lids', lids], ['taps', taps]]) A.push(...x[k].slice(from ? from[k] : 0)); }
  function nearExtra() {
    if (!booted) return; let wait_ = '';
    for (const n of Object.keys(extras)) { const x = extras[n]; if (x.land) continue; const NEAR = seated() ? 10 : 22, FAR = NEAR + 14, d = awayFrom(x);
      if (d < 7 && !seated() && (x.inside === 'loading' || x.tries && !x.inside)) wait_ = n;
      if (d < (seated() ? 16 : PHONE ? 30 : 45) && !x.inside && !(x.again > performance.now())) {
        x.inside = 'loading'; town.hold++; const free = () => { town.hold--; townNext(); };
        loadFor(n, '_inside').then(async g => { free(); await unitsLater; x.tries = 0; x.inside = g; takeExtra(x, g); hangReal(x, g); shadowsDirty(); }, e => { free(); x.inside = null; x.tries = (x.tries || 0) + 1; x.again = performance.now() + (/not uploaded/.test(e && e.message) ? 1e9 : Math.min(20000, 2000 * x.tries)); if (x.again > 1e9) x.tries = 0; });
      }
      else if (x.inside && x.inside.isObject3D) { const v = d < (x.inside.visible ? FAR : NEAR); if (v !== x.inside.visible) { x.inside.visible = v; shadowsDirty(); } } }
    comingIn(wait_);
    // the house itself, the same way: what is in its rooms is not drawn while you drive by or stand off down the street
    const H = house.children.filter(o => /^(house|slab_house)_(furniture|framing|garagefurn)$/.test(o.name)); if (!H.length) return;
    const dh = Math.max(-9 - pos.x, pos.x - 10, -17 - pos.z, pos.z - 4, 0), on = seated() ? dh < 4 : fly || dh < (H[0].visible ? 34 : 24); if (H[0].visible !== on || H.some(o => o.visible !== on)) { for (const o of H) o.visible = on; shadowsDirty(); }
  }
  // a small note while the inside of the place you stand at is still on its way
  let coming = null;
  function comingIn(n) {
    if (!n) { if (coming && coming.style.display !== 'none') coming.style.display = 'none'; return; }
    if (!coming) { coming = document.createElement('div'); coming.id = 'coming_in'; coming.style.cssText = 'position:fixed;left:50%;top:22%;transform:translateX(-50%);padding:10px 18px;border-radius:14px;background:rgba(16,18,22,.86);color:#F5F2EB;font:600 16px system-ui,sans-serif;pointer-events:none;z-index:40'; document.body.appendChild(coming); }
    const F = (window.__loads || {}).files || []; let f = null; for (let i = F.length - 1; i >= 0 && !f; i--) if (F[i].name === fileOf(n) + '_inside.glb') f = F[i];
    const t = 'Loading the inside' + (f && f.total ? ' ' + Math.min(99, Math.round(100 * f.loaded / f.total)) + '%' : ' ...'); if (coming.textContent !== t) coming.textContent = t; coming.style.display = 'block';
  }
  const seated = () => document.body.classList.contains('hp-seat');
  // metres from the walls of a building on the street, off its own roof
  function awayFrom(x) {
    if (!x.box) { const b = x.box = new T.Box3(), q = new T.Box3(), o = street.position; for (const m of x.overhead) if (/^roof_/.test(nodeName(m))) b.union(q.setFromObject(m)); if (b.isEmpty()) b.setFromObject(x.root); b.min.sub(o); b.max.sub(o); }
    const X = pos.x - street.position.x, b = x.box; return Math.hypot(Math.max(b.min.x - X, X - b.max.x, 0), Math.max(b.min.z - pos.z, pos.z - b.max.z, 0));
  }
  // ---------------------------------------------------------------- the shop's shelves, placed by hand (2026-12-28, Jake: "a whole bunch of shelving and stuff in it ... I want them to be able to place it")
  // shop_inside.glb carries one of each piece (kit_<key>), shop_layout.json says which stand where to begin with, the rooms they must stay in and
  // what is already on the floor. Move shelves (only there while you stand in the shop): tap a piece and it goes where you look, against the wall
  // when you look at the wall; tap again and it stands. The layout is kept on this phone or computer. Copy gives it as text, for the file.
  const shop = { x: null, lay: null, items: [], on: false, sel: null, undo: [], was: null, ui: null }, SHOP_KEY = 'hp_shop_layout_v2', IN3 = 0.0762;
  const shopText = () => JSON.stringify(shop.items.filter(i => i !== shop.sel || shop.was).map(i => { const q = i === shop.sel ? shop.was : i; return { t: i.t, x: +q.x.toFixed(3), y: +q.y.toFixed(3), yaw: q.yaw }; }));
  async function shopShelves(x) {
    for (const k of x.kits) k.visible = false;
    if (shop.x) return; shop.x = x; let l; try { l = await jsonLater('./shop_layout.json'); } catch (e) { return; } if (!l) return;
    shop.lay = l; let mine = null; try { mine = JSON.parse(localStorage.getItem(SHOP_KEY)); } catch (e) { }
    shopSet(Array.isArray(mine) ? mine : l.pieces); shopUI();
  }
  function shopSet(list) { for (const i of [...shop.items]) shopDrop(i); for (const p of list) if (shop.lay.kit[p.t]) shopAdd(p); shadowsDirty(); }
  function shopAdd(p) {
    const K = shop.lay.kit[p.t], src = shop.x.kits.find(k => nodeName(k) === 'kit_' + p.t); if (!src) return null;
    const i = { t: p.t, x: +p.x, y: +p.y, yaw: ((+p.yaw || 0) % 360 + 360) % 360, g: new T.Group() }, m = src.clone(); m.visible = true; i.g.add(m); i.g.name = 'shop_piece';
    i.col = new T.Mesh(new T.BoxGeometry(K.w, K.h, K.d), src.material && !Array.isArray(src.material) ? src.material : new T.MeshBasicMaterial()); i.col.position.y = K.h / 2; i.col.visible = false; i.col.name = 'col_shop_piece'; i.g.add(i.col);
    m.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    shop.x.root.add(i.g); shop.items.push(i); shopPose(i); shopSolid(i, true); return i;
  }
  function shopPose(i) { i.g.position.set(i.x, 0.004, -i.y); i.g.rotation.y = i.yaw * Math.PI / 180; i.g.updateMatrixWorld(true); }
  function shopSolid(i, on) { for (const A of [colliders, shop.x.colliders]) { const k = A.indexOf(i.col); if (on && k < 0) A.push(i.col); if (!on && k >= 0) A.splice(k, 1); } }
  function shopDrop(i) { shopSolid(i, false); shop.x.root.remove(i.g); i.col.geometry.dispose(); shop.items.splice(shop.items.indexOf(i), 1); }
  function shopFoot(i) { const K = shop.lay.kit[i.t], side = i.yaw % 180 !== 0, a = (side ? K.d : K.w) / 2, b = (side ? K.w : K.d) / 2; return [i.x - a, i.y - b, i.x + a, i.y + b, a, b]; }
  function shopFits(i) {
    const f = shopFoot(i), e = 0.004, hit = r => f[0] < r[2] - e && f[2] > r[0] + e && f[1] < r[3] - e && f[3] > r[1] + e;
    return shop.lay.rooms.some(r => f[0] >= r[0] - e && f[1] >= r[1] - e && f[2] <= r[2] + e && f[3] <= r[3] + e) && !shop.lay.keep.some(hit) && !shop.items.some(o => o !== i && hit(shopFoot(o)));
  }
  function shopLocal(p) { const v = shop.x.root.worldToLocal(p.clone()); return [v.x, -v.z]; }
  function inShop() { if (!shop.lay) return false; const [x, y] = shopLocal(pos); return x > -1 && x < 19.3 && y > -1 && y < 13.2; }
  // where a piece stands, said the way the Stock Map in Comms says it: feet from the left wall and from the back wall to its left back corner, to the half foot
  function shopSpot(i) {
    const P = shop.lay.plan, d = shop.lay.pieces.find(p => p.t === i.t && p.p && p.x === +i.x.toFixed(3) && p.y === +i.y.toFixed(3) && p.yaw === i.yaw); if (!P) return null; if (d) return d.p;
    const f = shopFoot(i), h = v => Math.max(0, Math.round(v * 2) / 2); return [h((i.x - P.x0) / P.sx - f[4] / 0.3048), h((P.y0 - i.y) / P.sy - f[5] / 0.3048)];
  }
  function shopWhere(i) { const p = shopSpot(i); return p ? p[0] + ' ft from the left wall, ' + p[1] + ' ft from the back wall' + (i.yaw % 180 ? ', turned' : '') : ''; }
  function shopRacks() {
    return shop.items.filter(i => shop.lay.kit[i.t].s && i !== shop.sel).map(i => { const K = shop.lay.kit[i.t]; return K.n + ': ' + K.s.join(' x ') + ' in, ' + K.r[0] + ' shelves of ' + K.r[1] + ', ' + shopWhere(i); }).sort().join('\n');
  }
  function shopSave() { try { localStorage.setItem(SHOP_KEY, shopText()); } catch (e) { } shadowsDirty(); }
  function shopTake(i) { shop.sel = i; shop.was = { x: i.x, y: i.y, yaw: i.yaw }; shopSolid(i, false); shopUI(); }
  function shopNew(t) { if (shop.sel) shopCancel(); const [x, y] = shopLocal(pos), i = shopAdd({ t, x, y, yaw: 0 }); if (!i) return; shopTake(i); shop.was = null; shopUI(); }
  function shopKeep(before) { shop.undo.push(before); if (shop.undo.length > 40) shop.undo.shift(); shopSave(); shopUI(); }
  function shopPut() { const i = shop.sel; if (!i || !shopFits(i)) return false; const before = shopText(); shop.sel = null; shop.was = null; shopSolid(i, true); shopKeep(before); return true; }
  function shopAway() { const i = shop.sel; if (!i) return; const before = shopText(); shop.sel = null; shop.was = null; shopDrop(i); shopKeep(before); }
  function shopCancel() { const i = shop.sel; if (!i) return; shop.sel = null; if (shop.was) { Object.assign(i, shop.was); shopPose(i); shopSolid(i, true); } else shopDrop(i); shop.was = null; shopUI(); }
  function shopUndo() { if (shop.sel) return shopCancel(); if (!shop.undo.length) return; shopSet(JSON.parse(shop.undo.pop())); shopSave(); shopUI(); }
  // where you look, on the floor, kept inside the room you look into: aim at a wall and the piece stands against it
  function shopAim(i) {
    const d = camera.getWorldDirection(new T.Vector3()), fy = shop.x.root.getWorldPosition(new T.Vector3()).y, flat = Math.hypot(d.x, d.z) || 1e-6;
    const far = Math.max(1.3, Math.min(9, d.y < -0.02 ? (pos.y - fy) / -d.y * flat : 9)), [x, y] = shopLocal(new T.Vector3(pos.x + d.x / flat * far, fy, pos.z + d.z / flat * far)), [mx, my] = shopLocal(pos);
    const R = shop.lay.rooms, inR = (r, a, b) => a >= r[0] - .1 && a <= r[2] + .1 && b >= r[1] - .1 && b <= r[3] + .1, r = R.find(q => inR(q, mx, my)) || R.find(q => inR(q, x, y)) || R[R.length - 1], f = shopFoot(i);
    const to = (v, lo, hi) => lo > hi ? (lo + hi) / 2 : v <= lo + IN3 ? lo : v >= hi - IN3 ? hi : lo + Math.round((v - lo) / IN3) * IN3;
    i.x = to(x, r[0] + f[4], r[2] - f[4]); i.y = to(y, r[1] + f[5], r[3] - f[5]); shopPose(i);
  }
  function shopStep() {
    if (!shop.lay || !shop.ui) return; const here = inShop() && !CHECK && !fly && !ball && !elev;
    if (!here && shop.on) shopMode(false); shop.ui.btn.style.display = here && !shop.on ? '' : 'none';
    if (!shop.sel) { if (shop.box) shop.box.visible = false; return; }
    const i = shop.sel, K = shop.lay.kit[i.t]; shopAim(i); const ok = shopFits(i);
    if (!shop.box) { shop.box = new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial({ transparent: true, opacity: 0.28, depthWrite: false })); shop.x.root.add(shop.box); }
    const b = shop.box; b.visible = true; b.material.color.setHex(ok ? 0x35c46a : 0xe5372b); b.position.set(i.x, K.h / 2 + 0.01, -i.y); b.rotation.y = i.g.rotation.y; b.scale.set(K.w + 0.03, K.h, K.d + 0.03);
    if (shop.ok !== ok) { shop.ok = ok; shopUI(); } else if (shop.at) { const t = shopWhere(i); if (shop.at.textContent !== t) shop.at.textContent = t; }
  }
  function shopMode(on) { if (!on && shop.sel) shopCancel(); shop.on = on; shop.adding = false; shopUI(); }
  // a tap while the shelves are being moved: pick one up, or stand the one you have. True when it was the shelves' tap
  function shopTap() {
    if (!shop.on) return false; if (shop.sel) { shopPut(); return true; }
    ray.far = 12; const h = ray.intersectObjects(shop.items.map(i => i.g.children[0]), true)[0]; if (!h) return false;
    const i = shop.items.find(q => { let o = h.object; while (o && o !== q.g) o = o.parent; return !!o; }); if (i) shopTake(i); return !!i;
  }
  function shopUI() {
    if (!shop.ui) {
      const st = document.createElement('style'); st.textContent = '#shopbtn{position:absolute;right:136px;bottom:16px;z-index:9;height:44px;padding:0 16px;border:1px solid var(--line);border-radius:999px;background:var(--glass);color:var(--text);font:600 13px/1 var(--font);cursor:pointer}#shopbar{position:absolute;bottom:16px;left:50%;transform:translateX(-50%);z-index:9;max-width:calc(100vw - 280px);display:none;flex-direction:column;align-items:center;gap:8px;padding:9px 12px;border:1px solid var(--line);border-radius:14px;background:var(--glass-strong);color:var(--text);font:500 13px/1.3 var(--font);text-align:center}#shopbar div{display:flex;flex-wrap:wrap;justify-content:center;gap:6px}#shopbar button{min-height:40px;padding:0 13px;border:1px solid var(--line);border-radius:10px;background:var(--fill);color:var(--text);font:600 13px/1 var(--font);cursor:pointer}#shopbar button.main{background:var(--hp-amber);color:var(--hp-ink);border-color:transparent}#shopbar button:disabled{opacity:.45}@media (max-height:500px){#shopbtn{right:124px;bottom:12px}#shopbar{bottom:12px;padding:6px 10px;gap:6px}}body.showmode #shopbtn{display:none!important}'; document.head.appendChild(st);
      const btn = document.createElement('button'), bar = document.createElement('div'); btn.id = 'shopbtn'; btn.textContent = 'Move shelves'; btn.style.display = 'none'; btn.onclick = () => shopMode(true); bar.id = 'shopbar'; document.body.append(btn, bar); shop.ui = { btn, bar };
    }
    const bar = shop.ui.bar; bar.style.display = shop.on ? 'flex' : 'none'; bar.textContent = ''; if (!shop.on) return;
    const say = t => { const p = document.createElement('span'); p.textContent = t; bar.appendChild(p); }, row = document.createElement('div'), but = (t, f, main, off) => { const b = document.createElement('button'); b.textContent = t; b.onclick = f; if (main) b.className = 'main'; b.disabled = !!off; row.appendChild(b); };
    if (shop.sel) {
      say(shop.lay.kit[shop.sel.t].n + (shop.ok === false ? ': no room there' : ': look where it goes')); shop.at = document.createElement('span'); shop.at.textContent = shopWhere(shop.sel); bar.appendChild(shop.at);
      but('Turn', () => { shop.sel.yaw = (shop.sel.yaw + 90) % 360; }); but('Put it down', shopPut, true, shop.ok === false); but('Take it away', shopAway); but('Never mind', shopCancel);
    } else if (shop.adding) { say('Pick one to add'); for (const k of Object.keys(shop.lay.kit)) but(shop.lay.kit[k].n, () => { shop.adding = false; shopNew(k); }); but('Back', () => { shop.adding = false; shopUI(); });
    } else {
      say(shop.said || 'Tap a shelf to pick it up'); shop.said = '';
      but('Add', () => { shop.adding = true; shopUI(); }); but('Undo', shopUndo, false, !shop.undo.length); but('Start over', () => { const b = shopText(); shopSet(shop.lay.pieces); shopKeep(b); });
      but('Rack list', () => { const t = shopRacks(); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => { shop.said = 'Every rack, its size and its spot is copied. Paste it in a message'; shopUI(); }, () => { prompt('Copy this', t); }); });
      but('Copy', () => { const t = shopText(); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => { shop.said = 'Copied. Send it to Claude to make it everyone\'s'; shopUI(); }, () => { prompt('Copy this', t); }); }); but('Done', () => shopMode(false), true);
    }
    bar.appendChild(row);
  }
  // ---------------------------------------------------------------- the Views tab takes you to any building on the street
  const PLACES = { crawl: ['Crawl space house'], slab: ['Slab house'], double_wide: ['Double-wide', 9, -7, 0], convenience_store: ['Store', 12, 6.5, Math.PI], shop: ['Our shop', 9.1, -9, 0], office_trailer: ['Our office', 0, -8, 0], connexes: ['Our Connexes', 0, -11, 0], town_hall: ['Town hall', 0, -11, 0], high_school: ['High school', 0, -8, 0], field_house: ['Field house', 0, -8, 0], ball_fields: ['Football field', 0, -22, 0], single_wide: ['Single wide', 11, -8, 0], strip_center: ['Shopping center', 30, 9, Math.PI], grocery: ['Grocery store', 25, 9, Math.PI], townhome: ['Townhomes', 9, -9, 0],
    old_house: ['Old house', 0, -9, 0], ranch_a: ['Happy Lane ranch', -1, -8, 0], walkout_a: ['Walkout basement', -1, -8, 0], big_house: ['Big house', -2, -14, 0], water_works: ['Water tower', 0, -9, 0], wastewater: ['Wastewater plant', 0, 6, 0], mansion: ['Mansion', 0, -18, 0], school_pools: ['School pools', 0, -3, 0], spa: ['Day spa', 0, -8, 0], movie_theater: ['Movie theater', 0, -9, 0], clinic: ['Clinic', 50.5, 9, Math.PI], hospital: ['Hospital', 6, -9, 0] };
  async function goPlace(k) {
    const p = PLACES[k]; if (!p || elev) return; const me = goPlace.last = (goPlace.last || 0) + 1, clear = async () => { for (let i = 0; crossing && i < 200; i++) await new Promise(r => setTimeout(r, 100)); return !crossing && me === goPlace.last; }; if (!await clear()) return;      // pressed while the page swaps houses: it goes when that is done; the last one pressed counts
    if (!EXTRA[k]) { if (k !== CONFIG.foundation) { crossing = true; try { await switchFoundation(k); } finally { crossing = false; } } else goTo('spawn_door'); return; }
    townNext(k); for (let i = 0; !extras[k] && i < 240; i++) await new Promise(r => setTimeout(r, 250));      // pressed before the street has come in: it waits for the building
    if (!extras[k] || !await clear()) return; const E = EXTRA[k], L = LOTS[CONFIG.foundation]; glide = null; const ty = (E.yaw || 0) * Math.PI / 180; pos.set(E.x + p[1] * Math.cos(ty) - p[2] * Math.sin(ty) - L.x, E.up + L.up + EYE, -E.y - p[1] * Math.sin(ty) - p[2] * Math.cos(ty)); yaw = p[3] + ty; pitch = 0;
  }
  (() => { const pg = document.querySelector('[data-page="views"]'); if (!pg) return; const r = document.createElement('div'); r.className = 'row'; r.id = 'places'; for (const k of Object.keys(PLACES)) { const b = document.createElement('button'); b.textContent = PLACES[k][0]; b.onclick = () => goPlace(k); r.appendChild(b); } pg.appendChild(r); })();
  function placeStreet(f) {
    street.position.set(-LOTS[f].x, LOTS[f].up, 0); street.updateMatrixWorld(true);
    rolls.forEach(poseRoll);
    for (const [o, at] of farTrees) o.userData.trunks = at.map(t => [t[0] - LOTS[f].x, t[1]]);
  }
  // the light outside of a house, up or down; what you can stand on and walk into goes with it
  async function outside(f, up) {
    if (!outsides[f]) { if (!up) return; await outsideOf(f); } const r = outsides[f]; if (!r) return;
    for (const [A, L] of [[floors, r.floor], [colliders, r.wall]]) for (const o of L) { const i = A.indexOf(o); if (up && i < 0) A.push(o); if (!up && i >= 0) A.splice(i, 1); }
    if (up) { street.add(r.root); r.root.updateMatrixWorld(true); } else street.remove(r.root);
  }
  async function outsideOf(f) {
    let r; { let g; try { g = await load('./' + LOTS[f].out + '.glb'); } catch (e) { return; } if (outsides[f]) return;
      r = outsides[f] = { root: g.scene, floor: [], wall: [] }; r.root.name = LOTS[f].out; r.root.position.set(LOTS[f].x, -LOTS[f].up, 0); tuneMaterials(r.root); cutLeaves(r.root);
      r.root.traverse(o => { if (!o.isMesh) return; const n = nodeName(o); if (/^col_/.test(n)) { o.visible = false; r.floor.push(o); r.wall.push(o); } else if (/^floor_/.test(n)) r.floor.push(o); for (const m of [].concat(o.material)) m.side = T.DoubleSide; }); }
  }
  // 2026-12-29: the house you came from was drawn whole, every pipe and cabinet, from the far end of the street (2.7 of 3.5 million triangles). From down the road it is its
  // light outside too. Only the drawing changes: what you stand on and walk into stays the real one's.
  const home = { f: '', hid: false, busy: false, off: [] };      // off: what was put out, to bring back just that (the street hangs in the house's own group and stays)
  // what stands out in the yard stays: the swing set, the chairs and the grill, the condenser. What is in the rooms or down in the ground goes, and the small parts of what stays
  const yardBox = new T.Box3(), yardSeen = new Set();
  function homeOut() {
    const off = o => { if (o.visible) { o.visible = false; home.off.push(o); } }, low = -0.65 + LOTS[CONFIG.foundation].up;
    for (const o of house.children) if (o !== street) { if (!/_extras$/.test(o.name)) off(o); else if (!yardSeen.has(o)) { yardSeen.add(o); for (const c of o.children) if (!/_(yard|porch)_/.test(c.name)) off(c); } }
    for (const o of equip.children) { if (yardSeen.has(o)) continue; yardSeen.add(o); const b = yardBox.setFromObject(o); if (b.isEmpty()) continue; const x = (b.min.x + b.max.x) / 2, z = (b.min.z + b.max.z) / 2;
      if (x > -7.6 && x < 9.9 && z > -17 && z < 3.2 || b.max.y < low) off(o); else o.traverse(m => { if (!m.isMesh) return; const g = m.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); if (g.boundingSphere.radius * m.matrixWorld.getMaxScaleOnAxis() < 0.1) off(m); }); }
  }
  function stepHome() {
    const f = CONFIG.foundation, show = () => { if (!home.hid) return; home.hid = false; for (const o of home.off) o.visible = true; home.off.length = 0; yardSeen.clear(); shadowsDirty(); };
    if (home.f !== f) { show(); home.f = f; } if (crossing || !booted || !streetFloors.length) return show();
    const ride = seated(), d = Math.hypot(Math.max(Math.abs(pos.x) - 19, 0), Math.max(pos.z - (ride ? 15.5 : 32), -46 - pos.z, 0)), far = !elev && !ball && !glide && d > (ride ? (home.hid ? 1 : 3) : home.hid ? 2 : 6);      // how far off its own lot you are, the street in front of it counted in unless you are driving by: School Road goes by just past the side yard
    if (!far) { if (home.hid) { show(); const r = outsides[f]; if (r) street.remove(r.root); } return; }
    if (home.hid) homeOut();      // a piece that came in after you left
    if (home.hid || home.busy) return; if (!outsides[f]) { home.busy = true; outsideOf(f).finally(() => { home.busy = false; }); return; }
    street.add(outsides[f].root); outsides[f].root.updateMatrixWorld(true); home.hid = true; homeOut(); if (pipes.visible) { pipes.visible = false; home.off.push(pipes); } shadowsDirty();
  }
  // on foot past the creek: the house on that side is the one to have in full. Not while flying (or in a machine's seat), looking inside a pipe or gliding.
  function whichHouse() {
    if (crossing || !booted || !streetFloors.length || fly || ball || elev || glide || (window.walk && window.walk.stay)) return;     // stay: his truck is out here (Comms sets it), so nothing on the street moves over
    if (pos.z > 34) return;      // up Second Street neither house is next to you
    const x = pos.x + LOTS[CONFIG.foundation].x, f = x < 57 ? 'crawl' : x > 65 ? 'slab' : CONFIG.foundation;
    if (f !== CONFIG.foundation && outsides[f]) crossTo(f);
  }
  async function crossTo(f) {
    crossing = true;
    try { const first = filesOf(f).first.map(q => './' + q + '.glb'); prefetch(first); await Promise.all(first.map(u => prefetched[u])); await switchFoundation(f, true); }
    catch (e) { console.error(e); } finally { crossing = false; }
  }
  const ceilGlow = [];
  async function loadHouse(files) {
    if (files === HOUSE_FIRST) ceilGlow.length = 0;
    for (const f of (files || HOUSE_FILES)) {
      // round 98 progress hook: the app's loading screen reads window.__walkProgress (stage, file, counts; the shim adds the bytes). Nothing else changes.
      window.__walkProgress = { stage: files === HOUSE_FIRST ? 'house' : 'rest', file: f, filesDone: house.children.length, filesTotal: HOUSE_FIRST.length + HOUSE_REST.length + PIPE_FILES.length, bytesDone: 0, bytesTotal: 0 };
      status.textContent = 'loading ' + f; let g; try { g = await load('./' + f + '.glb'); } catch (e) { if (f === 'slab_house_extras') { console.warn('no ' + f); continue; } throw e; } const root = g.scene; root.name = f; house.add(root);     // the extras are dressing: the house never waits on them
 footIn(root); root.updateMatrixWorld(true); tuneMaterials(root); if (/house_site|house_floor1|house_attic|house_crawl|slab_house_slab/.test(f)) { cutLeaves(root); batchFar(root); markShadows(root, false); }
      if (f === 'slab_house_extras') markShadows(root, true);
      // 2026-09-25, the slab house: it shares the crawl house's furniture, less the two garage pieces it carries at its own garage slab's height
      if (f === 'house_furniture' && CONFIG.foundation === 'slab') root.traverse(o => { let p = o; while (p && p !== root) { if (/^furn_((tool_chest|shelving)_garage|garage_)/.test(p.name)) { o.userData.slabSkip = true; o.visible = false; break; } p = p.parent; } });
      root.traverse(o => {
        if (o.userData.slabSkip) return;
        houseByName[o.name] = o;
        if (o.name.startsWith('door_') && !(o.parent && o.parent.name.startsWith('door_'))) {     // the top node of a door (a mesh, or a group of one mesh per material)
          // the overhead door: four sections, the opener trolley and its arm, all driven together by garageDoor
          if (o.name.startsWith('door_garage_driveway')) { o.userData.isDoor = true; o.userData.sectional = true; o.userData.garage = true; o.userData.open = false; doors.push(o); garageDoor.nodes.push(o); }
          else { o.userData.isDoor = true; o.userData.open = false; o.userData.target = 0; o.userData.dir = o.name.includes('outside') ? -1 : 1; doors.push(o); }
        }
        if (o.name.startsWith('sock_')) sockets[o.name] = o;
        if (o.name.startsWith('lid_') && o.isMesh) lids.push(o);
        if (o.name.startsWith('wp_') || o.name.startsWith('spawn_')) waypoints[o.name] = o;
        if (o.isMesh) {
          if (o.name.startsWith('col_')) { o.visible = false; colliders.push(o); floors.push(o); }
          else if (o.name.startsWith('room_') || o.name.startsWith('zone_')) o.visible = false;
          else if ((o.name.startsWith('floor_') && !/^floor_(joists|girders|blocking|straps)/.test(o.name)) || o.name.startsWith('stair_')) floors.push(o);     // round 32 follow up: the framing's floor_girders are not a floor to stand on (a crouched walker stepped up onto one and then onto the house floor through the crawl door)
          else if (o.name.startsWith('furn_') && !o.name.startsWith('furn_rug')) colliders.push(o);
          if (o.name.startsWith('roof_') || o.name.startsWith('ceil_') || o.name.startsWith('floor_')) overhead.push(o);     // round 32: in the crawl the floor is over your head
          if (o.material && o.material.transparent === false && o.name.startsWith('win_')) { }
          o.material = Array.isArray(o.material) ? o.material.map(m => m.clone()) : o.material.clone();
          for (const m of (Array.isArray(o.material) ? o.material : [o.material])) { m.side = T.DoubleSide; if (o.name.startsWith('ceil_') && m.emissive) { m.emissive.copy(m.color).multiplyScalar(lightsOn ? 0.36 : 0); ceilGlow.push(m); } }     // round 119: a lit room's ceiling takes light off the floor and walls, which nothing here works out: without it every ceiling was brown
        }
      });
      root.traverse(o => { let p = o, c; while (p && c === undefined) { c = p.userData && p.userData.config; p = p.parent; } if (c !== undefined) o.userData.config = c; });
      root.traverse(o => {
        if (!o.isMesh) return;
        for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
          if (!m || !/grass_tex_cut/.test(m.name || '')) continue;
          // A constant nudge, not one that grows with the slope: the slope term (factor -2) got so large at a low angle
          // that the stripes drew over the driveway, 1.6 cm above them (Jake 2026-09-13). The stripes are also cut out
          // from under the paving and the boxes now.
          m.polygonOffset = true; m.polygonOffsetFactor = 0; m.polygonOffsetUnits = -4; m.needsUpdate = true;
        }
      });
    }
    // round 98 progress hook: the count after the last file of this call
    if (window.__walkProgress) window.__walkProgress.filesDone = house.children.length;
  }
  // ---------------------------------------------------------------- placements
  // The equipment layout. Ten alternates ship with the house and none of them could be reached here: this was one
  // hardcoded object with no UI, so the walk page has only ever shown the default. The picker below changes it.
  const CONFIG = { water_heater: 'attic_gas_tank', hvac: 'split_furnace', sewer: 'septic_spray', water: 'city_filter', softener: 'yes', filter: 'no', plumbing: 'cpvc', gas: 'natural', fault: 'none',
    soft_start: 'no', surge_condenser: 'no', locking_caps: 'no', cleanout: 'yes', saddle_tee: 'no', surge_panel: 'no', reverse_osmosis: 'no', thermostat: 'programmable', expansion_tank: 'no',
    sump: 'no', shutoff_extra: 'none',
    foundation: 'crawl',     // 2026-09-25: which house (training_house/SLAB_HOUSE_PLAN.md), crawl space or slab on grade; the slab house is its own set of files
    // round 89 integration (Jake 2026-09-23 build list): the new add on models, all off, and the commercial lot across the street
    mixing_valve: 'no', surge_wh: 'no', iaq_monitor: 'no', media_cabinet: 'no', purifier: 'no', erv: 'no', sludgehammer: 'no', freeze_cover: 'no', vacuum_breaker: 'no', commercial_lot: 'no',
    bidet: 'no', co_detector: 'no', uv_light: 'no', dehumidifier: 'no', fresh_air: 'no', hammer_arrestors: 'no', scale_inhibitor: 'no',
    // round 109 (Jake 2026-11-12, the smoke test): the kitchen vent goes out through the roof, or stops under the sink at a sure vent
    kitchen_vent: 'roof',
    // round 109 (Jake's ruling the same day): the attic air handler's condensate line runs outside, or is tied into the house drain
    condensate_tie: 'outside',
    flowsmart: 'yes', irrigation: 'no', leak_sensor: 'no', recirc_pump: 'no', recirc_return: 'no' };     // round 106: a dedicated return line, the pump on it     // round 105b: the recirculation pump after the mixing valve     // round 104 (Jake 2026-10-31): the YoLink FlowSmart in its yard box, the irrigation tee before it, its leak sensor; round 104b: the FlowSmart is on by default, everywhere (no more Moen Flo)     // round 89 (Jake 2026-09-23): parts the models already carry, now add ons, all off     // round 88 (Jake): the indoor pump basin, and a second Flo at the laundry wall or on the attic run     // round 45 (Jake): the add ons all start off
  // The septic plant, the tank, the sewer and the water service are all BURIED, so the ground gets its own switch.
  const GROUND = ['floor_terrain', 'floor_lot', 'floor_street', 'floor_patch_lawn', 'trim_riser_collar', 'site_mow_stripes', 'site_beds', 'site_shrubs', 'floor_driveway', 'floor_walkway', 'floor_crawl', 'soil', 'grass', 'backfill', 'fix_slab_house', 'fix_slab_garage', 'fix_leaveout_tub'];     // 2026-09-25: the slab too, so the drains and lines under it show
  let groundOn = true;
  function isGround(o) { return GROUND.some(p => nodeName(o).startsWith(p)); }
  const CONFIG_CHOICES = {
    water_heater: ['attic_gas_tank', 'closet_gas_tank', 'attic_electric_tank', 'closet_electric_tank', 'garage_tankless', 'garage_hybrid', 'garage_electric_tankless', 'garage_tankless_noncondensing', 'garage_gas_tank'],     // round 46: the electric tank in both tank spots (Jake)
    hvac: ['split_furnace', 'split_furnace_92', 'split_furnace_cond96', 'split_furnace_98', 'electric_attic', 'electric_attic_ra15', 'heatpump_attic', 'heatpump_attic_rd18', 'heatpump_attic_rp14', 'heatpump_attic_rp15', 'gas_pack'],
    sewer: ['septic_spray', 'septic_spray_two_tank', 'septic_gravity', 'septic_overland', 'septic_overland_lee', 'septic_overland_aquaklear', 'city_lift', 'city_lift_duplex', 'city_gravity', 'septic_spray_trash', 'septic_spray_fiberglass_train', 'septic_overland_fiberglass_train'],     // round 78: the duplex grinder station (Jake)
        // 2026-09-23: septic_spray_trash, the IM-540 trash tank in front of the Lee plant (Jake: "use the 540 Infiltrator, just put that in front")
        // round 29: gravity to the street (Jake)
    water: ['city_filter', 'well'],     // round 41: a well with a pressure tank in the garage (Jake)
    softener: ['yes', 'no'],     // round 42: with a softener the Flo is at the softener in the garage, without one it is under the house (Jake)
    filter: ['no', 'yes'],       // round 42: the spray pump filter is an add on, not on by default (Jake)
    thermostat: ['programmable', 'smart_ecobee', 'smart_nest'],     // round 45: which stat is on the hall wall (Jake)
    foundation: ['crawl', 'slab'],     // 2026-09-25 (Jake: "we definitely need a slab house too"): a change loads the other house (switchFoundation)
    plumbing: ['cpvc', 'pex', 'galvanized', 'copper', 'attic_repipe', 'pex_branch'],     // round 99: pex_branch is the slab house's trunk and branch PEX under the slab, no manifold (Jake 2026-10-02). round 97: attic_repipe is the slab house with its failed floor lines abandoned and new PEX home runs over the ceiling. 2026-09-25: copper is the slab house's soft copper in the floor. round 25: the supply exists three ways (Jake: run everything in PEX, galvanized)
    gas: ['natural', 'propane'],                 // round 29: the utility meter set, or a 250 gallon tank in the side yard with its regulators (Jake)
    sump: ['no', 'yes'],                         // round 88: the indoor pump basin under the hall bath (Jake: place the sump pump)
    // (round 104b, Jake 2026-10-31: no more Moen Flo, so no second Flo shutoff in the laundry wall or on the attic run: shutoff_extra stays 'none')
    commercial_lot: ['no', 'yes'],               // round 89: the storefront and its grease interceptor across the street, tapped into the city main
    // round 109: where the kitchen sink's vent goes. roof: up the wall and out through the roof. aav: a sure vent (an air admittance
    // valve) on a riser inside the sink base, and no kitchen pipe through the roof
    kitchen_vent: ['roof', 'aav'],
    // round 109: where the attic air handler's condensate goes. outside: out through the wall, as built. drain: tied into the building
    // drain through a wye, which is what lets a dry condensate trap pull sewer gas into the unit. Offered only with an air handler
    // layout that has the line (fits)
    condensate_tie: ['outside', 'drain'],
    // round 29: the fault scenario: a belly in the city gravity lateral, standing water in it (Jake). Round 109: the smells the smoke
    // test finds, one at a time. Four are built into the pipes (the pipe layer tags its parts fault=<value>), four are staged by the
    // page on the models already in the house (SMELL_PAGE below), and surprise picks one and does not name it until it is found.
    fault: ['none', 'belly', 'vent_open_attic', 'vent_hole_wall', 'standpipe_no_trap', 'condensate_trap_dry', 'wax_ring', 'slip_joint', 'dry_trap', 'aav_stuck', 'surprise']
  };
  // Round 109. What the PIPES read for fault. A smell the page stages itself is not a pipe layout: the pipe layer's tags (fault=none on
  // the plain city lateral, fault=belly on the bellied one, fault=vent_open_attic on the cut vent) must read 'none' for it, or every
  // part tagged fault=none would vanish with a wax ring staged. surprise reads as whatever it picked, and a smell this house cannot
  // stage (smellOff says why) reads as none. smellNow() is the smell that is really staged; cfgVal() is what a layout tag is tested
  // against (every other key is CONFIG's own value).
  const SMELL_PIPE = ['vent_open_attic', 'vent_hole_wall', 'standpipe_no_trap', 'condensate_trap_dry'], SMELL_PAGE = ['wax_ring', 'slip_joint', 'dry_trap', 'aav_stuck'];
  let smellPick = null, smellOff = '';
  function smellNow() { if (smellOff) return 'none'; const f = CONFIG.fault; return f === 'surprise' ? (smellPick || 'none') : f; }
  function cfgVal(k) { if (k !== 'fault') return CONFIG[k]; const f = smellNow(); return SMELL_PAGE.indexOf(f) >= 0 ? 'none' : f; }
  // a config value may list several layouts separated by a bar, for a run shared by two of them
  // a tag may join several clauses with & (a heater layout's PEX cold riser: water_heater=attic_gas_tank&plumbing=pex): all must hold
  // (round 109: a clause is tested against cfgVal(), which is CONFIG's own value for every key but fault: see SMELL_PAGE above. over:
  // values to test with instead of the layout's own, for asking what a tag WOULD say with one smell staged)
  function inConfig(c, over) { if (!c) return true; return c.split(';').some(alt => alt.split('&').every(cl => { const i = cl.indexOf('='), k = cl.slice(0, i); return CONFIG[k] !== undefined && cl.slice(i + 1).split('|').includes(over && over[k] !== undefined ? over[k] : cfgVal(k)); })); }     // round 89: ; separates whole alternatives (the city main: a city sewer, or the commercial lot that taps it)
  function wants(pl) { if (!pl.model) return false; return inConfig(pl.config); }
  // 2026-09-25, the slab house. Some choices belong to one house only: the slab house has no attic heater (Jake: nothing in the attic
  // unless it is HVAC), no sump, no crawl trunk for the laundry wall Flo, no attic run for the attic Flo, and its supply is PEX or soft
  // copper in the floor (Jake: "it's poured into the floor"); CPVC and galvanized are the crawl house's. fits() says whether a value is
  // offered in a house; foundationSet() is the change that takes the layout to the other house, anything that does not fit there falling
  // back to that house's default.
  const FOUNDATION_ONLY = { plumbing: { cpvc: 'crawl', galvanized: 'crawl', copper: 'slab', attic_repipe: 'slab', pex_branch: 'slab' }, water_heater: { attic_gas_tank: 'crawl', attic_electric_tank: 'crawl', garage_gas_tank: 'slab' },
    sump: { yes: 'crawl' }, shutoff_extra: { wall: 'crawl', attic: 'crawl' }, mixing_valve: { yes: 'crawl' }, surge_wh: { yes: 'crawl' }, recirc_pump: { yes: 'crawl' }, recirc_return: { yes: 'crawl' },
    // round 109: the condensate tie into the drain is the crawl house's (the slab's line ends over the furnace closet's floor drain, an air gap)
    // and so is the smell that needs it: the slab house's lists do not offer it, and a change of house takes it back to none
    condensate_tie: { drain: 'crawl' }, fault: { condensate_trap_dry: 'crawl' } };
  const FOUNDATION_DEFAULT = { slab: { plumbing: 'pex', water_heater: 'closet_gas_tank', sump: 'no', shutoff_extra: 'none', mixing_valve: 'no', surge_wh: 'no', recirc_pump: 'no', recirc_return: 'no', condensate_tie: 'outside' },
    crawl: { plumbing: 'cpvc', water_heater: 'attic_gas_tank' } };
  // round 109: one choice belongs to a kind of equipment, not to a house: the condensate tie in exists only where an attic air handler's
  // line was built to the drain (tieHvac). set: the picks being weighed on the House layout screen (the layout's own when not given).
  function fits(k, v, f, set) {
    const t = FOUNDATION_ONLY[k] && FOUNDATION_ONLY[k][v]; if (t && t !== (f || (set && set.foundation) || CONFIG.foundation)) return false;
    if (k === 'condensate_tie' && v === 'drain') return tieHvac().indexOf((set || CONFIG).hvac) >= 0;
    return true;
  }
  // (round 109: a value that does not fit the other house and has no default listed for it goes to the first value its list offers)
  function foundationSet(f) { const out = {}; for (const k in CONFIG) if (!fits(k, CONFIG[k], f)) { const d = (FOUNDATION_DEFAULT[f] || {})[k]; out[k] = d !== undefined ? d : ((CONFIG_CHOICES[k] || []).find(v => fits(k, v, f)) || CONFIG[k]); } out.foundation = f; return out; }
  // The files each house loads. Both share the attic, the furniture (less two garage pieces) and every model; the slab house's own
  // files carry the prefix slab_ (the page's file map matches by name only, so they cannot live in a folder of their own).
  function filesOf(f) { return { first: f === 'slab' ? ['slab_house_site', 'slab_house_floor1', 'house_attic', 'slab_house_slab'] : ['house_site', 'house_floor1', 'house_attic', 'house_crawl'] }; }
  function setFiles() {
    const S = CONFIG.foundation === 'slab';
    HOUSE_FIRST = filesOf(CONFIG.foundation).first;
    HOUSE_REST = S ? ['house_furniture', 'slab_house_garagefurn', 'slab_house_extras', 'slab_house_framing'] : ['house_furniture', 'house_framing'];
    PIPE_FILES = ['pipes_supply', 'pipes_dwv', 'pipes_gas', 'pipes_hvac', 'pipes_alternates'].map(f => (S ? 'slab_' : '') + f);
    J_groups = jsonLater('./pipes_groups.json');     // round 99 (speed lever 1): asked for now, read in loadPipes(); the shim answers null where the site has none
    // round 109: this house's smoke test map, asked for now and read in loadPipes() the same way (crawl: smoke_test.json, slab: slab_smoke_test.json)
    J_smoke = jsonLater('./' + (S ? 'slab_' : '') + 'smoke_test.json');
    GRADE_Y = S ? -0.15 : -0.90;
  }
  // the house carries layout tags too now (the lawn patch over the yard holes this layout does not use)
  // Flow columns carry their run's layout too, but they are off until something runs: the layout pass leaves them to
  // showFlows(), which lights only the ones that are running AND in this layout.
  function applyPipeConfig() {
    for (const root of [pipes, house]) root.traverse(o => { if (o.userData && o.userData.config !== undefined && !/^flow_/.test(nodeName(o))) o.visible = inConfig(o.userData.config) && (groundOn || !o.isMesh || !isGround(o)) && !checkHides(o); });
    shadowsDirty();
    if (typeof showFlows === 'function' && flows.length) showFlows();
  }
  // May this mesh be seen at all in this yard? Not if its placement hides it, not if it belongs to another layout, and a
  // _section only ever by the cutaway or the elevation that swaps it in. Every switch that turns things back ON asks this
  // first. They used to just set visible, so a hidden part came back the moment you pressed something (Jake
  // 2026-09-13: "sometimes when you click around, things that have been made to go away show up").
  function showable(o) {     // round 32: this was allowed(o), shadowed by allowed(o, kind) below, so the ground never came back after elevation
    if (o.userData && o.userData.placeHidden) return false;
    if (checkHides(o)) return false;     // r100a4zc: check mode
    if (o.userData && o.userData.config !== undefined && !inConfig(o.userData.config)) return false;
    return !/_section$/.test(nodeName(o));
  }
  // Round 44: placements load on approach. PEND holds what this layout wants and has not loaded; stepPlacements takes the nearest one that is
  // close or in view, one at a time. loadAll() forces the rest (the self test and the layout audits want everything).
  let PEND = [], loadingOne = false, pendT = 0, holdStep = false;     // round 98 (speed lever 4): holdStep, see HOLD_STEP_DURING_BOOT
  const _pv = new T.Vector3();
  // round 109: counted up each time the placed units are taken down (a layout change, a change of house). A placement begun before
  // that, whose model arrives after it, belongs to a yard that is gone and is dropped (place()).
  let placeEpoch = 0;
  function queuePlacements(todo) {
    PEND = [];
    for (const pl of todo) {
      const sk = sockets[pl.socket]; if (!sk) { PEND.push({ pl, p: null }); continue; }
      const p = new T.Vector3(); sk.getWorldPosition(p); PEND.push({ pl, p });
    }
    PEND.sort((a, b) => (a.p ? a.p.distanceToSquared(pos) : 1e9) - (b.p ? b.p.distanceToSquared(pos) : 1e9));
  }
  async function placeNearest(n) {
    for (let i = 0; i < n && PEND.length; i++) { const e = PEND.shift(); await place(e.pl); }
  }
  function stepPlacements(dt) {
    if (loadingOne || holdStep || !PEND.length) return;
    pendT -= dt; if (pendT > 0) return; pendT = 0.15;
    let pick = -1;
    for (let i = 0; i < PEND.length; i++) {
      const p = PEND[i].p; if (!p) continue;
      if (p.distanceTo(pos) < 20) { pick = i; break; }
      _pv.copy(p).project(camera);
      if (_pv.z < 1 && Math.abs(_pv.x) < 1.15 && Math.abs(_pv.y) < 1.15) { pick = i; break; }     // it is in front of you: load before you get there
    }
    if (pick < 0) return;
    const e = PEND.splice(pick, 1)[0]; loadingOne = true;
    place(e.pl).then(() => { pumpsOnByDefault(); }).catch(() => { }).finally(() => { loadingOne = false; });
  }
  // the pump truck wants the tanks in the yard from where it stands on the street, not when he gets there
  async function loadLike(re) { for (;;) { const i = PEND.findIndex(e => re.test(String(e.pl.model || ''))); if (i < 0) return; const e = PEND.splice(i, 1)[0]; await place(e.pl); } }
  async function loadAll() { while (PEND.length) await placeNearest(4); return equip.children.length + ' models placed'; }
  // Round 99 (agent page; heaters_tankless open item 3). The readouts on a tankless water heater's front cover (the gas units' display_ok
  // and display_fault; the electric's display_ok, display_fault, display_heating, status_led and status_led_on) are the cover's
  // SIBLINGS in the model, not its children, so when cover_off played (gas) or the cover was set aside or taken apart (electric) they
  // stayed in the air in front of the unit. At placement each one is hung on its cover keeping where it is in the world (three.js
  // attach). It goes on the cover's biggest piece (the shell): the cover has several materials, so it loads as a group of meshes, and
  // the exploded view moves those meshes one by one while a clip and set aside move the group, so the shell carries it either way.
  // The mixer finds a node by its name anywhere under the unit, so heat_on still lights display_heating and status_led_on (their scale
  // keys are local, and the cover is not scaled). userData.rides stops the node chain a click climbs at the readout (playClipOnly,
  // openPanel): a click on a readout is a click on the readout, its name and its card, never on the cover's cover_off.
  const COVER_RIDERS = {
    'gas_tankless_water_heater_condensing.glb': { front_cover: ['display_ok', 'display_fault'] },
    'gas_tankless_water_heater_noncondensing.glb': { front_cover: ['display_ok', 'display_fault'] },
    'electric_tankless_water_heater.glb': { front_cover: ['display_ok', 'display_fault', 'display_heating', 'status_led', 'status_led_on'] } };
  function coverRiders(inst, model) {
    const R = COVER_RIDERS[model]; if (!R) return;
    inst.updateMatrixWorld(true);
    for (const [cv, list] of Object.entries(R)) {
      let shell = null, big = -1;
      inst.traverse(o => { if (!o.isMesh || nodeName(o) !== cv) return; const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); if (g.boundingSphere.radius > big) { big = g.boundingSphere.radius; shell = o; } });
      if (!shell) continue;
      for (const nm of list) {
        // the readout's own node: the first object of that name going down the tree (a part with several materials is a group of meshes)
        let r = null; inst.traverse(o => { if (!r && nodeName(o) === nm) r = o; });
        if (!r || r.parent === shell) continue;
        shell.attach(r); r.userData.rides = cv;
      }
    }
  }
  // round 104 (Jake 2026-10-31, the YoLink FlowSmart): a radio clip whose far ends are other units. A placement's "signals" names the clip and,
  // per pulse node, where it starts and ends: "@node" (a point on this unit) or a pack (where that pack stands in this layout: its socket,
  // yaw and offset, "up" metres over it). The GLB carries stand ins; the clip's position tracks for those nodes are rebuilt here each time
  // the unit is placed (a layout change places it again), so the pulse lands on the hub in either house and leaves the leak sensor by
  // whichever heater stands. A far end not placed in this layout (the sensor switched off) hides its node for the whole clip.
  function packPoint(pack, up) {
    const pl = ((placements && placements.placements) || []).find(p => p.pack === pack && wants(p)); if (!pl) return null;
    const sock = sockets[pl.socket]; if (!sock) return null; const off = pl.offset || [0, 0, 0];
    const m = new T.Matrix4().copy(sock.matrixWorld).multiply(new T.Matrix4().makeRotationY(T.MathUtils.degToRad(pl.yaw || 0))).multiply(new T.Matrix4().makeTranslation(off[0], off[2], -off[1]));
    return new T.Vector3(0, up || 0, 0).applyMatrix4(m);
  }
  function retargetSignals(inst) {
    const S = inst.userData.pl && inst.userData.pl.signals, A = inst.userData.anim; if (!S || !A) return;
    const i = A.clips.findIndex(c => c.name === S.clip); if (i < 0) return;
    inst.updateMatrixWorld(true);
    const at = (ref, up) => { if (String(ref).charAt(0) !== '@') return packPoint(ref, up); const n = inst.getObjectByName(String(ref).slice(1)); return n ? n.getWorldPosition(new T.Vector3()) : null; };
    const old = A.clips[i], fps = S.fps || 24; let tracks = old.tracks.slice();
    const put = (name, tr) => { tracks = tracks.filter(t => t.name !== name); tracks.push(tr); };
    for (const p of S.pulses || []) {
      const node = inst.getObjectByName(p.node); if (!node || !node.parent) continue;
      const local = w => node.parent.worldToLocal(w.clone());
      if (p.at) {
        const w = at(p.at, p.up);
        if (w) { const l = local(w); put(p.node + '.position', new T.VectorKeyframeTrack(p.node + '.position', [0], [l.x, l.y, l.z])); }
        else put(p.node + '.scale', new T.VectorKeyframeTrack(p.node + '.scale', [0], [0, 0, 0]));
        continue;
      }
      const a = at(p.from, p.from_up), b = at(p.to, p.to_up);
      if (!a || !b) { put(p.node + '.scale', new T.VectorKeyframeTrack(p.node + '.scale', [0], [0, 0, 0])); continue; }
      const t0 = p.t[0] / fps, t1 = p.t[1] / fps, lift = Math.min(3, a.distanceTo(b) * 0.2), times = [], vals = [];
      for (let k = 0; k <= 16; k++) { const u = k / 16, w = a.clone().lerp(b, u); w.y += lift * 4 * u * (1 - u); const l = local(w); times.push(t0 + (t1 - t0) * u); vals.push(l.x, l.y, l.z); }
      put(p.node + '.position', new T.VectorKeyframeTrack(p.node + '.position', times, vals));
    }
    A.mixer.uncacheClip(old); A.clips[i] = new T.AnimationClip(old.name, old.duration, tracks);
  }
  // One clip took both doors, or all three tank lids, together. A man opens one at a time, so each has a clip of its own (Jake 2026-12-28, "utilization of actual thing")
  const TOGETHER = /^(doors_open|doors_off|lids_off|panels_off)$/;
  const ONE_LAB = { lid_aer_off: 'Aeration lid', lid_inlet_off: 'Inlet lid', lid_dosing_off: 'Pump lid', door_left_open: 'Left door', door_right_open: 'Right door', blower_door_off: 'Blower door', burner_door_off: 'Burner door', coil_door_off: 'Coil door', upper_panel_off: 'Upper panel', lower_panel_off: 'Lower panel' };
  function oneAtATime(clips) {
    const out = [];
    for (const c of clips) {
      if (!TOGETHER.test(c.name)) { out.push(c); continue; }
      const sets = {}, end = c.name.split('_')[1];
      for (const t of c.tracks) { const n = t.name.split('.')[0], m = /^(?:lid|bolts)_(aer|inlet|pump)/.exec(n) || /^door_(left|right)/.exec(n) || /^(blower|burner|coil)_door/.exec(n) || /^(upper|lower)_/.exec(n), k = m ? m[1] : ''; (sets[k] = sets[k] || []).push(t); }
      if (sets[''] || Object.keys(sets).length < 2) { out.push(c); continue; }
      for (const [k, tracks] of Object.entries(sets)) {
        const q = c.clone(); q.tracks = tracks.map(t => t.clone()); let a = Infinity, b = 0;
        for (const t of q.tracks) { const w = t.getValueSize(), V = t.values, N = t.times; for (let i = 1; i < N.length; i++) for (let j = 0; j < w; j++) if (Math.abs(V[i * w + j] - V[(i - 1) * w + j]) > 1e-5) { a = Math.min(a, N[i - 1]); b = Math.max(b, N[i]); break; } }
        if (b > a) for (const t of q.tracks) { t.trim(a, b); t.shift(-a); }
        q.name = /^lids/.test(c.name) ? 'lid_' + (k === 'pump' ? 'dosing' : k) + '_off' : /^panels/.test(c.name) ? k + '_panel_off' : end === 'open' ? 'door_' + k + '_open' : k + '_door_off'; q.uuid = T.MathUtils ? T.MathUtils.generateUUID() : q.name + Math.random(); q.resetDuration(); out.push(q);
      }
    }
    return out;
  }
  /** A pump tank's lid was made to stand on edge beside a tank on a bench. In a yard that puts half of it in the ground, so here it tips on the way over and lies flat. */
  function lidFlat(url, c) {
    if (c.name !== 'lid_off' || !/pump_tank/.test(url || '')) return c;
    for (const t of c.tracks) { if (!/^lid(_cracked|_section)?\.(position|quaternion)$/.test(t.name)) continue; const v = t.values, n = t.times.length, q0 = new T.Quaternion().fromArray(v, 0), q = new T.Quaternion();
      for (let i = 0; i < n; i++) { const k = i / (n - 1), up = Math.sin(Math.PI * k); if (/position$/.test(t.name)) v[i * 3 + 1] = v[1] + up * 0.3 + k * 0.02; else { q.fromArray(v, i * 4); const r = q0.clone().slerp(q, k > 0 ? Math.min(1, up * 0.3) : 0); r.toArray(v, i * 4); } } }
    return c;
  }
  async function place(pl) {
    const sock = sockets[pl.socket]; if (!sock) { console.warn('no socket', pl.socket); return; }
    // round 98 progress hook: the unit about to arrive (stage equipment), and below, the count once it stands
    window.__walkProgress = { stage: 'equipment', file: pl.model.replace(/^little\//, ''), filesDone: equip.children.length, filesTotal: equip.children.length + PEND.length + 1, bytesDone: 0, bytesTotal: 0 };
    const epoch = placeEpoch;
    let g; try { g = await loadModel(pl.model.replace(/^little\//, '')); } catch (e) { console.warn(e.message); return; }
    // (the layout was changed while the model was on its way: the new layout places its own)
    if (epoch !== placeEpoch) return;
    const inst = g.scene.clone(true); stampParts(g, inst); inst.userData.elevGroup = pl.elevation_group || null; tuneMaterials(inst); inst.userData.model = pl.slab_of || pl.stands_for || pl.model;     /* round 94: a Rheem unit stands for the old stand in's model name (links, clicks, add ons) */ inst.userData.socket = pl.socket;     // 2026-09-22: the socket tells the hall bath toilet from the master's for the show link
    if (g.animations && g.animations.length) { const mixer = new T.AnimationMixer(inst); mixers.push(mixer); inst.userData.anim = { mixer, clips: oneAtATime(g.animations.map(c => lidFlat(pl.model, c.clone()))), state: {} }; }
    // the shower's two streams belong to the valve AND the diverter (Jake: the diverter sends the water to the spout or the head),
    // so the page owns them: their scale tracks come out of the clips and showerStreams() below shows the one the diverter picks
    if (inst.userData.anim && /^shower\.glb$/.test(pl.model)) { for (const c of inst.userData.anim.clips) c.tracks = c.tracks.filter(t => !/^(shower_stream|spout_stream)\./.test(t.name)); inst.traverse(o => { if (o.isMesh && /^(shower_stream|spout_stream)$/.test(partName(o))) o.scale.setScalar(1); }); }
    // Round 45: a placement can carry add on lists, {key: {show: [...], hide: [...]}}. When that add on is switched on in the add ons
    // tab, its parts come out of the hide list and whatever it replaces (a deck cap over an unused hole) goes in.
    // Round 109: a block may also belong to a LAYOUT, not an add on: its key is then a layout tag, "key=value" (the kitchen sink's parts
    // for kitchen_vent=aav), tested the way every tag is. Such a block is never offered as an add on.
    const addOnShow = [], addOnHide = [];
    for (const [k, v] of Object.entries(pl.addon || {})) {
      if (k.indexOf('=') > 0 ? !inConfig(k) : CONFIG[k] !== 'yes') continue;
      for (const nm2 of (v.show || [])) addOnShow.push(nm2);
      for (const nm2 of (v.hide || [])) addOnHide.push(nm2);
    }
    const hide = new Set([...(pl.hide || []), ...addOnHide, ...(placements.hide_common || [])]); const pats = (placements.hide_patterns || []).map(p => new RegExp(p));
    for (const nm2 of addOnShow) hide.delete(nm2);
    for (const nm2 of (pl.unhide || [])) hide.delete(nm2);     // round 89: a hide_common name this model needs back (the interceptor's soil_section), still pattern hidden until its cutaway swaps it in
    // "show": a part the model shows that a hide pattern would swallow (the lift station's off float is float_off_wet, and
    // "_wet" took it, so the basin had no off float). "states": the other poses of a part a control swaps in, hidden at
    // load but NOT placement hidden, so the switch that owns them may show them (the lift station's HAND lever, its drawn
    // down water and the floats that go with it).
    const show = new Set([...(pl.show || []), ...addOnShow].filter(x => !addOnHide.includes(x))), states = new Set(pl.states || []);
    inst.userData.sectionSet = pl.section_set || null; inst.userData.sectionOpen = false;
    inst.userData.reveal = pl.reveal || null; inst.userData.revealOpen = false;
    for (const [nm, dv] of Object.entries(pl.move || {})) { const mo = inst.getObjectByName(nm); if (mo) mo.position.add(new T.Vector3(dv[0], dv[2], -dv[1])); }
    // round 89: a part held back by a hide pattern or the placement's states (not by its hide list) is soft hidden: the clip that
    // scales it up shows it while that clip is open (clipReveal). One that rests at 0.001 scale (the heaters' pitted and bare anode,
    // the waterlogged expansion tank, the monitor's displays) rests at full scale here instead, still hidden, so a finding link that
    // only switches it visible shows it whole; the clip keys its scale on top of that.
    inst.traverse(o => { const nn = nodeName(o); if (!show.has(nn) && (hide.has(nn) || states.has(nn) || pats.some(r => r.test(nn)))) { o.visible = false; if (!hide.has(nn)) { o.userData.softHidden = true; if (o.scale.x < 0.01 && o.scale.y < 0.01 && o.scale.z < 0.01) o.scale.setScalar(1); } } if (hide.has(nn) && !show.has(nn)) o.userData.placeHidden = true; if (o.isMesh) {     /* round 89: a part the placement shows is not placement hidden (the interceptor's soil: hide_common names it, show brings it back, and the cutaway and the ground switch skipped it) */ o.userData.label = nn; o.userData.pack = pl.pack || pl.model; o.userData.inst = inst;
      if (/(^|_)stream|_flow$|_flow_half$|_jet$/.test(nn) && !/spray_pattern/.test(nn)) { o.visible = false; o.userData.isStream = true; }     // round 89: (^|_) so the interceptor's co_upstream and co_downstream cleanouts are not taken for running water
      if (nn === 'bubbles' || nn === 'mix_arrows' || nn === 'airlift_spurt') o.visible = false;     // these only show while the blower is running
      if (!groundOn && isGround(o)) o.visible = false; } });     // placed while the ground is off: its own dirt stays off too
    const off = pl.offset || [0, 0, 0];
    const m = new T.Matrix4().copy(sock.matrixWorld).multiply(new T.Matrix4().makeRotationY(T.MathUtils.degToRad(pl.yaw || 0))).multiply(new T.Matrix4().makeTranslation(off[0], off[2], -off[1]));
    inst.matrixAutoUpdate = false; inst.matrix.copy(m); inst.matrixWorld.copy(m); inst.updateMatrixWorld(true);
    if (m.elements[13] < -0.5 && !pl.street) markShadows(inst, true);     // what stands out in the yard (the condenser, the tanks' lids) throws a shadow
    if (pl.street) { inst.traverse(o => { if (o.isMesh) o.updateWorldMatrix(true, false); }); fitStreet(inst, pl.street); }
    inst.userData.pl = pl;     // round 46: the unit keeps its own placement, so its add ons can be offered where it stands
    equip.add(inst);
    retargetSignals(inst);     // round 104: lora_signal's far ends on the hub and the leak sensor of this layout
    // round 98 progress hook
    window.__walkProgress = { stage: 'equipment', file: pl.model.replace(/^little\//, ''), filesDone: equip.children.length, filesTotal: equip.children.length + PEND.length, bytesDone: 0, bytesTotal: 0 };
    modelWater(inst);     // round 61: the water that runs through the model's own pipes
    coverRiders(inst, pl.model.replace(/^little\//, ''));     // round 99 (agent page): the tankless readouts go where their cover goes
    setupPlantSim(inst);     // round 67: a plant whose pump chamber, float and pump are driven by the water that arrives
    for (const r of (pl.replaces || [])) if (houseByName[r]) { houseByName[r].visible = false; houseByName[r].userData.hiddenByPlacement = true; }
    // Round 45 (Jake: "I need to be able to get into the shower so I can get up on it, that glass door is blocking me"): a shower is
    // somewhere you stand, so nothing on it stops you. You step over the curb the way the step up works everywhere else. A tub still
    // blocks, because you do not walk through a tub.
    const walkIn = /shower/.test(pl.model || '');
    inst.traverse(o => { if (o.isMesh && o.visible && !walkIn && (o.userData.label === 'cabinet' || o.userData.label === 'tub' || o.userData.label === 'range_body' || o.userData.label.endsWith('_body'))) { colliders.push(o); placedColliders.push(o); } });
    // round 89: a placed model can bring its own ground (the storefront's slab 6 in up, the lot's asphalt and walks): its floor_ meshes
    // are stood on and its roof_ meshes are overhead, the same as the house's. They go again when the layout changes (reconfigure).
    inst.traverse(o => { if (!o.isMesh || !o.visible) return; const nn = nodeName(o);
      if (/^floor_/.test(nn) && !/_section$/.test(nn)) { floors.push(o); placedFloors.push(o); }
      if (/^roof_/.test(nn)) { overhead.push(o); placedFloors.push(o); } });
    // round 109: the smell staged on this unit, if it is the one (the stain at a toilet's base, a tub trap gone dry, a sure vent stuck open)
    smellOnPlace(inst);
  }
  const placedFloors = [];
  // round 90: the placed units' colliders are their own list. reconfigure() used to empty ALL colliders, and the house's col_ walls and
  // furn_ furniture (pushed once, at load) went with them: after any layout or add on change you walked through walls and furniture.
  const placedColliders = [];
  async function reconfigure() {
    await bootDone;     // round 60: you can be let in before the pipes and placements.json have arrived, and this needs both
    addonGuard();     // round 105: a layout that cannot have the mixing valve (a tankless) switches it off before its pipes are chosen
    // round 109: the smoke test is put away before the yard is taken down (its kit and plug stand in the yard), and the smell is settled
    // before the pipes are chosen: a surprise is picked, a smell picked by name takes the layout where it can happen
    smokeDown(true); smellGuard();
    await loadPipeParts();     // round 99 (speed lever 1): the pipe parts this layout needs and does not have yet, before anything is taken down
    placeEpoch++;
    for (const c of [...equip.children]) equip.remove(c);
    for (const o of placedColliders) { const i = colliders.indexOf(o); if (i >= 0) colliders.splice(i, 1); }
    placedColliders.length = 0; mixers.length = 0;
    for (const o of placedFloors) { let i = floors.indexOf(o); if (i >= 0) floors.splice(i, 1); i = overhead.indexOf(o); if (i >= 0) overhead.splice(i, 1); }
    placedFloors.length = 0;
    // the new yard's models come in at rest, so the switches start OFF. They used to keep the last yard's state: air
    // left on in one yard, the first click on the next yard's air pump said "OFF" and nothing moved.
    pumpOn = false; sprayOn = false;
    for (const o of Object.values(houseByName)) if (o.userData && o.userData.hiddenByPlacement) { o.visible = true; o.userData.hiddenByPlacement = false; }
    applyPipeConfig();
    queuePlacements(placements.placements.filter(wants));
    status.textContent = 'placing what is in reach'; await placeNearest(6);
    status.textContent = 'ready: ' + Object.keys(sockets).length + ' sockets, ' + equip.children.length + ' placed, ' + PEND.length + ' load as you go';
    pumpsOnByDefault();
    if (window.__drawAddons) window.__drawAddons();     // round 105
    // round 109: say it plainly when the smell moved the layout, or cannot be staged in this house
    smellSay();
  }
  // Round 23 (Jake: 'we should have one cutaway, and that's what we see. Clicking more shouldn't remove more parts unless it's very
  // specifically told ... make a very good list of what's actually removable in the app and what isn't'): interactions.json IS that
  // list (training_house/tools/interactions_gen.mjs writes it, INTERACTIONS.md is the readable copy). A Look click on a placed
  // model's part does only what its entry says; a part with no entry answers with its name.
  let INTER = null, INFO = { packs: {} };
  // Round 28 (Jake: 'a panel that pops up to the side that tells us what it is and what we can do with it ... you don't know which
  // objects actually do what'). Every click on a placed unit or a pipe opens #info: the unit's name from its pack, the part, the
  // teaching text the pack carries for that part, and a button for each thing the unit can do: cut open, the run clips, the
  // covers that come off, the water, the bay, the elevation. The app can hand the page more (the price book) through
  // window.HOUSE_INFO = { packs: { <pack>: { name, text, hotspots: { <part>: [text] } } } } before the page loads.
  const infoEl = document.getElementById('info'); let CHECKS = {}; let WIRES = { runs: {}, parts: [] }; let DRAINS = {}; let ball = null;
  const pretty = n => String(n || '').replace(/\.glb$/, '').replace(/^little\//, '').replace(/__/g, ' ').replace(/_/g, ' ');
  // Round 74 (Jake, from gameplay: "you have little pop-ups to tell you what things are. It's very weird, computery text. We need to
  // be very friendly and bubbly"). Every message the page shows goes through labelEl, and most were built from object names:
  // "hvac_furnace: inducer (Run runs it)", "pipe_supply_hot_wh_attic (cut open)". friendly() is the one place they are put into
  // plain words: the unit by its pack's name, the part by the pack's own label (info.json carries them now), a house pipe by what
  // it carries and where it goes, and the stage directions as something a person would say. Nothing upstream changed, so the
  // test handles (walk.lookAction and the rest) still return the raw strings.
  const HOUSE_WORDS = [[/^pipe_supply_hot/, 'Hot water line'], [/^pipe_supply_cold/, 'Cold water line'], [/^pipe_supply_recirc/, 'Hot water recirculation line'], [/^pipe_supply_service/, 'Water service from the street'],
    [/^pipe_supply/, 'Water line'], [/^pipe_dwv_sewer/, 'Sewer line'], [/^pipe_dwv_building_drain/, 'Main drain under the house'], [/^pipe_dwv_effluent/, 'Effluent line'], [/^pipe_dwv/, 'Drain line'],
    [/^vent_dwv/, 'Plumbing vent'], [/^cleanout_dwv/, 'Cleanout'], [/^vent_gas/, 'Gas flue'], [/^vent_hvac/, 'Furnace vent pipe'], [/^pipe_gas/, 'Gas line'], [/^pipe_hvac_lineset_suction/, 'AC suction line'],
    [/^pipe_hvac_lineset_liquid/, 'AC liquid line'], [/^pipe_hvac_lineset/, 'AC lineset'], [/^pipe_hvac_condensate/, 'Condensate drain'], [/^pipe_hvac/, 'HVAC line'], [/^pipe_septic_air/, 'Air line to the septic tank'],
    [/^pipe_septic|^pipe_spray/, 'Spray line'], [/^flex_hvac/, 'Flex duct'], [/^takeoff_[a-z]+/, 'Takeoff with its manual damper'], [/^duct_hvac_supply_trunk/, 'Main supply trunk'], [/^duct_hvac_plenum_riser/, 'Supply plenum'],
    [/^duct_dryer/, 'Dryer vent'], [/^duct_hvac|^duct/, 'Duct'], [/^register_hvac/, 'Supply register'], [/^boot_hvac/, 'Register boot'], [/^cable/, 'Cable'], [/^conduit/, 'Conduit'], [/^fit_wye(?:_pipe)?/, 'Wye fitting'], [/^fit_tee(?:_pipe)?/, 'Tee fitting'], [/^fit_[a-z]+(?:_pipe)?/, 'Fitting'], [/^valve/, 'Valve'], [/^pipe/, 'Pipe']];
  const PLACE_WORDS = { wh: 'water heater', hallbath: 'hall bath', masterbath: 'master bath', hb: 'hall bath', mb: 'master bath', ks: 'kitchen sink', wc: 'toilet', lav: 'sink', dw: 'dishwasher', cw: 'washer', uf: '', dwv: '', hvac: '', bed2: 'bedroom 2', bed3: 'bedroom 3', master: 'master bedroom', living: 'living room', std80: '', cond96: '', bib: 'hose bib', tstat: 'thermostat', ahu: 'air handler', tb: '' };
  const capFirst = t => t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
  // add ons that have no inspector pack of their own, so info.json has no words for them
  const EXTRA_PACKS = { sweet_air: { name: 'Sweet Air vent filter', labels: { chamber: 'Carbon canister. It sits on top of the vent pipe, outside, above the roof', cap: 'Twist cap. Turn it to OPEN and lift it off', vent_lid: 'Vented lid over the carbon',
    carbon: 'Activated carbon. It soaks up the sewer gas smell', carbon_spent: 'Spent carbon. Time for a fresh charge', bottom_grid: 'Grid that holds the carbon up', label: 'Sweet Air label' } } };
  function plainId(id) {
    if (/^lid_sm_/.test(id)) return /^lid_sm_sewer/.test(id) ? 'Sewer manhole cover' : 'Water valve box lid';
    for (const [re, lab] of HOUSE_WORDS) { const m = re.exec(id); if (!m) continue;
      const rest = id.slice(m[0].length).split('_').filter(Boolean).filter(w => !/^\d+$/.test(w)).map(w => w in PLACE_WORDS ? PLACE_WORDS[w] : w).filter(Boolean).join(' ').replace(/master bedroom (bath|closet)/, 'master $1');
      return rest ? lab + ' (' + rest + ')' : lab; }
    return capFirst(pretty(id));
  }
  function plainPart(pack, part) {
    const P = (INFO.packs && INFO.packs[pack]) || EXTRA_PACKS[pack] || {}; const L = P.labels || {};
    return L[part] || L[part.replace(/_\d+$/, '')] || capFirst(pretty(part));
  }
  function plainPack(pack) { const P = (INFO.packs && INFO.packs[pack]) || EXTRA_PACKS[pack] || {}; return P.name || capFirst(pretty(pack)); }
  // the page's own short messages, said the way a person would say them. The sources keep their wording (the self test and the
  // handles read those); this is only what reaches the bubble.
  const PHRASES = [[/^meter down$/i, 'Meter is put away.'], [/^pliers down$/i, 'Pliers are put away.'], [/^out of the drain$/i, 'And you are back out of the drain!'],
    [/^that did not work: /, 'Hmm, that did not work: '], [/: nothing to cut here$/, ': nothing to cut open on this one. Try a pipe or a tank!'],
    [/: that does not come off$/, ': that part stays put. Try a cover, a lid or a plug!'], [/: nothing here runs, the panel lists what does$/, ': nothing runs here. The panel up top shows what does!'],
    [/: elevation is for a placed fixture or unit$/, ': pick a fixture or a unit and I will stand you back for the full view.'],
    [/^eye height (\d+) in \(([\d.]+) m\)\. Let go and it holds there, hold again to go back the other way$/, 'Eye height $1 in. Let go and you stay right there. Hold again to go back the other way.'],
    [/^holding at (\d+) in\. Hold the button again to go back the other way, tap it for the presets$/, 'Holding at $1 in. Hold again to go the other way, or tap for stand, crouch and crawl.'],
    [/^end of the line: (.*)\. S rolls back, Esc gets out$/, 'End of the line: $1. S rolls you back, Esc hops out.'],
    [/^you are inside the (.*?)\. Drag to look round in here, S rolls back up the pipe, Esc gets out$/, 'You are inside the $1! Drag to look around, S rolls back up the pipe, Esc hops out.'],
    [/^ball: /, 'Riding the ball: ']];
  const TOUCH = 'ontouchstart' in window;
  function friendly(v) {
    let t = String(v == null ? '' : v); if (!t) return t;
    for (const [re, to] of PHRASES) t = t.replace(re, to);
    let tail = '';
    t = t.replace(/\s*\[[^\[\]]+\](?=\s{2}|\s*$)/, '');                                   // the clip's own name, a label with spaces too (r99b)
    t = t.replace(/\s*\(Run runs it\)/, () => { tail = ' Tap Run and watch it go!'; return ''; });
    t = t.replace(/\s*\(cut open(?:, \d+ parts sectioned)?\)/, () => { tail = ' You are looking inside it now. Tap it again to close it back up.'; return ''; });
    t = t.replace(/:?\s*cut open \(\d+ parts sectioned\)/, () => { tail = ' You are looking inside it now. Tap it again to close it back up.'; return ''; });
    t = t.replace(/[.\s]*\(click it again to work its parts; walking lets go\)/, '. Click it again to work on it, or just walk away!').replace(/\(click again\)/, '(tap again)');
    if (TOUCH) t = t.replace(/\bClick\b/g, 'Tap').replace(/\bclick\b/g, 'tap').replace(/\bdouble tap\b/g, 'double tap');     // r99b: after the phrases, which read "click"
    const m = /^([a-z][a-z0-9]*(?:_[a-z0-9]+)*): ([a-z][a-z0-9_]*)\b/.exec(t);
    if (m && ((INFO.packs && INFO.packs[m[1]]) || EXTRA_PACKS[m[1]] || /_/.test(m[1]))) t = plainPack(m[1]) + ': ' + plainPart(m[1], m[2]) + t.slice(m[0].length);
    else { const m1 = /^([a-z][a-z0-9]*(?:_[a-z0-9]+)+): /.exec(t); if (m1) t = plainPack(m1[1]) + ': ' + t.slice(m1[0].length); }
    t = t.replace(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g, id => plainId(id));                  // any name still left in it
    t = capFirst(t.trim()); if (tail && t && !/[.!?]$/.test(t)) t += '.';
    return t ? t + tail : tail.trim();
  }
  { const d = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
    Object.defineProperty(labelEl, 'textContent', { configurable: true, get() { return d.get.call(this); }, set(v) { let f = v; try { f = friendly(v); } catch (e) { f = v; } d.set.call(this, f); } }); }
  const PACK_FLOWS = { kitchen_sink: ['faucet', 'disposal'], shower: ['tub'], 'little/washer': ['laundry'] };
  let panelFor = null, panelVerb = { key: null, verb: null };
  // Round 87 (Jake: "when you click on it... what it is, how it works. Very simple. This is a capacitor"). parts.json: one short
  // card per part name, and a prefix table for families (breaker_*, romex_*). Exact name first, then the longest prefix that fits.
  let PARTS = {}, PART_PREFIX = [];
  // (round 109: a name two units share, the furnace's blower_housing and the smoke test kit's, may carry a card of its own for one
  // pack as "<pack>:<part>", read first)
  function partCard(nm, pack) {
    const n = String(nm || ''); if (!n) return null;
    const pk = String(pack || '').replace(/^little\//, '').replace(/\.glb$/, ''); if (pk && PARTS[pk + ':' + n]) return PARTS[pk + ':' + n];
    if (PARTS[n]) return PARTS[n];
    let best = null; for (const [p, t] of PART_PREFIX) if (n.startsWith(p) && (!best || p.length > best[0].length)) best = [p, t];
    return best ? best[1] : null;
  }
  // Round 34 (Jake: "if I click the disposal and it makes a cutaway, it should say garbage disposal, run it; it needs to be very clear"):
  // every part and every clip is filed under the component it belongs to, by name, and the panel is one section per component with the
  // clicked one first and open. The unit's own things (elevation, the whole unit out, the wall) sit last under the unit's name.
  const COMPONENTS = [
    // 2026-10-29: the RO first. Its parts are their own nodes now (ro_sediment_cartridge, ro_faucet_air_gap, ro_drain_saddle ...), and
    // 'cartridge', 'air_gap' and 'drain' further down took them for the faucet, the dishwasher line and the trap
    [/^ro_|filter_housing|membrane|storage_tank/, 'RO system'],
    [/disposal|grind|turntable|splash_guard|flange_weep|mount_gap|cord_scorch/, 'Garbage disposal'], [/^faucet|sprayer|pulldown|aerator|cartridge|spout|diverter|^handle|escutcheon|mixing|shower_head|trim_plate|valve_body/, 'Faucet and valve'],
    [/dishwasher|^dw_|air_gap/, 'Dishwasher line'], [/trap|tailpiece|waste_arm|waste_tee|slip_nut|p_trap|drain|standpipe|overflow|strainer|basket/, 'Drain and trap'],
    [/^stop|supply|angle_stop|braided|shutoff/, 'Supply stops'], [/door|drawer|cabinet|toe_kick|shelf|hinge/, 'Cabinet'], [/bowl|tank_lid|flush|flapper|fill_valve|float_cup|trip_lever|rim|jet|wax_ring|closet_bolt/, 'Toilet'],
    [/burner|flame|igniter|ignition|gas_valve|gas_|manifold|orifice|pilot|thermocouple/, 'Burner and gas'], [/fan|blower|venturi|inducer|motor|wheel/, 'Fan and blower'], [/heat_exchanger|^hx|flue|exhaust|intake|vent|collector|draft/, 'Heat exchanger and venting'],
    [/compressor|evap|coil|condens|refrigerant|lineset|txv|capacitor|contactor/, 'Refrigeration'], [/element|thermostat|high_limit|anode|dip_tube|t_?p_|relief|tp_/, 'Tank and elements'], [/float|pump|impeller|check_valve|discharge|riser|lid|splice|cord|uf_|zip_tie|grip/, 'Pump and float'],
    [/breaker|deadfront|panel_door|bus|neutral|ground_bar|main_|spd|surge/, 'Panel and breakers'], [/air_filter|filter|screen/, 'Filter'], [/display|control|board|pcb|wiring|harness|sensor|switch|stat_/, 'Controls'],
    [/cover|panel|shell|louver|cap$|jacket|housing|casing|access/, 'Covers and cabinet'], [/water|stream|bubbles|scum|sludge/, 'Water'], [/ladder|sec\d/, 'Ladder']];
  function componentOf(name, inst) { const n = String(name || ''); for (const [re, lab] of COMPONENTS) if (re.test(n)) return lab; return inst ? pretty(inst.userData.model) : 'House'; }
  const FLOW_OF_CLIP = { disposal_run: 'disposal', faucet_run: 'faucet', tub_on: 'tub', shower_on: 'tub', washer_run: 'laundry', wash: 'laundry' };
  // the panel's Run buttons run the water and the air the way the old Run tool did (round 34: they used to play the clip and nothing flowed)
  function runWithFlow(inst, o, name, on) {
    if (on && !powered(inst)) return noPower(inst);
    if (on) { const no = streetDead(inst, name); if (no) return no; }
    const d = playNamed(inst, name, on); if (!d) return null;
    const fk = inst.userData.st ? null : fixtureKey(inst, name) || FLOW_OF_CLIP[name] || ((RUN_PREF.test(name) && o) ? flowKeyFor(o) : null);
    if (fk && !FIX_KEYS.has(fk)) { if (on) running.add(fk); else running.delete(fk); }     // round 64: a fixture's flow follows its clips (syncFixtureFlows)
    if (!inst.userData.st && /^(fan_run|fire_up|run)$/.test(name) && /furnace|air_handler|package/.test(inst.userData.model || '')) { if (on) running.add('fan'); else running.delete('fan'); }
    showFlows(); refreshStreams(inst);
    return name + (on ? '' : ' (back)') + (fk ? (on ? '  ' + (FLOW_SETS[fk].say || FLOW_SETS[fk].label) : '  ' + (FLOW_SETS[fk].off || 'water off')) : '');
  }
  // Round 39 (Jake: "when they come over to the unit and start working on it, a question mark bubble hovers above the item; not a bunch
  // of random question marks all over the place"): a unit gets its bubble the first time its panel opens. The bubble follows the unit's
  // top in the view; a click on it opens what it is, how it works and what we check (checklists.json by pack, the pack text as a fallback).
  // Round 42 (Jake: "once another item is clicked the question mark goes away over the item before, you should only ever see one at a time";
  // "the question mark over the cabinet system is way up in the air; it should be over the garbage disposal individually"): one bubble, keyed
  // by the unit AND the component clicked (componentOf), over the top of that component's visible meshes, not the unit's whole box (which took
  // in the tall hidden context parts)
  let bubble = null;
  // 2026-10-29: the RO sits under the kitchen sink, not on the service line. It used to alias to water_filter, so clicking it opened the
  // whole house filter's card; it opens the kitchen sink's card now, cut down to its own row (CHECK_ROWS: "Under sink filter or RO: ...").
  const CHECK_ALIAS = { garbage_disposal: 'disposal', faucet_and_valve: 'kitchen_sink', drain_and_trap: 'kitchen_sink', supply_stops: 'kitchen_sink', ro_system: 'kitchen_sink' };
  const CHECK_ROWS = { ro_system: /under sink filter|\bRO\b/ };
  function noteUnit(o) {
    const inst = o && o.userData.inst; if (!inst) return;
    const comp = componentOf(partName(o) || o.userData.label || '', inst); const key = inst.uuid + '|' + comp;
    if (bubble && bubble.key === key) return;
    if (bubble) bubble.el.remove();
    const wb = new T.Box3();
    inst.traverse(m => { if (m.isMesh && m.visible && componentOf(partName(m) || m.userData.label || '', inst) === comp) wb.expandByObject(m); });
    if (wb.isEmpty() || wb.getSize(new T.Vector3()).y > 1.4) wb.setFromObject(o);
    const el = document.createElement('div'); el.className = 'bubble'; el.textContent = '?'; el.title = comp + ': what it is and what we check';
    el.addEventListener('click', ev => { ev.stopPropagation(); aboutUnit(inst, comp); }); document.body.appendChild(el);
    bubble = { key, inst, comp, el, top: new T.Vector3((wb.min.x + wb.max.x) / 2, wb.max.y + 0.10, (wb.min.z + wb.max.z) / 2) };
  }
  const _bv = new T.Vector3();
  function stepBubbles() {
    const b = bubble; if (!b) return;
    if (!b.inst.visible || !b.inst.parent) { b.el.style.display = 'none'; return; }
    _bv.copy(b.top).project(camera); const behind = _bv.z > 1 || camera.position.distanceTo(b.top) > 14;
    if (behind || Math.abs(_bv.x) > 1.6 || Math.abs(_bv.y) > 2.5) { b.el.style.display = 'none'; return; }
    const bx = Math.max(-0.92, Math.min(0.92, _bv.x)), by = Math.max(-0.85, Math.min(0.88, _bv.y));     // close up, the top is over the frame: the bubble pins to the edge
    b.el.style.display = 'block'; b.el.style.left = ((bx + 1) / 2 * innerWidth) + 'px'; b.el.style.top = ((1 - by) / 2 * innerHeight) + 'px';
  }
  function aboutUnit(inst, comp) {
    const model = String(inst.userData.model || '').replace(/\.glb$/, '').replace(/^little\//, '');
    // round 87: the pack is on the PLACEMENT (hvac_condenser), not the file name (hvac_condenser_ac); read from the file name the About card
    // said "No notes for this unit yet" on every model whose file is not named like its pack
    const pack = inst.userData.pack || (inst.userData.pl && inst.userData.pl.pack) || model;
    const ck = String(comp || '').toLowerCase().replace(/[^a-z]+/g, '_').replace(/^_|_$/g, '');
    const cc = (ck && (CHECKS[ck] || CHECKS[CHECK_ALIAS[ck]])) || null;
    const c = cc || CHECKS[pack] || CHECKS[model] || CHECKS[model.replace(/_(inside|attic|wall|two_tank|overland.*|softener)$/, '')] || null;
    const P = (INFO && INFO.packs && (INFO.packs[pack] || INFO.packs[model])) || {};
    const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const unitName = pretty(P.name || pack);
    let h = '<div class="about"><h3>' + esc(cc ? comp + ' (' + unitName + ')' : unitName) + '</h3>';
    const rows = cc && CHECK_ROWS[ck] ? cc.checks.filter(x => CHECK_ROWS[ck].test(x)) : [];     // a part with its own row: that row alone, not the whole unit's card
    if (rows.length) {
      h += '<p><b>What we check.</b></p><ul>' + rows.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>';
    } else if (c) {
      h += '<p><b>What it is.</b> ' + esc(c.what) + '</p><p><b>How it works.</b> ' + esc(c.how) + '</p><p><b>What we check.</b></p><ul>' + c.checks.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>';
    } else if (P.text) h += '<p>' + esc(P.text) + '</p>';
    else h += '<p>No notes for this unit yet.</p>';
    h += '<button id="about_close">close</button></div>';
    infoEl.innerHTML = h; infoEl.style.display = 'block'; panelFor = null;
    const cb = document.getElementById('about_close'); if (cb) cb.onclick = () => { infoEl.style.display = 'none'; };
  }
  function wireText(o) {
    if (!o) return null; const nm = partName(o) || '';
    if (o.userData.pack) { const pk = String(o.userData.pack).replace(/^little\//, '').replace(/\.glb$/, ''); for (const e of WIRES.parts) if (e.pack.test(pk) && e.part.test(nm)) return e.text; return null; }
    return WIRES.runs[base(o.name)] || (o.parent && WIRES.runs[base(o.parent.name)]) || null;
  }
  function openPanel(o, hit) {
    if (!infoEl) return; const inst = o.userData.inst; const nm = partName(o) || o.userData.label || base(o.name);
    noteUnit(o);
    const pack = o.userData.pack || (inst && inst.userData.model) || ''; const ext = (window.HOUSE_INFO && window.HOUSE_INFO.packs && window.HOUSE_INFO.packs[pack]) || {};
    const P = Object.assign({}, INFO.packs[pack] || {}, ext);
    const title = (inst && inst.userData.pl && inst.userData.pl.title) || P.name || (inst ? pretty(inst.userData.model) : plainId(nm));     // round 94: the exact model the placement names
    const notes = [].concat((P.hotspots && P.hotspots[nm]) || [], (ext.hotspots && ext.hotspots[nm]) || []); const wt = wireText(o); if (wt) notes.unshift(wt);     // round 40: where the wire goes and why
    const acts = [];     // [label, fn, group]
    const mine = new Set(); for (let q = o; q && q !== inst; q = q.parent) { mine.add(q.name); if (q.userData.rides) break; }     // the clicked part and its node chain (round 99: up to a part hung on another, coverRiders)
    const state = (A, n) => !!(A && A.state[n] && A.state[n].open);
    if (inst) {
      const A = inst.userData.anim, S = inst.userData.sectionSet;
      const here = componentOf(nm, inst);
      if (S && S.pairs) { let any = null; inst.traverse(x => { if (!any && x.isMesh && S.pairs[partName(x)]) any = x; }); if (any) acts.push([inst.userData.sectionOpen ? 'Close it up' : 'Cut it open', () => sectionSet(any), here]); }     // any solid of the set, visible or swapped for its section
      else if (hasSection(o) || (allowed(o, 'cut'))) acts.push([cutPipes.has(o) ? 'Close it up' : 'Cut it open', () => pipeCutaway(o, hit), here]);
      if (/^electric_tank_/.test(inst.userData.model || '')) acts.push([heating.has(inst) ? 'Stop it: heating' : 'Run it: call for heat', () => callHeat(inst, !heating.has(inst)), here]);
      if (A) for (const c of A.clips) {
        if (/_loop$/.test(c.name)) continue;
        // round 35 (Jake): the spray filter's cap does not lift off the pipe from the panel either, an unneeded feature; the whole unit comes out instead
        const nc = NO_CLIPS[(inst.userData.model || '').replace(/\.glb$/, '')]; if (nc && nc.test(c.name)) continue;
        const lab = (P.clips && P.clips[c.name]) || ONE_LAB[c.name] || pretty(c.name); const on = state(A, c.name);
        const ownClip = c.tracks.some(t => mine.has(t.name.split('.')[0]));     // this clip moves the part you clicked
        const comp = ownClip ? here : componentOf(c.name, inst);
        if (/^breaker_/.test(c.name)) { const key = c.name.slice(8); if (!BREAKER_LABEL[key]) continue; (inst.userData.brkClips = inst.userData.brkClips || new Set()).add(key); const st_ = inst.userData.st, on_ = st_ ? brkOn(inst, key) : breakers[key]; if (st_ && !st_.x.units.some(u => stBreaker(siteModel(u.model)) === key)) continue; acts.push([(on_ ? 'Turn off: ' : 'Turn on: ') + (st_ ? brkWord(st_.x, key) : BREAKER_LABEL[key]) + ' breaker', () => setBreaker(inst, key, !on_), 'Panel and breakers']); continue; }
        if (CLIP_WORK.test(c.name)) acts.push([(on ? 'Stop it: ' : 'Run it: ') + lab, () => runWithFlow(inst, o, c.name, !on) || (lab + ': nothing ran'), comp]);
        else if (/^door_(left|right)_open$/.test(c.name)) acts.push([(on ? 'Shut: ' : 'Open: ') + lab, () => playNamed(inst, c.name, !on) && (lab + (on ? ' shut' : ' open')), comp]);
        else if (CLIP_REMOVE.test(c.name)) acts.push([(on ? 'Put back: ' : 'Take off: ') + lab, () => playNamed(inst, c.name, !on) && (lab + (on ? ' back' : ' off')), comp]);
        else acts.push([lab, () => playNamed(inst, c.name, !on) && lab, comp]);
      }
      if (inst.userData.st && /electric_panel/.test(inst.userData.model || '')) { const x_ = inst.userData.st.x, seen_ = new Set(['hvac', 'wh', 'septic', 'ahu', ...(inst.userData.brkClips || [])]);
        for (const u of x_.units) { const k = stBreaker(siteModel(u.model)); if (!k || seen_.has(k)) continue; seen_.add(k); const key = brkKey(u, k), on_ = x_.power[key] !== false; acts.push([(on_ ? 'Turn off: ' : 'Turn on: ') + brkWord(x_, k) + ' breaker', () => streetBreaker(x_, key, k, !on_), 'Panel and breakers']); } }
      for (const [t, fn] of applianceActs(inst)) acts.push([t, fn, here]);
      const fks = [].concat(flowKeyFor(o) ? [flowKeyFor(o)] : [], (inst.userData.st ? null : PACK_FLOWS[pack]) || []).filter((v, i, arr) => arr.indexOf(v) === i && !FIX_KEYS.has(v));     // round 64: a fixture's water has no switch of its own, its Run buttons are the switch
      const FLOW_COMP = { faucet: 'Faucet and valve', disposal: 'Garbage disposal', tub: 'Faucet and valve', laundry: 'Washer' };
      for (const fk of fks) acts.push([(running.has(fk) ? 'Water off: ' : 'Water on: ') + FLOW_SETS[fk].label, () => toggleFlow(fk), FLOW_COMP[fk] || here]);
      if (inst.userData.reveal) { let trig = null; inst.traverse(x => { if (!trig && x.isMesh && inst.userData.reveal.trigger.includes(partName(x))) trig = x; }); if (trig) acts.push([inst.userData.revealOpen ? 'Close the wall' : 'Open the wall', () => reveal(trig), 'unit']); }
      if (o.isMesh && !wholeOnly(o)) acts.push([held && held.obj === o ? 'Put it back' : 'Take it out', () => (held && held.obj === o) ? putBack() : takeApart(o), here]);     // round 30; round 35: not for the add ons, they come out whole
      if (o.isMesh) acts.push([held && held.obj === partRoot(o) && held.view ? 'Put it back' : 'View it', () => (held && held.obj === partRoot(o) && held.view) ? putBack() : viewPart(o), here]);     // round 39: fills the view at its real proportions
      acts.push([held && held.obj === inst ? 'Put the unit back' : 'Take the whole unit out', () => (held && held.obj === inst) ? putBack() : takeApart(o, true), 'unit']);     // round 31
      if (/attic_ladder/.test(inst.userData.model || '')) acts.push([ladderDown(inst) ? 'Climb the ladder' : 'Pull the ladder down', () => ladderDown(inst) ? ladderClimb(inst) : ladderAction(o, inst), 'Ladder']);
      if (/attic_ladder/.test(inst.userData.model || '') && ladderDown(inst)) acts.push(['Fold the ladder up', () => { playNamed(inst, 'ladder_down', false); return 'Ladder folded back up into the ceiling'; }, 'Ladder']);
      acts.push(['Elevation', () => { const m = elevation(unitOf(o)); setTool('look'); return m; }, 'unit']);
      if (!inst.userData.st && drainStartFor(o) && !NO_BALL.test(String((unitOf(o) || { userData: {} }).userData.model || ''))) acts.push(['Ride the drain as a ball', () => startBall(o), 'unit']);     // round 43
      // Round 46 (Jake: "my add ons should be specific when I actually click the component, like the gas water heater, it should have a
      // place for me to add the expansion tank"): the add ons that belong to THIS unit, offered on the unit itself.
      const addonKeys = [];
      for (const k of Object.keys((inst.userData.pl && inst.userData.pl.addon) || {})) if (k.indexOf('=') < 0) addonKeys.push(k);
      for (const [re_, keys] of UNIT_ADDONS) if (!inst.userData.st && re_.test(inst.userData.model || '')) for (const k of keys) if (!addonKeys.includes(k) && (CONFIG[k] === 'yes' || addonFits(k))) addonKeys.push(k);
      for (const k of inst.userData.st ? [] : addonKeys) {
        const on = CONFIG[k] === 'yes'; const lab = (on ? 'Remove the ' : 'Add the ') + ADDON_NAME[k];
        acts.push([lab, async () => { CONFIG[k] = on ? 'no' : 'yes'; addonExclusive(k); await reconfigure(); return ADDON_NAME[k] + ': ' + (CONFIG[k] === 'yes' ? 'in' : 'out'); }, 'Add ons']);
      }
      acts.push([blown && blown.inst === inst ? 'Put it together' : 'Take it apart (exploded view)', () => explodeUnit(inst), 'unit']);     // round 45
      if (/thermostat/.test(inst.userData.model || '')) {
        for (const [lab, key] of [['Set point up', 'up'], ['Set point down', 'down'], ['Mode: heat, cool, auto, off', 'mode'], ['Fan: auto or on', 'fan'], ['Hold the set point', 'hold'], ['Back on the schedule', 'run']])
          acts.push([lab, () => statControl(inst, key), 'Thermostat']);
      }
    } else {
      if (DRAINS[base(nm)] || DRAINS[nm]) acts.push(['Ride this drain as a ball', () => startBall(o, hit), 'This pipe']);     // round 43
      if (PIPEY.test(nm) && !NOT_CUT.test(nm)) acts.push([cutPipes.has(o) ? 'Close the pipe' : 'Cut the pipe open', () => pipeCutaway(o, hit), 'This pipe']);
      if (/^(pipe_dwv_sewer|pipe_dwv_building_drain|cleanout_dwv|pipe_dwv_effluent)/.test(nm)) acts.push([sysOn ? 'Water off' : (CONFIG.sewer.startsWith('city') ? 'Run water down the sewer' : 'Run water into the tank'), () => systemRun(), 'This pipe']);
      if (/^fix_hosebib_/.test(nm)) acts.push(['Hose bib on / off', () => hoseBib(o), 'Hose bib']);
      if (/^house_shutoff_valve/.test(nm)) acts.push(['House water on / off', () => shutoffValve(o), 'House shutoff']);
      if (/^lid_crawl_hatch/.test(nm)) acts.push([plugs.has(o) ? 'Put the hatch lid back' : 'Lift the hatch lid', () => lidOff(o), 'Crawl hatch']);
      if (/^lid_crawl_door/.test(nm)) acts.push([plugs.has(o) ? 'Put the door back' : 'Take the door off', () => lidOff(o), 'Crawl door']);     // the foundation crawl door (round 32 follow up)
    }
    panelFor = { o, hit };
    infoEl.innerHTML = '';
    const h = document.createElement('div'); h.className = 'ititle'; h.textContent = title.charAt(0).toUpperCase() + title.slice(1); infoEl.appendChild(h);
    // Round 60 (Jake: "I clicked it, gas furnace, burner door. It doesn't need to say burner door. It just needs to say gas furnace, and
    // then what all I can do with it"). The part line is gone; the tab of the component you touched is the one that opens, which says it.
    // The close button sits in the title row now, so the panel can dock at the very top without a row of its own at the bottom.
    const xb = document.createElement('button'); xb.className = 'iclose'; xb.textContent = '×'; xb.title = 'close'; xb.onclick = () => { infoEl.style.display = 'none'; }; h.insertBefore(xb, h.firstChild);
    // Round 87: the part's own card, right under the title: its name, what it is, how it works. From parts.json; nothing when the part has none.
    const card = partCard(nm, pack); if (card && card.replace(/\.$/, '').toLowerCase() !== title.toLowerCase()) { const w = document.createElement('div'); w.className = 'iwhat'; const cm = /^([^.]{1,48})\.(?:\s+([\s\S]*))?$/.exec(card); const b = document.createElement('b'); b.textContent = cm ? cm[1] : plainId(nm); const p = document.createElement('span'); p.textContent = cm ? (cm[2] || '') : card; w.appendChild(b); w.appendChild(p); infoEl.appendChild(w); }
    // Round 60 (Jake: "someone that built the app, like myself, I know where to go and what to do, but it's not very conducive to
    // someone being like, what's capable with this app? Can I see an elevation of something? Can I flush the toilet?"). Every unit
    // wears THE SAME verbs in THE SAME order: Use, Open, Cut away, Take apart, Elevation, About, and More for what is only on
    // this unit (add ons). A verb this unit has nothing for is dimmed, never missing, so after two units you know what the app
    // can do because the button is always in the same place. One thing under a verb: the verb does it. Several: they drop into
    // one row under it. Nothing closes when you use it, so they stack the way he said: "you could do a cutaway and then flush".
    // This replaces the round 45 tabs by component, whose shape changed from unit to unit. The notes live under About.
    const wire = (bar, lab, fn) => { const b = document.createElement('button'); b.textContent = lab; b.onclick = () => { let m = null; try { m = fn(); } catch (e) { m = 'that did not work: ' + e.message; } if (m === false) return;     // the about card has taken the panel over: do not draw the verbs back over it
      labelEl.textContent = typeof m === 'string' ? m : lab; labelEl.style.display = 'block'; openPanel(o, hit); }; bar.appendChild(b); };
    const verbOf = lab => {
      if (/^(Cut it open|Close it up|Cut the pipe open|Close the pipe)/.test(lab)) return 'cut';
      if (/^Elevation/.test(lab)) return 'elev';
      if (/^(Take it out|Put it back|Take the whole unit out|Put the unit back|Take it apart|Put it together)/.test(lab)) return 'apart';
      if (/^(View it|What it is)/.test(lab)) return 'about';
      if (/^(Add the|Remove the)/.test(lab)) return 'more';
      if (/^(Take off|Put back):|^(Open the wall|Close the wall|Lift the hatch|Put the hatch|Take the door off|Put the door back)/.test(lab)) return 'open';
      if (/^(Open|Shut) the (door|oven)$/.test(lab)) return 'open';
      if (/^(Light the|Turn the burners|Run it|Stop it|Water on|Water off|Breaker|Turn (on|off): |Ride|Run water|Hose bib|House water|Climb|Pull the ladder|Set point|Mode:|Fan:|Hold the|Back on)/.test(lab)) return 'use';
      return /door|lid|cover|cap\b|panel|access|filter|drawer|hatch|\boff\b/i.test(lab) ? 'open' : 'use';
    };
    if (inst) acts.push(['What it is and what we check', () => { aboutUnit(inst, componentOf(nm, inst)); return false; }, 'unit']);
    const VERBS = [['use', 'Use'], ['open', 'Open'], ['cut', 'Cut away'], ['apart', 'Take apart'], ['elev', 'Elevation'], ['about', 'About'], ['more', 'More']];
    const byVerb = {}; for (const [v] of VERBS) byVerb[v] = [];
    for (const [lab, fn] of acts) byVerb[verbOf(lab)].push([lab, fn]);
    let any = acts.length;
    const unitKey = inst ? inst.uuid : nm;
    if (panelVerb.key !== unitKey) panelVerb = { key: unitKey, verb: null };
    const bar = document.createElement('div'); bar.className = 'itabs iverbs'; infoEl.appendChild(bar);
    const body = document.createElement('div'); infoEl.appendChild(body);
    const short = t => t.replace(/^(Run it|Stop it|Water on|Water off|Take off|Put back): /, m => (/^(Stop|Water off|Put back)/.test(m) ? m.replace(': ', ' ') : '')).replace(/^./, c => c.toUpperCase());
    for (const [v, word] of VERBS) {
      const list = byVerb[v]; if (v === 'more' && !list.length) continue;
      const b = document.createElement('button'); b.className = 'itab'; b.disabled = !list.length;
      // a verb with exactly one thing under it says the thing: Flush, not Use
      b.textContent = (list.length === 1 && (v === 'use' || v === 'open')) ? short(list[0][0]).slice(0, 26) : word;
      if (panelVerb.verb === v && list.length > 1) b.classList.add('on');
      b.onclick = () => {
        if (list.length === 1 && v !== 'about') { panelVerb.verb = null; let m = null; try { m = list[0][1](); } catch (e) { m = 'that did not work: ' + e.message; } if (typeof m === 'string') { labelEl.textContent = m; labelEl.style.display = 'block'; } if (v !== 'elev') openPanel(o, hit); return; }
        panelVerb.verb = panelVerb.verb === v ? null : v; openPanel(o, hit);
      };
      bar.appendChild(b);
    }
    if (panelVerb.verb && byVerb[panelVerb.verb] && (byVerb[panelVerb.verb].length > 1 || panelVerb.verb === 'about')) {
      if (panelVerb.verb === 'about') for (const t of notes.concat(P.text ? [P.text] : [])) { const d = document.createElement('div'); d.className = 'inote'; d.textContent = t; body.appendChild(d); }
      const row = document.createElement('div'); row.className = 'iacts'; for (const [lab, fn] of byVerb[panelVerb.verb]) wire(row, lab, fn); body.appendChild(row);
    }
    if (!any) { const d = document.createElement('div'); d.className = 'inote'; d.textContent = 'Nothing to open or run on this one. Try tapping a cover, a handle, a pipe, or the whole unit!'; infoEl.appendChild(d); }
    infoEl.style.display = 'block';
  }
  // Round 28 self test (Jake: 'do a full comb through of the entire app, make sure all the clicks are actually working'): every part the
  // interaction table lists gets its Look action run for real, and every unit gets Run; the report says what answered with nothing.
  async function selfTestAll() { await loadAll(); return selfTest(); }     // round 44: the sweep wants every model loaded
  function selfTest() {
    const out = [];
    equip.children.forEach(inst => {
      const T_ = (INTER && INTER.models[inst.userData.model]) || {}; const seen = new Set();
      inst.traverse(o => { if (!o.isMesh || !o.visible) return; const p = partName(o); const e = T_[p]; if (!e || !e.look || seen.has(p)) return; seen.add(p);
        let r = null, err = null; try { r = lookAction(o, null); } catch (x) { err = String(x); }
        const moved = r && !/^([^:]*: )?[a-z0-9_ /.]+( \(Run runs it\))?$/.test(r);
        out.push({ model: inst.userData.model, part: p, look: e.look, result: r, ok: !!(moved && !err), err }); });
      const c = unitRunClip(inst); out.push({ model: inst.userData.model, part: '(unit run)', look: 'run', result: c ? c.name : null, ok: !!c });
    });
    return out;
  }
  function actionOf(o) { const inst = o.userData.inst; if (!inst || !INTER) return null; const T = INTER.models[inst.userData.model]; return (T && T[partName(o)]) || null; }
  function allowed(o, kind) {
    const a = actionOf(o); if (!a || !a.look) return false;
    if (kind === 'remove') return /^clip:|^aside$/.test(a.look);
    if (kind === 'cut') return a.look === 'section' || a.look === 'cut';
    if (kind === 'control') return /^clip:|^control$/.test(a.look);
    if (kind === 'pull') return a.look === 'pull';
    return false;
  }
  async function loadPlacements() {
    // round 98 (speed lever 4): seven round trips become one; each await keeps its own fallback below
    const J_pl = jsonLater('./placements.json'), J_ex = jsonLater('./explode.json'), J_gr = jsonLater('./grab.json'), J_in = jsonLater('./interactions.json'), J_if = jsonLater('./info.json'), J_ch = jsonLater('./checklists.json'), J_pa = jsonLater('./parts.json');
    placements = await J_pl;
    // r100a4zc: check mode's unit stands in for the placements it replaces (same socket, its own model), tagged check: true
    if (CHECK && CHECK.placement) { const rep_ = CHECK.replaces || []; placements.placements = placements.placements.filter(p_ => !rep_.some(r_ => p_.model === r_.model && p_.socket === r_.socket)).concat([Object.assign({}, CHECK.placement, { check: true })]); }
    try { EXPLODE = await J_ex; } catch (e) { EXPLODE = {}; }
    try { GRAB = await J_gr; } catch (e) { GRAB = {}; }     // round 52: what the pliers can take hold of, and what has to be dead first
    try { INTER = await J_in; } catch (e) { console.warn('no interactions.json: only pipes cut'); INTER = { models: {} }; }
    try { INFO = await J_if; } catch (e) { INFO = { packs: {} }; }
    try { CHECKS = (await J_ch).packs || {}; } catch (e) { CHECKS = {}; }
    try { const pj = await J_pa; PARTS = pj.parts || {}; PART_PREFIX = Object.entries(pj._prefix || {}); } catch (e) { PARTS = {}; PART_PREFIX = []; }     // round 87: the card a tapped part shows     // round 39: what it is, how it works, what we check     // cache busted like the models: a stale placements file hid a new key for a whole test (round 19)
    addonGuard(); if (window.__drawAddons) window.__drawAddons();     // round 105: placements are in, so the add ons list can say what fits
    queuePlacements(placements.placements.filter(wants));
    status.textContent = 'placing what is in reach'; holdStep = HOLD_STEP_DURING_BOOT; try { await placeNearest(6); } finally { holdStep = false; }
    pumpsOnByDefault();
  }
  // Round 22 (Jake: 'the air pumps on the septics should start in the on position'): a plant with an aerate clip runs it from the start
  function pumpsOnByDefault() { let has = false; equip.children.forEach(u => { const A = u.userData.anim; if (A && A.clips.some(c => c.name === 'aerate')) has = true; }); if (has && !pumpOn) pumpSwitch(); }
  // ---------------------------------------------------------------- pipes
  async function loadPipes() {
    // round 109: the smoke test's map of this house (cleanouts, roof vents, the smells built into the pipes, the fog's paths). It was
    // asked for in setFiles() and is read here, before the pipe files are chosen, because a surprise smell is picked from what this
    // house can stage and the pick decides which pipe parts the layout loads (smellGuard)
    try { SMOKE = (await J_smoke) || null; } catch (e) { SMOKE = null; }
    smellGuard();
    const want = await pipeFilesFor();     // round 99 (speed lever 1): each layer as its parts for this CONFIG, or whole
    prefetch(want.flatMap(w => w.files).map(s => './' + s + '.glb'));     // round 98 (speed lever 4): the pipe files download while the manifests round trip
    const J_pipes = jsonLater('./pipes.json'), J_drains = jsonLater('./' + (CONFIG.foundation === 'slab' ? 'slab_' : '') + 'drains.json'), J_wires = jsonLater('./wires.json');
    try { pipesMeta = await J_pipes; Object.assign(labels, pipesMeta.labels || {}); if (CONFIG.foundation === 'slab') Object.assign(labels, pipesMeta.slab_labels || {}); } catch (e) { }     // 2026-09-25: the slab house's own words for the runs it builds its own way
    // round 40 (Jake: "click wires and it says where they are going and why"): wires.json, house runs by name (they override the pipe
    // labels) and model parts by pack and part regex
    try { DRAINS = ((await J_drains).runs) || {}; } catch (e) { DRAINS = {}; }     // round 43: the ball's routes
    try { const W = await J_wires; WIRES = { runs: W.runs || {}, parts: (W.parts || []).map(e => ({ pack: new RegExp(e.pack), part: new RegExp(e.part), text: e.text })) }; Object.assign(labels, WIRES.runs); } catch (e) { }
    for (const w of want) {
      status.textContent = 'loading ' + w.lf + (w.files.length > 1 ? ' (' + w.files.length + ' parts)' : '');
      for (const s of w.files) {
        try { const g = await load('./' + s + '.glb'); addPipeFile(g, w.lf, s); }
        catch (e) {     // a part the site does not have (a manifest left behind without its parts): the whole layer, as before, once
          if (s === w.whole || pipeParts.has(w.whole)) throw e;
          console.warn('pipe part ' + s + ': ' + e.message + '; loading ' + w.whole + ' whole'); try { const g = await load('./' + w.whole + '.glb'); addPipeFile(g, w.lf, w.whole); break; } catch (e2) { console.warn('no ' + w.whole + ' either: the rest goes on without ' + s); continue; }
        }
      }
    }
  }
  // round 99 (speed lever 1): one loaded pipe file (a whole layer, or one part of it) goes under its layer's Group with every rule that
  // ran per layer file before: the streams off, the lint hidden, the flow bodies collected, the labels and the layout tag carried onto
  // every mesh. layers[lf] is the Group now (the Layers tab toggles it as before); the file's scene is a child of it named for the file.
  function layerGroup(lf) { if (!layers[lf]) { const grp = new T.Group(); grp.name = lf; pipes.add(grp); layers[lf] = grp; } return layers[lf]; }
  function addPipeFile(g, lf, stem) {
    g.scene.name = stem; layerGroup(lf).add(g.scene); tuneMaterials(g.scene); pipeParts.add(stem);
    stampParts(g, g.scene);
    g.scene.traverse(o => { if (o.isMesh && /_stream$/.test(nodeName(o))) { o.visible = false; o.userData.isStream = true; } });     // hose bib water starts off
    g.scene.traverse(o => { if (o.isMesh && /_lint$/.test(nodeName(o))) { o.visible = false; o.userData.placeHidden = true; } });     // the dryer duct's packed lint is a fault variant: Blender's hide never reached the page, so a cut duct showed it
    // The water inside the pipes. build_pipes.py puts a thinner column on the same path as the run, one for clean
    // water and one for waste, and hangs the path on it as an extra. They start off; a fixture turns them on.
    g.scene.traverse(o => {
      if (!o.isMesh || !/^flow_/.test(nodeName(o))) return;
      o.visible = false;
      const m = nodeName(o).match(/^flow_(water|waste|air)_(.+)$/); if (!m) return;
      let src = o, raw = null;
      while (src && !raw) { if (src.userData && src.userData.flow_path) raw = src.userData.flow_path; src = src.parent; }
      let path = [];
      try { path = JSON.parse(raw).map(q => new T.Vector3(q[0], q[2], -q[1])); } catch (e) { }     // blender (x, y, z) is gltf (x, z, -y)
      flows.push({ obj: o, kind: m[1], run: m[2], path: path });
    });
    g.scene.traverse(o => { if (o.isMesh) { o.userData.label = labels[base(o.name)] || (o.parent && labels[base(o.parent.name)]) || base(o.name); o.userData.layer = lf; } });
    // carry the layout tag down from the glTF extras onto every mesh of the run, so filtering is one pass
    g.scene.traverse(o => { let p = o, c; while (p && c === undefined) { c = p.userData && p.userData.config; p = p.parent; } if (c !== undefined) o.userData.config = c; });
    // round 112: the factory yard cleanout on the gravity and city gravity lines goes with the cleanout add on (a saddle tee instead, or none)
    g.scene.traverse(o => { const c = o.userData.config; if (typeof c === 'string' && /^cleanout_dwv_yard_(gravity|city_)/.test(base(o.name)) && c.indexOf('cleanout=') < 0) o.userData.config = c.split(';').map(a => a + '&cleanout=yes').join(';'); });
  }
  // the files each layer is for this CONFIG: its common part and every part whose tag is in the layout, from pipes_groups.json; a layer the
  // manifest does not list (or no manifest at all) is the one whole file it always was. Read once per start up, after setFiles() asked for it.
  async function pipeFilesFor() {
    let G = null; try { G = await J_groups; } catch (e) { G = null; }
    PIPE_GROUPS = G && G.layers ? G : null;
    return PIPE_FILES.map(f => { const L = PIPE_GROUPS && PIPE_GROUPS.layers[f]; const files = L && L.parts ? L.parts.filter(p => p.tag === null || p.tag === undefined || inConfig(p.tag)).map(p => p.file.replace(/\.glb$/, '')) : [f]; return { lf: f.replace(/^slab_/, ''), whole: f, files }; });
  }
  // a changed layout (reconfigure): the parts it needs and does not have yet, fetched together and added under their layers. Nothing loaded
  // is ever unloaded, as before, so the Layers tab keeps showing everything in and applyPipeConfig() still gates each node by its tag.
  async function loadPipeParts() {
    const want = (await pipeFilesFor()).map(w => ({ lf: w.lf, files: w.files.filter(s => !pipeParts.has(s) && !pipeParts.has(w.whole)) })).filter(w => w.files.length);
    if (!want.length) return 0;
    prefetch(want.flatMap(w => w.files).map(s => './' + s + '.glb')); status.textContent = 'fetching the layout\'s pipes';
    let n = 0; for (const w of want) for (const s of w.files) { try { const g = await load('./' + s + '.glb'); addPipeFile(g, w.lf, s); n++; } catch (e) { console.warn('pipe part ' + s + ': ' + e.message); } }
    return n;
  }
  // ---------------------------------------------------------------- controls
  const keys = {}; let yaw = 0, pitch = 0, locked = false, fly = false; let EYE = 1.6; let eye = EYE;     // eye drops when you crouch (C) or when a roof or ceiling is in the way (attic eaves)
  const pos = new T.Vector3(0, EYE, -1.0);
  const KEYMAP = { ArrowUp: 'KeyW', ArrowDown: 'KeyS', ArrowLeft: 'KeyA', ArrowRight: 'KeyD' };
  document.addEventListener('keydown', e => { keys[KEYMAP[e.code] || e.code] = true; if (KEYMAP[e.code]) e.preventDefault();
    if (e.code === 'Escape' && elev) { const m = elevation(); labelEl.textContent = m; labelEl.style.display = 'block'; }
    if (e.code === 'Escape' && held && held.view) { const m = putBack(); labelEl.textContent = m; labelEl.style.display = 'block'; }     // round 39: Esc puts a viewed part back
    if (e.code === 'Escape' && ball) endBall();     // round 43: out of the drain
    if (e.code === 'Escape' && blown) { const m = unexplode(); labelEl.textContent = m; labelEl.style.display = 'block'; }     // round 45: it goes back together
    if (e.code === 'Escape' && meter) { meterDown(); labelEl.textContent = 'meter down'; labelEl.style.display = 'block'; }     // round 48: you can put it down
    if (e.code === 'Escape' && pliers) { pliersDown(); labelEl.textContent = 'pliers down'; labelEl.style.display = 'block'; }     // round 52
    if (e.code === 'KeyR' && meter) { const m = meterPull(); labelEl.textContent = m; labelEl.style.display = 'block'; }
    if (e.code === 'KeyC' && !e.repeat && !fly) { holdT = setTimeout(() => { holdT = null; eyeHoldStart(); }, 220); }     // round 52: tap C for the presets, hold C to ride the height
    if (e.code === 'KeyE' && !e.repeat) { if (elev) { const m = elevation(); labelEl.textContent = m; labelEl.style.display = 'block'; } else setTool('elevation'); }
    const tk = { Digit1: 'look', Digit2: 'elevation', Digit3: 'work', Digit4: 'apart' }[e.code]; if (tk && !e.repeat) setTool(tk); }); document.addEventListener('keyup', e => { keys[KEYMAP[e.code] || e.code] = false;
    // round 52: a tap on C steps the presets, a hold rides the eye height and stops where you let go
    if (e.code === 'KeyC') { if (holdT) { clearTimeout(holdT); holdT = null; if (!fly) crouchStep(); } else eyeHoldStop(); } });
  // In the elevation viewer the pointer is free: drag to turn round the unit, click to work a part under the mouse.
  let drag = null, dragged = false, pickNDC = null, corrT = null;
  // Round 60 (Jake, on his phone: the pad's side to side "isn't a turn motion... I just zoom left to right really fast", while the
  // drag to look "seems a little laggy... those feel like they should be reversed"). Two things a page around this one can set:
  // a turn rate in radians a second (positive turns you right), which the app's thumb stick uses for its left and right instead of
  // pressing A and D, and a multiplier on how far a drag turns the view, which the app raises on a touch screen.
  let turnRate = 0, lookScale = 1;
  // Round 33 (Jake: "I walk with W, and I click and drag over the screen to look; when I let go of the mouse I can pop over to my tool
  // list without hitting Escape"). No pointer lock any more: drag on the view turns you, let go and the mouse is free; a click that did
  // not drag picks what is under the cursor. The same drag orbits in an elevation.
  renderer.domElement.addEventListener('mousedown', e => { if (e.button === 0) drag = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false }; });
  document.addEventListener('mouseup', e => {
    if (!drag) return; const d = drag; drag = null;
    if (d.moved) { if (elev && elev.orbit) elevCorridor(); return; }
    if (e.target !== renderer.domElement) return;
    pickNDC = new T.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); pick(); });
  renderer.domElement.addEventListener('dblclick', e => {     // round 39: double click views the part under the cursor
    if (ball) { ball.note = 5.0; labelEl.textContent = ballWhere(); labelEl.style.display = 'block'; return; }     // round 45: riding the ball, it says where you are instead
    pickNDC = new T.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(pickNDC, camera); ray.far = 6; pickNDC = null;
    const hits = ray.intersectObjects([...equip.children, ...pipes.children], true).filter(h => h.object.visible && h.object.isMesh);
    if (!hits.length) return; if (held) putBack();
    const m = viewPart(hits[0].object); labelEl.textContent = m; labelEl.style.display = 'block'; noteUnit(hits[0].object);
  });
  document.addEventListener('mousemove', e => {
    if (!drag) return; if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 3) drag.moved = true;
    const k = ((elev && elev.orbit) ? 0.005 : 0.004) * lookScale; const dx = e.clientX - drag.lx, dy = e.clientY - drag.ly; drag.lx = e.clientX; drag.ly = e.clientY;     // the cursor's own delta, not movementX: it is the same for every browser and for a scripted test
    if (ball) {
      ball.ly -= dx * k * 1.6; ball.lp -= dy * k * 1.6;
      ball.ly = Math.max(-2.4, Math.min(2.4, ball.ly)); ball.lp = Math.max(-1.2, Math.min(1.2, ball.lp)); return;
    }
    yaw -= dx * k; pitch -= dy * k; pitch = Math.max(-1.45, Math.min(1.45, pitch)); });
  const ray = new T.Raycaster(); const down = new T.Vector3(0, -1, 0);
  const up = new T.Vector3(0, 1, 0); const overhead = [];
  function headroomAt(p) {
    ray.set(new T.Vector3(p.x, p.y - eye + 0.3, p.z), up); ray.far = 3; const hits = ray.intersectObjects(overhead, false);
    return hits.length ? hits[0].distance + 0.3 : 9;
  }
  function groundAt(p) {
    // cast from knee height, not above the head: a door header (80 in) or a cabinet top under the eye line used to catch the ray and lift the player onto it
    // round 32 follow up: a downward face only counts at foot level; the underside of a door header over a crawl opening used to read as ground and lift you onto it
    // crouched you step up 30 cm, not 50: the house floor over the crawl door is 45 cm up
    const feet = p.y - eye; ray.set(new T.Vector3(p.x, feet + (crawlOn ? 0.3 : (crouchOn ? 0.32 : 0.5)), p.z), down); ray.far = 4; const hits = ray.intersectObjects(floors, false).filter(h => !h.face || h.face.normal.y > 0.3 || (h.face.normal.y < -0.3 && h.point.y <= feet + 0.05));
    return hits.length ? hits[0].point.y : null;
  }
  function blocked(from, dir) {
    // The low ray is at STEP_UP, not at knee height. At 0.35 anything taller than a kerb stopped you dead: you could
    // open the garage door into the laundry, walk up to the threshold and never get in, because the floor edge is
    // 43 cm above the garage slab and the ray hit it (Jake 2026-09-11). Ignoring anything under half a metre lets you
    // climb a step, and groundAt lifts you onto whatever you climbed. A wall still blocks; it goes to the ceiling.
    const STEP_UP = crawlOn ? 0.30 : (crouchOn ? 0.32 : 0.50);     // round 32 follow up: crouched, the step ray drops to knee height, so a 16 in crawl door opening at grade lets you through
    for (const h of [STEP_UP, Math.min(1.2, eye - 0.2)]) { ray.set(new T.Vector3(from.x, from.y - eye + h, from.z), dir); ray.far = 0.45; if (ray.intersectObjects(colliders, false).length) return true; }
    return false;
  }
  let last = performance.now(), lastPic = last;
  // ---------------------------------------------------------------- what can not be seen is not drawn (2026-12-28)
  // Standing in the driveway the page drew every part of the panel, the toilets, the sinks and the crawl pipes through the walls: 3,345 draws
  // a picture, and a phone paid for all of them. What sits whole inside the house's walls is skipped while the eye is outside and well away,
  // and the crawl and the rooms over it are skipped for each other. It is put back right after the picture, so nothing else ever sees it gone.
  let hid = { at: -1e9, box: null, L: [], S: [], sx: 0, floor: 0 };
  function hidList() {
    hid.at = performance.now(); hid.L = []; hid.S = []; hid.sx = street.position.x;
    const shell = new T.Box3(), b = new T.Box3();
    for (const g of house.children) if (/^house_floor1$/.test(g.name)) g.traverse(o => { if (o.isMesh && /^wall_/.test(o.name)) shell.union(b.setFromObject(o)); });
    if (shell.isEmpty()) { hid.box = null; return; }
    hid.box = shell.clone(); hid.floor = 0; const ins = shell.clone(); ins.min.x += 0.06; ins.min.z += 0.06; ins.max.x -= 0.06; ins.max.z -= 0.06; ins.min.y -= 1.6;
    // the box of a branch, or null when it holds something that can not be put away: a lamp (every material is built for how many there are), a picture that always faces him
    const walk = o => {
      if (o.isLight || o.isSprite || o.isPoints || o.isInstancedMesh || o.isSkinnedMesh || o.isCamera) return { bad: true, box: null, kids: [] };
      const box = new T.Box3(); let bad = false; const kids = [];
      if (o.isMesh || o.isLine) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); if (o.geometry.boundingBox && !o.geometry.boundingBox.isEmpty()) box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); }
      for (const c of o.children) { const q = walk(c); if (q.bad) bad = true; if (q.box && !q.box.isEmpty()) box.union(q.box); kids.push([c, q]); }
      return { bad, box, kids };
    };
    const take = (o, q) => { if (!q.box || q.box.isEmpty()) return; if (!q.bad && ins.containsBox(q.box)) { hid.L.push({ o, p: o.parent, b: q.box }); return; } for (const [c, k] of q.kids) take(c, k); };
    for (const g of scene.children) if (g !== house && !g.isCamera && !/^hp_/.test(g.name || '')) take(g, walk(g));
    // and each single part by its size: a screw down the street is less than a dot. in: it is inside that building's walls
    const c = new T.Vector3(), rooms = {};
    for (const k in extras) { const w = new T.Box3(); extras[k].root.traverse(o => { if (o.isMesh && /^wall_/.test(o.name || '')) w.union(b.setFromObject(o)); }); if (!w.isEmpty()) { w.min.x += 0.06; w.min.z += 0.06; w.max.x -= 0.06; w.max.z -= 0.06; w.min.y -= 0.5; rooms[k] = w; } }
    const one = (o, room) => { if (o.isMesh && !o.children.length && !o.isInstancedMesh && !o.isSkinnedMesh && o.frustumCulled) { const G = o.geometry; if (!G.boundingSphere) G.computeBoundingSphere(); const q = G.boundingSphere; if (q && q.radius > 0) { c.copy(q.center).applyMatrix4(o.matrixWorld); if (room && !G.boundingBox) G.computeBoundingBox(); hid.S.push({ o, p: o.parent, x: c.x, y: c.y, z: c.z, r: q.radius * o.matrixWorld.getMaxScaleOnAxis(), in: !!room && room.containsBox(b.copy(G.boundingBox).applyMatrix4(o.matrixWorld)) }); } } for (const k of o.children) one(k, room); };
    for (const g of scene.children) if (g !== house && !g.isCamera && !/^hp_/.test(g.name || '')) one(g, null);
    for (const g of street.children) one(g, rooms[g.name] || null);
  }
  /** Puts away what this eye can not see. Gives back the way to undo it. */
  function unseen(eyeAt) {
    if (ball || elev || renderer.shadowMap.needsUpdate) return () => {};
    if (performance.now() - hid.at > 9000 || hid.sx !== street.position.x) hidList();
    const B = hid.box; if (!B) return () => {};
    const out = eyeAt.x < B.min.x - 0.05 || eyeAt.x > B.max.x + 0.05 || eyeAt.z < B.min.z - 0.05 || eyeAt.z > B.max.z + 0.05, low = eyeAt.y < hid.floor - 0.1, gone = [];
    for (const { o, p, b } of hid.L) {
      if (!o.visible || o.parent !== p) continue;     // picked up and carried off: it is wherever he is
      const far = b.distanceToPoint(eyeAt);
      if (out ? far > 7 : CONFIG.foundation === 'crawl' && far > 4 && (low ? b.min.y > hid.floor + 0.02 : b.max.y < hid.floor - 0.12)) { o.visible = false; gone.push(o); }
    }
    for (const q of hid.S) {
      const dx = q.x - eyeAt.x, dy = q.y - eyeAt.y, dz = q.z - eyeAt.z, dd = dx * dx + dy * dy + dz * dz, k = q.r / (q.in ? 0.02 : 0.0011);
      if (dd > 100 && dd > k * k && q.o.visible && q.o.parent === q.p) { q.o.visible = false; gone.push(q.o); }
    }
    return () => { for (const o of gone) o.visible = true; };
  }
  let lightT = 0;
  function step() {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (ball) { ballStep(dt); stepDoors(dt); for (const m of mixers) m.update(dt); stepExplode(dt); stepAim(); renderer.render(scene, camera); requestAnimationFrame(step); return; }     // round 43: inside the drain
    whichHouse(); nearExtra(); stepStandIns(dt); stepSpins(dt); shadeStep(); dayStep(dt); stepHome(); stepUnits(); shopStep(); keepPace(now - lastPic); lastPic = now;
    const speed = (keys.ShiftLeft || keys.ShiftRight ? 5.5 : 2.6) * dt * (crawlOn ? 0.5 : 1);
    // Round 60 (Jake, on his phone: "I push to the left, it pushes me to the right"). The thumb stick was pressing the right keys. THIS
    // was mirrored: at yaw 0 you face -z and your right hand is +x, and (fwd.z, 0, -fwd.x) comes out as -x. So A and D and the
    // left and right arrows have always strafed the wrong way; on a keyboard you steer with W and the mouse, so nobody met it.
    // Measured before the fix: D held from x 0 went to x -0.79 with the camera's own right at +1.
    const fwd = new T.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), right = new T.Vector3(-fwd.z, 0, fwd.x);
    if (turnRate && !(elev && elev.orbit)) { yaw -= turnRate * dt; glide = null; }     // round 60: the thumb stick turning you; it takes a glide back, like walking does
    if (stepClimb(dt)) { /* on a ladder: it owns where he is and where he looks until he steps off */ }
    else if (glide && stepGlide(dt)) { /* round 60: the glide to a unit owns where you stand and where you look until it lands */ }
    else if (elev && elev.orbit) orbitStep(speed); else {
    const mv = new T.Vector3();
    if (keys.KeyW) mv.add(fwd); if (keys.KeyS) mv.sub(fwd); if (keys.KeyD) mv.add(right); if (keys.KeyA) mv.sub(right);
    if (mv.lengthSq() > 0) { mv.normalize().multiplyScalar(speed); const dir = mv.clone().normalize(); if (fly || !blocked(pos, dir)) pos.add(mv); else { const dx = new T.Vector3(mv.x, 0, 0), dz = new T.Vector3(0, 0, mv.z); if (dx.lengthSq() && !blocked(pos, dx.clone().normalize())) pos.add(dx); else if (dz.lengthSq() && !blocked(pos, dz.clone().normalize())) pos.add(dz); } }
    // round 60: the eye height a unit was framed at lets go once you have walked a metre off the spot (only if it is still the glide's own)
    if (glideEye !== null && atSpot && Math.hypot(pos.x - atSpot.x, pos.z - atSpot.z) > 1.0) { if (freeEye === glideEye) { freeEye = null; crouchLabel(); } glideEye = null; atUnit = null; }
    if (fly) { if (keys.Space) pos.y += speed; if (keys.KeyC) pos.y -= speed; }
    else {
      // C or Crouch: right down under a sink base. Half crouch: chest height, for reading a valve or a nameplate. Then duck
      // under the eaves and the roof. The ducking was dead: it sat on the same line as the crouch comment, so the comment
      // ate it (the same trap tools/lintlines.py catches in the Python).
      let want = freeEye !== null ? freeEye : (crawlOn ? 0.30 : (crouchOn ? 0.55 : (halfOn ? 1.05 : EYE)));
      // round 52: while the Crouch button is held down the height runs on its own, and it stops where you let go
      if (eyeRamp) { freeEye = Math.max(0.28, Math.min(EYE, (freeEye === null ? eye : freeEye) + eyeRamp * dt * 0.75)); want = freeEye; showEye(); }
      const room = headroomAt(pos); if (room < want + 0.15) want = Math.max(0.30, room - 0.15);     // round 32 follow up: 35 cm, the crawl under the joists is 49 cm
      eye += (want - eye) * Math.min(1, dt * 8);
      const g = groundAt(pos); if (g !== null) pos.y += (g + eye - pos.y) * Math.min(1, dt * 12);
    }
    }
    if (held && !held.view) held.pivot.rotation.y += dt * 0.7;
    stepBubbles(); stepCanMarks();
    stepDoors(dt); for (const m of mixers) m.update(dt);
    stepPlacements(dt);     // round 44: the next model, when you are near it or looking at it
    stepExplode(dt);        // round 45: the exploded view coming apart or going back together
    if (meter && leadLines.length) meterLeads();     // round 47: the leads stay in your hand as you move
    if (grabMarks.length) grabMarkFace();     // round 54: the rings turn to face you
    stepFlow(dt);
    // round 109: the sure vent following the kitchen sink, and with the smoke test set out its kit, its fog and every plume
    stepSmoke(dt);
    if ((lightT -= dt) <= 0) { lightT = 0.2; updateLights(); }     // which fixtures are nearest only changes as you walk, so five times a second is plenty
 camera.position.copy(pos); camera.rotation.set(0, 0, 0); camera.rotateY(yaw); camera.rotateX(pitch);
    mirrorsDraw();
    const back = unseen(camera.position); renderer.render(scene, camera); back();
    if ((held && held.view) || meterObj || pliers || (window.walk && window.walk.over)) {     // round 39: the viewed part and its card draw in a second pass over a cleared depth, so a wall or a door 30 cm off never hides them; round 49: the meter in your hand too, it was sinking into whatever you stood at
      const bg = scene.background; scene.background = null;     // a Color background forces a colour clear on every render, which wiped the first pass
      renderer.autoClear = false; renderer.clearDepth(); camera.layers.set(1); renderer.render(scene, camera); camera.layers.set(0); renderer.autoClear = true; scene.background = bg;
    }
    requestAnimationFrame(step);
  }
  // ---------------------------------------------------------------- the working view (round 60, Jake)
  // "Click on a toilet as a UNIT, then click on other things if you need to. If I click from far away it needs to drag me and
  // center me on the best way to look at the item." Two steps. A click on a unit you are NOT at glides you to a square, centred
  // view of it and does nothing else. A click on a unit you ARE at works its parts, the way it always has, and never moves you.
  // Walking, or dragging the view, takes it back at once. This was worked out and tested against the real house in the app's old
  // engine (viewer/gototest.html); it lives here now so the walk page and the app both get it. The three rules that were only
  // found by rendering the real house, and that make it land right:
  //   1. the sight line is tested to a point 15 cm OUT from the chosen face, not to the unit's centre: a sink base's centre is
  //      inside its own counter height collision block, so a line to the centre "hit a wall" from all four sides;
  //   2. a standing spot only counts if the floor there is at or below the unit's base, or the floor search finds a counter top;
  //   3. the spot must be in the unit's OWN room (the smallest room_ marker over its centre), or a doorway that lines up with
  //      the sight line puts you in the bedroom next door; and it steps in 15 cm at a time until it fits, because a small bath is
  //      narrower than the distance that frames a 2 m vanity.
  let glide = null, atUnit = null, atSpot = null, glideEye = null, unitRooms = null;
  function roomAt(x, z) {
    if (!unitRooms) { unitRooms = {}; house.updateMatrixWorld(true); house.traverse(o => { if (o.isMesh && o.name.startsWith('room_') && !unitRooms[o.name]) unitRooms[o.name] = new T.Box3().setFromObject(o); }); }
    let best = null, area = Infinity;
    for (const k in unitRooms) { const b = unitRooms[k];
      if (x < b.min.x - 0.05 || x > b.max.x + 0.05 || z < b.min.z - 0.05 || z > b.max.z + 0.05) continue;
      const a = (b.max.x - b.min.x) * (b.max.z - b.min.z); if (a < area) { area = a; best = k; } }
    return best;
  }
  function shownInTree(o) { for (let p = o; p; p = p.parent) if (p.visible === false) return false; return true; }
  function workBox(u) {
    const b = new T.Box3(); u.updateWorldMatrix(true, true);
    u.traverse(o => { if (o.isMesh && o.geometry && shownInTree(o) && !o.userData.isStream && !isGround(o)) b.expandByObject(o); });
    // round 89: a kit that is only its add ons (the hose bib freeze cover and vacuum breaker, both off) shows nothing, and a link
    // to it never landed. Its hidden parts still say where it is: frame them, leaving out the context set pieces (ctx_*)
    if (b.isEmpty()) u.traverse(o => {
      if (!o.isMesh || !o.geometry || o.userData.isStream || isGround(o)) return;
      for (let q = o; q && q !== u; q = q.parent) if (/^ctx_/.test(q.name)) return;
      b.expandByObject(o);
    });
    return b;
  }
  function floorBelow(x, z, fromY) {
    ray.set(new T.Vector3(x, fromY, z), down); ray.far = 4;
    for (const h of ray.intersectObjects(floors, false)) { if (h.face && h.face.normal.y < 0.3) continue; return h.point.y; }
    return null;
  }
  function clearLine(a, b) {
    const d = new T.Vector3().subVectors(b, a), len = d.length(); if (len < 1e-4) return true;
    ray.set(a, d.divideScalar(len)); ray.far = Math.max(0, len - 0.05);
    return ray.intersectObjects(colliders, false).filter(h => h.object.visible !== false || h.object.name.startsWith('col_')).length === 0;
  }
  function nearUnit(u) {
    if (u.userData.st) return true;     // out on the street you are already standing at it: that is how it came in
    if (atUnit === u && atSpot && Math.hypot(pos.x - atSpot.x, pos.z - atSpot.z) < 0.8) return true;
    const b = workBox(u); if (b.isEmpty()) return true;
    const dx = Math.max(b.min.x - pos.x, 0, pos.x - b.max.x), dz = Math.max(b.min.z - pos.z, 0, pos.z - b.max.z);
    return Math.hypot(dx, dz) < 1.5;
  }
  function goToUnit(u) {
    const box = workBox(u); if (box.isEmpty()) return null;
    const c = box.getCenter(new T.Vector3()), size = box.getSize(new T.Vector3());
    const vfov = camera.fov * Math.PI / 180;
    const fit = (Math.max(size.y, size.x * 0.6, size.z * 0.6) * 0.62) / Math.tan(vfov / 2);
    const back = Math.max(0.75, Math.min(3.2, fit));
    const q = u.getWorldQuaternion(new T.Quaternion());
    const sides = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0]].map(a => { const v = new T.Vector3(a[0], a[1], a[2]).applyQuaternion(q); v.y = 0; return v.normalize(); });
    const toMe = new T.Vector3(pos.x - c.x, 0, pos.z - c.z); if (toMe.lengthSq() > 1e-6) toMe.normalize();
    // round 89: a link lands you ON the socket first (so the unit loads) and then comes here. Where you are then says nothing
    // about which side to see it from: the hose bib's socket sits a hair inside the wall, so the lawn side scored last and you
    // were stood in the shrub bed looking along the wall. Standing within the unit's own footprint, no side is preferred.
    if (pos.x > box.min.x - 0.3 && pos.x < box.max.x + 0.3 && pos.z > box.min.z - 0.3 && pos.z < box.max.z + 0.3) toMe.set(0, 0, 0);
    const room = roomAt(c.x, c.z); let best = null;
    // Round 71 (Jake, under the house: "I can't see the furnace from here because I can't stand up. I'm still crawling and it makes me go
    // underneath the house"). A unit behind a closed closet door has no place to stand in its own room and no clear line from the next one,
    // so this only turned you to face it and left you where you were, which for him was the crawl space. A second pass takes the first
    // spot on the unit's own FLOOR that is in front of it, whatever room it is in and whatever door is shut in between: you land on the
    // hall floor looking at the closet door, standing, and open it.
    for (const pass of [0, 1]) {
    if (best) break;
    if (pass) {     // the door's own approach mark first: the nearest wp_approach_* within 2.5 m of the unit, on the unit's floor
      let bw = null; for (const wn in waypoints) { if (!/^wp_approach_/.test(wn)) continue; const wp_ = waypoints[wn].getWorldPosition(new T.Vector3()); const dd = Math.hypot(wp_.x - c.x, wp_.z - c.z);
        if (dd > 2.5 || (bw && dd >= bw.dd)) continue; const gr = floorBelow(wp_.x, wp_.z, c.y + 1.2); if (gr === null || gr > box.min.y + 0.15 || gr < box.min.y - 1.0) continue; bw = { dd, px: wp_.x, pz: wp_.z, ground: gr }; }
      if (bw) { best = { px: bw.px, pz: bw.pz, ground: bw.ground, ey: EYE, score: 1 }; break; }
    }
    for (let i = 0; i < 4; i++) {
      const n = sides[i], half = Math.abs(n.x) * size.x * 0.5 + Math.abs(n.z) * size.z * 0.5;
      for (let st = pass ? Math.max(back, 1.3) : back; st >= 0.55; st -= 0.15) {
        const px = c.x + n.x * (half + st), pz = c.z + n.z * (half + st);
        if (!pass && room && roomAt(px, pz) !== room) continue;
        if (pass && (!roomAt(px, pz) || roomAt(px, pz) === room)) continue;
        const ground = floorBelow(px, pz, c.y + 1.2);
        if (ground === null || ground > box.min.y + 0.15 || ground < box.min.y - 1.0) continue;
        const ey = Math.max(0.55, Math.min(EYE, c.y - ground + 0.35));
        const from = new T.Vector3(px, ground + ey, pz), face = new T.Vector3(c.x + n.x * (half + 0.15), c.y, c.z + n.z * (half + 0.15));
        if (!pass && !clearLine(from, face)) continue;
        const score = (pass ? 0 : n.dot(toMe)) + (i === 0 ? 0.25 : 0) + 0.2 * (st / back);
        if (!best || score > best.score) best = { px, pz, ground, ey, score };
        break;
      }
    }
    }
    // nowhere to stand that frames it (a unit in a chase, or out in the open with no room marker and a fence round it): turn to it
    const tx = best ? best.px : pos.x, tz = best ? best.pz : pos.z, ty = best ? best.ground + best.ey : pos.y;
    const dx = c.x - tx, dz = c.z - tz; const wantYaw = Math.atan2(-dx, -dz), wantPitch = Math.max(-1.2, Math.min(1.2, Math.atan2(c.y - ty, Math.hypot(dx, dz))));
    let dy = (wantYaw - yaw) % (2 * Math.PI); if (dy > Math.PI) dy -= 2 * Math.PI; if (dy < -Math.PI) dy += 2 * Math.PI;     // the short way round
    const dist = Math.hypot(tx - pos.x, tz - pos.z);
    glide = { u, from: pos.clone(), to: new T.Vector3(tx, ty, tz), yaw0: yaw, yaw1: yaw + dy, pitch0: pitch, pitch1: wantPitch, t: 0, dur: Math.min(1.0, 0.35 + 0.08 * dist), ey: best ? best.ey : null };
    return best ? 'going to it' : 'no clear place to stand in front of it: turned to face it';
  }
  function stepGlide(dt) {
    // walking or a drag on the view takes it back at once, wherever the glide has got to
    if (keys.KeyW || keys.KeyS || keys.KeyA || keys.KeyD || (drag && drag.moved)) { glide = null; return false; }
    const g = glide; g.t = Math.min(1, g.t + dt / g.dur); const k = g.t * g.t * (3 - 2 * g.t);
    pos.lerpVectors(g.from, g.to, k); yaw = g.yaw0 + (g.yaw1 - g.yaw0) * k; pitch = g.pitch0 + (g.pitch1 - g.pitch0) * k;
    if (g.t >= 1) {
      atUnit = g.u; atSpot = g.to.clone(); glide = null;
      // the eye height the unit was framed at HOLDS (it is the free height the Crouch button already has), until you walk off
      if (g.ey !== null) { crouchOn = halfOn = crawlOn = false; eye = g.ey; freeEye = g.ey < EYE - 0.02 ? g.ey : null; glideEye = freeEye; crouchLabel(); }
    }
    return true;
  }
  function goTo(name) {
    let p = null;
    if (name === 'yard') p = new T.Vector3(-7.5, 0, -7.0); else if (waypoints[name]) { p = new T.Vector3(); waypoints[name].getWorldPosition(p); }
    if (!p) return; pos.set(p.x, p.y + EYE, p.z); yaw = name === 'yard' ? Math.PI * 0.5 : yaw;
  }
  // ---------------------------------------------------------------- picking and UI
  // cutaways: every model carries <part>_section meshes (hidden by the fault patterns); clicking the solid part swaps it for its section, clicking the section swaps back
  function toggleCutaway(o) {
    const inst = o.userData.inst; if (!inst) return null; const lbl = nodeName(o);
    if (/handle|lever|knob|switch|button|door|lid|cover|_off$/.test(lbl)) return null;     // things you operate keep their clips
    const setVis = (name, v) => { let n = 0; inst.traverse(x => { if (x.isMesh && nodeName(x) === name) { x.visible = v; n++; } }); return n; };
    if (lbl.endsWith('_section')) { const solid = o.userData.solidFor || lbl.slice(0, -8); if (setVis(solid, true)) { setVis(lbl, false); return solid + ' (back to solid)'; } return null; }
    let sec = lbl + '_section'; let have = false; inst.traverse(x => { if (x.isMesh && nodeName(x) === sec) have = true; });
    if (!have) { const m = lbl.match(/^(.*?)_(body|shell|housing|case|cabinet)$/); if (m) { sec = m[1] + '_section'; inst.traverse(x => { if (x.isMesh && nodeName(x) === sec) have = true; }); } }
    if (!have) return null;
    setVis(lbl, false); setVis(sec, true); inst.traverse(x => { if (x.isMesh && nodeName(x) === sec) x.userData.solidFor = lbl; }); return lbl + ' cutaway';
  }
  // equipment covers: a click on a mesh that an animation clip moves (or whose parent it moves) plays that clip; click again to run it back
  // the septic control panel: a click inside the open panel is the pump switch; it runs the plant's pump clip and every spray head, and shows the spray patterns
  let pumpOn = false;
  // The BLOWER and the SPRAY PUMP are two machines. They used to share one switch, so turning the air on set the
  // sprinklers going in the yard (Jake 2026-09-12: "the sprayer should not come on at the same time, that's crazy").
  // The blower runs all day; the pump doses when the float calls for it.
  function runClips(names, on, show) {
    equip.children.forEach(inst => {
      const A = inst.userData.anim; if (!A) return;
      for (const clip of A.clips) {
        if (!names.includes(clip.name)) continue;
        const act = A.mixer.clipAction(clip); act.loop = T.LoopRepeat; act.clampWhenFinished = false;
        if (on) { act.reset(); act.timeScale = 1; act.play(); } else act.stop();
      }
      inst.traverse(o => { if (o.isMesh && (show.includes(nodeName(o)) || show.includes(partName(o)))) o.visible = on && !o.userData.placeHidden; });     // the Lee plant's own 30 ft spray discs are hidden by its placement, and the spray switch used to put them back over the yard
    });
  }
  function pumpSwitch() {     // the air pump: bubbles in the aeration chamber, the water working with them, the air lift spurting
    if (!pumpOn && !breakers.septic) return 'Air pump: no power, the SEPTIC breaker in the load centre is off';
    pumpOn = !pumpOn;
    runClips(['aerate'], pumpOn, ['bubbles', 'mix_arrows', 'airlift_spurt']);
    return 'Air pump ' + (pumpOn ? 'ON: aerating' : 'OFF');
  }
  let sprayOn = false;
  // one shot of a clip in every placed model, forward to switch on, back to switch off (the panel's HOA dial)
  function turnOnce(name, on) {
    equip.children.forEach(inst => {
      const A = inst.userData.anim; if (!A) return; const c = A.clips.find(x => x.name === name); if (!c) return;
      const act = A.mixer.clipAction(c); act.loop = T.LoopOnce; act.clampWhenFinished = true; act.enabled = true; act.paused = false;
      if (on) { act.reset(); act.timeScale = 1; act.play(); } else { act.timeScale = -1; if (act.time <= 0 || act.time >= c.duration - 1e-3) act.time = c.duration; act.play(); }
    });
  }
  // Is there a control panel in this yard, and what does its HOA look like? The septic panel has a dial (hoa_knob), the
  // lift station's Champion panel a toggle (hoa_switch). Where there is one the pump runs from it and only from there.
  // By part name: the lift station's switch is several materials, so its meshes are called hoa_switch021_1 and so on.
  function panelHere() { let f = null; equip.traverse(x => { if (!f && x.isMesh && /^hoa_(knob|switch)$/.test(partName(x))) f = partName(x); }); return f; }
  // Show or hide one of a model's state parts. In elevation the part's section stands in for it, so the section is what
  // changes, and the part itself is set to come back in its NEW state when elevation ends.
  function setState(inst, name, on) {
    const inElev = !!(elev && elev.roots.includes(inst));
    // EVERY node of the part, not the first: a part with several materials loads as a group and its meshes (<part>_1,
    // <part>_2), place() hides all of them, and showing only the group left the meshes under it hidden. In HAND the lift
    // station's off float and on float simply vanished (2026-09-13).
    const S = [], C = []; inst.traverse(x => { const n = nodeName(x); if (n === name) S.push(x); else if (n === name + '_section') C.push(x); });
    if (!S.length || S.some(x => x.userData.placeHidden)) return;
    if (inElev && C.length) { for (const x of S) { elev.vis.set(x, on); x.visible = false; } for (const x of C) { if (!elev.vis.has(x)) elev.vis.set(x, false); x.visible = on; } }
    else for (const x of S) { x.visible = on; if (inElev && elev.vis.has(x)) elev.vis.set(x, on); }
  }
  // The whole house filter (Jake 2026-09-13: "when we activate it, it'll actually show what happens in the forward flush
  // and a back flush cycle"). Click the head: SERVICE, the water in over the bed, down through the carbon and up the centre
  // tube clean. Again: BACKWASH, V1 and V4 shut, V3 open and the bib open, water down the tube and up through the bed, lifting
  // it, the dirt out the hose. Again: back at rest. The arrows are drawn in the cut, so it reads in elevation.
  // 2026-10-29 (Jake: "the 3D code is wrong"): the bypass clip is the real bypass now, V1 shut, V3 open, V4 open (V3 opens first,
  // then V1 shuts; played back, V1 opens first, then V3 shuts). The backflush is the bypass plus V4 shut (v4_turn) and the bib open.
  function filterCycle(inst) {
    const A = inst.userData.anim; if (!A) return null;
    const st = inst.userData.filter || (inst.userData.filter = { step: 0, seq: 0 }); st.step = (st.step + 1) % 3; const my = ++st.seq;
    const get = n => { const c = A.clips.find(x => x.name === n); return c ? { a: A.mixer.clipAction(c), c } : null; };
    // Each clip is driven to where this step WANTS it, from wherever it is, never toggled. Jake 2026-09-13: "you did
    // reverse, and then you didn't turn off one of them". Clicking the bed or an arrow ran the generic clip toggle, which
    // switched backwash on while service was still on, and the head's cycle then flipped both the wrong way.
    const once = (n, on, speed) => { const g = get(n); if (!g) return 0; const was = !!(A.state[n] && A.state[n].open); if (was === on) return 0; const a = g.a; a.loop = T.LoopOnce; a.clampWhenFinished = true; a.enabled = true; a.paused = false; A.state[n] = { open: on };
      const k = speed || 1; if (on) { a.reset(); a.timeScale = k; a.play(); } else { a.timeScale = -k; if (a.time <= 0 || a.time >= g.c.duration - 1e-3) a.time = g.c.duration; a.play(); } return g.c.duration / k; };
    const loop = (n, on) => { const g = get(n); if (!g) return; g.a.loop = T.LoopRepeat; g.a.clampWhenFinished = false; if (on) { if (!g.a.isRunning()) { g.a.reset(); g.a.play(); } } else g.a.stop(); };
    const streams = on => inst.traverse(o => { if (o.userData.isStream && /^bib_stream/.test(nodeName(o))) o.visible = on && waterOn; });
    // Round 17 (Jake): slower, and in order. The steps run one after another on timers; a later click cancels the rest.
    const later = (sec, fn) => setTimeout(() => { if (st.seq === my) fn(); }, sec * 1000);
    if (st.step === 1) {
      const t = once('backwash', false, 2) + 0; loop('backwash_loop', false);
      later(t, () => { const u = once('bib_open', false, 4); streams(false); later(u, () => { const w = once('v4_turn', false); later(w, () => { const v = once('bypass', false); later(v, () => { once('service', true); loop('service_loop', true); }); }); }); });
      return 'Filter in service: in at the head, dirty water down through the carbon, cleaner as it goes, up the centre tube and out clean';
    }
    if (st.step === 2) {
      // service stops COMPLETELY first, then V3 opens and V1 shuts (the bypass clip), then V4 shuts, then the bib opens and the
      // backwash comes in at the bottom
      const t = once('service', false, 1.5); later(t, () => { loop('service_loop', false);
        const u = once('bypass', true); later(u, () => { const w = once('v4_turn', true); later(w + 0.3, () => { once('bib_open', true); streams(true); once('backwash', true); loop('backwash_loop', true); }); }); });
      return 'Backwash: service stops, V1 and V4 shut, V3 open, the bib opens; clean water goes down the centre tube, comes in at the bottom and rises through the bed, lifting it, and the dirt goes out the hose';
    }
    const t = once('backwash', false, 2); once('service', false, 1.5);
    later(t, () => { loop('backwash_loop', false); loop('service_loop', false); const u = once('bib_open', false, 4); streams(false); later(u, () => { const w = once('v4_turn', false); later(w, () => once('bypass', false)); }); });
    return 'Filter back to rest: the flow stops, the bib shuts, V4 opens, then V1 opens and V3 shuts';
  }
  // The lift station's HOA (city_lift). HAND runs the pump whatever the floats say: the contactor pulls in and the basin is
  // drawn down to the off float, which lies on the surface, and the on float hangs dry. Back in AUTO the contactor drops
  // out and the floats have it again. Its state parts are listed under "states" in placements.json.
  function liftSwitch(inst) {
    const st = inst.userData.lift || (inst.userData.lift = { on: false }); if (!st.on && !breakers.septic) return 'HOA: no power, the SEPTIC breaker in the load centre is off';
    if (!st.on) { const gs_ = GRAB_STATE.get(inst); if (gs_ && gs_.discPulled) return 'HOA: nothing happens. The disconnect beside the panel is off'; const gf_ = grabFault(inst); if (gf_) return 'HOA in HAND: ' + gf_; } st.on = !st.on; const on = st.on;
    setState(inst, 'hoa_lever_hand', on); setState(inst, 'hoa_lever_auto', !on);
    if (inst.userData.plantSim) { inst.userData.plantSim.hand = on; return on ? 'HOA in HAND: the pump runs whatever the floats say, and draws the basin down' : 'HOA back in AUTO: the floats run the pump'; }     // round 68: the basin is driven, nothing is swapped
    setState(inst, 'water_off', on); setState(inst, 'water_on', !on);
    setState(inst, 'float_off_surface', on); setState(inst, 'float_off_wet', !on);
    setState(inst, 'float_on_dry', on); setState(inst, 'float_on_surface', !on);
    const A = inst.userData.anim, c = A && A.clips.find(x => x.name === 'contactor_pull');
    if (c) {
      const act = A.mixer.clipAction(c); act.loop = T.LoopOnce; act.clampWhenFinished = true; act.enabled = true; act.paused = false;
      if (on) { act.reset(); act.timeScale = 1; act.play(); } else { act.timeScale = -1; if (act.time <= 0 || act.time >= c.duration - 1e-3) act.time = c.duration; act.play(); }
    }
    return on ? 'HOA in HAND: the pump runs and draws the basin down to the off float' : 'HOA back in AUTO: the floats run the pump';
  }
  function spraySwitch() {    // the effluent pump: the float rises, the heads pop up and turn
    if (!sprayOn && !breakers.septic) return 'Spray pump: no power, the SEPTIC breaker in the load centre is off';
    sprayOn = !sprayOn;
    turnOnce('hoa_auto', sprayOn);
    runClips(['spray', 'pump_run'], sprayOn, ['spray_pattern', 'stream']);
    return 'Spray pump ' + (sprayOn ? 'ON: dosing the field' : 'OFF');
  }
  // mode (round 20): 'look' reaches the machine switches and the control clips only; 'remove' the clips that take something off;
  // 'work' the switches and the clips that run something; undefined is the old anything goes
  // (round 109: the sure vent's air_in is a Run; its stuck_open is a fault state, not a thing that opens, so it is kept out of Remove)
  const CLIP_REMOVE = /^(?!aquastat_off$|stuck_open$)(?:.*off$|(?!flowsmart_).*open$|.*pull|.*lift$|.*door|.*lid|.*cover|.*panel|.*deadfront)/, CLIP_WORK = /^(?!pump_chamber_sludge$|pump_run_no_flow$)[\s\S]*?(?:run$|_on$|fire|flush|spray|aerate|pump|sprayer|cycle|backwash|service|bib|test|high_water|turn$|auto$|hoa|^sense$|^ventilate$|^purify$|^airflow$|^mix$|^surge$|^flow$|_block$|take_up$|rumble$|^anode_years$|^sediment_build$|^flowsmart_flow$|^recirc_flow$|^return_flow$|^xover_close$|^timer_set$|^creep$|^balance$|^wait_far_tap$|^cold_tap_warm$|^aquastat_off$|^media_flow$|^blower_starved$|^dose_flow$|^air_in$|^soap_bubbles$|^loop_flow$)/;     // round 108: the scale inhibitor's dose     // round 104: flowsmart_open opens a valve, it is not a Take off; flowsmart_flow is a Run
  // round 89: the fault states the new models carry (a cracked lid, a loose cover, a dead light). They are findings, not a cover to
  // take off or a thing to run, so the Work and Remove tools pass them by (lid_cracked used to answer a click on the lid) and the
  // panel lists them by name.
  const CLIP_FAULT = /cracked|unrated|_loose$|_leak$|leak$|dirty|failed|_lost$|_poor$|^no_power$|^no_air$|clogged|corroded|broken|greased|carryover|_high$|^waterlogged$|^element_buried$|^scald$|^stuck_open$|^gas_out$|^sleeve_blocking$|^fluid_empty$|^plug_leaking$|^port_cap_missing$|^schrader_core_bent$|^lineset_bare$|^refrigerant_leak_flow$|^filter_packed$|^air_line_kinked$|^sensor_tube_off$|^diaphragm_worn$|^diffuser_fouled$|^pump_chamber_sludge$|^impeller_packed$|^pump_run_no_flow$|^splice_wirenut$/;     // round 113: the treatment plant findings     // round 111: the refrigerant findings
  function playClipFor(o, mode) {
    const inst = o.userData.inst; if (!inst || !inst.userData.anim) return null;
    if (mode === 'remove' && !/^little\/electric_panel/.test(o.userData.pack || '')) return playClipOnly(o, CLIP_REMOVE);
    // Jake 2026-09-13: "clicking the air pump near the base is what turns the air pump on, your command across
    // everything else is a bit strange. When I open the panel and click on the dial in the panel, it should run the
    // spray pumps. And if it doesn't have a panel, clicking the pump itself when you're looking in the tank." So: the
    // blower's body and its pad switch the air, the HOA dial in the panel switches the spray pump, and the effluent pump
    // switches itself only where there is no panel. The panel's guts, the alarm, the diffuser, the discharge and the
    // heads used to throw one switch or the other; now they are just parts.
    // The air pump is whichever machine the yard has: the blower at the house (blower, its pad and its guts), or the
    // Hiblow on its own pad (the AquaSafe's compressor with its cover and guts, the AquaKlear's air_pump). Last round only
    // the blower answered, which left the AquaSafe yard with no way to turn its air on. Part names, not mesh labels: a
    // part with several materials loads as meshes called <mesh>021_1, which no label test matches.
    // (round 109: the smoke test kit has a blower of its own, and it is not the septic air pump)
    { const lbl = partName(o) || '';
      if (!/^smoke_test_kit/.test(String(o.userData.pack || '')) && /^(blower|blower_pad|blower_internals|compressor|compressor_pad|air_pump|pump_pad|pump_cover|pump_internals)$/.test(lbl)) return pumpSwitch();
      if (lbl === 'hoa_knob') return spraySwitch();
      // the head is the control, and anything drawn INSIDE the tank (the bed, its arrows, the centre tube, the water) is
      // the cycle too: clicked on its own it used to run that clip alone, outside the cycle
      if ((o.userData.pack || '') === 'water_filter' && /^(filter_head(?!_pex)|svc_|bw_|carbon_|riser_tube|riser_water|tank_water|particles|diffuser_plate)/.test(lbl)) return filterCycle(inst);
      if (/^hoa_(switch|lever_(auto|hand|off))$/.test(lbl)) return liftSwitch(inst);
      // the load centre: with the cover on, a click anywhere on it (the breaker handles show through the dead front) runs
      // the cycle; with the cover off, the can and the cover put it back and every other part says what it is. Returning
      // null for a part let the click fall through to the cut-open code, which sectioned the breakers.
      if ((o.userData.pack || '') === 'little/electric_panel.glb') {
        const step = inst.userData.panel ? inst.userData.panel.step : 0;
        const bm = /^breaker_(hvac|wh|septic|ahu)(_handle)?$/.exec(lbl);
        if (bm) { let pre = ''; if (step === 0) pre = breakerPanel(inst) + '. '; return pre + setBreaker(inst, bm[1], !brkOn(inst, bm[1])); }     // read the label, flip the handle (the door opens first)
        if (step !== 2 || /^(panel_door|deadfront|panel_can)$/.test(lbl)) return breakerPanel(inst);
        return PANEL_PARTS[lbl] || lbl;
      }
      if (lbl === 'pump') { const c = panelHere(); return c === 'hoa_knob' ? 'this pump runs from the panel: open it and turn the HOA dial' : c === 'hoa_switch' ? 'this pump runs from its panel: open it and put the HOA switch in HAND' : spraySwitch(); }
      if (/^(panel_inside|surge|alarm|blower_hose|air_stub|diffuser|discharge|head_stem|spray_head|stream|index_valve)/.test(lbl)) return null; }
    // The CONTENTS of a tank are not controls. Clicking into an AquaKlear to look lands on the water, and the water is
    // keyed by the high water alarm clip, so looking into the tank filled it to the lid (Jake 2026-09-12: "the water
    // levels went up again"). Water, bubbles, the mixing arrows, scum and sludge do nothing when clicked. The alarm is
    // still reachable from the float and the alarm light, which are the things you would actually touch.
    if (/^(water|bubbles|mix_arrows|airlift_spurt|scum|sludge|grease_cap|solids)/.test(partName(o))) return null;     // round 89: the interceptor's grease cap and solids are contents too
    if (mode === 'look' && !isControl(o)) return null;
    return playClipOnly(o, mode === 'work' ? CLIP_WORK : null);
  }
  // Round 23 (Jake: 'the diverter spout doesn't bring water into the tub'): with the valve on, the water comes out of the spout
  // until the diverter knob is up, then out of the head. Both streams are the model's; the page picks which one shows.
  // a stream that has a section half (the toilet's trap slug and rim sheet): the full one shows while the model is solid, the half
  // while it is cut open (round 23: the slug never showed in the section because the swap hid the half as a hidden part)
  function streamOk(inst, o) {
    const S = inst.userData.sectionSet; if (!S || !S.pairs) return true; const p = partName(o);
    if (S.pairs[p] !== undefined) return !inst.userData.sectionOpen;
    if (Object.values(S.pairs).includes(p)) return !!inst.userData.sectionOpen;
    return true;
  }
  function refreshStreams(inst) {
    const A = inst.userData.anim; const wet = !!A && Object.entries(A.state).some(([k, v]) => v.open && /run$|_on$|sprayer|flush|spray|bib|flapper_cycle/.test(k));
    inst.traverse(o => { if (o.userData.isStream) o.visible = wet && wetOn(inst) && !o.userData.placeHidden && streamOk(inst, o); });     // round 61: a stream the placement hides stays hidden (the cartridge faucet's stream ran in the other bowl)
    if (A) showerStreams(inst, A);
  }
  function showerStreams(inst, A) {
    let sp = null, so = null; inst.traverse(o => { if (!o.isMesh) return; const p = partName(o); if (p === 'shower_stream') sp = o; if (p === 'spout_stream') so = o; });
    if (!sp || !so) return;
    const on = Object.entries(A.state).some(([k, v]) => v.open && /^(shower_on|tub_on)$/.test(k)), up = !!(A.state.diverter_lift && A.state.diverter_lift.open);
    sp.visible = on && wetOn(inst) && up; so.visible = on && wetOn(inst) && !up;
  }
  // The load centre's cycle (round 28: breakerPanel was called and never defined, so every click on the panel threw): step 0 the
  // door opens, step 1 the dead front comes off, step 2 both go back.
  const PANEL_PARTS = { main_breaker: 'the main breaker: 200 A, the whole house', breaker: 'a branch breaker', neutral_bar: 'the neutral bar', ground_bar: 'the ground bar', bus: 'the bus bars behind the breakers', panel_can: 'the panel can',
                        breaker_hvac: 'HVAC: 2 pole 40 A, the outdoor unit and the air handler', breaker_wh: 'WATER HTR: 2 pole 30 A, the electric water heater', breaker_septic: 'SEPTIC: 20 A, the septic pump and the air pump', branch_breakers: 'the branch breakers' };
  // Round 29 (Jake: "I want the 220 breaker in the electric panel to control the HVAC unit outside and the air handler, a 120 volt
  // separate one going to the septic, and the same for the electric water heater ... we have to come to the panel, read the label
  // and actually turn the breaker on or off"). Three labelled breakers in little/electric_panel are controls: their handle flips on
  // its clip (breaker_<key>) and the page keeps the circuit's state here. A unit on a dead circuit will not run from any tool or
  // button, and whatever was running on it stops when the breaker goes off. The gas furnace's blower sits on the HVAC breaker with
  // the rest of the system for this exercise (a real one has its own 15 A).
  const breakers = { hvac: true, wh: true, septic: true, ahu: true };     // round 95: the attic air handler's own 60 A two pole (the 10 kW heat kit)
  const BREAKER_LABEL = { hvac: 'HVAC', wh: 'WATER HTR', septic: 'SEPTIC', kitchen_a: 'KITCHEN A', kitchen_b: 'KITCHEN B', laundry: 'LAUNDRY',
    garage: 'GARAGE', dishwasher: 'DISHWASHER', exterior: 'EXTERIOR', disposal: 'DISPOSAL', living: 'LIVING', fridge: 'FRIDGE', dining: 'DINING',
    bed2: 'BEDROOM 2', bed3: 'BEDROOM 3', master: 'MASTER', lights_1: 'LIGHTS 1', lights_2: 'LIGHTS 2', washer: 'WASHER', smoke: 'SMOKE',
    bath: 'BATHS', gdo: 'GARAGE DOOR', softener: 'SOFTENER', spd: 'SURGE', ahu: 'AIR HANDLER', sump: 'SUMP PUMP', erv: 'FRESH AIR UNIT', dryer: 'DRYER', range: 'RANGE' };
  function breakerOf(model) {
    const m = model || '';
    if (/air_handler/.test(m)) return 'ahu';     // round 95
    if (/condenser|furnace|package/.test(m)) return 'hvac';
    if (/pump_tank|septic_|atu_blower|spray_pump_filter|lift_station/.test(m)) return 'septic';
    if (/electric_tank|electric_tankless|hybrid/.test(m)) return 'wh';
    return null;
  }
  // round 76: a unit whose own disconnect has been thrown with the pliers is dead too, and so is one with a capacitor lead in your hand or on
  // the wrong blade (the motor cannot start), so the basin's pump stops and will not come on until it is put right
  const brkOf = inst => inst.userData.st ? stBreaker(inst.userData.model) : breakerOf(inst.userData.model);
  function powered(inst) { const k = inst && brkOf(inst); if (k && !brkOn(inst, k)) return false;
    const gs = inst && typeof GRAB_STATE !== 'undefined' ? GRAB_STATE.get(inst) : null;
    if (gs && (gs.discPulled || Object.keys(gs.off || {}).length || Object.keys(gs.wrong || {}).length) && /lift_station/.test(inst.userData.model || '')) return false;
    return true; }
  function noPower(inst) { const k = brkOf(inst); return 'no power: the ' + brkWord(inst.userData.st && inst.userData.st.x, k) + ' breaker in ' + (inst.userData.st ? 'this building\'s panel' : 'the load centre') + ' is off'; }
  function setBreaker(inst, key, on) {
    if (inst.userData.st) { const q = inst.userData.st; playNamed(inst, 'breaker_' + key, !on); return streetBreaker(q.x, brkKey(q, key), key, on); }      // a building's own panel works that building
    breakers[key] = on; playNamed(inst, 'breaker_' + key, !on);
    if (!on) {
      equip.children.forEach(u => { if (u.userData.st || breakerOf(u.userData.model) !== key) return; const A = u.userData.anim; if (!A) return;
        for (const [n, st] of Object.entries(A.state)) if (st.open && CLIP_WORK.test(n) && !/^breaker_/.test(n)) playNamed(u, n, false); });
      if (key === 'septic') { if (pumpOn) pumpSwitch(); if (sprayOn) spraySwitch(); }
      if (key === 'hvac' || key === 'ahu') { running.delete('fan'); showFlows(); }
    } else if (key === 'septic') pumpsOnByDefault();
    return 'breaker ' + BREAKER_LABEL[key] + (on ? ' ON: the circuit is live' : ' OFF: everything on it is dead until it is back on');
  }
  function breakerPanel(inst) {
    const st = inst.userData.panel || (inst.userData.panel = { step: 0 });
    if (st.step === 0) { playNamed(inst, 'panel_door_open', true); st.step = 1; return 'panel door open: the dead front is next'; }
    if (st.step === 1) { playNamed(inst, 'deadfront_off', true); st.step = 2; return 'dead front off: the breakers, the bus and the bars'; }
    playNamed(inst, 'deadfront_off', false); playNamed(inst, 'panel_door_open', false); st.step = 0; return 'dead front on, door closed';
  }
  // Round 89 (integration list): a clip that scales up a part the hide patterns or the placement's states hold back (the toilet's
  // flapper_bad under flapper_leak, the new models' packet trains, the fault parts) shows that part while the clip is open, and puts
  // it away again when the clip closes. Only parts this function showed are put away, so a finding link that showed a fault keeps it.
  // Cut open, a part with a _section twin in the same clip shows the twin instead (the interceptor's faults: only the fault that is
  // on shows its cut half).
  function clipReveal(inst) {
    const A = inst && inst.userData.anim; if (!A) return;
    const want = new Set();     // part names (a multi material part is a group whose meshes carry the group's part name)
    for (const c of A.clips) { const b = c.name.replace(/_loop$/, ''); if (!(A.state[b] && A.state[b].open)) continue;
      for (const t of c.tracks) if (/\.scale$/.test(t.name)) { const x = inst.getObjectByName(t.name.slice(0, -6)); if (x) want.add(partName(x)); } }
    const sec = !!inst.userData.sectionOpen;
    inst.traverse(o => {
      if (!o.userData.softHidden || o.userData.isStream) return;
      const p = partName(o);
      if (!want.has(p)) { if (o.userData.revealed) { o.visible = false; o.userData.revealed = false; } return; }
      const v = /_section$/.test(p) ? sec : !(sec && want.has(p + '_section'));
      o.visible = v; o.userData.revealed = v;
    });
  }
  function playClipOnly(o, only) {
    const inst = o.userData.inst; if (!inst || !inst.userData.anim) return null;
    const A = inst.userData.anim; const names = new Set(); for (let p = o; p && p !== inst; p = p.parent) { names.add(p.name); if (p.userData.rides) break; }     // round 99: a readout on its cover is not the cover (coverRiders)
    const pickable = A.clips.filter(c => !/_loop$/.test(c.name) && (!only || (only.test(c.name) && !CLIP_FAULT.test(c.name))));
    // a part that more than one clip moves gets the clip that belongs to it: the float is tested by hand, it does not run the pump
    const PREFER = { float_onoff: 'float_test', cartridge: 'shower_on' };
    let clip = (PREFER[partName(o)] && pickable.find(c => c.name === PREFER[partName(o)])) || pickable.find(c => c.tracks.some(t => names.has(t.name.split('.')[0]))) || null;
    // NO BLIND FALLBACK. This used to end in `|| pickable[0]`, so clicking any part of a model with clips played its
    // FIRST clip whatever you hit: on the blower panel that is blower_cover_off, which is why everything said that.
    // Worse, returning a clip makes pick() return early, so the click never reached the cutaway code and the disposal
    // and the trap under the sink stopped opening up (Jake). If nothing matches, say so and let the click fall through.
    if (!clip) { const lbl = o.userData.label || ''; const key = lbl.split('_')[0]; clip = (key.length > 2 ? pickable.find(c => c.name.includes(key)) : null) || null; }
    if (!clip) return null;
    const act = A.mixer.clipAction(clip); act.loop = T.LoopOnce; act.clampWhenFinished = true;
    const st = A.state[clip.name] || (A.state[clip.name] = { open: false });
    st.open = !st.open;
    if (/run$|_on$|sprayer|flush|spray|bib|divert|flapper_cycle/.test(clip.name)) {     // water follows the handle: show the streams while any run clip is playing
      refreshStreams(inst);
    }
    // a clip called X_loop is the running motion that belongs with X: the blower spinning, the air travelling up through
    // the unit. It repeats for as long as X is open. It keys different properties from X (rotation and location, where X
    // keys scale), so the two actions never fight over the same channel.
    const lp = A.clips.find(c => c.name === clip.name + '_loop');
    if (lp) {
      const la = A.mixer.clipAction(lp); la.loop = T.LoopRepeat; la.clampWhenFinished = false;
      if (st.open) { la.reset(); la.timeScale = 1; la.play(); } else { la.reset(); la.stop(); }
    }
    if (st.open) { act.reset(); act.timeScale = 1; act.play(); }
    else if (ONE_WAY.test(clip.name)) act.stop();
    else { act.paused = false; act.enabled = true; act.timeScale = -1; if (act.time <= 0 || act.time >= clip.duration - 1e-3) act.time = clip.duration; act.play(); }
    clipReveal(inst); afterClip(inst, clip.name, st.open);
    return clip.name + (st.open ? '' : ' (back)');
  }
  // doors: every door_ mesh is exported with its origin on the hinge jamb, so a swing is a rotation about its own Y (Blender Z)
  const doors = [], doorAnim = [], lids = [];     // lids: the house's own lift off panels (the crawl door, the crawl hatch), round 34: they were never in the pick set
  // The overhead door is SECTIONAL (Jake 2026-09-13: "garage door doesn't raise all the way up"; it used to slide one
  // panel 2.05 m up and stop at head height). Four sections ride the track build_house.py draws: up the jambs, round the
  // 12 in curve, back under the ceiling. Each section's bottom hinge sits at distance s along that track and its top
  // hinge at s + h, so a section is posed by the two points; the numbers come off the nodes (track_*), the same numbers
  // the drawn track was swept from. The trolley slides on the rail and the arm keeps its length to the top section.
  const garageDoor = { nodes: [], t: 0, target: 0, userData: { garageCtl: true } };
  function gdTrack(s, P) {
    const sv = P.track_zt - P.track_zb;
    if (s <= sv) return [P.track_yc, P.track_zb + s];
    const a = (s - sv) / P.track_r;
    if (a <= Math.PI / 2) return [P.track_yc + P.track_r - P.track_r * Math.cos(a), P.track_zt + P.track_r * Math.sin(a)];
    return [P.track_yc + P.track_r + (s - sv - Math.PI * P.track_r / 2), P.track_zt + P.track_r];
  }
  function poseGarageDoor() {
    const secs = garageDoor.nodes.filter(n => n.userData.track_i !== undefined); if (!secs.length) return;
    let top = null;
    for (const n of secs) {
      const P = n.userData, sb = P.track_i * P.track_h + garageDoor.t * P.track_travel;
      const [y0, z0] = gdTrack(sb, P), [y1, z1] = gdTrack(sb + P.track_h, P);
      const phi = Math.atan2(-(y1 - y0), z1 - z0);     // Blender rotation about X; glTF's y-up swap leaves a rotation about X alone
      n.position.set(P.track_x, z0, -y0); n.rotation.set(phi, 0, 0);
      if (!top || P.track_i > top.P.track_i) top = { P, y0, z0, phi };
    }
    const tr = garageDoor.nodes.find(n => n.userData.track_rail_z !== undefined), arm = garageDoor.nodes.find(n => n.userData.track_arm_len !== undefined);
    if (!tr || !arm || !top) return;
    const ly = 0.045 / 2 + 0.035, lz = top.P.track_h - 0.10;     // the arm bracket on the top section's strut
    const yb = top.y0 + ly * Math.cos(top.phi) - lz * Math.sin(top.phi), zb = top.z0 + ly * Math.sin(top.phi) + lz * Math.cos(top.phi);
    const L = arm.userData.track_arm_len, zp = tr.userData.track_rail_z - 0.05, dz = zp - zb;
    const yt = yb + Math.sqrt(Math.max(0, L * L - dz * dz));
    tr.position.set(top.P.track_x, tr.userData.track_rail_z, -yt); arm.position.set(top.P.track_x, zp, -yt);
    const dy3 = zb - zp, dz3 = -(yb - yt), len = Math.hypot(dy3, dz3);
    arm.rotation.set(Math.atan2(-dz3 / len, -dy3 / len), 0, 0); arm.scale.set(1, len, 1);
  }
  function toggleDoor(d) {
    if (d.userData.garage) { garageDoor.target = garageDoor.target ? 0 : 1; for (const n of garageDoor.nodes) n.userData.open = garageDoor.target === 1; if (!doorAnim.includes(garageDoor)) doorAnim.push(garageDoor); return; }
    const st = d.userData; st.open = !st.open; st.target = st.open ? st.dir * Math.PI * (st.swing || 0.5) : 0; if (!doorAnim.includes(d)) doorAnim.push(d);
    if (st.shut) { const up = st.shut.leaves.some(o => o.userData.open); if (st.open) for (const o of st.shut.leaves) if (!o.userData.open) toggleDoor(o); st.shut.block.layers.set(up ? 6 : 0); } }      // cellar doors: both leaves go up together, and the block that held him up is gone until both are down
  function stepDoors(dt) {
    stepTaps(dt); stepAppliances(dt); stepNotes();
    for (let i = doorAnim.length - 1; i >= 0; i--) {
      const d = doorAnim[i]; const st = d.userData;
      if (st.garageCtl) { const v = 0.28 * dt; d.t += Math.max(-v, Math.min(v, d.target - d.t)); poseGarageDoor(); if (d.t === d.target) doorAnim.splice(i, 1); }     // about 3.5 s end to end, at an opener's steady pace
      else if (st.rollH) { const v = 0.4 * dt, to = st.open ? 1 : 0; st.rollT += Math.max(-v, Math.min(v, to - st.rollT)); poseRoll(d); if (st.rollT === to) { doorAnim.splice(i, 1); shadowsDirty(); } }
      else { const k = Math.min(1, dt * 5); d.rotation.y += (st.target - d.rotation.y) * k; if (Math.abs(st.target - d.rotation.y) < 0.01) { d.rotation.y = st.target; doorAnim.splice(i, 1); } }
    }
  }
  // which way a hinged door swings: into the room it serves (closets and the water closet swing out into the room they open from); if that room cannot be found, the side that hits nothing
  const roomBoxes = {};
  function chooseDoorSides() {
    house.traverse(o => { if (o.isMesh && o.name.startsWith('room_')) roomBoxes[o.name.slice(5)] = new T.Box3().setFromObject(o).expandByScalar(0.25); });
    const rooms = Object.keys(roomBoxes).concat(['outside']);
    const boxes = [];
    const add = o => { if (o.isMesh && o.visible && !o.name.startsWith('furn_rug') && !o.name.startsWith('col_') && !o.name.startsWith('room_')) boxes.push(new T.Box3().setFromObject(o).expandByScalar(0.02)); };
    house.traverse(o => { if (o.isMesh && (o.name.startsWith('furn_') || o.name.startsWith('fix_'))) add(o); }); equip.traverse(add);
    for (const d of doors) {
      if (d.userData.sectional) continue;
      const hitsFor = dir => { d.rotation.y = dir * Math.PI * 0.5; d.updateMatrixWorld(true); const bb = new T.Box3().setFromObject(d); bb.min.y += 0.05; bb.max.y -= 0.3; let n = 0; for (const b of boxes) if (bb.intersectsBox(b)) n++; return n; };
      const nm = d.name.slice(5); let from = null, to = null;
      for (const r of rooms) if (nm.startsWith(r + '_') && rooms.includes(nm.slice(r.length + 1))) { from = r; to = nm.slice(r.length + 1); break; }
      let target = null;
      if (from && to) target = (to === 'outside' || to.startsWith('closet') || to === 'hall_closet' || to === 'wc') ? from : to;     // closets and the water closet swing out into the room you open them from
      const centreIn = dir => { d.rotation.y = dir * Math.PI * 0.5; d.updateMatrixWorld(true); const c = new T.Vector3(); new T.Box3().setFromObject(d).getCenter(c); c.y = roomBoxes[target].min.y + 0.05; return roomBoxes[target].containsPoint(c); };
      if (target && roomBoxes[target]) { const pa = centreIn(d.userData.dir), pb = centreIn(-d.userData.dir); d.rotation.y = 0; d.updateMatrixWorld(true); if (pb && !pa) d.userData.dir = -d.userData.dir; continue; }
      const a = hitsFor(d.userData.dir), b = hitsFor(-d.userData.dir); d.rotation.y = 0; d.updateMatrixWorld(true);
      if (b < a) d.userData.dir = -d.userData.dir;
    }
  }
  // clicking a pipe cuts it open lengthwise: a local clipping plane on the face you clicked, drawn double sided so you see
  // down the bore. Click it again to close it up. (Jake: clicking a pipe should show a cutaway of the pipe.)
  renderer.localClippingEnabled = true;
  const PIPEY = /^(pipe_|vent_|duct_|fit_|tee_|valve_|cleanout_|conduit_|sleeve_|riser_)/;
  const cutPipes = new Map();
  // the generic lengthwise cutaway is for pipes and parts, not a riser, a lid, a tank shell, a panel's guts or a pump (round 18)
  const NOT_CUT = /^(riser|riser_(pump|aer|inlet|aeration|clarifier|adapter)|lid|lid_.*|tank|seam|baffle|hopper|grass|soil|backfill|panel_.*|control_panel|hoa_knob|surge_device|alarm_.*|blower.*|pump|cabinet|counter.*|backsplash|dishwasher|wall.*|floor.*|closet.*|platform.*|sink|tub|tub_apron|bowl)$/;
  // ONE cutaway for anything you click: the near half is clipped away and, if the model carries a <part>_section, that
  // section is shown in the half we removed. So you get solid on one side and the real internals on the other, instead of
  // the part vanishing (Jake: the faucet just disappears, I want half and half). Click again to close it up.
  // does this model carry a sawn-through half of the thing you just clicked
  // Round 18 (Jake: "the toilet, when you click the side of it, the whole cutaway should happen: the bowl, ... the side of the tank,
  // everything"). A placement's section_set pairs each solid with its section ({"pairs": {solid: section}, "also_hide": [...]}).
  // A click on any solid or section in the set swaps the WHOLE set, one click open and one click back; also_hide parts go away
  // while it is open and come back after, but a click on them still does their own thing (the seat lid still lifts).
  // Round 19 (Jake: "the showers, the wall should be clickable to show the manifold"). A placement's reveal names the
  // parts a click opens it from (the tile valve wall), the model parts that go away (the tile), the ones that come out
  // (the studs, blocking and the back drywall, hidden by the placement the rest of the time), and the parts whose box is
  // BORED out of the house wall behind: six clipping planes with clipIntersection, so only the inside of that box is cut
  // from every house mesh it overlaps. The framing sets the bay's width and height, the other parts its depth. What is
  // left standing in the open bay is the valve body with its risers and the drop ells. Click any of it to close the wall.
  function reveal(o) {
    const inst = o.userData.inst; const R = inst && inst.userData.reveal; if (!R) return null;
    const nm = partName(o), open = !inst.userData.revealOpen;
    const trig = new Set(R.trigger || []), hideS = new Set(R.hide || []), showS = new Set(R.show || []), boreS = new Set(R.bore || []);
    if (open ? !trig.has(nm) : !(trig.has(nm) || showS.has(nm) || boreS.has(nm))) return null;
    inst.userData.revealOpen = open;
    const setVis = (names, v) => inst.traverse(x => { if (!x.isMesh || !names.has(partName(x))) return; x.visible = v; if (v) for (let q = x.parent; q && q !== inst; q = q.parent) q.visible = true; });
    if (!open) {
      setVis(showS, false); setVis(hideS, true);
      for (const [x, old] of (inst.userData.revealBored || [])) x.material = old;
      inst.userData.revealBored = null; return 'wall closed up';
    }
    setVis(hideS, false); setVis(showS, true);
    const bb = new T.Box3(), frame = new T.Box3(), tmp = new T.Box3();
    inst.traverse(x => { if (!x.isMesh || !boreS.has(partName(x))) return; tmp.setFromObject(x); bb.union(tmp); if (partName(x) === 'framing') frame.union(tmp); });
    if (!frame.isEmpty()) for (const a of ['x', 'y', 'z']) if ((bb.max[a] - bb.min[a]) - (frame.max[a] - frame.min[a]) > 0.3) { bb.min[a] = frame.min[a]; bb.max[a] = frame.max[a]; }
    // the bore stops 3 cm short of the bay's far side, so the next room's drywall stays (round 25: with the back sheet gone the open
    // bay looked straight through into the other bathroom)
    if (!frame.isEmpty()) { const wc = new T.Box3().setFromObject(o).getCenter(new T.Vector3()), fc = frame.getCenter(new T.Vector3()); const dv = fc.clone().sub(wc); const ax = Math.abs(dv.x) > Math.abs(dv.z) ? 'x' : 'z'; if (dv[ax] > 0) bb.max[ax] = Math.min(bb.max[ax], frame.max[ax] - 0.03); else bb.min[ax] = Math.max(bb.min[ax], frame.min[ax] + 0.03); }
    const bored = [];
    if (!bb.isEmpty()) {
      bb.expandByScalar(0.008);
      const planes = [new T.Plane(new T.Vector3(1, 0, 0), -bb.max.x), new T.Plane(new T.Vector3(-1, 0, 0), bb.min.x), new T.Plane(new T.Vector3(0, 1, 0), -bb.max.y),
                      new T.Plane(new T.Vector3(0, -1, 0), bb.min.y), new T.Plane(new T.Vector3(0, 0, 1), -bb.max.z), new T.Plane(new T.Vector3(0, 0, -1), bb.min.z)];
      house.traverse(x => {
        if (!x.isMesh || !x.visible || !new T.Box3().setFromObject(x).intersectsBox(bb)) return;
        const old = x.material, ms = (Array.isArray(old) ? old : [old]).map(m => { const c = m.clone(); c.clippingPlanes = planes; c.clipIntersection = true; c.side = T.DoubleSide; c.needsUpdate = true; return c; });
        x.material = Array.isArray(old) ? ms : ms[0]; bored.push([x, old]);
      });
    }
    inst.userData.revealBored = bored;
    return 'wall open: the valve body, its hot and cold risers and the drop ells in the stud bay (' + bored.length + ' house parts bored). Click the framing to close it';
  }
  // one cutaway at a time (round 23): before a unit opens another, whatever it has open closes. null closes the house pipe cuts.
  function closeCuts(inst) {
    for (const [m] of [...cutPipes]) if ((m.userData.inst || null) === inst) pipeCutaway(m);
    if (inst && inst.userData.sectionOpen) { let any = null; const S = inst.userData.sectionSet; inst.traverse(x => { if (!any && x.isMesh && S && S.pairs && S.pairs[partName(x)]) any = x; }); if (any) sectionSet(any); }
  }
  function sectionSet(o) {
    const inst = o.userData.inst; const S = inst && inst.userData.sectionSet; if (!S) return null;
    const nm = partName(o), pairs = Object.entries(S.pairs || {}), also = new Set(S.also_hide || []);
    if (!pairs.some(([a, b]) => a === nm || b === nm)) return null;
    const open = !inst.userData.sectionOpen; inst.userData.sectionOpen = open;
    inst.traverse(x => {
      if (!x.isMesh || x.userData.placeHidden || x.userData.isStream) return; const p = partName(x);
      if (also.has(p)) { x.visible = !open; return; }
      for (const [a, b] of pairs) {
        if (p === a) x.visible = !open;
        else if (p === b) { x.visible = open; for (let q = x.parent; open && q && q !== inst; q = q.parent) q.visible = true; }
      }
    });
    clipReveal(inst); refreshStreams(inst);
    return open ? 'cut open (' + pairs.length + ' parts sectioned)' : 'back to solid';
  }
  function hasSection(o) {
    const inst = o.userData.inst; if (!inst) return false;
    // same two candidates pipeCutaway itself looks for, so the two never disagree about what is sectionable
    const nm = partName(o), want = nm + '_section', alt = nm.replace(/_(body|shell|housing|case|cabinet)$/, '') + '_section';
    let found = false;
    inst.traverse(m => { if (!found && m.isMesh && (partName(m) === want || partName(m) === alt)) found = true; });
    return found;
  }
  function pipeCutaway(o, hit) {
    const nm = nodeName(o);
    if (/_plug$/.test(nm) || /_stream$/.test(nm)) return null;
    if (cutPipes.has(o)) {
      const st = cutPipes.get(o); o.material = st.mat;
      st.sec.forEach(m => { m.visible = false; });
      (st.also || []).forEach(([m, mat]) => { m.material = mat; });
      cutPipes.delete(o); return nm + ' (closed up)';
    }
    const n = new T.Vector3();
    if (hit && hit.face) n.copy(hit.face.normal).transformDirection(o.matrixWorld).negate(); else camera.getWorldDirection(n);
    const at = hit && hit.point ? hit.point : o.getWorldPosition(new T.Vector3());
    // Round 64 (Jake: "the pipe to the street, when I click on it the whole thing disappeared instead of only just the cutaway"). One plane
    // through the click cuts the WHOLE run on that plane, and a long sewer falls as it goes: click the top of the lateral down by the
    // street and everything uphill of the click is above the plane, which is the entire pipe. A house pipe is now cut along ITS OWN
    // AXIS at the click (the plane is turned to hold the pipe's direction there, so the cut stays a half pipe however it falls) and only
    // inside a window 1.2 m either side of the click: three planes with clipIntersection, which removes only what all three agree on.
    let planes = null;
    if (!o.userData.inst) {
      const fl = flows.find(f => f.run === nm && f.path && f.path.length > 1); let pathW = fl ? fl.path : null;
      if (!pathW && DRAINS[nm] && DRAINS[nm].pts) pathW = DRAINS[nm].pts.map(q => new T.Vector3(q[0], q[2], -q[1]));
      if (pathW) {
        let best = 1e9, ax = null;
        for (let i = 1; i < pathW.length; i++) { const a = pathW[i - 1], b = pathW[i], ab = b.clone().sub(a), L2 = ab.lengthSq(); if (L2 < 1e-10) continue;
          const t = Math.max(0, Math.min(1, at.clone().sub(a).dot(ab) / L2)), d = a.clone().addScaledVector(ab, t).distanceTo(at); if (d < best) { best = d; ax = ab.normalize(); } }
        if (ax) {
          const nn = n.clone().addScaledVector(ax, -n.dot(ax)); if (nn.lengthSq() > 0.04) n.copy(nn.normalize());
          const W = 1.2, c0 = ax.dot(at);
          planes = [new T.Plane(n.clone(), -n.dot(at) - 0.010), new T.Plane(ax.clone(), -c0 - W), new T.Plane(ax.clone().negate(), c0 - W)];
        }
      }
    }
    const plane = planes ? planes[0] : new T.Plane(n, -n.dot(at) - 0.010);     // keep what is 1 cm past the wall you clicked: the near wall goes, the bore shows
    const src = Array.isArray(o.material) ? o.material[0] : o.material;
    const cut = src.clone(); cut.clippingPlanes = planes || [plane]; cut.clipIntersection = !!planes; cut.side = T.DoubleSide; cut.clipShadows = true; cut.needsUpdate = true;
    const sec = [], also = [], inst = o.userData.inst;
    if (inst) {
      const pn = partName(o), want = pn + '_section', alt = pn.replace(/_(body|shell|housing|case|cabinet)$/, '') + '_section';
      const shell = /tank|shell|housing|basin|vessel|riser|body$/.test(pn);
      inst.traverse(x => { if (x.isMesh && !x.userData.placeHidden && (partName(x) === want || partName(x) === alt)) { x.visible = true; sec.push(x); } });
      for (const x of sec) { let p = x.parent; while (p && p !== inst) { p.visible = true; p = p.parent; } }     // the node group is hidden by the fault patterns; a visible child inside a hidden group still shows nothing
      // a cutaway of a TANK has to take its contents with it, or you cut the shell and stare at the outside of the media.
      // Every mesh of this model whose box sits inside the one you clicked gets the same plane (Jake: cutaway of the side
      // of the tank, a lower elevation, cutaway inside of the tank).
      const box0 = new T.Box3().setFromObject(o).expandByScalar(0.02);
      if (shell) inst.traverse(x => {
        if (!x.isMesh || x === o || !x.visible || sec.includes(x)) return;
        if (!box0.containsBox(new T.Box3().setFromObject(x))) return;
        const sm = Array.isArray(x.material) ? x.material[0] : x.material;
        const xc = sm.clone(); xc.clippingPlanes = [plane]; xc.side = T.DoubleSide; xc.clipShadows = true; xc.needsUpdate = true;
        also.push([x, x.material]); x.material = xc;
      });
    }
    cutPipes.set(o, { mat: o.material, sec, also }); o.material = cut;
    return nm + (sec.length || also.length ? ' (cut open, ' + (sec.length + also.length) + ' parts sectioned)' : ' (cut open)');
  }
  // hose bibs run water: click the bib, the stream under it turns on
  let waterOn = true;     // the house shutoff (shutoffValve below): declared up here, hoseBib and showFlows read it
  const bibsOn = new Map();
  function hoseBib(o) {
    const nm = nodeName(o).replace(/_stream$/, '');
    if (!/^fix_hosebib_/.test(nm)) return null;
    if (!waterOn) return nm.replace('fix_hosebib_', 'Hose bib ') + ': no water, the shutoff in the box by the house is off';
    // round 89: the front bib's freeze cover is on when that add on is in, and nobody runs a bib through its cover (the stream came
    // out through the bottom of the dome): take it off first (the kit's cover_off), then the bib runs
    // round 90: the back bib carries the kit too, so each bib asks its OWN kit (the one on its socket)
    if (CONFIG.freeze_cover === 'yes' && !bibsOn.get(nm)) {
      const sock = nm.replace('fix_hosebib_', 'sock_hosebib_');
      const kit = equip.children.find(u => /hosebib_protection/.test(u.userData.model || '') && u.userData.socket === sock); const A = kit && kit.userData.anim;
      if (kit && !(A && A.state.cover_off && A.state.cover_off.open)) return nm.replace('fix_hosebib_', 'Hose bib ') + ': the freeze cover is on it. Take the cover off first, then run the bib';
    }
    const on = !bibsOn.get(nm); bibsOn.set(nm, on);
    pipes.traverse(x => { if (x.isMesh && nodeName(x) === nm + '_stream') x.visible = on; });
    return nm.replace('fix_hosebib_', 'Hose bib ') + (on ? ': water ON' : ': off');
  }
  // cleanout plugs: the pipe layer gives each plug its own node with the direction it unscrews along
  const plugs = new Map();
  let GRADE_Y = -0.90;     // (-0.15 in the slab house: setFiles) the lawn, in the viewer's own axes (round 36: the house stands 90 cm over grade)
  function plugOff(o) {
    let p = o; while (p && !(p.userData && p.userData.plug_dir)) p = p.parent;
    if (!p) return null;
    const home = plugs.get(p);
    if (home) { p.position.copy(home); plugs.delete(p); return nodeName(p) + ' (plug back in)'; }
    plugs.set(p, p.position.clone());
    const d = p.userData.plug_dir; let w;
    if (d[1] > 0.7) {
      // it unscrews straight up, out of the lawn: lay it on the grass beside the hole instead of hanging it in the air
      const bx = new T.Box3().setFromObject(p);
      w = new T.Vector3(0.26, GRADE_Y + 0.004 - bx.min.y, 0);
    } else w = new T.Vector3(d[0], d[1], d[2]).normalize().multiplyScalar(0.17);
    if (p.parent) { const q = new T.Quaternion(); p.parent.getWorldQuaternion(q); w.applyQuaternion(q.invert()); }
    p.position.add(w);
    return nodeName(p) + ' (plug off, pipe open)';
  }
  // ---------------------------------------------------------------- water you can see
  // Jake 2026-09-11: "we turn on the faucet with a cutaway pipe, we should see water going through those pipes, and
  // when you run the garbage disposal, you should see stuff going through the pipes." The column comes from Blender;
  // the movement is here. The slugs ride the run's own published path, so they follow every bend instead of cutting
  // the corner between the ends.
  // every yard's sewer is listed: each column is only shown in its own layout (showFlows checks the config), and the
  // gravity, overland and lift yards got their sewers laid again on 2026-09-13
  // Round 64 (Jake: "I want all faucets to flow the exact way that the kitchen faucet did. I could see where the water went. But I want it to
  // also flow into the street sewer line and through the manhole, so we can trace it all the way through"). Every fixture has its own set:
  // its branch, the building drain from where the branch joins it, the sewer of whichever yard is up, the lift station's force main and
  // the city main out to the end of the street. showFlows() starts each run where the one before it lands on it.
  const SEWER_RUNS = ['pipe_dwv_sewer_septic', 'pipe_dwv_sewer_pumptank', 'pipe_dwv_sewer_gravity', 'pipe_dwv_sewer_overland', 'pipe_dwv_sewer_overland_aquaklear', 'pipe_dwv_sewer_lift', 'pipe_dwv_sewer_city', 'pipe_dwv_sewer_city_belly', 'pipe_dwv_city_main'];
  SEWER_RUNS.splice(SEWER_RUNS.length - 1, 0, 'pipe_dwv_sewer_trash');     // 2026-09-23: the trash tank layout's sewer (before the city main, like the other yards)
  const TO_STREET = ['pipe_dwv_building_drain_west'].concat(SEWER_RUNS), VIA_HALL = ['pipe_dwv_building_drain'].concat(TO_STREET);
  const DRAIN_SAY = ': down its trap, along the building drain and out to the tank or the street (cut a pipe open anywhere on the way to watch it)';
  const fixtureSet = (label, branch) => ({ kind: 'water', label, say: label + DRAIN_SAY, off: 'water off: what is in the pipes runs on down the drain', runs: branch.concat(VIA_HALL) });
  const FLOW_SETS = {
    faucet: { kind: 'water', label: 'water running', say: 'water running: into the bowl, through the disposal and the trap, down the drain (cut a pipe open to watch it)', off: 'water off: what is in the pipes runs on down the drain', runs: ['pipe_supply_branch_kitchen_cold', 'pipe_supply_branch_kitchen_hot', 'pipe_dwv_kitchen'].concat(TO_STREET) },
    disposal: { kind: 'waste', label: 'grinding, waste down the drain', say: 'water on, grinding: the waste goes out the discharge, through the trap and down the drain (cut a pipe open to watch it)', off: 'disposal off: the last of it runs on down the drain', runs: ['pipe_dwv_kitchen'].concat(TO_STREET) },
    laundry: fixtureSet('washer draining', ['pipe_dwv_laundry_standpipe', 'pipe_dwv_laundry']),
    tub: fixtureSet('hall bath tub running', ['pipe_dwv_hallbath_tub']),
    tub_master: fixtureSet('master shower running', ['pipe_dwv_master_tub']),
    vanity_hall: fixtureSet('hall bath sink running', ['pipe_dwv_hallbath_vanity']),
    vanity_master: fixtureSet('master bath sink running', ['pipe_dwv_master_vanity']),
    toilet_hall: fixtureSet('hall bath toilet flushed', ['pipe_dwv_hallbath_toilet']),
    toilet_master: fixtureSet('master toilet flushed', ['pipe_dwv_master_toilet']),
    // round 65: past the end of the house sewer. What a full tank takes in, it pushes out the other end; a spray line runs when its pump does;
    // the lift station's force main and the street main past it run when the basin's pump does, not when the house water gets to the basin
    plant_out: { kind: 'water', label: 'effluent leaving the tank', match: /^(pipe_dwv_effluent_|pipe_septic_overland_discharge)/ },
    plant_spray: { kind: 'water', label: 'spray line under pressure', match: /^pipe_septic_spray_line/ },
    lift_pump: { kind: 'waste', label: 'force main to the street', runs: ['pipe_dwv_force_main_lift', 'pipe_dwv_force_main_lift_duplex', 'pipe_dwv_city_main'] },
    // round 20: the air in every supply duct, for the fan (Jake: "we're gonna flow test all this stuff and actually watch it work")
    fan: { kind: 'air', label: 'air moving in the ducts', match: /^(flex_hvac_|duct_hvac_(supply_trunk|plenum_riser|ahu_supply)|takeoff_hvac_)/ },
    // round 27: water into the tank (Jake: turn water on at the inlet, watch it fill, flow over to the spray tank, the float bring the pump on)
    sewer: { kind: 'waste', label: 'water into the tank', match: /^(pipe_dwv_building_drain|pipe_dwv_sewer_|pipe_dwv_effluent_|pipe_dwv_force_main_|pipe_dwv_city_main)/ }
  };
  // Round 99 (agent page). A fixture's runs are listed by their BASE names, and a layout names its own lines its own way: the crawl's
  // twins carry __pex and __galvanized, the slab's __pex and __copper, the attic repipe calls its kitchen lines pipe_supply_repipe_kitchen_*
  // and the trunk and branch layout pipe_supply_branch_tb_kitchen_*. The faucet set named pipe_supply_branch_kitchen_cold exactly, so the
  // kitchen's water column lit in the cpvc crawl alone and in no slab layout at all. runBase() reads each of those as its base name, and
  // inConfig still picks the one line of the layout that is up. The names, read off pipes_manifest.json and slab/slab_pipes_manifest.json
  // (and the trunk and branch build's manifest) on 2026-10-02: pipe_supply_branch_kitchen_cold|hot (crawl, cpvc), the same with __pex
  // and __galvanized (crawl) and with __pex and __copper (slab), pipe_supply_repipe_kitchen_cold|hot (slab, attic_repipe),
  // pipe_supply_branch_tb_kitchen_cold|hot (slab, pex_branch). Every flow_ column of a drain or a sewer has one name in every layout.
  const runBase = run => String(run).replace(/__[a-z0-9]+$/, '').replace(/^pipe_supply_(repipe|branch_tb)_/, 'pipe_supply_branch_');
  const inSet = (set, run) => set.runs ? set.runs.indexOf(runBase(run)) >= 0 : set.match.test(run);
  // Round 64: a fixture's water FOLLOWS ITS HANDLE. It used to be a separate switch that every click flipped, so a second way of turning
  // the faucet (the panel, the handle, the auto start with the disposal) left the pipes running with the tap shut or dry with it open.
  // window: for a clip that tells one story (the flush), the seconds of it during which water is leaving the fixture.
  const WET_CLIPS = ['tub_on', 'shower_on', 'hot_on', 'cold_on'];
  const FIXTURES = [
    { socket: 'sock_kitchen_sink_kitchen', key: 'faucet', clips: ['faucet_run'] }, { socket: 'sock_kitchen_sink_kitchen', key: 'disposal', clips: ['disposal_run'] },
    { socket: 'sock_vanity_hall_bath', key: 'vanity_hall', clips: ['hot_on', 'cold_on'] }, { socket: 'sock_vanity_master_bath', key: 'vanity_master', clips: ['hot_on', 'cold_on'] },
    { socket: 'sock_tub_hall_bath', key: 'tub', clips: WET_CLIPS }, { socket: 'sock_tub_master_bath', key: 'tub_master', clips: WET_CLIPS },
    { socket: 'sock_toilet_hall_bath', key: 'toilet_hall', clips: ['flush', 'flapper_cycle'], window: [1.3, 3.4] }, { socket: 'sock_toilet_wc', key: 'toilet_master', clips: ['flush', 'flapper_cycle'], window: [1.3, 3.4] }];     // round 89: flapper_cycle carries every flush track, so the bowl empties down the drain the same
  // (the washer has no clip of its own, so its drain stays a plain switch: a click on the washer turns 'laundry' on and off)
  const FIX_KEYS = new Set(FIXTURES.map(f => f.key));
  // Round 66 (Jake: "let's think about the amount of water a faucet would have, and a flush, because we want a flush to come in as well, and
  // how much water that would be"). Gallons a minute by what is running: a 1.2 gpm lavatory aerator, a 1.8 gpm kitchen faucet, a tub spout
  // wide open, a washer pumping out, and a 1.28 gallon flush leaving the bowl in about four seconds, which is a surge of nearly 20 gpm for
  // those seconds and then nothing. A body of water is sized from that: its cross section is the flow over the speed a drain runs at (2 ft
  // a second), lying as a shallow ribbon on the invert where the pipe runs flat and gathering into a rope where it falls.
  const GPM = { faucet: 1.8, disposal: 2.2, vanity_hall: 1.2, vanity_master: 1.2, tub: 5.0, tub_master: 2.5, toilet_hall: 19, toilet_master: 19, laundry: 12, sewer: 8, plant_out: 3 };
  const areaOf = gpm => Math.max(0.2, gpm) * 6.309e-5 / 0.61;     // m2: gpm to m3/s, over 0.61 m/s
  function fixtureOpen(inst, f, anyTime) {
    const A = inst.userData.anim; if (!A) return false;
    return f.clips.some(cn => { const st = A.state[cn]; if (!st || !st.open) return false; if (!f.window || anyTime) return true;
      const c = A.clips.find(x => x.name === cn); const t = c ? A.mixer.clipAction(c).time : 0; return t >= f.window[0] && t <= f.window[1]; });
  }
  function fixtureKey(inst, clipName) { const pl = inst && inst.userData.pl; if (!pl) return null; const f = FIXTURES.find(x => x.socket === pl.socket && x.clips.indexOf(clipName) >= 0); return f ? f.key : null; }
  function syncFixtureFlows() {
    const want = new Set();
    for (const inst of equip.children) { const pl = inst.userData.pl; if (!pl) continue; for (const f of FIXTURES) if (f.socket === pl.socket && wetOn(inst) && fixtureOpen(inst, f)) want.add(f.key); }
    let changed = false;
    for (const k of FIX_KEYS) if (want.has(k) !== running.has(k)) { changed = true; if (want.has(k)) running.add(k); else running.delete(k); }
    if (changed) showFlows();
  }
  const running = new Set(); const slugs = [];
  const SLUG_MAT = { water: new T.MeshStandardMaterial({ color: 0x8fd0ff, emissive: 0x2a6d99, roughness: 0.15 }),
                     waste: new T.MeshStandardMaterial({ color: 0x9a8355, emissive: 0x3a2f18, roughness: 0.6 }),
                     air: new T.MeshStandardMaterial({ color: 0xdff2ff, emissive: 0x5aa0d0, roughness: 0.3, transparent: true, opacity: 0.7 }) };
  function pathLen(path) { let L = 0; for (let i = 1; i < path.length; i++) L += path[i].distanceTo(path[i - 1]); return L; }
  function pointAt(path, t) {
    let d = t * pathLen(path);
    for (let i = 1; i < path.length; i++) { const seg = path[i].distanceTo(path[i - 1]); if (d <= seg) return path[i - 1].clone().lerp(path[i], seg ? d / seg : 0); d -= seg; }
    return path[path.length - 1].clone();
  }
  // ---------------------------------------------------------------- round 65: the water ARRIVES
  // Jake 2026-09-20: "the water enters into the septic system, how this interacts with the models is important." When the front of a fixture's
  // water reaches the end of the house sewer: it POURS in (a falling stream from the end of the pipe, down the plant's own inlet drop, into the
  // liquid in the first chamber), the same amount leaves the far end (plant_out: the effluent line to the 540 or the d-box, an overland
  // discharge to daylight), and the plant's pump clips run the way they do for the sewer test. When the last of it has come in, all of that stops.
  let arrivingW = null, pourW = null, plantOn = false, plantTimers = [];
  function plantCycle(on, gentle) {
    plantOn = on; for (const t of plantTimers) clearTimeout(t); plantTimers = [];
    equip.children.forEach(inst => {
      let seq = CYCLES[inst.userData.model]; const A = inst.userData.anim; if (!seq || !A) return;
      if (inst.userData.plantSim && inst.userData.plantSim.cfg.pump) return;     // round 67: its float runs its pump, not a timer
      if (gentle) seq = seq.filter(n => /pump_run|pump_down|fill_from_house/.test(n));     // a running tap does not ring the high water alarm
      const stopAll = () => { for (const n of seq) if (A.state[n] && A.state[n].open) playNamed(inst, n, false); };
      if (!on) { stopAll(); return; }
      if (!seq.length) return;
      const round = (t0) => { let t = t0; for (const n of seq) { const c = A.clips.find(x => x.name === n); if (!c) continue; if (/pump|aerate/.test(n) && !breakers.septic) continue; plantTimers.push(setTimeout(() => { if (plantOn) playNamed(inst, n, true); }, t)); t += c.duration * 1000 + 600; } return t; };
      const again = () => { if (!plantOn) return; stopAll(); const t = round(1200); plantTimers.push(setTimeout(again, t + 3000)); };
      const t1 = round(2500); plantTimers.push(setTimeout(again, t1 + 3000));
    });
  }
  function deliveringOn(re) {
    let A = 0; for (const f of flows) { if (!f.water || !re.test(f.run) || !inConfig(f.obj.userData.config)) continue;
      for (const k in f.water) { const w = f.water[k]; if (w && w.active && w.front >= w.L - 0.02 && w.tail < w.L - 0.02) A += w.A; } }
    return A;
  }
  function deliveringSewer() {
    const got = [];
    for (const f of flows) { if (!f.water || !/^pipe_dwv_sewer_/.test(f.run) || /^pipe_dwv_sewer_city/.test(f.run) || !inConfig(f.obj.userData.config)) continue;
      for (const k in f.water) { const w = f.water[k]; if (w && w.active && w.front >= w.L - 0.02 && w.tail < w.L - 0.02) got.push(w); } }
    if (!got.length) return null;
    // what pours in is everything that is arriving: a faucet's trickle, and for the seconds a flush is coming in, the flush on top of it
    const big = got.reduce((a, b) => (b.A > a.A ? b : a));
    return { P: big.P, R: big.R, kind: got.some(w => w.kind === 'waste') ? 'waste' : 'water', A: got.reduce((a, w) => a + w.A, 0), mesh: big.mesh, sig: got.map(w => w.mesh.name).sort().join('+') };
  }
  // Round 66 (Jake: "it doesn't look like it's coming in naturally. Think of water not as coming in at a 90 degree angle: when it comes and breaks
  // over into a tank it just kind of waterfalls in"). The pour used to be a line out and a line straight down. Now it LEAVES THE LIP: from
  // the invert at the end of the pipe, at the speed it was running, and falls the way thrown water falls (a parabola), as thick as that
  // fixture's flow and thinning as it speeds up. Where the pipe ends inside a plant's own inlet tee (the Lee, the gravity tank) the far
  // wall of the tee is 6 cm away, so the arc runs into it and goes down the drop. A pipe end under the liquid just runs out.
  function makePour(w, levelY) {
    const n = w.P.length, E = w.P[n - 1].clone(), Ep = w.P[Math.max(0, n - 3)], dir = E.clone().sub(Ep); dir.y = 0; const flat = dir.length() > 0.01; if (flat) dir.normalize();
    let level = E.y - 0.40, under = false, tee = false, seenShown = false; const bx = new T.Box3(), probe = E.clone().addScaledVector(dir, flat ? 0.06 : 0);
    equip.children.forEach(inst => inst.traverse(o => { if (!o.isMesh) return; const pn = partName(o);
      if (/^inlet_tee$|^inlet$/.test(pn) && /septic_lee|septic_tank|pump_tank_trash/.test(inst.userData.model || '')) { bx.setFromObject(o); if (bx.distanceToPoint(E) < 0.15) tee = true; }
      const shown = shownInTree(o); if (!/^(water|cu_water)/.test(pn) || (!shown && /_high|alarm|_on$|_fill/.test(pn)) || (!shown && seenShown)) return; o.updateWorldMatrix(true, false); bx.setFromBufferAttribute(o.geometry.attributes.position).applyMatrix4(o.matrixWorld);     // the REST surface: setFromObject takes in the morph targets, and a plant's water carries its high water alarm level as one
      if (probe.x < bx.min.x - 0.05 || probe.x > bx.max.x + 0.05 || probe.z < bx.min.z - 0.05 || probe.z > bx.max.z + 0.05) return; if (bx.max.y > E.y + 0.03) { if (bx.min.y < E.y && shown) under = true; return; } if (shown && !seenShown) { seenShown = true; level = bx.max.y; } else if (bx.max.y > level || level === E.y - 0.40) level = bx.max.y; }));     // the liquid you can SEE wins: a basin carries its off, on and alarm levels as separate bodies and shows one
    if (levelY !== undefined && levelY !== null) { level = levelY; under = levelY > E.y + 0.03; }     // round 68: a driven basin says where its surface is NOW
    const A = w.A, dep = Math.min(w.R * 0.62, Math.max(0.0035, Math.sqrt(A / (2.2 * Math.PI)))), lip = E.clone(); lip.y -= (w.R - dep);     // it leaves from the bottom of the pipe
    const path = [];
    if (under || !flat) { path.push(lip.clone(), new T.Vector3(lip.x, lip.y - 0.10, lip.z)); }
    else {
      const v0 = 0.61, g = 9.81, reach = tee ? 0.055 : 9; path.push(lip.clone().addScaledVector(dir, -0.03));
      for (let t = 0; t < 1.2; t += 0.02) { const x = v0 * t, y = lip.y - 0.5 * g * t * t; if (x > reach) { path.push(new T.Vector3(lip.x + dir.x * reach, Math.min(path[path.length - 1].y - 0.02, y), lip.z + dir.z * reach)); path.push(new T.Vector3(lip.x + dir.x * reach, level - 0.10, lip.z + dir.z * reach)); break; }
        path.push(new T.Vector3(lip.x + dir.x * x, y, lip.z + dir.z * x)); if (y < level - 0.10) break; }
    }
    const pw = makeWater(pipes, path, 0.05, w.kind, false, 'pour_' + w.mesh.name, A, true);
    // the pour falls INSIDE the plant's own inlet tee, where nobody can see it. In the side cutaway (Elevation) it is drawn over the tee, so the
    // trainee sees the water go down the drop and into the liquid; walking the yard it is hidden like everything else inside a pipe.
    if (pw) { pw.isPour = true; pw.levelY = level; pw.mesh.material = pw.mesh.material.clone(); pw.mesh.renderOrder = 9; } return pw;
  }
  function syncPlant() {
    const w = deliveringSewer();
    let basinY = null; for (const S of plantSims) if (S.cfg.pump && !S.drop && S.inst.parent && /sewer/.test(S.cfg.feed || '')) { S.inst.updateWorldMatrix(true, false); basinY = S.inst.localToWorld(new T.Vector3(0, S.level, 0)).y; }
    if (w && arrivingW && w.sig === arrivingW.sig && pourW && basinY !== null && Math.abs(pourW.levelY - basinY) > 0.03) { const old = pourW; old.kill = true; setWater(old, false); old.active = false; pourW = makePour(w, basinY); if (pourW) { setWater(pourW, true, 0, 0); pourW.t = 5; } }     // the basin's surface has moved: the fall is that much shorter or longer
    if (pourW && pourW.mesh.material.depthTest !== !elev) { pourW.mesh.material.depthTest = !elev; pourW.mesh.material.needsUpdate = true; }
    if (!!w !== !!arrivingW || (w && arrivingW && w.sig !== arrivingW.sig)) {
      if (pourW) setWater(pourW, false);
      if (w) { pourW = makePour(w, basinY); if (pourW) setWater(pourW, true, 0, 0); GPM.plant_out = Math.max(0.5, gpmOfArea(w.A)); for (const f of flows) if (f.water && f.water.plant_out) resizeWater(f.water.plant_out, w.A); running.add('plant_out'); if (!sysOn && !plantOn) plantCycle(true, true); }
      else { running.delete('plant_out'); if (!sysOn) plantCycle(false, true); }
      arrivingW = w; showFlows();
    }
    // pressure lines follow their pumps
    let spray = false, lift = false;
    equip.children.forEach(inst => { const A = inst.userData.anim; if (!A) return; const m = inst.userData.model || '';
      if (/septic_lee|pump_tank|spray_pump_filter/.test(m) && A.state.pump_run && A.state.pump_run.open) spray = true;
      if (/lift_station/.test(m) && A.state.pump_down && A.state.pump_down.open) lift = true; });
    let ch = false; for (const [k, v] of [['plant_spray', spray], ['lift_pump', lift]]) if (running.has(k) !== v) { ch = true; if (v) running.add(k); else running.delete(k); }
    if (ch) showFlows();
    for (let i = waters.length - 1; i >= 0; i--) { const x = waters[i]; if (x.isPour && x !== pourW && !x.active) { if (x.mesh.parent) x.mesh.parent.remove(x.mesh); x.mesh.geometry.dispose(); waters.splice(i, 1); } }
  }
  // ---------------------------------------------------------------- round 67: a plant's pump chamber, its float and its pump
  // Jake 2026-09-20: "the water actually has to come up to the float, raise the float level, and then slightly over level. Wide angle floats have
  // to go really kind of up before they actually activate ... the water and the timings of it are off, it just looks weird." The float used to
  // swing up in four frames of the pump clip with no water near it. A model that carries a plant_sim extra (the Lee: build_lee_atu.py) has its
  // pump chamber DRIVEN here instead: the level rises with what is arriving, the float rides the surface on its tether (its angle is worked
  // out from the level, the tie point and the tether length), the pump starts when the float has tipped to its ON angle and stops when it
  // has dropped to its OFF angle, and the level draws down at the pump's rate while it runs. The float's and the water's tracks are taken
  // out of the run clip, which keeps only what the pump really does (the heads come up and spray).
  // SIM_GAIN is honest time compression: a kitchen faucet fills this chamber's 14 in pumping range in about 35 minutes, and nobody will
  // stand and watch that. Everything in the chamber (what comes in, what the pump takes out) runs SIM_GAIN times faster than the clock.
  const SIM_GAIN = 30, plantSims = [];
  const gpmOfArea = A => A * 0.61 / 6.309e-5;
  // Round 68: a basin can carry ONE float (a wide angle pump switch: the Lee, the 540) or SEVERAL (the lift station's narrow angle off, on and
  // alarm floats, each under its own cable weight). Each float is a body whose origin is its tie point; its cord is a rope hung here.
  function setupPlantSim(inst) {
    let cfg = null; inst.traverse(o => { if (!cfg && o.userData && o.userData.plant_sim) { try { cfg = JSON.parse(o.userData.plant_sim); } catch (e) { } } });
    const A = inst.userData.anim; if (!cfg || !A) return;
    const toG = q => new T.Vector3(q[0], q[2], -q[1]);
    const defs = cfg.floats || [{ name: cfg.float, role: 'onoff', tie: cfg.tie, tether: cfg.tether, theta0_deg: cfg.theta0_deg, up_deg: cfg.up_deg, on_deg: cfg.on_deg, off_deg: cfg.off_deg, cord: cfg.cord, cord_tip_rel: cfg.cord_tip_rel, cord_r: cfg.cord_r }];
    const simFeed = inst.userData.pl && inst.userData.pl.sim_feed;     // 2026-09-23: placements.json sim_feed overrides the model's own feed
    const S = { cfg, inst, feed: simFeed ? new RegExp(simFeed) : (cfg.feed ? new RegExp(cfg.feed) : /^pipe_dwv_sewer_/), pumpOn: false, alarm: false, hand: false, floats: [], waters: cfg.water.map(n => inst.getObjectByName(n)).filter(Boolean), through: [], dropW: null, dropAt: null, wasIn: false };
    const names = defs.map(d => d.name);
    for (const d of defs) {
      const F = { d, obj: inst.getObjectByName(d.name), made: false, theta: 0 }; if (!F.obj) continue;
      F.levelOf = deg => d.tie[2] - d.tether * Math.cos(deg * Math.PI / 180); F.onZ = F.levelOf(d.on_deg); F.offZ = F.levelOf(d.off_deg);
      // its swing, read out of whichever clip turns it: the rest pose and the pose furthest from it give the axis it turns about
      for (const c of A.clips) { const tr = c.tracks.find(t => t.name === d.name + '.quaternion'); if (!tr || F.axis) continue;
        const q0 = new T.Quaternion().fromArray(tr.values, 0); let best = 0, qUp = q0.clone(); for (let k = 0; k < tr.values.length; k += 4) { const q = new T.Quaternion().fromArray(tr.values, k), a = q0.angleTo(q); if (a > best) { best = a; qUp = q; } }
        if (best > 0.2) { const rel = q0.clone().invert().multiply(qUp), sn = Math.sqrt(Math.max(1e-9, 1 - rel.w * rel.w)); F.q0 = q0; F.axis = new T.Vector3(rel.x / sn, rel.y / sn, rel.z / sn); F.sgn = (2 * Math.acos(Math.max(-1, Math.min(1, rel.w)))) / (d.up_deg * Math.PI / 180); } }
      if (d.cord) F.cordObj = inst.getObjectByName(d.cord) || null;
      if (d.cord_tip_rel) {
        F.tipLocal = toG(d.cord_tip_rel); F.tieG = toG(d.tie); F.ropeLen = Math.max(0.02, F.tipLocal.length()) * 1.18;
        const N = 14, K = 6, pos = new Float32Array((N + 1) * K * 3), idx = []; for (let a = 0; a < N; a++) for (let k = 0; k < K; k++) { const u = a * K + k, v = a * K + (k + 1) % K; idx.push(u, v, u + K, v, v + K, u + K); }
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setIndex(idx);
        F.rope = new T.Mesh(g, new T.MeshStandardMaterial({ color: 0x141414, roughness: 0.8 })); F.rope.name = 'float_rope'; F.rope.frustumCulled = false; F.rope.raycast = () => { };
        F.rope.userData.inst = inst; F.rope.userData.label = 'float_rope'; F.rope.userData.part = 'float_rope'; inst.add(F.rope); F.N = N; F.K = K;
      }
      S.floats.push(F);
    }
    // the floats and the chamber's water belong to the WATER in every clip of the model; only the hand test still lifts a float
    for (const c of A.clips) c.tracks = c.tracks.filter(t => !(names.some(n => t.name === n + '.quaternion') && c.name !== 'float_test') && !cfg.water.some(n => t.name === n + '.scale'));
    const low = S.floats.find(F => F.d.role === 'onoff' || F.d.role === 'off');
    S.level = !cfg.pump ? cfg.rest_top_z : (cfg.start_level !== undefined ? cfg.start_level : (low ? low.offZ : cfg.rest_top_z));
    for (let k = 0; k < (cfg.through || []).length; k++) { const w = makeWater(inst, cfg.through[k].map(toG), 0.05, 'water', false, 'through' + k + '_' + (inst.userData.model || ''), areaOf(2), true); if (w) { w.isThrough = true; w.lead = 1.5 + k * 2.0; w.mesh.material = w.mesh.material.clone(); w.mesh.renderOrder = 8; S.through.push(w); } }
    S.drop = cfg.drop ? toG(cfg.drop) : null;
    inst.userData.plantSim = S; plantSims.push(S);
  }
  // the cord from the tie (or the cable weight) to the float's tip: a ROPE (Jake: "it's not stiff, it's like a rope, it's loose"), a fifth longer
  // than the straight line between them can ever be, hanging in a parabola of that length; straight down, it is the rope and nothing sags
  function ropeStep(S, F) {
    if (F.cordObj) F.cordObj.traverse(o => { if (o.isMesh) o.visible = false; });
    if (!F.rope) return;
    F.rope.visible = shownInTree(F.obj);
    F.obj.updateWorldMatrix(true, false); S.inst.updateWorldMatrix(true, false);
    const A = F.tieG, B = S.inst.worldToLocal(F.obj.localToWorld(F.tipLocal.clone())), chord = A.distanceTo(B);
    const sag = chord < F.ropeLen ? Math.sqrt(3 * chord * (F.ropeLen - chord) / 8) : 0, flat = Math.hypot(B.x - A.x, B.z - A.z) / Math.max(1e-6, chord);
    const N = F.N, K = F.K, r = F.d.cord_r || 0.0035, pos = F.rope.geometry.attributes.position.array, P = [];
    for (let a = 0; a <= N; a++) { const t = a / N, q = A.clone().lerp(B, t); q.y -= sag * flat * 4 * t * (1 - t); P.push(q); }
    const up = new T.Vector3(0, 1, 0), tn = new T.Vector3(), n1 = new T.Vector3(), n2 = new T.Vector3();
    for (let a = 0; a <= N; a++) { tn.copy(P[Math.min(N, a + 1)]).sub(P[Math.max(0, a - 1)]).normalize(); n1.crossVectors(tn, Math.abs(tn.y) > 0.95 ? new T.Vector3(1, 0, 0) : up).normalize(); n2.crossVectors(tn, n1);
      for (let k = 0; k < K; k++) { const an = 2 * Math.PI * k / K, o = (a * K + k) * 3; pos[o] = P[a].x + (n1.x * Math.cos(an) + n2.x * Math.sin(an)) * r; pos[o + 1] = P[a].y + (n1.y * Math.cos(an) + n2.y * Math.sin(an)) * r; pos[o + 2] = P[a].z + (n1.z * Math.cos(an) + n2.z * Math.sin(an)) * r; } }
    F.rope.geometry.attributes.position.needsUpdate = true; F.rope.geometry.computeVertexNormals();
  }
  const streetGpm = x => x.main ? 4 + 3 * x.taps.filter(o => o.userData.tapOf.kind === 'tap' && o.userData.tapOf.on).length + 19 * flushing.filter(f => Object.values(x.wet).includes(f.w)).length : 0;
  function stepPlantSims(dt) {
    for (let i = plantSims.length - 1; i >= 0; i--) if (!plantSims[i].inst.parent) { const S = plantSims[i]; for (const w of S.through.concat(S.dropW ? [S.dropW] : [])) { w.kill = true; w.active = false; w.on = false; } plantSims.splice(i, 1); }
    for (const S of plantSims) {
      const cfg = S.cfg, A = S.inst.userData.anim, clip = A.clips.find(c => c.name === cfg.run_clip);
      const inA = S.inst.userData.st ? areaOf(streetGpm(S.inst.userData.st.x)) : deliveringOn(S.feed), gpmIn = S.inst.userData.st ? streetGpm(S.inst.userData.st.x) : inA ? gpmOfArea(inA) : 0, flowing = gpmIn > 0;
      // what is moving through the plant, and what drops into the pump chamber at the far end of it
      if (flowing !== S.wasIn || (flowing && Math.abs(inA - (S.lastA || 0)) / inA > 0.12)) { S.wasIn = flowing; S.lastA = inA; for (const w of S.through) { if (flowing) resizeWater(w, inA); setWater(w, flowing, w.lead, 0); } }
      for (const w of S.through) if (w.mesh.material.depthTest !== !elev) { w.mesh.material.depthTest = !elev; w.mesh.material.needsUpdate = true; }
      if (S.drop) {
        const last = S.through[S.through.length - 1], want = flowing && (!last || last.front >= last.L - 0.02);
        if (want && (!S.dropW || Math.abs(S.dropAt - S.level) > 0.025 || Math.abs(S.dropW.A - inA) / inA > 0.12)) {
          if (S.dropW) { S.dropW.kill = true; setWater(S.dropW, false); }
          const bottom = S.drop.clone(); bottom.y = Math.min(S.drop.y - 0.03, S.level - 0.08);
          S.dropW = makeWater(S.inst, [S.drop.clone(), bottom], 0.05, 'water', false, 'drop_' + (S.inst.userData.model || ''), inA, true);
          if (S.dropW) { S.dropW.isDrop = true; S.dropW.mesh.material = S.dropW.mesh.material.clone(); S.dropW.mesh.renderOrder = 8; setWater(S.dropW, true, 0, 0); S.dropAt = S.level; }
        } else if (!want && S.dropW && S.dropW.on) setWater(S.dropW, false);
        if (S.dropW && S.dropW.mesh.material.depthTest !== !elev) { S.dropW.mesh.material.depthTest = !elev; S.dropW.mesh.material.needsUpdate = true; }
      }
      // parts the model drew for the old switched poses stay away while the basin is driven
      if (cfg.hide) for (const n of cfg.hide) { const o = S.inst.getObjectByName(n); if (o && o.visible) o.traverse(x => { x.visible = false; }); }
      for (const o of S.waters) if (!o.userData.placeHidden && !/_section$/.test(o.name) && !S.inst.userData.sectionOpen && !elev && !o.visible) o.visible = true;
      if (cfg.pump) {
        // the chamber: in at what is arriving, out at the pump's rate, both times SIM_GAIN
        // (a lift basin is a quarter of the plan area of a tank's pump chamber and its pump is twice the size: at 30 x its whole cycle was over in seven seconds, so it runs at 12 x)
        const k = (cfg.gain || (cfg.floats ? 12 : SIM_GAIN)) * 6.309e-5 / cfg.area_m2;
        S.level += k * gpmIn * dt; if (S.pumpOn) S.level -= k * (S.gpmNow !== undefined ? S.gpmNow : cfg.pump_gpm) * dt;     // round 78: a duplex basin says what it is really moving
        S.level = Math.max(cfg.floor_z + 0.08, Math.min(Math.max(cfg.rest_top_z + (cfg.floats ? 0.12 : 0.40), cfg.floats ? -1e9 : Math.max(-1e9, ...S.floats.map(F => F.onZ + 0.05).filter(isFinite))), S.level));     // always room above the float, or the pump is never called
      }
      for (const o of S.waters) o.scale.y = (S.level - cfg.floor_z) / (cfg.rest_top_z - cfg.floor_z);
      // every float rides the surface on its tether: hanging until the water reaches it, straight up when the water is past its reach
      const lifted = A.state.float_test && A.state.float_test.open;
      for (const F of S.floats) { const d = F.d, c = (d.tie[2] - S.level) / d.tether; F.theta = c >= 1 ? 0 : (c <= -1 ? 180 : Math.acos(c) * 180 / Math.PI);
        const thShow = Math.max(d.theta0_deg > 1 ? 18 : 0, F.theta);     // a float tied to a pipe lies against it when it hangs: it cannot swing in under its tie
        if (F.axis && !(lifted && d.role === 'onoff')) F.obj.quaternion.copy(F.q0).multiply(new T.Quaternion().setFromAxisAngle(F.axis, F.sgn * (thShow - d.theta0_deg) * Math.PI / 180));
        if (F.theta >= d.on_deg) F.made = true; else if (F.theta <= d.off_deg) F.made = false;     // makes at its ON angle, breaks at its OFF angle, holds in between
        ropeStep(S, F); }
      S.theta = S.floats.length ? S.floats[S.floats.length > 1 ? 1 : 0].theta : 0;
      if (!cfg.pump) continue;
      if (cfg.duplex) { duplexStep(S, cfg, dt); continue; }     // round 78: two pumps, lead and lag, alternating
      // the control: one wide angle float is the switch; with off / on / alarm floats the pump starts when ON makes and runs until OFF breaks
      const one = S.floats.find(F => F.d.role === 'onoff'), fOff = S.floats.find(F => F.d.role === 'off'), fOn = S.floats.find(F => F.d.role === 'on'), fAl = S.floats.find(F => F.d.role === 'alarm');
      const st = A.state[cfg.run_clip], manual = !cfg.run_state_only && st && st.open && !S.pumpOn, pw = powered(S.inst);
      const callOn = one ? (one.made || lifted) : (fOn && fOn.made), callOff = one ? (!one.made && !lifted) : (fOff && !fOff.made);
      let want = S.pumpOn; if (callOn || manual) want = true; if (callOff && !manual) want = false; if (S.hand) want = S.level > cfg.floor_z + 0.12; if (!pw || S.out) want = false;
      if (manual && !want) { st.open = false; if (clip) A.mixer.clipAction(clip).stop(); refreshStreams(S.inst); }     // Run pressed with the switch open: nothing runs
      if (want !== S.pumpOn) { S.pumpOn = want; if (want) S.pumpOnAt = performance.now();
        if (cfg.run_state_only) { (A.state[cfg.run_clip] || (A.state[cfg.run_clip] = { open: false })).open = want; }
        else if (want) { if (!(st && st.open)) playNamed(S.inst, cfg.run_clip, true); }
        else { const s2 = A.state[cfg.run_clip]; if (s2) s2.open = false; if (clip) { const act = A.mixer.clipAction(clip); act.time = Math.max(act.time, 72 / 24); } refreshStreams(S.inst); }
        if (cfg.contactor_clip && !S.hand) { const cc = A.clips.find(x => x.name === cfg.contactor_clip); if (cc) { const act = A.mixer.clipAction(cc); act.loop = T.LoopOnce; act.clampWhenFinished = true; act.enabled = true; act.paused = false; if (want) { act.reset(); act.timeScale = 1; act.play(); } else { act.timeScale = -1; act.time = cc.duration; act.play(); } } }
        // the pump screen rides the pump it is on: it runs when that pump runs
        equip.children.forEach(u => { if (/spray_pump_filter/.test(u.userData.model || '') && u.userData.anim && u.userData.anim.clips.some(c => c.name === 'pump_run')) playNamed(u, 'pump_run', want); });
      }
      if (S.pumpOn && clip && !cfg.run_state_only) { const act = A.mixer.clipAction(clip); if (act.time > 70 / 24) act.time = 20 / 24; }     // the heads stay up and keep turning for as long as the pump runs
      if (fAl && fAl.made !== S.alarm) { S.alarm = fAl.made; if (cfg.alarm_part) { const o = S.inst.getObjectByName(cfg.alarm_part); if (o) o.traverse(x => { x.visible = S.alarm; }); } }
    }
    for (let i = waters.length - 1; i >= 0; i--) { const x = waters[i]; if (x.kill && !x.active) { if (x.mesh.parent) x.mesh.parent.remove(x.mesh); x.mesh.geometry.dispose(); waters.splice(i, 1); } }
  }
  function toggleFlow(key) {
    const set = FLOW_SETS[key]; if (!set) return null;
    if (FIX_KEYS.has(key)) {     // a fixture: its clips decide, this only says what is happening
      syncFixtureFlows();
      const open = equip.children.some(inst => FIXTURES.some(f => f.key === key && inst.userData.pl && f.socket === inst.userData.pl.socket && fixtureOpen(inst, f, true)));
      return open ? (set.say || set.label) : (set.off || set.label + ' off');
    }
    if (running.has(key)) running.delete(key); else running.add(key);
    showFlows();
    return running.has(key) ? (set.say || set.label) : (set.off || set.label + ' off');
  }
  // ---------------------------------------------------------------- round 61: water that MOVES
  // Jake 2026-09-20: "no water actually goes through the pipe. I don't mean little brown ball droplets going through the pipe, I
  // need to see actual water animation." The two balls per run are gone for water and waste (the ducts keep theirs for air). A
  // run's water is now a body drawn here along the run's own published centreline: it lies on the pipe's invert where the pipe
  // runs flat and fills out where it falls, its surface streams downstream (a streaked texture sliding along the run), it ARRIVES
  // (a front that leaves the fixture and works its way down the drain, run after run, entering each run where the last one
  // joins it) and it DRAINS AWAY from the top when the fixture shuts off. Waste is the same body, murky, with the ground food in
  // it. A model can carry its own centreline (the sink: drain chamber, discharge, waste arm, tee, trap, trap arm) as a flow_path
  // extra, so the water is seen under the sink too, through any pipe you have cut open.
  const WATER_V = 1.5, WATER_SCROLL = 0.85, WATER_TILE = 0.30, WATER_K = 10;
  const waterTex = {}, waterMats = {}, waters = [];
  function waterTexture(kind) {
    if (waterTex[kind]) return waterTex[kind];
    const W = 256, H = 128, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
    let seed = kind === 'waste' ? 77 : 31; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    g.fillStyle = kind === 'waste' ? 'rgba(104,98,66,0.90)' : 'rgba(64,148,218,0.66)'; g.fillRect(0, 0, W, H);
    const wrap = fn => { for (const dx of [-W, 0, W]) for (const dy of [-H, 0, H]) { g.save(); g.translate(dx, dy); fn(); g.restore(); } };
    for (let i = 0; i < 150; i++) {
      const x = rnd() * W, y = rnd() * H, len = 24 + rnd() * 90, th = 1 + rnd() * 3.5, light = rnd() < 0.62, al = 0.18 + rnd() * 0.55;
      const col = kind === 'waste' ? (light ? 'rgba(170,166,134,' + al * 0.6 + ')' : 'rgba(52,46,26,' + al * 0.8 + ')') : (light ? 'rgba(236,249,255,' + al + ')' : 'rgba(18,74,140,' + al * 0.7 + ')');
      wrap(() => { g.strokeStyle = col; g.lineWidth = th; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + len * 0.3, y + (rnd() - 0.5) * 6, x + len * 0.7, y + (rnd() - 0.5) * 6, x + len, y + (rnd() - 0.5) * 4); g.stroke(); });
    }
    if (kind === 'waste') for (let i = 0; i < 90; i++) {     // what the ring left of the carrot, the lettuce and the shell
      const x = rnd() * W, y = rnd() * H, r = 1.2 + rnd() * 2.6, c = ['rgba(222,118,30,0.95)', 'rgba(88,150,52,0.95)', 'rgba(240,234,214,0.95)', 'rgba(232,206,70,0.9)'][Math.floor(rnd() * 4)];
      wrap(() => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, r * 1.6, r, rnd() * 3, 0, 6.3); g.fill(); });
    }
    const t = new T.CanvasTexture(cv); t.wrapS = t.wrapT = T.RepeatWrapping; if (T.SRGBColorSpace !== undefined) t.colorSpace = T.SRGBColorSpace; else if (T.sRGBEncoding !== undefined) t.encoding = T.sRGBEncoding;
    return (waterTex[kind] = t);
  }
  function waterMaterial(kind) {
    if (waterMats[kind]) return waterMats[kind];
    const t = waterTexture(kind);
    return (waterMats[kind] = new T.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: new T.Color(kind === 'waste' ? 0x24221a : 0x3d6f96), color: 0xffffff, roughness: kind === 'waste' ? 0.45 : 0.12, metalness: 0, transparent: true, depthWrite: false, side: T.DoubleSide }));
  }
  // the body of water along a centreline (points in the frame of whatever it will hang on, y up). R is the bore. full: a pipe under
  // pressure, round and centred; otherwise a drain, part full: low and wide on the flat, round where it falls.
  function waterGeometry(path, R, full, A, free) {
    // round 64: a long straight leg is cut into 15 cm pieces, or the water's front (which shows whole pieces) jumps the length of the leg at once
    const P = [path[0].clone()]; for (let i = 1; i < path.length; i++) { const a0 = P[P.length - 1], d = path[i].distanceTo(a0); if (d <= 0.004) continue; const n = Math.ceil(d / 0.15); for (let k = 1; k <= n; k++) P.push(a0.clone().lerp(path[i], k / n)); }
    if (P.length < 2) return null;
    const n = P.length, K = WATER_K, posA = [], uvA = [], idx = [], cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + P[i].distanceTo(P[i - 1]));
    const t = new T.Vector3(), up = new T.Vector3(), side = new T.Vector3(1, 0, 0), c = new T.Vector3(), v = new T.Vector3(), DOWN = new T.Vector3(0, -1, 0);
    for (let i = 0; i < n; i++) {
      t.copy(P[Math.min(n - 1, i + 1)]).sub(P[Math.max(0, i - 1)]).normalize();
      const h = Math.sqrt(Math.max(0, 1 - t.y * t.y));     // 1 on the flat, 0 in a drop
      if (h > 0.15) { up.copy(DOWN).addScaledVector(t, -DOWN.dot(t)).normalize().negate(); side.crossVectors(t, up).normalize(); }
      else { side.addScaledVector(t, -side.dot(t)); if (side.lengthSq() < 1e-6) side.set(1, 0, 0).addScaledVector(t, -t.x); side.normalize(); up.crossVectors(side, t).normalize(); }
      // round 66: sized by the flow (A, m2). Flat: a ribbon 2.2 times as wide as it is deep, on the invert. Falling: a rope of the same
      // area. free: a stream in the air (the pour into a tank), round, thinning as it speeds up, not pressed to any invert.
      let ax, ay;
      if (full) { ax = ay = R * 0.93; }
      else {
        const a_ = A || areaOf(2), rope = Math.min(R * 0.80, Math.max(0.0045, Math.sqrt(a_ / Math.PI)));
        const dep = Math.min(R * 0.62, Math.max(0.0035, Math.sqrt(a_ / (2.2 * Math.PI)))), wid = Math.min(R * 0.93, dep * 2.2);
        if (free) { const k = 1 - 0.40 * (cum[i] / Math.max(1e-6, cum[n - 1])); ax = ay = rope * k; }
        else { ax = rope + (wid - rope) * h; ay = rope + (dep - rope) * h; }
      }
      c.copy(P[i]); if (!full && !free) c.addScaledVector(up, -(R - ay * 0.98) * h);
      for (let k = 0; k <= K; k++) { const a = 2 * Math.PI * k / K; v.copy(c).addScaledVector(side, Math.cos(a) * ax).addScaledVector(up, Math.sin(a) * ay); posA.push(v.x, v.y, v.z); uvA.push(cum[i] / WATER_TILE, k / K); }
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < K; k++) { const a0 = i * (K + 1) + k, b0 = a0 + K + 1; idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1); }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(posA, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uvA, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    return { geo, cum, P };
  }
  function makeWater(parent, path, R, kind, full, name, A, free) {
    const G = waterGeometry(path, R, full, A, free); if (!G) return null;
    const mesh = new T.Mesh(G.geo, waterMaterial(kind)); mesh.name = 'flow_live_' + name; mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 2;
    mesh.raycast = () => { };     // contents are not controls: a click goes through the water to the pipe
    mesh.userData.isStream = true; mesh.userData.liveWater = true; mesh.userData.label = mesh.name; parent.add(mesh);
    const w = { mesh, cum: G.cum, L: G.cum[G.cum.length - 1], P: G.P, kind, full, on: false, active: false, t: 0, tOff: Infinity, s0: 0, delay: 0, front: 0, tail: 0, path0: path, R, A: A || areaOf(2), free: !!free }; waters.push(w); return w;
  }
  // the same body at another flow: a faucet's ribbon becomes a flush's surge when the flush joins it, and goes back
  function resizeWater(w, A) {
    if (w.full || Math.abs(A - w.A) / w.A < 0.12) return;
    const G = waterGeometry(w.path0, w.R, false, A, w.free); if (!G) return;
    w.mesh.geometry.dispose(); w.mesh.geometry = G.geo; w.A = A;
  }
  function segAt(w, d) { let i = 0; const c = w.cum; while (i < c.length - 1 && c[i + 1] <= d + 1e-6) i++; return i; }
  function stepWater(dt) {
    for (const k in waterTex) waterTex[k].offset.x = (waterTex[k].offset.x - dt * WATER_SCROLL / WATER_TILE) % 1;
    for (const w of waters) {
      if (w.active) {
        w.t += dt; const run = Math.max(0, w.t - w.delay) * WATER_V, gone = Math.max(0, w.t - w.tOff - w.delay) * WATER_V;
        w.front = w.full ? w.L : Math.min(w.L, w.s0 + run);
        w.tail = w.full ? (w.tOff < Infinity ? w.L : w.s0) : Math.min(w.L, w.s0 + gone);
        if (w.tOff < Infinity && w.tail >= Math.min(w.front, w.L) - 1e-6 && w.t - w.tOff > w.delay) w.active = false;
      }
      const a = segAt(w, w.tail), b = segAt(w, w.front), show = w.active && b > a && (!w.inst || w.inst.parent);
      w.mesh.visible = !!show; if (show) w.mesh.geometry.setDrawRange(a * 6 * WATER_K, (b - a) * 6 * WATER_K);
    }
  }
  // on: the water sets off from s0 after delay. off: the supply stops, and what is already in the pipe runs on and out (the tail follows
  // the front at the same speed), so a flush is a slug of water that travels the whole way to the tank or the street.
  function setWater(w, on, delay, s0) {
    if (on) { if (!w.on || (s0 || 0) < w.s0 - 0.01) { w.t = 0; w.delay = delay || 0; w.s0 = s0 || 0; w.front = w.tail = w.s0; w.active = true; } w.tOff = Infinity; }
    else if (w.on && w.active && w.tOff === Infinity) w.tOff = w.t;
    w.on = on;
  }
  // a house run's bore, read off the column Blender drew in it (the column is never shown any more: it stood still)
  function boreOf(f) {
    if (f.bore) return f.bore;
    const ob = new T.Box3().setFromObject(f.obj), pb = new T.Box3().setFromPoints(f.path), so = ob.getSize(new T.Vector3()), sp = pb.getSize(new T.Vector3());
    let r = Math.min((so.x - sp.x) / 2, (so.y - sp.y) / 2, (so.z - sp.z) / 2); if (!(r > 0.0015)) r = 0.004;
    return (f.bore = Math.min(0.08, r / 0.60 * 0.86));     // build_pipes draws the column at 0.60 of the pipe's outside radius; the bore is about 0.86 of it
  }
  // how far along w the point pt joins it: measured on the SEGMENTS (round 64: it read the corners only, and a straight building drain has two,
  // so a bath branch half way down it started its water at the top)
  function nearestS(w, pt) { let best = 0, bd = 1e9; for (let i = 1; i < w.P.length; i++) { const a = w.P[i - 1], ab = w.P[i].clone().sub(a), L2 = ab.lengthSq(); const t = L2 < 1e-12 ? 0 : Math.max(0, Math.min(1, pt.clone().sub(a).dot(ab) / L2)); const d = a.clone().addScaledVector(ab, t).distanceToSquared(pt); if (d < bd) { bd = d; best = w.cum[i - 1] + t * Math.sqrt(L2); } } return best; }
  function showFlows() {
    const live = [...running];
    // air keeps its column and its two slugs; water and waste are bodies that move (above)
    for (const sl of slugs) sl.visible = false;
    let i = 0;
    for (const f of flows) {
      if (f.kind !== 'air') { f.obj.visible = false; continue; }
      f.obj.visible = inConfig(f.obj.userData.config) && live.some(k => FLOW_SETS[k].kind === 'air' && inSet(FLOW_SETS[k], f.run));
      if (!f.obj.visible || !f.path.length) continue;
      for (let k = 0; k < 2; k++, i++) {
        if (!slugs[i]) { const m = new T.Mesh(new T.SphereGeometry(0.022, 10, 8), SLUG_MAT.air); scene.add(m); slugs.push(m); }
        const sl = slugs[i]; sl.material = SLUG_MAT.air; sl.visible = true; sl.userData.path = f.path; sl.userData.t = k * 0.5; sl.scale.setScalar(2.2);
      }
    }
    // Round 66: every SOURCE has its own body of water in each run it passes through, with its own start, its own timing and its own
    // size. It used to be one body per run, sized by whatever was live, so a flush made the faucet's ribbon swell the whole way to
    // the tank the moment the lever went down. Now the faucet's ribbon runs on and the flush comes down the pipe as a surge over it,
    // arriving when it arrives. The disposal's waste stands in for the faucet's clear water in the drains they share.
    const wantOn = new Set();
    for (const k of live) { const set = FLOW_SETS[k]; if (set.kind === 'air') continue;
      let dist = 0, endPt = null; const lead = set.runs ? (k === 'faucet' || k === 'disposal' ? 1.9 : (FIX_KEYS.has(k) ? 1.4 : 0.4)) : 0;
      const list = flows.filter(f => f.kind === set.kind && inSet(set, f.run) && inConfig(f.obj.userData.config) && f.path.length > 1 && !(k !== 'lift_pump' && k !== 'sewer' && CONFIG.sewer.startsWith('city_lift') && f.run === 'pipe_dwv_city_main'));
      if (set.runs) list.sort((p, q) => set.runs.indexOf(runBase(p.run)) - set.runs.indexOf(runBase(q.run)));
      for (const f of list) {
        const supply = /^pipe_supply/.test(f.run); if (supply && !waterOn) continue;
        if (k === 'faucet' && !supply && running.has('disposal')) continue;
        if (!f.water) { const pth = f.path.slice(); if (!supply && pth[pth.length - 1].y > pth[0].y + 0.02) pth.reverse(); f.water = {}; f.pathDown = pth; }
        const pressure = supply || /^(pipe_septic_spray_line|pipe_dwv_force_main)/.test(f.run);     // round 65: a line under pressure runs full, end to end at once
        if (!f.water[k]) f.water[k] = makeWater(pipes, f.pathDown, boreOf(f), set.kind, pressure, k + '_' + f.run, areaOf(GPM[k] || 2));
        const w = f.water[k]; if (!w) continue;
        let s0 = 0, delay = 0;
        if (!supply && set.runs) { if (endPt) { s0 = nearestS(w, endPt); } delay = lead + dist / WATER_V; dist += w.L - s0; endPt = w.P[w.P.length - 1]; }
        wantOn.add(w); setWater(w, true, delay, s0);
      }
    }
    for (const f of flows) { if (!f.water) continue; for (const key in f.water) { const w = f.water[key]; if (w && !wantOn.has(w)) setWater(w, false); } }
  }
  // a model's own water: any node carrying a flow_path extra (model frame, Blender axes). flow_clips turn it on as water,
  // waste_clips as waste; flow_lead is how long the water takes to reach the start of the path (down the stream and the throat).
  function modelWater(inst) {
    const found = []; inst.traverse(o => { if (o.userData && o.userData.flow_path && (o.userData.flow_clips || o.userData.waste_clips)) found.push(o); });
    for (const o of found) {
      let path = []; try { path = JSON.parse(o.userData.flow_path).map(q => new T.Vector3(q[0], q[2], -q[1])); } catch (e) { }
      if (path.length < 2) continue;
      const R = +o.userData.flow_r || 0.016, lead = +o.userData.flow_lead || 0, nm = nodeName(o);
      const mk = (kind, clips) => { if (!clips) return; const w = makeWater(inst, path, R, kind, false, kind + '_' + nm); if (w) { w.inst = inst; w.clips = String(clips).split(','); w.lead = lead; } };
      mk('water', o.userData.flow_clips); mk('waste', o.userData.waste_clips);
    }
  }
  function stepModelWater() {
    for (let i = waters.length - 1; i >= 0; i--) { const w = waters[i]; if (w.inst && !w.inst.parent) { w.mesh.geometry.dispose(); waters.splice(i, 1); } }     // the yard was changed: its models went
    const byInst = new Map();
    for (const w of waters) { if (!w.inst) continue; const A = w.inst.userData.anim; const on = !!A && wetOn(w.inst) && w.clips.some(c => A.state[c] && A.state[c].open); w.wantOn = on; if (on && w.kind === 'waste') byInst.set(w.inst, true); }
    for (const w of waters) { if (!w.inst) continue; const on = w.wantOn && !(w.kind === 'water' && byInst.get(w.inst));
      if (on && !w.on) { const pl = w.inst.userData.pl, fx = pl && FIXTURES.filter(x => x.socket === pl.socket && (w.kind === 'waste') === (x.key === 'disposal')); if (fx && fx.length) resizeWater(w, areaOf(GPM[fx[0].key] || 2)); }
      setWater(w, on, w.lead, 0); }
  }
  function stepFlow(dt) {
    for (const sl of slugs) {
      if (!sl.visible || !sl.userData.path) continue;
      sl.userData.t = (sl.userData.t + dt * 0.32) % 1;
      sl.position.copy(pointAt(sl.userData.path, sl.userData.t));
    }
    syncFixtureFlows(); stepModelWater(); stepWater(dt); syncPlant(); stepPlantSims(dt);
  }
  // Round 61: a clip that tells a story once (the food going down) is not played backwards to switch it off: the scraps would come
  // back up out of the ring. It stops, and the model is at rest. And the disposal is run with the water on: if the faucet is off
  // when the disposal starts, the page opens it, and shuts it again when the disposal stops (not if you had opened it yourself).
  const ONE_WAY = /^disposal_run$/;
  // round 106 (Jake 2026-11-01, recirculation): the loop runs through two models, the mixing valve's at the heater and recirc_loop's at the far
  // sink, so these clips play on every placed model that has them, together (aquastat_off ends with off: CLIP_REMOVE passes it by)
  const SYNC_CLIPS = /^(recirc_flow|return_flow|aquastat_off|xover_close)$/; let syncing = false;
  function afterClip(inst, name, on) {
    if (SYNC_CLIPS.test(name) && !syncing) {
      syncing = true;
      try { equip.children.forEach(u => { if (u === inst || !u.userData.anim || !u.userData.anim.clips.some(c => c.name === name)) return;
        const st = u.userData.anim.state[name]; if (!!(st && st.open) !== !!on) playNamed(u, name, on); }); } finally { syncing = false; }
    }
    if (name !== 'disposal_run' || !inst.userData.anim) return;
    const A = inst.userData.anim, fa = A.state.faucet_run && A.state.faucet_run.open;
    if (on && !fa && waterOn && A.clips.some(c => c.name === 'faucet_run')) { inst.userData.autoFaucet = true; playNamed(inst, 'faucet_run', true); running.add('faucet'); showFlows(); }
    else if (!on && inst.userData.autoFaucet) { inst.userData.autoFaucet = false; if (fa) { playNamed(inst, 'faucet_run', false); running.delete('faucet'); showFlows(); } }
  }
  function flowKeyFor(o) { if (o && o.userData.inst && o.userData.inst.userData.st) return null;
    const n = nodeName(o), inst = o.userData.inst, sock = inst && inst.userData.pl && inst.userData.pl.socket;
    if (sock === 'sock_kitchen_sink_kitchen' || !sock) {
      if (/^(faucet|sprayer|pulldown|aerator|diverter)/.test(n)) return 'faucet';
      if (/^disposal/.test(n) || n === 'grind_chamber' || n === 'turntable') return 'disposal';
    }
    if (/^washer/.test(n)) return 'laundry';
    // round 64: the fixture this part belongs to, by where it stands (two vanities, two toilets and two tubs share their models)
    const f = sock && FIXTURES.find(x => x.socket === sock && x.key !== 'faucet' && x.key !== 'disposal');
    if (f && /^(handle|trip_lever|tub|spout|shower|faucet|cartridge|stem|diverter|tank|bowl|flapper|chain)/.test(n)) return f.key;
    return null;
  }
  // ---------------------------------------------------------------- a cover you can take off
  // The septic lids and the filter box lid have clips in their own models. The meter box lid is drawn by
  // build_pipes.py along with the service, so it has no clip and no way to come off (Jake: "the meter cover doesn't
  // come off"). Same gesture, done here: lift it and set it beside the box, click again to put it back.
  function lidOff(o) {
    if (o.userData.inst) return null;                    // a model's own lid has a clip; leave it to the clip
    while (o.isMesh && o.parent && /^lid_/.test(nodeName(o.parent))) o = o.parent;   // a lid made of several materials comes off in one piece
    const nm = nodeName(o); if (!/_lid$|^lid_/.test(nm)) return null;
    const home = plugs.get(o);
    if (home) { o.position.copy(home); plugs.delete(o); return (/^lid_sm_/.test(nm) ? plainId(nm) : nm) + ' (back on)'; }
    plugs.set(o, o.position.clone());
    const w = new T.Box3().setFromObject(o).getSize(new T.Vector3());
    if (/grease/.test(nm)) o.position.add(new T.Vector3(0, 0.02, w.z * 1.1));     // the trap's lids stand in a row: one laid beside the next would cover its hole
    else {
      // beside its own hole, and never on top of the next one: a tank's risers can stand a foot and a half apart
      const d = Math.max(0.35, w.x * 1.1), c = new T.Box3().setFromObject(o).getCenter(new T.Vector3()), full = [], q = new T.Box3(), r = Math.max(w.x, w.z) / 2;
      let u = o; while (u.parent && u.parent !== equip) u = u.parent;
      if (u.parent === equip) for (const v of equip.children) if (v.visible && /septic|pump_tank|lift_station/.test(v.userData.model || '')) v.traverse(x => { if (x !== o && /^(riser|lid)(_|$)/.test(x.name) && !/bolt|gasket|crack|buried/.test(x.name) && x.visible && !(x.parent && x.parent === o)) { q.setFromObject(x); if (!q.isEmpty() && q.max.y > c.y - 0.6) { const e = q.getCenter(new T.Vector3()); if (e.distanceTo(c) > r) full.push([e.x, e.z, Math.max(q.max.x - q.min.x, q.max.z - q.min.z) / 2]); } } });
      let way = [1, 0], best = 1e9;
      if (full.length) for (const k of [1, 1.35, 1.8]) for (let a = 0; a < 12; a++) { const x = Math.cos(a * Math.PI / 6) * k, z = Math.sin(a * Math.PI / 6) * k; let over = 0; for (const [ex, ez, er] of full) over += Math.max(0, er + r + 0.03 - Math.hypot(c.x + x * d - ex, c.z + z * d - ez)); const s = over * 10 + (k - 1) + a * 0.004; if (s < best) { best = s; way = [x, z]; } }
      const go = new T.Vector3(way[0] * d, 0.02, way[1] * d); if (full.length && o.parent) go.applyQuaternion(o.parent.getWorldQuaternion(new T.Quaternion()).invert());     // the tank can be turned in the yard
      o.position.add(go);
    }
    return (/^lid_sm_/.test(nm) ? plainId(nm) : nm) + ' (cover off)';
  }
  // ---------------------------------------------------------------- the house shutoff and the meter cover (Jake 2026-09-13)
  // "the valve needs to be in the default on position, and it can be turned off: water off to the house." The ball valve
  // in the box by the house has its lever as its own node, pivoting on the stem: along the pipe is ON, a quarter turn
  // across is OFF. OFF takes the water out of every house supply run, the hose bibs and the fixtures' streams. The
  // meter's register cover is its own node on its hinge and flips open to read the dial.
  function pipeNode(name) { let n = null; pipes.traverse(x => { if (!n && nodeName(x) === name && !(x.parent && nodeName(x.parent) === name)) n = x; }); return n; }
  function turnNode(node, worldAxis, ang) {
    if (!node.userData.q0) node.userData.q0 = node.quaternion.clone();
    const ax = worldAxis.clone(); if (node.parent) { node.parent.updateMatrixWorld(true); ax.transformDirection(node.parent.matrixWorld.clone().invert()); }
    node.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(ax.normalize(), ang)); node.updateMatrixWorld(true);
  }
  function shutoffValve(o) {
    if (!/^house_shutoff_valve/.test(nodeName(o))) return null;
    const lever = pipeNode('house_shutoff_valve_lever'); if (!lever) return null;
    waterOn = !waterOn;
    if (waterOn) { lever.quaternion.copy(lever.userData.q0); lever.updateMatrixWorld(true); }
    else turnNode(lever, new T.Vector3(0, 1, 0), Math.PI / 2);
    if (!waterOn) {
      for (const [nm, on] of bibsOn) if (on) { bibsOn.set(nm, false); pipes.traverse(x => { if (x.isMesh && nodeName(x) === nm + '_stream') x.visible = false; }); }
      equip.children.forEach(u => { let pk = ''; u.traverse(x => { if (!pk && x.userData.pack) pk = x.userData.pack; }); if (pk === 'water_filter') return; u.traverse(x => { if (x.userData.isStream) x.visible = false; }); });
    }
    showFlows();
    return waterOn ? 'House shutoff ON: lever along the pipe, water to the house' : 'House shutoff OFF: lever across the pipe, no water to the house';
  }
  function meterCover(o) {
    if (nodeName(o) !== 'meter_register_cover') return null;
    const c = pipeNode('meter_register_cover'); if (!c) return null;
    c.userData.open = !c.userData.open;
    if (c.userData.open) turnNode(c, new T.Vector3(0, 0, 1), -Math.PI * 100 / 180); else { c.quaternion.copy(c.userData.q0); c.updateMatrixWorld(true); }
    return 'Meter register cover ' + (c.userData.open ? 'open: read the dial' : 'closed');
  }
  // ---------------------------------------------------------------- tools (round 20)
  // Jake 2026-09-14: "I think it really needs to be, like, tools. So I click elevation, then I click what I wanna see the elevation
  // of ... if I click something and wanna remove the cover, I should be able to click remove ... a riser lid needs to be completely
  // removed, but over to the side. A toilet doesn't need to disappear when you click on it, it needs to have a cutaway ... if you're
  // clicking the garbage disposal to see a cutaway, then you wanna click on it to watch it work ... the same platform across the app."
  // Look names a part and works the obvious controls (handles, switches, dials, doors, the shower wall). Elevation pulls the unit
  // you click up square on. Cutaway cuts the part you click (a section where the model ships one, the lengthwise cut otherwise)
  // and never makes anything vanish. Remove takes a cover, door, lid, panel or plug off and sets it aside. Work runs the machine
  // or fixture you click, with its water or air.
  // ---------------------------------------------------------------- the meters (round 47)
  // Jake: "we need to start building some tools. A multimeter, that way it shows leads in the hands and they click the left hand or the
  // right hand and click where they should measure, and the meter shows them the voltage. Same with a clamp: they click the wire, it
  // clamps on, it tells them amperage."
  //
  // Every test point in the house is a name and what is actually on it. A reading comes from the two points the probes are on: two
  // different legs of the 240 give 240, a leg and a neutral or a ground give 120, the same leg twice gives 0, and a probe on something
  // that is not a conductor reads OL, which is what a real meter shows. A breaker that is off kills everything downstream of it, which is
  // most of what the tool is for.
  const HOT_A = { v: 120, node: 'A' }, HOT_B = { v: 120, node: 'B' };
  // Round 48: the panel's own circuit table, the same one the builder lays out. Space order sets which leg a breaker's stab lands on, so a
  // probe on a lug screw reads the leg that space really is.
  const CIRCUITS_BY_SLUG = {
    hvac: { legs: ['A', 'B'], amps: 14.2, label: 'the outdoor unit (the air conditioner or heat pump), 40 A two pole' },
    ahu: { legs: ['A', 'B'], amps: 2.4, label: 'the attic air handler, 60 A two pole: its blower, and the 10 kW heat kit (40 A at 240 V) when the heat is on' },     // round 95
    wh: { legs: ['A', 'B'], amps: 18.8, label: 'the water heater, 30 A two pole' },
    kitchen_a: { legs: ['A'], amps: 9.4, label: 'kitchen small appliance' },
    laundry: { legs: ['A'], amps: 7.8, label: 'the laundry' },
    kitchen_b: { legs: ['B'], amps: 8.2, label: 'kitchen small appliance, GFCI' },
    garage: { legs: ['B'], amps: 3.1, label: 'the garage, GFCI' },
    dishwasher: { legs: ['A'], amps: 6.4, label: 'the dishwasher' },
    exterior: { legs: ['A'], amps: 1.2, label: 'the outside receptacles, GFCI' },
    disposal: { legs: ['B'], amps: 5.8, label: 'the disposal' },
    living: { legs: ['B'], amps: 2.4, label: 'the living room, AFCI' },
    fridge: { legs: ['A'], amps: 4.6, label: 'the refrigerator' },
    dining: { legs: ['A'], amps: 1.8, label: 'the dining area, AFCI' },
    bed2: { legs: ['B'], amps: 1.6, label: 'bedroom 2, AFCI' },
    lights_2: { legs: ['B'], amps: 2.2, label: 'lighting' },
    bed3: { legs: ['A'], amps: 1.5, label: 'bedroom 3, AFCI' },
    washer: { legs: ['A'], amps: 6.1, label: 'the washer' },
    master: { legs: ['B'], amps: 2.0, label: 'the master bedroom, AFCI' },
    smoke: { legs: ['B'], amps: 0.3, label: 'the smoke and CO alarms' },
    bath: { legs: ['A'], amps: 3.4, label: 'the bathrooms, GFCI' },
    gdo: { legs: ['A'], amps: 4.2, label: 'the garage door opener' },
    lights_1: { legs: ['B'], amps: 2.6, label: 'lighting' },
    softener: { legs: ['B'], amps: 1.1, label: 'the water softener' },
    septic: { legs: ['A'], amps: 7.4, label: 'the septic plant' },
    spd: { legs: ['A', 'B'], amps: 0.1, label: 'the whole house surge protector' },
  };
  function slugOf(nm) {
    const m = /^(?:breaker|romex)_([a-z0-9_]+?)_(?:lug|conductor|handle|jacket|black|red|white|ground|connector|pigtail|neutral|test)/.exec(nm)
      || /^breaker_([a-z0-9_]+)$/.exec(nm);
    if (!m) return null;
    let sl = m[1];
    if (CIRCUITS_BY_SLUG[sl]) return sl;
    sl = sl.replace(/_(a|b)$/, '');
    return CIRCUITS_BY_SLUG[sl] ? sl : null;
  }

  const POINTS = [
    [/^bus_a$|^lug_l1$|^main_lug_a$|hot_bus_bars|^main_breaker$|service_entrance_cable/, HOT_A, 'the hot bus, both legs of the 240 coming in'],
    [/^breaker_(wh|hvac|septic|ahu|cond)(_handle)?$/, HOT_A, 'the load side of that breaker'],
    [/^bus_b$|^lug_l2$|^main_lug_b$/, HOT_B, 'L2, the other leg'],
    [/neutral_bar|bus_neutral|^neutral$/, { v: 0, node: 'N' }, 'the neutral bar, bonded to ground at the main'],
    [/ground_bar|^ground$|ground_lug|_pg$|term_ground/, { v: 0, node: 'G' }, 'the ground bar'],
    [/^term_l1$|^wh_l1$|^t1$/, HOT_A, 'L1 at the unit'],
    [/^term_l2$|^wh_l2$|^t2$/, HOT_B, 'L2 at the unit'],
    [/^term_rc$|^term_rh$|^term_r$|(?:sub_term_|sub_boss_)rc|(?:sub_term_|sub_boss_)rh|(?:sub_term_|sub_boss_)r$/, { v: 24, node: 'R' }, 'R, the 24 V hot off the control transformer'],
    [/^term_c$|(?:sub_term_|sub_boss_)c$/, { v: 0, node: 'C' }, 'C, the 24 V common'],
    [/^term_(w1|w2|y1|y2|g|o|e)$|(?:sub_term_|sub_boss_)(w1|w2|y1|y2|g|ob|aux|w|y|e)/, { v: 0, node: 'SIG' }, 'a call wire: 24 V to C only while that call is on'],
    [/^term_1$/, HOT_A, 'terminal 1 on the mini split, one leg of the line'],
    [/^term_2$/, HOT_B, 'terminal 2 on the mini split, the other leg'],
    [/^term_3$/, { v: 0, node: 'SIG' }, 'terminal 3, the signal between the head and the outdoor unit'],
  ];
  // what a circuit carries with its load running, and the breaker that feeds it
  const CIRCUITS = [
    [/cable_wh_branch_romex|whip_wh_flex|box_wh_junction|breaker_wh/, { amps: 18.8, breaker: 'wh', label: 'the water heater, 30 A two pole' }],
    // round 83: the condenser's own capacitor leads. Rheem prints the compressor's 14.1 and the fan's 0.8; what flows through a run
    // capacitor they do not print, so these are WORKED (I = 2 pi f C V, with the 330 volts or so that stands across a run capacitor) and say so
    [/^cap_lead_herm$/, { amps: 5.0, breaker: 'hvac', label: "the condenser compressor's start winding, through the 40 microfarad side of the capacitor (worked from the capacitor's size, not Rheem's figure). Near zero here with the compressor running means an open capacitor" }],
    [/^cap_lead_fan$/, { amps: 0.6, breaker: 'hvac', label: "the condenser fan's start winding, through the 5 microfarad side (worked from the capacitor's size, not Rheem's figure)" }],
    [/^cap_lead_c_line$/, { amps: 5.6, breaker: 'hvac', label: "the condenser capacitor's common: both start windings together (worked, not Rheem's figure)" }],
    [/^cap_lead_c_fan$/, { amps: 0.6, breaker: 'hvac', label: "the condenser fan's side of the capacitor common (worked, not Rheem's figure)" }],
    [/conduit_hvac_ahu|disconnect_hvac_ahu|breaker_ahu/, { amps: 2.4, breaker: 'ahu', label: 'the attic air handler (blower; the 10 kW heat kit adds 40 A at 240 V when the heat is on), 60 A two pole' }],     // round 95
    [/whip|disconnect|contactor|^t1$|^t2$|term_l1|term_l2|breaker_hvac/, { amps: 14.9, breaker: 'hvac', label: 'the condenser (compressor 14.1 rated load plus the 0.8 amp fan, Rheem RA14 030)' }],
    [/cable_hvac_ahu|air_handler/, { amps: 2.4, breaker: 'ahu', label: 'the air handler blower (the 10 kW heat kit adds 40 A at 240 V when the heat is on)' }],
    [/lv_|tstat|term_(r|c|w1|w2|y1|y2|g|o)/, { amps: 0.4, breaker: null, label: 'the 24 V control circuit' }],
    [/service_entrance_cable|se_conductor|hot_bus_bars/, { amps: 47.5, breaker: null, label: 'the service, everything the house is drawing' }],
  ];
  // what an ohmmeter reads across a motor's own terminals, in ohms
  const WINDING = {
    compressor: { ohms: 2.4, why: 'the compressor: run winding across its own terminals' },
    fan_motor: { ohms: 11.6, why: 'the condenser fan motor winding' },
    fan: { ohms: 11.6, why: 'the condenser fan motor winding' },
    blower: { ohms: 4.8, why: 'the blower motor winding' },
  };
  function pointFor(o, at) {
    const nm = partName(o) || base(o.name);
    const inst = o.userData.inst || (typeof unitOf === 'function' ? unitOf(o) : null);
    // the panel's own parts first: they carry which circuit and which leg in their names
    { const dp_ = duplexPoint(o, nm, inst); if (dp_) return dp_; }     // round 78: the 122 panel's own conductors and terminals
    const sl = slugOf(nm);
    if (sl) {
      const C = CIRCUITS_BY_SLUG[sl];
      const second = /_(b)$|_red$/.test(nm) && C.legs.length > 1;
      if (/white|neutral/.test(nm)) return { nm, p: { v: 0, node: 'N' }, why: 'the neutral of ' + C.label };
      if (/ground|pigtail/.test(nm)) return { nm, p: { v: 0, node: 'G' }, why: 'the ground of ' + C.label };
      // Round 49 (Jake: "make the whole breaker read the circuit"): the handle and the test button are moulded plastic on a real breaker, but
      // a trainee putting a probe on the breaker means the breaker, so the whole device reads its circuit. The note says where the reading
      // really comes from, which is the lug screw an inch away.
      if (/jacket$|_connector$/.test(nm)) return { nm, p: null, why: 'the cable jacket is insulation: a meter reads OL on it' };
      const leg = second ? C.legs[1] : C.legs[0];
      const onDevice = /handle$|test_button$/.test(nm);
      return { nm, p: leg === 'A' ? HOT_A : HOT_B,
               why: 'the ' + leg + ' leg feeding ' + C.label + (onDevice ? ' (on a real one you read this at the lug screw beside the handle)' : '') };
    }
    if (/^neutral_bar|^main_neutral_lug/.test(nm)) return { nm, p: { v: 0, node: 'N' }, why: 'the neutral bar, bonded to ground at the main' };
    if (/^ground_bar|^grounding_electrode/.test(nm)) return { nm, p: { v: 0, node: 'G' }, why: 'the ground bar' };
    if (/^main_lug(_screw)?_a$|^se_conductor_l1$/.test(nm)) return { nm, p: HOT_A, why: 'L1 of the service, ahead of the main' };
    if (/^main_lug(_screw)?_b$|^se_conductor_l2$/.test(nm)) return { nm, p: HOT_B, why: 'L2 of the service, ahead of the main' };
    if (/^se_conductor_neutral$/.test(nm)) return { nm, p: { v: 0, node: 'N' }, why: 'the service neutral' };
    if (/^bonding_screw$/.test(nm)) return { nm, p: { v: 0, node: 'G' }, why: 'the bonding screw: this is what ties neutral to ground' };
    // Round 56 (Jake: "I should be able to pop it over to ohms and then measure ohms against a wire"). Every named conductor on a
    // placed unit is a conductor: its own node, so the same wire end to end reads near zero and two different ones read open,
    // which is what an ohmmeter does. Without this every wire in the house was "not a conductor" and the meter just said OL.
    if (inst && /^(wire_|cap_lead_|lead_|conductor|romex_|whip_|loom_|stat_|jacket)/.test(nm) && !/jacket$/.test(nm)) {
      return { nm, p: { v: 0, node: 'w:' + (inst.userData.model || '') + ':' + nm }, why: 'a conductor in ' + pretty(inst.userData.model || 'this unit') };
    }
    // a motor and a compressor are windings, which is the thing you actually put an ohmmeter across out here
    { const bx = benchFor(o, at); if (bx) return { nm, p: { v: 0, node: 'b:' + bx.key + ':' + (bx.term || nm) }, why: (bx.term ? bx.term + ' on ' : '') + bx.B.name }; }
    if (inst && WINDING[nm]) return { nm, p: { v: 0, node: 'm:' + nm }, why: WINDING[nm].why };
    for (const [re_, p, why] of POINTS) if (re_.test(nm)) return { nm, p, why };
    const m = /^(lead|wire|conductor)s?_(red|black|white|blue|green|yellow|brown|orange)/.exec(nm);
    if (m) {
      const col = m[2];
      if (col === 'green') return { nm, p: { v: 0, node: 'G' }, why: 'the equipment ground' };
      if (col === 'white') return { nm, p: { v: 0, node: 'N' }, why: 'the neutral' };
      if (col === 'blue') return { nm, p: { v: 0, node: 'C' }, why: 'C, the 24 V common' };
      if (col === 'red') return { nm, p: HOT_B, why: 'a line conductor' };
      if (col === 'black') return { nm, p: HOT_A, why: 'a line conductor' };
      return { nm, p: { v: 0, node: 'SIG' }, why: 'a control conductor' };
    }
    return { nm, p: null, why: 'not a conductor: a meter reads OL on it' };
  }
  function circuitFor(o) {
    const nm = partName(o) || base(o.name);
    const sl = slugOf(nm);
    if (sl) { const C = CIRCUITS_BY_SLUG[sl]; return { amps: C.amps, breaker: sl, label: C.label }; }
    for (const [re_, c] of CIRCUITS) if (re_.test(nm)) return c;
    return null;
  }
  function statCalling() {
    for (const u of equip.children) { if (u.userData.stat) { const c = statCall(u); if (c === 'heat' || c === 'cool') return true; } }
    return false;
  }
  function liveAt(o, pt) {
    if (!pt) return null;
    const c = circuitFor(o);
    if (c && c.breaker && breakers && breakers[c.breaker] === false) return { v: 0, node: pt.node, dead: true };
    return pt;
  }
  function readVolts(a, b) {
    if (!a || !a.p || !b || !b.p) return { text: 'OL', note: 'one probe is not on a conductor' };
    const A_ = liveAt(a.o, a.p), B_ = liveAt(b.o, b.p);
    const n1 = A_.node, n2 = B_.node, dead = A_.dead || B_.dead;
    const both = (x, y) => (n1 === x && n2 === y) || (n1 === y && n2 === x);
    let v = 0, note = '';
    // both probes on the same bus bar assembly: that is a tech reading across the two legs, which is what the bars carry
    if (a.nm === b.nm && /hot_bus_bars|service_entrance_cable/.test(a.nm) && !dead) return { text: '240 V AC', v: 240, note: 'across the two legs of the bus' };
    if (dead) note = 'that circuit is switched off at the breaker';
    else if (both('A', 'B')) { v = 240; note = 'across both legs'; }
    else if ((n1 === 'A' || n1 === 'B') && (n2 === 'N' || n2 === 'G')) { v = 120; note = 'one leg to ' + (n2 === 'N' ? 'neutral' : 'ground'); }
    else if ((n2 === 'A' || n2 === 'B') && (n1 === 'N' || n1 === 'G')) { v = 120; note = 'one leg to ' + (n1 === 'N' ? 'neutral' : 'ground'); }
    else if (n1 === n2 && (n1 === 'A' || n1 === 'B')) { v = 0; note = 'both probes are on the same leg'; }
    else if (both('R', 'C') || both('R', 'G') || both('R', 'N')) { v = 24; note = 'the control transformer'; }
    else if (both('SIG', 'C') || both('SIG', 'G')) { v = statCalling() ? 24 : 0; note = statCalling() ? 'that call is on' : 'no call on that wire right now'; }
    else if (both('R', 'SIG')) { v = statCalling() ? 0 : 24; note = statCalling() ? 'the call is made, so there is nothing across it' : 'open: the stat has not made that call'; }
    else note = 'nothing between those two';
    return { text: v.toFixed(v >= 100 ? 0 : 1) + ' V AC', v, note };
  }
  // Round 76 (Jake: "if I go to a lift station panel and put my amp clamp on one of the incoming power wires, or down to the pump wire, I
  // should be able to turn the pump on and see amperage"). The clamp reads the conductor it is round, and only while the pump RUNS:
  // HOA in HAND, or the ON float up. 15 A is the Champion 2 HP grinder's full load at 230 V (its manual, p.4). The split between the
  // main and the start winding is not in the book, so those two notes say they are the usual figures.
  const LIFT_AMPS = {
    wire_l1: [15.0, 'L1 coming in from the disconnect. 15 amps is the full load of the Champion 2 HP grinder at 230 volts, so this is a healthy pump working'],
    wire_l2: [15.0, 'L2, the other leg. On a 230 volt pump both legs carry the same current, so this should match L1'],
    wire_pump_w: [15.0, 'white, one of the two line leads to the motor in this panel (the contactor feeds black and white). It carries the whole load, so it matches L1 and L2'],
    wire_pump_b: [15.0, 'black, the other line lead. In this panel it also feeds both capacitors, so everything the motor draws goes through it. It should match the white'],
    wire_pump_r: [5.6, 'red, the start winding, fed from black through the 45 microfarad run capacitor while it runs. The book gives only the 15 amp total, so take this as the usual figure. Zero here with the pump running is an open run capacitor or an open start winding'],
    cap_lead_run_b: [5.6, 'the run capacitor lead: the start winding runs through this capacitor the whole time the pump is on'],
    cap_lead_run_r: [5.6, 'the run capacitor lead: the start winding runs through this capacitor the whole time the pump is on'],
    cap_lead_link: [0.0, 'the start capacitor is only in the circuit for the half second the start relay holds it in. Once the pump is up to speed this reads zero, and it should'],
    cap_lead_start: [0.0, 'the start capacitor is only in the circuit for the half second the start relay holds it in. Once the pump is up to speed this reads zero, and it should'],
  };
  function liftAmps(o, nm) {
    const inst = o.userData.inst || unitOf(o); if (!inst || !/lift_station/.test(inst.userData.model || '') || !LIFT_AMPS[nm]) return null;
    const st = GRAB_STATE.get(inst);
    if (breakers && breakers.septic === false) return { text: '0.0 A', note: 'the SEPTIC breaker in the load centre is off, so nothing in this panel is drawing' };
    if (st && st.discPulled) return { text: '0.0 A', note: 'the disconnect beside the panel is off' };
    if (st && st.off && st.off[nm]) return { text: '0.0 A', note: 'that lead is off its terminal and in your pliers' };
    const ps_ = inst.userData.plantSim, on_ = ps_ ? !!ps_.pumpOn : running.has('lift_pump');     // the basin's own sim says when the pump is on (HAND, or the ON float up)
    if (!on_) return { text: '0.0 A', note: 'the pump is not running, so there is nothing to read. Put the HOA in HAND (or run water until the ON float lifts) and clamp it again' };
    const [a, why] = LIFT_AMPS[nm];
    // the first moment after the contactor pulls in the rotor is standing still: locked rotor amps, then it falls to the running figure.
    // Champion prints no locked rotor figure for this grinder (their 2 HP sewage pump is 29 A, a different motor), so these are the usual size of it.
    const age = ps_ && ps_.pumpOnAt ? performance.now() - ps_.pumpOnAt : 1e9;
    if (age < 900) { const k_ = /^wire_pump_r$|^cap_lead_run/.test(nm) ? 9.0 : (/^cap_lead_(link|start)$/.test(nm) ? 18.0 : 52.0);
      return { text: k_.toFixed(1) + ' A', note: 'STARTING: that is the locked rotor kick, three or four times the running amps for under a second. Watch it fall' }; }
    const seen = ps_ && ps_.pumpOnAt && age < 60000 ? '. It kicked to about 52 amps for an instant as it started, which is normal' : '';
    return { text: a.toFixed(1) + ' A', note: why + (a >= 15 ? seen : '') };
  }
  function readAmps(o) {
    const nm = partName(o) || base(o.name);
    { const la = liftAmps(o, nm) || duplexAmps(o, nm); if (la) return la; }
    const c = circuitFor(o);
    if (!c) return { text: 'OL', note: 'that is not a conductor the clamp can read' };
    // round 82: romex_kitchen_a_black is ONE conductor of that cable, not the cable. It read 0.0 as "the whole cable" until now
    if (/_(ground|bare|egc)$/.test(nm)) return { text: '0.0 A', note: 'that is the equipment ground. It carries nothing unless there is a fault, and any reading here is a problem to find' };
    if (/jacket|romex|^cable_|whip$/.test(nm) && !/conductor|_(black|white|red|blue|hot|neutral)$/.test(nm)) return { text: '0.0 A', note: 'the jaw is round the whole cable, so the two conductors cancel. Clamp ONE conductor.' };
    if (c.breaker && breakers && breakers[c.breaker] === false) return { text: '0.0 A', note: c.label + ' is off at the breaker' };
    { const want = /condenser/.test(c.label) ? /hvac_condenser|hvac_minisplit/ : (/air handler/.test(c.label) ? /hvac_air_handler|hvac_furnace/ : null);     // round 77
      if (want) { const on = equip.children.some(u => u.visible && want.test(u.userData.model || '') && u.userData.anim && Object.entries(u.userData.anim.state || {}).some(([n_, s_]) => s_ && s_.open && /fan_run|fire_up|cool_run|heat_run|run$/.test(n_)));
        if (!on) return { text: '0.0 A', note: c.label.replace(/ \(.*$/, '') + ' is not running right now, so there is nothing to read. Run it (tap Run on the unit) and clamp it again' }; } }
    return { text: c.amps.toFixed(1) + ' A', note: c.label + ' with the load running' };
  }

  // ---------------------------------------------------------------- Round 52: the grab tool
  // Jake: "the ability to grab something and move it, like if the capacitor, I want to take the leads off the capacitor and put
  // them back on... and if you don't de-energize the capacitor before you start to work on it, it can give a big warning."
  //
  // What can be grabbed is the MODEL's business, not the page's: each model ships a grab block (which parts come off, the tab
  // each one belongs on, which way it pulls, and whether the thing holds a charge) and this reads it. The condenser is the first,
  // and the same contract covers a contactor's wires, a thermostat's wires or a water heater element with no new page code.
  //
  // The safety is the whole point, so it is a sequence with a consequence at every wrong step:
  //   breaker still on            the pliers will not close on it, and it tells you why
  //   breaker off, disconnect in  same, because the unit is still fed from the disconnect
  //   both dead, not discharged   it lets you, and the capacitor bites: a flash, a bang and a lesson
  //   discharged                  the lead comes off clean
  // Shorting the tabs with the pliers IS the discharge, which is what a tech does with an insulated screwdriver, and doing that
  // while it is live is its own flash.
  // Round 54: the rings that say "this comes off". One per grabbable part, put where the model says its terminal is, drawn in the
  // normal pass so the cabinet hides them until you open it, which is exactly when you want to see them.
  let grabMarks = [];
  function grabMarkClear() {
    for (const m of grabMarks) { if (m.parent) m.parent.remove(m); if (m.geometry) m.geometry.dispose(); }
    grabMarks = [];
  }
  function grabMarkShow() {
    grabMarkClear();
    if (!pliers) return 0;
    const mat = new T.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.85, depthTest: true, side: T.DoubleSide });
    let n = 0;
    for (const inst of equip.children) {
      const U = grabSpec(inst); if (!U) continue;
      for (const nm in U.parts) {
        const spec = U.parts[nm];
        let at = null;
        if (spec.grab_at) at = new T.Vector3(spec.grab_at[0], spec.grab_at[2], -spec.grab_at[1]);
        else {
          let f = null; inst.traverse(x => { if (!f && (partName(x) || base(x.name)) === nm) f = x; });
          if (f) at = new T.Box3().setFromObject(f).getCenter(new T.Vector3());
        }
        if (!at) continue;
        const g = new T.TorusGeometry(0.013, 0.0022, 8, 20);
        const o = new T.Mesh(g, mat);
        if (spec.grab_at) inst.localToWorld(at);
        o.position.copy(at); o.userData.noPick = true; o.name = 'grab_mark_' + nm;
        scene.add(o); grabMarks.push(o); n++;
      }
    }
    return n;
  }
  function grabMarkFace() {
    if (!grabMarks.length) return;
    const eye = camera.getWorldPosition(new T.Vector3());
    for (const m of grabMarks) m.lookAt(eye);
  }
  let GRAB = {};
  let pliers = null, pliersJaw = null, inHand = null;     // inHand: the lead riding in the jaws
  const GRAB_STATE = new Map();     // per placed unit: what has been pulled, discharged, and put back wrong
  function grabState(inst) {
    let st = GRAB_STATE.get(inst);
    if (!st) { st = { discharged: false, discPulled: false, wrong: {}, off: {} }; GRAB_STATE.set(inst, st); }
    return st;
  }
  // Round 55 (Jake: "it says I have to turn the disconnect off in order to work on the capacitor, but I can't, it won't let me
  // access the disconnect"). It is a pull out, so it PULLS: the model carries a disconnect_pull clip on the block itself now, and
  // this is the one place that works it, whether you clicked it with the Look tool or with the pliers in your hand. Clicking the
  // box counts as clicking the block, because that is what a person aims at.
  function discPull(inst, want) {
    // Round 56 (Jake: "when I click the disconnect, the cover should come up and I should be able to click the disconnect again
    // and it pull out"). It is two moves at a real one, and you cannot pull a block out through a shut cover. Click one opens the
    // cover, click two pulls the block, click three puts it all back.
    if (!inst) return null;
    const st = grabState(inst);
    { const U_ = grabSpec(inst);     // round 76: a lever disconnect (the lift station's) is one move, not a cover and a pull out block
      if (U_ && U_.power && U_.power.disconnect_kind === 'lever') { st.discPulled = want === false ? false : !st.discPulled;
        return st.discPulled ? 'disconnect OFF: the panel is dead from here on. The capacitors are not: they still hold what they had' : 'disconnect back ON: the panel is live'; } }
    const has = n => { const A = inst.userData.anim; return A && A.clips.some(c => c.name === n); };
    if (want === false) {
      if (has('disconnect_pull')) playNamed(inst, 'disconnect_pull', false);
      if (has('disconnect_cover_open')) playNamed(inst, 'disconnect_cover_open', false);
      st.discStep = 0; st.discPulled = false;
      return 'block back in and the cover shut';
    }
    st.discStep = st.discStep || 0;
    if (st.discStep === 0) {
      st.discStep = 1; st.discPulled = false;
      if (has('disconnect_cover_open')) playNamed(inst, 'disconnect_cover_open', true);
      return 'disconnect cover up: the pull out block is behind it. Click it again to pull the block';
    }
    if (st.discStep === 1) {
      st.discStep = 2; st.discPulled = true;
      if (has('disconnect_pull')) playNamed(inst, 'disconnect_pull', true);
      return 'block out and in your pocket: the unit is dead at the unit now, whatever the breaker is doing';
    }
    return discPull(inst, false);
  }
  function grabSpec(inst) {
    if (!inst) return null;
    const m = inst.userData.model || '';
    return GRAB[m] || GRAB[m.replace(/^.*\//, '')] || GRAB[m.replace(/\.glb$/, '')] || null;
  }
  function grabPart(o) {
    // not every node in a model carries userData.inst: a part inside a group from the GLB does not, so ask the page which unit
    // this thing belongs to rather than trusting the stamp
    const inst = o.userData.inst || unitOf(o), U = grabSpec(inst);
    if (!U) return null;
    const nm = partName(o) || base(o.name);
    const spec = U.parts[nm];
    return spec ? { inst, U, nm, spec } : null;
  }
  // the flash a capacitor gives you, and the one a dead short gives you
  function grabFlash(strong) {
    const el = document.getElementById('flash');
    if (!el) return;
    el.style.transition = 'none'; el.style.opacity = strong ? '0.92' : '0.55';
    setTimeout(() => { el.style.transition = 'opacity 0.5s'; el.style.opacity = '0'; }, 40);
  }
  async function takePliers() {
    if (pliers) { pliersDown(); return 'pliers down'; }
    let g; try { g = await loadModel('needle_nose.glb'); } catch (e) { return 'the pliers model is not in this pack'; }
    const o = g.scene.clone(true); stampParts(g, o); tuneMaterials(o);
    // the pose a hand holds them in: the tool is built along +y from the bite point, so +y has to come BACK toward you. A quarter
    // turn about x does that, and the rest is a little yaw and roll so it does not read like a diagram.
    const H = { position: [0.085, -0.075, -0.46], rotation: [1.32, 0.34, 0.12] };
    o.position.fromArray(H.position); o.rotation.fromArray(H.rotation); o.scale.setScalar(1);
    if (!camera.parent) scene.add(camera);
    camera.add(o); pliers = o;
    o.traverse(x => { x.layers.set(1); if (x.name === 'plier_jaw_moving') pliersJaw = x; });
    scene.traverse(x => { if (x.isLight) x.layers.enable(1); });
    setTool('grab'); grabButtons();
    const n = grabMarkShow();
    return 'pliers in hand. ' + (n ? n + ' things on this house can come off with them, each one ringed in yellow. The capacitor leads are inside the outdoor unit behind its service panel: click the panel and it comes off, pliers or no pliers.'
      : 'nothing in this house is set up to come off yet.') + ' Esc puts them down';
  }
  function pliersDown() {
    // Round 77 (Jake: pull the wire, THEN test). Putting the pliers down used to put the lead back on its tab, so nothing could ever be
    // read with a lead off: the meter and the pliers are two tools. The lead is left hanging 3.5 cm off its tab now, still OFF as far as
    // the unit and the meter are concerned, and the pliers pick it up again from there to put it back.
    if (inHand) { const L = inHand, o = L.o, st = grabState(L.inst);
      L.home.parent.attach(o); o.matrix.copy(L.home.matrix); o.matrix.decompose(o.position, o.quaternion, o.scale);
      const d = new T.Vector3(L.spec.pull[0], L.spec.pull[2], -L.spec.pull[1]).transformDirection(L.inst.matrixWorld).normalize().multiplyScalar(0.035);
      o.position.add(o.parent.worldToLocal(o.parent.localToWorld(new T.Vector3()).add(d)));
      (st.hang || (st.hang = {}))[L.nm] = L.home; inHand = null; jawsShut(false); }
    grabMarkClear();
    if (pliers) { camera.remove(pliers); pliers = null; pliersJaw = null; }
    setTool('look'); grabButtons();
  }
  function grabButtons() {
    const b = document.getElementById('grabbtn');
    if (b) b.classList.toggle('on', !!pliers);
  }
  function jawsShut(shut) {
    if (!pliersJaw) return;
    const open = 9 * Math.PI / 180;
    if (pliersJaw.userData.restX === undefined) pliersJaw.userData.restX = pliersJaw.rotation.x;
    pliersJaw.rotation.x = shut ? pliersJaw.userData.restX - open : pliersJaw.userData.restX;
  }
  // where a named tab is, in the world
  function termPoint(inst, U, name) {
    const p = U.terminals && U.terminals[name];
    return p ? inst.localToWorld(new T.Vector3(p[0], p[2], -p[1])) : null;
  }
  function nearestTerm(inst, U, at) {
    let best = null;
    for (const k in (U.terminals || {})) {
      const p = termPoint(inst, U, k); if (!p) continue;
      const d = p.distanceTo(at);
      if (!best || d < best.d) best = { k, d, p };
    }
    return best;
  }
  function powerCheck(inst, U) {
    // Round 57 (Jake: "I think just pulling that disconnect without turning the breaker off is also acceptable"). It is: the
    // disconnect is between the panel and the unit, so with the block in your pocket the unit is dead whatever the breaker is
    // doing. Either one kills it. What is never acceptable is reaching in with both of them made.
    const st = grabState(inst), P = U.power || {};
    const live = P.breaker ? (breakers && breakers[P.breaker] !== false) : !!P.always_live;
    const pulled = !!(P.disconnect && st.discPulled);
    if (!pulled && live) {
      return { stop: true, why: 'that circuit is still ON at the panel and the disconnect is still in. Pull the disconnect, or kill the '
        + (BREAKER_LABEL[P.breaker] || P.breaker) + ' breaker.' };
    }
    return { stop: false, charged: !!P.holds_charge && !st.discharged, note: P.charge_note || '' };
  }
  function grabClick(o, hit) {
    const at = hit && hit.point ? hit.point.clone() : null;
    const inst = o.userData.inst || unitOf(o), U = grabSpec(inst);
    const nm = partName(o) || base(o.name);
    // put the one in your hand back on a tab
    if (inHand) {
      if (!U || inst !== inHand.inst) return 'you are holding ' + pretty(inHand.nm) + ': put it back on a tab first';
      const near = at ? nearestTerm(inst, U, at) : null;
      if (!near || near.d > 0.09) return 'aim at one of the terminals it can go on: ' + Object.keys(U.terminals || {}).join(', ');
      return leadHome(inHand, near.k);
    }
    // the disconnect: pull it or put it back
    if (U && U.power && U.power.disconnect && new RegExp('^' + U.power.disconnect).test(nm)) return discPull(inst);
    // short the tabs: this is the discharge, and it is also how you weld a pair of pliers if you do it live
    if (U && /capacitor/.test(nm)) {
      const st = grabState(inst), P = powerCheck(inst, U);
      if (P.stop) { grabFlash(true); return 'BANG: you laid the pliers across a LIVE capacitor and shorted it out. ' + P.why + ' On a real one that is a welded pair of pliers and a face full of sparks.'; }
      if (!st.discharged) { st.discharged = true; grabFlash(false); return 'SNAP: that is the charge it had left in it. On a real one use a bleed resistor, then meter zero volts on both sides before you pull a lead.'; }
      return 'already discharged: it reads zero volts across the tabs';
    }
    const g = grabPart(o);
    if (!g) {
      // a hand with pliers in it can still open a panel
      if (/panel|cover|deadfront|door|lid|shell|top_cap|access/.test(nm)) {
        // the wrapper node a GLB puts round a multi material part carries no inst stamp, and the clip player needs one
        let t_ = o;
        if (!t_.userData.inst) { let f_ = null; o.traverse(x => { if (!f_ && x.isMesh && x.userData.inst) f_ = x; }); if (f_) t_ = f_; }
        const r = lookAction(t_, hit); grabMarkFace(); return r;
      }
      if (U) return pretty(nm) + ': nothing to take hold of there. The leads that come off are ringed in yellow, on the capacitors.';
      return pretty(nm) + ': the pliers have nothing to take hold of here. What comes off is ringed in yellow: the capacitor leads in the outdoor unit and in the lift station panel.';
    }
    const P = powerCheck(inst, U);
    if (P.stop) return 'STOP: that lead is on a live capacitor tab. ' + P.why;
    if (P.charged) {
      grabFlash(true);
      grabState(inst).discharged = true;
      return 'POP. It is dead at the breaker and at the disconnect, and it STILL bit you: ' + (U.power.charge_note || 'a run capacitor holds its charge') + '. On a real one, bleed it with a resistor and meter zero volts before you touch a lead. It is discharged now.';
    }
    return leadOff(g, at);
  }
  function leadOff(g, at) {
    const o = scene.getObjectByName(g.nm) || (() => { let f = null; g.inst.traverse(x => { if (!f && (partName(x) || base(x.name)) === g.nm) f = x; }); return f; })();
    if (!o) return 'cannot find ' + g.nm;
    const st0 = grabState(g.inst), hung = st0.hang && st0.hang[g.nm];
    const home = hung || { parent: o.parent, matrix: o.matrix.clone() }; if (hung) delete st0.hang[g.nm];
    const pull = new T.Vector3(g.spec.pull[0], g.spec.pull[2], -g.spec.pull[1]);
    const dir = pull.clone().transformDirection(g.inst.matrixWorld).normalize();
    scene.attach(o);
    o.position.add(dir.multiplyScalar(0.03));
    if (pliers) { pliers.attach(o); }
    jawsShut(true);
    inHand = { o, nm: g.nm, inst: g.inst, U: g.U, spec: g.spec, home };
    const mk = grabMarks.find(x => x.name === 'grab_mark_' + g.nm); if (mk) mk.visible = false;
    grabState(g.inst).off[g.nm] = true;
    return 'the ' + pretty(g.nm) + ' is off its ' + g.spec.terminal + ' tab and in the jaws. Click a tab to put it back (it belongs on ' + g.spec.terminal + ')';
  }
  function leadHome(L, term) {
    const o = L.o, st = grabState(L.inst);
    L.home.parent.attach(o);
    if (term === L.spec.terminal) {
      o.matrix.copy(L.home.matrix); o.matrix.decompose(o.position, o.quaternion, o.scale);
      delete st.wrong[L.nm];
    } else {
      // on the wrong tab: it lands there, and the unit will tell you about it when you try to run it
      o.matrix.copy(L.home.matrix); o.matrix.decompose(o.position, o.quaternion, o.scale);
      const a = termPoint(L.inst, L.U, L.spec.terminal), b = termPoint(L.inst, L.U, term);
      if (a && b) { const d = b.clone().sub(a); o.position.add(o.parent.worldToLocal(o.parent.localToWorld(new T.Vector3()).add(d))); }
      st.wrong[L.nm] = term;
    }
    delete st.off[L.nm];
    const mk2 = grabMarks.find(x => x.name === 'grab_mark_' + L.nm); if (mk2) mk2.visible = true;
    inHand = null; jawsShut(false);
    if (term !== L.spec.terminal) return 'the ' + pretty(L.nm) + ' is on the ' + term + ' tab. It belongs on ' + L.spec.terminal + '. Run the unit and see what that does.';
    return 'the ' + pretty(L.nm) + ' is back on ' + term + ', where it belongs';
  }
  // what the unit does about it when you try to run it
  function grabFault(inst) {
    const U = grabSpec(inst); if (!U) return null;
    const st = GRAB_STATE.get(inst); if (!st) return null;
    const off = Object.keys(st.off || {}), wrong = Object.keys(st.wrong || {});
    if (!off.length && !wrong.length) return null;
    if (off.length && U.fault_off) return U.fault_off.replace('{lead}', 'the ' + pretty(off[0]));
    if (off.length) return 'the contactor pulls in and the compressor hums, then the overload trips: ' + pretty(off[0]) + ' is still in your hand, so that winding has no capacitor on it.';
    const w = wrong[0];
    if (U.fault_wrong) return U.fault_wrong.replace('{lead}', 'the ' + pretty(w)).replace('{on}', st.wrong[w]).replace('{home}', U.parts[w].terminal);
    return 'the contactor pulls in and it will not start: ' + pretty(w) + ' is landed on ' + st.wrong[w] + ' instead of ' + U.parts[w].terminal + ', so the run capacitor is across the wrong winding.';
  }

  // Round 47: the meter itself, held in front of you. The model hangs off the camera so it travels with you, its display is driven
  // segment by segment the way the thermostats are, and the leads start at its own probe tips.
  const METER_FILE = { volts: 'multimeter.glb', amps: 'clamp_meter.glb' };
  const SEG_FONT = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgecd', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg',
                     'O': 'abcdef', 'L': 'def', '-': 'g', ' ': '' };
  let meterObj = null;
  async function meterModel(kind) {
    let g; try { g = await loadModel(METER_FILE[kind]); } catch (e) { return null; }
    const o = g.scene.clone(true); stampParts(g, o); tuneMaterials(o);
    // Round 80 (Jake: "it's got like a rod through the center of the meter"). ctx_cable is the sample cable the meter's own QA pictures
    // clamp round. Blender had it hidden, and hide does not travel in a GLB, so every clamp meter came with a rod through its jaw.
    const junk = []; o.traverse(x => { if (/^ctx_/.test(x.name || '')) junk.push(x); }); for (const x of junk) x.parent.remove(x);
    // the jaw's open pose, read off the model's own jaw_open clip (its last key), so the page never guesses the hinge's axis
    const jc = (g.animations || []).find(a => a.name === 'jaw_open');
    if (jc) { o.userData.jawOpen = {}; for (const t of jc.tracks) { const m = /^(.*)\.quaternion$/.exec(t.name); if (m) { const v = t.values, n = v.length; o.userData.jawOpen[m[1]] = new T.Quaternion(v[n - 4], v[n - 3], v[n - 2], v[n - 1]); } } }
    return o;
  }
  function meterSegs(obj) {
    if (obj.userData.segs) return obj.userData.segs;
    const segs = {};
    obj.traverse(x => { const m = /^digit_(\d|sign)_?([a-g]|dp|minus)?$/.exec(x.name || ''); if (m) segs[x.name] = x; });
    obj.userData.segs = segs; return segs;
  }
  // Round 51 (Jake: "the meter doesn't really show 240, I don't know what's wrong with the numbers there"). A segment of an
  // LCD is never added or taken away, it is lit or dark. Blender baked every bar in the material its own default character
  // wanted, so toggling visibility lit only the bars that happened to be born lit and the reading came out in pieces. The
  // page holds the model's own two LCD materials now and paints every bar with one of them, so all four digits are there
  // all the time and the number is solid.
  function meterLcd(obj) {
    if (obj.userData.lcd) return obj.userData.lcd;
    let on = null, off = null;
    obj.traverse(x => {
      if (!x.isMesh || !/^(digit|ann)_/.test(x.name || '')) return;
      for (const m of (Array.isArray(x.material) ? x.material : [x.material])) {
        if (!m) continue;
        if (!on && /lcd_on/.test(m.name || '')) on = m;
        if (!off && /lcd_off/.test(m.name || '')) off = m;
      }
    });
    obj.userData.lcd = { on, off };
    return obj.userData.lcd;
  }
  function meterPaint(o, lit) {
    if (!o) return;
    const L = meterLcd(meterObj);
    if (L.on && L.off) { o.visible = true; o.material = lit ? L.on : L.off; }
    else o.visible = lit;
  }
  function meterShowText(txt) {
    if (!meterObj) return;
    const segs = meterSegs(meterObj);
    for (const k in segs) meterPaint(segs[k], false);
    // the readout is digit_1 to digit_4 left to right, with a half digit in front that can only show a 1
    let body = String(txt).replace(/[^0-9.OL-]/g, '');
    let neg = body.startsWith('-'); if (neg) body = body.slice(1);
    let dp = body.indexOf('.'); const chars = body.replace('.', '').split('');
    while (chars.length < 4) chars.unshift(' ');
    const four = chars.slice(-4);
    if (dp >= 0) { const after = body.length - dp - 1; const pos = 4 - after; meterPaint(segs['digit_' + pos + '_dp'], true); }
    for (let i = 0; i < 4; i++) {
      const on = SEG_FONT[four[i]] !== undefined ? SEG_FONT[four[i]] : '';
      for (const ch of 'abcdefg') meterPaint(segs['digit_' + (i + 1) + '_' + ch], on.includes(ch));
    }
    meterPaint(segs['digit_sign_minus'], neg);
    if (chars.length > 4 && /^1/.test(chars[chars.length - 5] || '')) { for (const ch of 'bc') meterPaint(segs['digit_0_' + ch], true); }
    // the annunciators say what the dial is set to, and go dark with the display when the dial is at OFF
    const fn = meter ? meter.fn : 'off';
    const lit = {};
    if (fn !== 'off') {
      lit.ann_auto = true;
      if (/^(vac|amps)$/.test(fn)) lit.ann_ac = true;
      if (/^(vdc|adc|mv|ua|ma)$/.test(fn)) lit.ann_dc = true;
      if (/^(vac|vdc|mv)$/.test(fn)) lit.ann_unit_v = true;
      if (/^(amps|adc|ua|ma)$/.test(fn)) lit.ann_unit_a = true;
      if (fn === 'ohms') lit.ann_unit_ohm = true;
      if (fn === 'cap') lit.ann_unit_f = true;
      if (fn === 'cont') lit.ann_cont = true;
      if (fn === 'diode') lit.ann_diode = true;
    }
    meterObj.traverse(x => { if (/^ann_/.test(x.name || '')) meterPaint(x, !!lit[x.name]); });
  }
  function meterTip(colour) {
    if (!meterObj) return null;
    let t = null;
    meterObj.traverse(x => { if (!t && (x.name === 'tip_' + colour || x.name === 'lead_' + colour + '_tip')) t = x; });
    return t ? t.getWorldPosition(new T.Vector3()) : null;
  }
  async function meterInHand(kind) {
    if (meterObj) { clampStop(); if (meterObj.parent) meterObj.parent.remove(meterObj); meterObj = null; }
    const o = await meterModel(kind); if (!o) return;
    // the pose a hand holds it in, worked out on the page: face toward you, dial and display readable, clear of the crosshair
    meterPose(o);
    if (!camera.parent) scene.add(camera);
    camera.add(o); meterObj = o;
    o.traverse(x => x.layers.set(1));     // round 49: the held meter belongs to the overlay pass
    scene.traverse(x => { if (x.isLight) x.layers.enable(1); });     // and the house's lights have to reach that pass or it renders black
    meterShowText('OL');
  }
  const FN_LABEL = { off: 'off', vac: 'Volts AC', vdc: 'Volts DC', mv: 'Millivolts DC', ohms: 'Ohms', cont: 'Continuity', diode: 'Diode',
    cap: 'Capacitance', ua: 'Microamps', ma: 'Milliamps', amps: 'Amps', adc: 'Amps DC' };
  // Round 51 (Jake: "the meter is off, so we need to have it where it can be clicked and every click takes it to one of those
  // different settings and it actually works"). These are the model's own dial positions, in degrees clockwise from OFF at
  // the top, and the click turns the model's own dial_knob to them. Nothing was turning before: the page asked for an
  // animation clip on a model it had never built a mixer for, so the knob sat at OFF while the display read 240 volts.
  const DIAL_POS = {
    volts: [['off', 0], ['vac', 30], ['vdc', 60], ['mv', 90], ['ohms', 120], ['cont', 150], ['diode', 180], ['cap', 210], ['ua', 240], ['ma', 270], ['amps', 300]],
    amps: [['off', 0], ['amps', 50], ['adc', 100], ['vac', 150], ['vdc', 200], ['ohms', 250], ['cont', 300]],
  };
  function meterKnob() {
    let k = null;
    if (meterObj) meterObj.traverse(x => { if (!k && /^dial_knob$/.test(x.name || '')) k = x; });
    return k;
  }
  function meterSetFn(fn) {
    if (!meter) return;
    meter.fn = fn;
    const k = meterKnob(), e = (DIAL_POS[meter.kind] || []).find(p => p[0] === fn);
    if (k && e) {
      // the knob turns about the axis that comes out of the meter's face. Blender builds that as its own y, and the exporter
      // lands it on z here, so a clip angle of d degrees clockwise is + d about z in this frame.
      if (k.userData.restZ === undefined) k.userData.restZ = k.rotation.z;
      k.rotation.z = k.userData.restZ + e[1] * Math.PI / 180;
    }
    showMeter();
  }
  function meterDial(step) {
    if (!meter) return 'no meter in your hand';
    const tbl = DIAL_POS[meter.kind] || [];
    const i = Math.max(0, tbl.findIndex(p => p[0] === meter.fn));
    meterSetFn(tbl[(i + (step || 1) + tbl.length) % tbl.length][0]);
    return meter.fn === 'off' ? 'dial: OFF' : 'dial: ' + FN_LABEL[meter.fn];
  }
  // what a capacitor reads, by the part you put the leads on
  function capFor(o) {
    const nm = partName(o) || base(o.name);
    if (/run_cap|capacitor|dual_cap|start_cap/.test(nm)) return { uf: 45.0, why: 'a 45 microfarad run capacitor' };
    return null;
  }
  // Round 75 (Jake: "we need to be able to read things separately. They need different readings. You can match them to manufacturer
  // specs. Nothing would read failed yet because we haven't put bad stuff in there yet"). BENCH is the parts a tech puts an ohmmeter
  // or the capacitance range across, each with its own GOOD value and where that value comes from (test_meters/meter_specs_r75.json
  // has every number with its page). A part with terminals reads between any two of them; a part without reads across itself, both
  // leads on it. `typ` marks a value no manual in the library prints: the note says so rather than passing it off as the maker's.
  const BENCH = [
    { model: /hvac_condenser/, name: 'the dual run capacitor', terms: [[/^cap_lead_herm$|^cap_tab_herm$/, 'HERM'], [/^cap_lead_fan$|^cap_tab_fan$/, 'FAN'], [/^cap_lead_c_(fan|line)$|^cap_tab_c$/, 'C']],
      free: { 'C-HERM': [['cap_lead_herm'], ['cap_lead_c_line', 'cap_lead_c_fan']], 'C-FAN': [['cap_lead_fan'], ['cap_lead_c_line', 'cap_lead_c_fan']], 'FAN-HERM': [['cap_lead_herm'], ['cap_lead_fan']] },
      uf: { 'C-HERM': [40.0, 'the compressor side, 40 microfarads: what Copeland lists for the 2-1/2 ton scroll (ZP25K, Electrical Handbook)'],
            'C-FAN': [5.0, 'the fan side, 5 microfarads (the usual fan section; Rheem does not print it)'],
            'FAN-HERM': [4.4, 'HERM to FAN is the two sections in series, so it reads smaller than either. Read each one to C'] } },
    // 2026-12-29: the can used to fall through to the plain "45 microfarad" line, which is the lift station's part and read good on a bad one
    { model: /hvac_condenser/, part: /^capacitor$/, name: 'the capacitor can', uf: ['OL', 'the can is not a test point. Put the leads on the tabs on top: HERM to C, then FAN to C'], ohms: ['OL', 'the can is not a test point. Put the leads on the tabs on top'] },
    { model: /hvac_condenser/, name: 'the compressor', terms: [[/^comp_term_c$/, 'C'], [/^comp_term_s$/, 'S'], [/^comp_term_r$/, 'R']],
      ohms: { 'C-R': [0.98, 'the run winding, common to run: Copeland lists 0.98 ohms for the 2-1/2 ton scroll, give or take 10 percent'],
              'C-S': [1.78, 'the start winding, common to start: Copeland lists 1.78 ohms, give or take 10 percent'],
              'R-S': [2.76, 'run to start is both windings in series, so it is the other two added together. That sum is how you prove which pin is which'] } },
    { model: /hvac_condenser/, part: /^compressor$/, name: 'the compressor shell', shell: true, ohms: ['OL', 'the shell is not a test point. Take the terminal cover off the side of the compressor and put the leads on the C, S and R pins under it']},
    { model: /electric_tank_water_heater|hybrid_water_heater/, part: /^upper_heating_element$/, name: 'the upper element', ohms: [12.8, 'a 4500 watt 240 volt element: 240 x 240 / 4500 = 12.8 ohms. Anywhere from 5 to 25 is a live element (A. O. Smith service guide); OL is a burned out one'] },
    { model: /electric_tank_water_heater|hybrid_water_heater/, part: /^lower_heating_element$/, name: 'the lower element', ohms: [12.8, 'a 4500 watt 240 volt element: 12.8 ohms, the same as the upper. Then one lead to the tank: a good element reads OL to ground'] },
    { model: /electric_tank_water_heater/, name: 'the upper thermostat', terms: [[/^upper_stat_t1$/, '1'], [/^upper_stat_t2$/, '2'], [/^upper_stat_t4$/, '4']],
      ohms: { '1-2': ['OL', 'terminal 1 to 2 is the path to the UPPER element. The top of this tank is hot, so that path is open. On a cold tank it reads closed'],
              '1-4': [0.2, 'terminal 1 to 4 is the path down to the LOWER thermostat. With the top of the tank hot the upper stat hands the power down, so this is closed'],
              '2-4': ['OL', '2 and 4 are never joined: the upper thermostat sends the power to one or the other, never both'] } },
    { model: /electric_tank_water_heater/, name: 'the lower thermostat', terms: [[/^lower_stat_t1$/, '1'], [/^lower_stat_t2$/, '2']],
      ohms: { '1-2': ['OL', 'the bottom of this tank is up to its setting, so the lower thermostat is open. Run some hot water and it closes and reads near zero'] } },
    { model: /^electric_tank_water_heater/, part: /^upper_thermostat$/, name: 'the upper thermostat body', ohms: ['OL', 'the body is plastic. Put the leads on its screws: 1 is the hot in, 2 goes to the upper element, 4 goes down to the lower thermostat'] },
    { model: /^electric_tank_water_heater/, part: /^lower_thermostat$/, name: 'the lower thermostat body', ohms: ['OL', 'the body is plastic. Put the leads on its two screws'] },
    // Round 99 (agent page; heaters_hybrid open item). The hybrid is a Rheem ProTerra Gen V (PROPH50 T2 RH375-SO) and it has NO mechanical
    // thermostats: the control board reads two tank thermistors, TTU high on the tank and TTL low, and the ECO is a manual reset high limit
    // on the tank above the upper element (Rheem use and care manual AP23657, in hybrid_water_heater/ref: wiring diagram p42, ECO p21 and
    // p41, factory setting 120 F p21, sensor checks p32, A200 p33). The model keeps the node names upper_thermostat and lower_thermostat.
    // The two old rows here read them as closed thermostat contacts (0.2 ohm); they were written for the electric tank too, but its body
    // rows above always matched first, so only the hybrid ever reached them. Rheem says to read a thermistor unplugged from the board
    // against its ohm chart by temperature and does not print the chart, so the numbers are the standard 10 k NTC curve (10,000 at 77 F,
    // 3,601 at 122 F, 4,368 at 113 F: about 3,750 at the 120 F setting) and say so (typ). The upper node is the thermistor on the left of
    // its bracket (x -0.0135 to -0.0045 in the part's own frame) with the ECO disc behind the bracket's right half (x -0.006 to 0.018),
    // so where the lead lands says which one it is on: `hit` is the band of x, in metres in the part's own frame, that is the ECO.
    { model: /hybrid_water_heater/, part: /^upper_thermostat$/, hit: [-0.004, 1], name: 'the ECO', typ: true, ohms: [0.2, 'the manual reset high limit on the tank above the upper element. It is closed, so each of its two poles reads near zero, which is a good one. OL on a pole is a tripped ECO (A200 on the display): find out why the water got that hot before you press its red reset. Rheem prints no number for it'] },
    { model: /hybrid_water_heater/, part: /^upper_thermostat$/, name: 'the upper thermistor (TTU)', typ: true, ohms: [3750, 'a 10 k thermistor on the tank wall: 10,000 ohms at 77 degrees and fewer the hotter it gets, so about 3,750 with this tank at its 120 degree setting. Read it unplugged from the board. OL is an open sensor (the display shows -40), near zero a shorted one. Rheem does not print its chart: this is the standard 10 k curve'] },
    { model: /hybrid_water_heater/, part: /^lower_thermostat$/, name: 'the lower thermistor (TTL)', typ: true, ohms: [3750, 'the lower 10 k thermistor. A satisfied tank is near its setting at the bottom too, so about 3,750; right after a big draw the cold coming in cools it and it reads higher (10,000 at 77 degrees). Rheem does not print its chart: this is the standard 10 k curve'] },
    { model: /lift_station/, part: /^run_capacitor$/, name: 'the run capacitor', free: { '*': [['cap_lead_run_b'], ['cap_lead_run_r']] }, uf: [45.0, '45 microfarads, 370 volts: the Champion sewage pump manual and the can in the panel both say so'] },
    { model: /lift_station/, part: /^start_capacitor$/, name: 'the start capacitor', free: { '*': [['cap_lead_link'], ['cap_lead_start']] }, uf: [297, 'rated 270 to 324 microfarads, so anything in that window is good. It is only in the circuit for the second the start relay holds it in'] },
    { model: /lift_station/, name: 'the grinder pump motor', terms: [[/^motor_term_w$/, 'W'], [/^motor_term_b$/, 'B'], [/^motor_term_r$/, 'R']],
      ohms: { 'B-W': [1.3, 'black to white: 1.3 ohms in the Champion 2 HP grinder manual (p.4)'], 'R-W': [3.7, 'red to white: 3.7 ohms in the Champion manual (p.4). It is the biggest of the three because it is the other two added together'],
              'B-R': [2.4, 'black to red: 2.4 ohms in the Champion manual (p.4). The two smaller readings add up to the big one: that is how you know all three windings are whole'] } },
    { model: /lift_station/, part: /^pump$|^panel_wire_motor$/, name: 'the grinder pump motor', ohms: [1.3, 'black to white, 1.3 ohms (Champion 2 HP grinder manual). Read all three at the panel, on the W, B and R terminals of the strip: 1.3, 2.4 and 3.7'] },
    { model: /hvac_condenser/, part: /^contactor$/, name: 'the contactor coil', typ: true, ohms: [12.0, 'a 24 volt contactor coil. Rheem prints no resistance; 10 to 20 ohms is usual. OL is an open coil: the stat calls, 24 volts shows up at the coil, and nothing pulls in'] },
    { model: /lift_station/, part: /^contactor$|^contactor_armature$/, name: 'the contactor coil', typ: true, ohms: [580, 'a 240 volt contactor coil, A1 to A2. No book figure; several hundred ohms is usual. OL is an open coil: HAND or the ON float puts 240 on it and nothing pulls in'] },
    { model: /lift_station/, part: /^start_relay$/, name: 'the start relay coil', typ: true, ohms: [10500, 'a Packard PR9068 potential relay, coil across 5 and 2. No book figure; around ten thousand ohms is usual. Its contacts, 1 to 2, are CLOSED at rest and read near zero: they open once the motor is up to speed and drop the start capacitor out'] },
    { model: /hvac_condenser/, part: /^fan_motor$|^fan$/, name: 'the condenser fan motor', typ: true, ohms: [11.6, 'a small PSC fan motor. Rheem does not print its winding resistance, so this is a usual value, not the maker\'s'] },
    { model: /hvac_furnace|hvac_air_handler|hvac_package/, part: /^blower_motor$|^blower$/, name: 'the blower motor', ohms: ['OL', 'this is a constant torque ECM motor with its own electronics, so an ohmmeter across it tells you nothing. Check for line voltage at its plug and 24 volts on its speed tap instead'] },
    { model: /hvac_furnace/, part: /^flame_sensor$/, name: 'the flame sensor', typ: true, ua: [3.2, 'with the burners lit. Rheem gives only the flame light on the board, not a number; 1 to 6 microamps DC is the usual window, and under 1 it drops out'] },
    { model: /hvac_air_handler/, part: /^transformer_24v$/, name: 'the control transformer', ohms: [38, 'primary side. A 40 VA 240 to 24 volt transformer (Rheem RH1T manual); the maker prints no resistance, so look for a winding that is not open rather than a number'], typ: true },
  ];
  // at: where the lead landed (world), for a row that covers only part of its part (`hit`, round 99: the hybrid's ECO on the upper node)
  function hitIn(o, at, band) {
    if (!at) return false;
    let n = o; while (n.parent && partName(n.parent) === partName(o)) n = n.parent;     // up to the part's own node (a group, for several materials)
    const x = n.worldToLocal(at.clone()).x; return x >= band[0] && x <= band[1];
  }
  function benchFor(o, at) {
    const nm = partName(o) || base(o.name); const inst = o.userData.inst || (typeof unitOf === 'function' ? unitOf(o) : null); const model = (inst && inst.userData.model) || '';
    { const gs_ = inst && GRAB_STATE.get(inst); if (gs_ && gs_.off && gs_.off[nm]) return null; }     // a lead in your pliers is not on anything
    if (at && nm === 'capacitor' && /hvac_condenser/.test(model)) {     // a lead put down on top of the can goes to the tab it is nearest, within 2 cm: the tabs are a quarter inch wide
      let best = null, bd = 0.02; const c_ = new THREE.Vector3(); inst.traverse(q => { const m_ = /^cap_tab_(herm|fan|c)$/.exec(q.name); if (!m_) return; new THREE.Box3().setFromObject(q).getCenter(c_); const d_ = c_.distanceTo(at); if (d_ < bd) { bd = d_; best = m_[1].toUpperCase(); } });
      if (best) return { B: BENCH[0], term: best, key: model + '|' + BENCH[0].name, inst };
    }
    for (const B of BENCH) { if (!B.model.test(model)) continue;
      if (B.terms) { for (const [re, t] of B.terms) if (re.test(nm)) return { B, term: t, key: model + '|' + B.name, inst }; }
      else if (B.part.test(nm) && (!B.hit || hitIn(o, at, B.hit))) return { B, term: null, key: model + '|' + B.name, inst, nm }; }
    return null;
  }
  function benchRead(x, y) {
    const B = x.B, fn = meter.fn; let spec = null, what = B.name;
    if (B.terms) {
      if (x.term === y.term) return { text: fn === 'cap' ? 'OL' : '0.0', note: 'both leads are on ' + x.term + ' of ' + B.name + ': move one to another terminal' };
      const k = [x.term, y.term].sort().join('-'); what = B.name + ', ' + x.term + ' to ' + y.term;
      spec = fn === 'cap' ? (B.uf && B.uf[k]) : (fn === 'ua' ? null : (B.ohms && B.ohms[k]));
    } else spec = fn === 'cap' ? B.uf : (fn === 'ua' ? B.ua : B.ohms);
    // r100a4zc: a check placement's meter list ({part: [reading, note]}) is what that part reads on ohms in this scenario (the
    // Smiths' burned out lower element reads OL). Faults hang off BENCH, as round 75 said they should, not off a second table.
    const ckPl_ = x.inst && x.inst.userData.pl && x.inst.userData.pl.check ? x.inst.userData.pl : null;
    if (ckPl_ && !B.terms && ckPl_.meter && ckPl_.meter[x.nm] && (fn === 'ohms' || fn === 'cont')) spec = ckPl_.meter[x.nm];
    // the training jobs (2026-12-28): a job says what a part with something wrong with it reads. No job, no change
    const jobSays = window.walk.job && window.walk.job.bench ? window.walk.job.bench(x.inst, B.name, B.terms ? [x.term, y.term].sort().join('-') : x.nm, fn) : undefined;
    if (jobSays !== undefined) spec = jobSays;
    if (fn === 'cap' && spec && B.free) {
      const k2 = B.terms ? [x.term, y.term].sort().join('-') : '*', sets = B.free[k2] || B.free['*'] || [], gs = x.inst && GRAB_STATE.get(x.inst), off = (gs && gs.off) || {};
      if (sets.length && !sets.some(set => set.every(n_ => off[n_]))) return { text: 'OL', note: what + ': it is still wired in, so the motor winding is across it and the meter cannot charge it. Kill the power, short it, pull one of its leads with the pliers, then read it' };
    }
    if (!spec) {
      if (fn === 'cap') return { text: 'OL', note: what + ' is not a capacitor. Turn the dial to ohms for this one' };
      if (fn === 'ua') return { text: '0.0', note: 'microamps is for the flame sensor, in series with its wire, with the burners lit' };
      if (B.uf) return { text: 'OL', note: what + ': a good capacitor reads open on ohms once the meter has charged it. Turn the dial to capacitance' };
      return { text: 'OL', note: what + ' has no reading on this range' };
    }
    const v = spec[0]; const txt = typeof v === 'number' ? (v >= 100 ? String(Math.round(v)) : (v < 10 && (fn === 'ohms' || fn === 'cont') ? v.toFixed(2) : v.toFixed(1))) : String(v);
    if (window.walk.job && window.walk.job.read) window.walk.job.read(x.inst, B.name, B.terms ? [x.term, y.term].sort().join('-') : x.nm, fn, txt);
    return { text: txt, note: what + ': ' + spec[1] + (jobSays !== undefined || B.typ || typeof v !== 'number' || ckPl_ ? '' : '. That is a good one') };     // r100a4zc: a check never says good or bad
  }
  function readOhms(a, b) {
    { const dz_ = duplexOhms(a, b); if (dz_) return dz_; }
    { const x = benchFor(a.o, a.at), y = benchFor(b.o, b.at);
      if (x && y && x.key === y.key) return benchRead(x, y);
      const shell = r_ => r_ && r_.B.part && /\^compressor\$/.test(String(r_.B.part));
      if (x && y && (shell(x) !== shell(y)) && x.key.split('|')[0] === y.key.split('|')[0] && (x.B.terms || y.B.terms)) return { text: 'OL', note: 'a compressor pin to the shell: open, which is right. Any reading here is a winding shorted to ground, and that compressor is done' };
      if (x && y) return { text: 'OL', note: 'those are two different parts (' + x.B.name + ' and ' + y.B.name + '). Put both leads on the same one' };
      const one = x || y, other = x ? b : a;
      if (one && one.B.ohms && meter.fn !== 'cap' && (!other.p || other.p.node === 'G')) return { text: 'OL', note: one.B.name + ' to the cabinet or ground: open, which is right. Any reading here is a winding or an element shorted to ground' }; }
    // a winding read: both leads on the same motor or compressor
    const wa = WINDING[a.nm], wb = WINDING[b.nm];
    if (wa && a.nm === b.nm && meter.fn !== 'cap') return { text: wa.ohms.toFixed(1), note: wa.why + ', which is what it should read' };
    if (wa && wb && a.nm !== b.nm) return { text: 'OL', note: 'those are two different windings, so they read open between them' };
    const ca = capFor(a.o) || capFor(b.o);
    if (meter.fn === 'cap') {
      if (!ca) return { text: 'OL', note: 'capacitance reads a capacitor: put the leads on its terminals' };
      return { text: ca.uf.toFixed(1), note: ca.why + ', within tolerance' };
    }
    if (ca) return { text: 'OL', note: 'a good capacitor reads open on ohms once it charges: turn the dial to capacitance' };
    if (!a.p || !b.p) return { text: 'OL', note: 'one lead is not on a conductor' };
    if (a.nm === b.nm) return { text: '0.3', note: 'the same conductor end to end: near enough zero ohms' };
    const same = a.p.node === b.p.node;
    if (same) return { text: '0.4', note: 'both on the same node, so the meter reads the wire itself' };
    if ((a.p.node === 'G' && b.p.node === 'N') || (a.p.node === 'N' && b.p.node === 'G')) return { text: '0.2', note: 'neutral and ground are bonded at the main' };
    return { text: 'OL', note: 'open between those two, which is what you want on a de-energised circuit' };
  }
  // Round 48 (Jake: "it does not quite pull up"): R brings the meter up square on so you can read it and turn the dial, R again puts it back
  // in your hand.
  let meterUp = false;
  // Round 60 (Jake, on his phone: the multimeter "doesn't even pull up the multimeter, it's just got readings on the page"). The pose
  // in your hand was 15 cm right of centre at 30 cm out, worked out in a wide window. A phone held upright sees under 10 cm to each
  // side at that distance, so the meter was off the edge of the screen. Both poses are fitted to the shape of the screen now: in
  // the hand it comes in toward the middle until it fits, and held up to read it backs off until its whole face is in the picture.
  // A wide screen gets exactly the old numbers.
  function meterPose(o) {
    const a = camera.aspect > 0 ? camera.aspect : 1.78, k = Math.tan(camera.fov * Math.PI / 360);
    if (meterUp) {
      const z = Math.max(0.2050, 0.062 / (k * a));     // far enough that a 10 cm wide face fits across, with a little air
      o.scale.setScalar(1.0); o.position.set(0.0, -0.045 * (z / 0.2050), -z); o.rotation.set(0, Math.PI, 0);
    } else {
      const x = Math.min(0.15, Math.max(0.045, 0.55 * 0.30 * k * a));
      o.scale.setScalar(0.62); o.position.set(x, -0.115, -0.30); o.rotation.set(-0.22, Math.PI - 0.22, 0.03);
    }
  }
  // What a keyboard does with R and Esc, as buttons a thumb can reach, bottom left where nothing else lives. The reading still
  // shows ONLY on the meter's own display (Jake's round 48 ruling): these are controls, not a readout.
  function meterKeys() {
    let el = document.getElementById('meterkeys');
    document.body.classList.toggle('metering', !!meter);
    // round 109: the smoke test's own thumb buttons live in the same corner, and step aside while a meter is in your hand
    smokeKeys();
    if (!meter) { if (el) el.style.display = 'none'; return; }
    if (!el) { el = document.createElement('div'); el.id = 'meterkeys'; document.body.appendChild(el); }
    el.innerHTML = '';
    const add = (lab, fn) => { const b = document.createElement('button'); b.textContent = lab;
      b.onclick = ev => { ev.stopPropagation(); const m = fn(); if (typeof m === 'string' && !meter) { labelEl.textContent = m; labelEl.style.display = 'block'; } meterKeys(); }; el.appendChild(b); };
    add(meterUp ? 'Back in your hand' : 'Read it close', meterPull);
    add('Turn the dial', () => { const m = meterDial(1); showMeter(); return m; });
    add('Put it down', () => { meterDown(); return 'meter down'; });
    el.style.display = 'flex';
  }
  function meterPull() {
    if (!meterObj) return 'no meter in your hand';
    meterUp = !meterUp;
    if (clampOn) clampToHand();     // round 80: it comes off the conductor to your eye, and the reading holds
    // round 51: back off far enough that the dial is in the picture too, not just the display. You turn the dial while it is up.
    meterPose(meterObj); meterKeys();
    return meterUp ? 'meter up: read it, click the dial to change range, R to drop it back to your hand' : 'meter back in your hand';
  }
  let meter = null, leadLines = [];
  function isDescendant(o, root) { for (let p = o; p; p = p.parent) if (p === root) return true; return false; }
  function meterCard() {
    let el = document.getElementById('meter');
    if (!el) { el = document.createElement('div'); el.id = 'meter'; document.body.appendChild(el); }
    return el;
  }
  function meterNode(nm) {
    if (!meterObj) return null;
    let f = null; meterObj.traverse(x => { if (!f && x.name === nm) f = x; });
    if (f) return f;
    // once a probe is stood on a test point it lives in the scene, not on the meter
    let g = null; scene.traverse(x => { if (!g && x.name === nm && x.userData.meterPart) g = x; });
    return g;
  }
  function meterLeads() {
    for (const l of leadLines) { scene.remove(l); if (l.geometry) l.geometry.dispose(); }
    leadLines = [];
    if (!meterObj) return;
    if (meter && meter.kind === 'amps') return;     // round 80: a clamp reads with its jaw, its leads stay put
    for (const [side, colour] of [['a', 'red'], ['b', 'black']]) {
      const probe = meterNode('lead_' + colour + '_probe');
      const wire = meterNode('lead_' + colour + '_wire');
      const t = meter && meter[side];
      if (!probe) continue;
      if (t && t.at) {
        // Round 51 (Jake: "see how the red lead is like parallel? That needs to be fixed. The black is correct"). A probe goes in the
        // way a hand takes it, straight in along your own line of sight. Round 49 aimed it along the little face the ray landed on
        // instead, and the top face of a lug screw points at the ceiling, so the red probe stood up the front of the panel. The two
        // probes fan a few degrees apart so the second one is not landing across the first.
        if (probe.parent !== scene) { scene.attach(probe); probe.userData.meterPart = true; }
        probe.position.copy(t.at);
        // the probe's own shape runs along its local +y, with the needle point at its origin, so aiming it is a matter of standing
        // that axis up along the direction back toward you. lookAt aims +z, which is why every earlier pass at this ended up with a
        // probe lying across the work instead of standing on it.
        const eye = camera.getWorldPosition(new T.Vector3());
        const right = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize();
        const up = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).normalize();
        const lean = colour === 'red' ? 1 : -1;
        const back = eye.clone().sub(t.at).normalize().add(right.multiplyScalar(lean * 0.38)).add(up.multiplyScalar(0.22)).normalize();
        probe.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), back);
        const cap = meterNode('lead_' + colour + '_cap'); if (cap) cap.visible = false;
      } else if (probe.userData.meterPart) {
        // put it back in the meter's hand
        meterObj.attach(probe); probe.userData.meterPart = false;
        const cap = meterNode('lead_' + colour + '_cap'); if (cap) cap.visible = true;
      }
      // the wire: a real tube hanging from the plug's strain relief to the back of the probe, with sag in the middle
      const plugA = meterNode('lead_' + colour + '_anchor_plug');
      const probeA = meterNode('lead_' + colour + '_anchor_probe');
      if (wire) wire.visible = !(t && t.at);
      if (!(t && t.at) || !plugA || !probeA) continue;
      const p0 = plugA.getWorldPosition(new T.Vector3()), p1 = probeA.getWorldPosition(new T.Vector3());
      const mid = p0.clone().lerp(p1, 0.5); mid.y -= Math.min(0.18, p0.distanceTo(p1) * 0.28);
      const curve = new T.CatmullRomCurve3([p0, p0.clone().lerp(mid, 0.5), mid, mid.clone().lerp(p1, 0.5), p1]);
      const geo = new T.TubeGeometry(curve, 24, 0.0028, 8, false);
      const mat = new T.MeshStandardMaterial({ color: colour === 'red' ? 0xc22b22 : 0x141416, roughness: 0.75 });
      const tube = new T.Mesh(geo, mat); tube.name = 'meter_lead_' + colour; scene.add(tube); leadLines.push(tube);
    }
  }
  // Round 51: every position of the dial reads what that position really reads. A DC range on an AC circuit sits near zero,
  // a multimeter's own amp ranges are a series measurement and will not read a live panel, and OFF is off.
  function meterRead() {
    const fn = meter.fn;
    if (fn === 'off') return { text: '    ', note: 'the dial is at OFF: click the dial to turn it to V AC' };
    if (fn === 'vac') {
      const r = (meter.a && meter.b) ? readVolts(meter.a, meter.b) : null;
      return { text: r ? r.text : 'OL', note: r ? r.note : (meter.a ? 'now click where the black one goes' : 'click where the red lead goes') };
    }
    if (fn === 'vdc' || fn === 'mv') {
      const r = (meter.a && meter.b) ? readVolts(meter.a, meter.b) : null;
      if (!r) return { text: 'OL', note: 'put both leads on it' };
      return { text: fn === 'mv' ? '0.2' : '0.0', note: 'that is an alternating current circuit, so a DC range sits near zero. Turn the dial to V AC.' };
    }
    if (fn === 'ohms' || fn === 'cont' || fn === 'cap' || fn === 'diode') {
      if (!(meter.a && meter.b)) return { text: 'OL', note: 'put both leads on it' };
      if (fn === 'diode') return { text: 'OL', note: 'the diode range is for a diode, not for a circuit conductor' };
      const r = readOhms(meter.a, meter.b);
      if (fn === 'cont' && r && /^[0-9.]+$/.test(r.text) && parseFloat(r.text) < 40) return { text: r.text, note: r.note + ', and it beeps' };
      return r;
    }
    if (fn === 'amps' && meter.kind === 'amps') {
      const r = meter.a ? readAmps(meter.a.o) : null;
      return { text: r ? r.text : 'OL', note: r ? r.note : 'click a conductor and the jaw closes round it' };
    }
    if (fn === 'ua' && meter.kind === 'volts') {
      if (!meter.a) return { text: '0.0', note: 'microamps reads the flame sensor: put the leads on it with the burners lit' };
      const x = benchFor(meter.a.o, meter.a.at), y = meter.b ? benchFor(meter.b.o, meter.b.at) : null;
      if (x && x.B.ua && (!meter.b || (y && y.key === x.key))) {
        // round 76: there is only a flame current while there is a flame. Run the furnace, then read it
        const fi_ = meter.a.o.userData.inst || unitOf(meter.a.o), A_ = fi_ && fi_.userData.anim;
        const lit_ = !!(A_ && Object.entries(A_.state || {}).some(([n_, s_]) => /^fire_up/.test(n_) && s_ && s_.open));
        if (!lit_) return { text: '0.0', note: 'the flame sensor: no flame, no flame current. Run the furnace (tap Run on it), wait for the burners to light, and read it again' };
        return benchRead(x, x); }
      return { text: '0.0', note: 'microamps is for the flame sensor, in series with its wire, with the burners lit. Nothing else in the house is read on this range' };
    }
    if (fn === 'adc') return { text: '0.0', note: 'that load is alternating current, so a DC amp range reads about zero' };
    return { text: 'OL', note: 'a multimeter reads current in series, so it will not read a live panel. Use the clamp meter for amps.' };
  }
  function clampLine(r) {
    if (!meter || !meter.a) return '';                                    // in your hand: nothing to say, the buttons are there
    if (!r || parseFloat(r.text) > 0) return '';                          // a reading: it is on the meter
    const first = String(r.note || '').split(/(?<=[.:])\s/)[0].replace(/[.:]$/, ''); return first ? '0.0: ' + first : '';
  }
  function showMeter() {
    const el = meterCard();
    if (!meter) { el.style.display = 'none'; meterShowText('    '); meterKeys(); return; }
    // Round 48 (Jake: "it reads it in the display over to the right hand side, but I want you to only read it on the meter"): the reading
    // goes on the meter's own display. The line at the bottom says what the probes are on and why, which is teaching, not a readout.
    const r = meterRead();
    meterShowText(r.text);
    el.style.display = 'none';
    const lead_ = r_ => { const bx = r_.o ? benchFor(r_.o, r_.at) : null; return bx ? (bx.term ? bx.term + ' of ' + bx.B.name : bx.B.name) : pretty(r_.nm); };
    const where = (meter.a ? (meter.kind === 'amps' ? 'jaw round ' : 'red on ') + lead_(meter.a) : (meter.kind === 'amps' ? 'not on a conductor yet' : 'red not placed')) + (meter.kind === 'volts' ? ', ' + (meter.b ? 'black on ' + lead_(meter.b) : 'black not placed') : '');
    // Round 84 (Jake: "the text you're putting on is too much. We're seeing the amps. We know it's around the wire. I don't think we need
    // any other instructions on that page. It's redundant, and it's going to get in the way of being able to see anything"). With the
    // clamp ON a wire the reading is on the meter and nothing is written over the work. The one thing the meter cannot say is WHY it
    // reads nothing, so a 0.0 gets its reason, in one short line, and that is all.
    if (meter.kind === 'amps') { const line = clampLine(r); labelEl.textContent = line; labelEl.style.display = line ? 'block' : 'none'; meterKeys(); return; }
    labelEl.textContent = FN_LABEL[meter.fn] + ': ' + r.text.trim() + '. ' + capFirst(where) + '. ' + capFirst(r.note) + (('ontouchstart' in window) ? '' : '  (click the dial to turn it, R to read it close, Esc to put it down)');
    labelEl.style.display = 'block'; meterKeys();
  }
  // Round 80 (Jake: "I should be able to take the meter, make sure it's in amps, and then click the wire and the meter goes out and clamps
  // around that particular wire"). The clamp leaves your hand, its jaw opens, it goes to the conductor you clicked, the jaw closes round
  // THAT conductor and it stays there reading while you work the HOA. The conductor's line is measured off its own mesh round the click
  // (the long axis of the nearby vertices), the jaw's loop is stood square to it and then leaned 40 degrees toward you, which is what a
  // hand does so the display can be read, and the body hangs down and toward you. "Read it close" or "Put it down" takes it off.
  let clampOn = null, clampTimer = null, clampLast = null;
  function clampStop() { if (clampTimer) { clearInterval(clampTimer); clampTimer = null; } clampOn = null; pullBack(); }
  let pullState = null;
  function pullBack() {
    if (!pullState) return; const S = pullState; pullState = null;
    if (S.hump.parent) S.hump.parent.remove(S.hump); S.hump.geometry.dispose();
    if (S.mat) { S.wire.material = S.mat; S.clone.dispose(); }
  }
  function pullOut(wire, pl) {
    const c = pl.from.c, d = pl.from.d, r = pl.from.r, out = pl.out, h = pl.h, A = c.clone().addScaledVector(d, pl.tA), B = c.clone().addScaledVector(d, pl.tB);
    const at = (t, k) => c.clone().addScaledVector(d, t).addScaledVector(out, h * k);
    const curve = new T.CatmullRomCurve3([at(pl.tA - 0.004, 0), A, at(pl.tA * 0.62, 0.42), at(pl.tA * 0.30, 0.93), at(0, 1), at(pl.tB * 0.30, 0.93), at(pl.tB * 0.62, 0.42), B, at(pl.tB + 0.004, 0)], false, 'centripetal');
    const hump = new T.Mesh(new T.TubeGeometry(curve, 40, r, 10, false), Array.isArray(wire.material) ? wire.material[0] : wire.material); hump.name = 'clamp_pull'; scene.add(hump);
    // the real wire between A and B is cut out of the picture: a clip box (six planes, normals OUT, clipIntersection) on a copy of its material
    let mat = null, clone = null;
    if (!Array.isArray(wire.material)) { const e1 = out.clone(), e2 = new T.Vector3().crossVectors(d, e1).normalize(), R = r * 2.2, mid = A.clone().lerp(B, 0.5), half = A.distanceTo(B) / 2 - 0.0005;
      const pln = (n, dist) => new T.Plane().setFromNormalAndCoplanarPoint(n, mid.clone().addScaledVector(n, dist));
      mat = wire.material; clone = mat.clone(); clone.clippingPlanes = [pln(d.clone(), half), pln(d.clone().negate(), half), pln(e1.clone(), R), pln(e1.clone().negate(), R), pln(e2.clone(), R), pln(e2.clone().negate(), R)]; clone.clipIntersection = true; wire.material = clone; }
    pullState = { wire, hump, mat, clone };
  }
  function jawSet(k) {
    const J = meterObj && meterObj.userData.jawOpen; if (!J) return;
    for (const nm in J) { const n = meterNode(nm); if (!n) continue; if (!n.userData.restQ) n.userData.restQ = n.quaternion.clone(); n.quaternion.copy(n.userData.restQ).slerp(J[nm], k); }
  }
  function clampFrame() {
    // the meter's own axes, measured off the model: the loop's axis is the thin way through the fixed jaw, signed toward the display,
    // and "up" runs from the display to the middle of the jaw
    if (meterObj.userData.clampFrame) return meterObj.userData.clampFrame;
    meterObj.updateMatrixWorld(true);
    const inv = new T.Matrix4().copy(meterObj.matrixWorld).invert(), jf = meterNode('jaw_fixed'), jc = meterNode('jaw_centre'), df = meterNode('display_face');
    if (!jf || !jc || !df) return null;
    const box = new T.Box3(), v = new T.Vector3(), m = new T.Matrix4();
    jf.traverse(x => { if (!x.isMesh) return; m.multiplyMatrices(inv, x.matrixWorld); const P = x.geometry.attributes.position; for (let i = 0; i < P.count; i++) box.expandByPoint(v.fromBufferAttribute(P, i).applyMatrix4(m)); });
    const sz = box.getSize(new T.Vector3()), ax = sz.x <= sz.y && sz.x <= sz.z ? 'x' : (sz.y <= sz.z ? 'y' : 'z');
    const c = jc.getWorldPosition(new T.Vector3()).applyMatrix4(inv), d = df.getWorldPosition(new T.Vector3()).applyMatrix4(inv);
    const f = new T.Vector3(); f[ax] = 1; if (d.clone().sub(c).dot(f) < 0) f.negate();
    const up = c.clone().sub(d); up.addScaledVector(f, -up.dot(f)).normalize();
    // its size in that frame, off the parts' own boxes (leads left out): how far the body hangs below the jaw's middle, the ring's
    // reach, and the body's width and depth either side of the jaw's plane
    const side = new T.Vector3().crossVectors(f, up), bb = new T.Box3(), mm = new T.Matrix4(), q = new T.Vector3(); let len = 0, ring = 0, a0 = 0, a1 = 0, s0 = 0, s1 = 0;
    meterObj.traverse(x => { if (!x.isMesh || /^(lead_|ctx_)/.test(x.name || '') || /^lead_/.test((x.parent && x.parent.name) || '')) return;
      if (!x.geometry.boundingBox) x.geometry.computeBoundingBox(); mm.multiplyMatrices(inv, x.matrixWorld); bb.copy(x.geometry.boundingBox);
      for (let i = 0; i < 8; i++) { q.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(mm).sub(c);
        const u = q.dot(up), a = q.dot(f), w = q.dot(side); len = Math.max(len, -u); ring = Math.max(ring, u); if (u < -0.03) { a0 = Math.min(a0, a); a1 = Math.max(a1, a); s0 = Math.min(s0, w); s1 = Math.max(s1, w); } } });
    return (meterObj.userData.clampFrame = { f, up, c, len, ring, a0, a1, s0, s1 });
  }
  function wireLine(o, at, hit) {
    // the conductor's centre and direction where you clicked it
    const P = o.geometry && o.geometry.attributes.position; if (!P) return null;
    o.updateMatrixWorld(true);
    // A swept wire has vertices only where its path turns, so a click in the middle of a straight run has NO vertices near it (the first
    // pass of this measured the nearest corner instead and clamped on air). The face you hit tells it all: on a smooth tube the two
    // ends of the edge that runs ALONG the wire share a normal, and the wire's middle is half way to the far side of the tube.
    if (hit && hit.face) {
      const N = o.geometry.attributes.normal, ids = [hit.face.a, hit.face.b, hit.face.c], w = i => new T.Vector3().fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
      let best = null;
      for (let i = 0; i < 3; i++) { const a = ids[i], b = ids[(i + 1) % 3], e = w(b).sub(w(a)), len = e.length(); if (len < 1e-6) continue;
        const same = N ? new T.Vector3().fromBufferAttribute(N, a).dot(new T.Vector3().fromBufferAttribute(N, b)) : 0;
        const score = same * 10 + len; if (!best || score > best.score) best = { score, d: e.normalize() }; }
      const n = hit.face.normal.clone().transformDirection(o.matrixWorld);
      if (best) {
        const d = best.d.clone().addScaledVector(n, -best.d.dot(n)).normalize(), c = at.clone().addScaledVector(n, -0.003);
        const rc = new T.Raycaster(at.clone().addScaledVector(n, -0.06), n.clone(), 0, 0.0595), hs = rc.intersectObject(o, false);
        let thick = 1, width = 1;
        if (hs.length) { thick = hs[hs.length - 1].point.distanceTo(at); c.copy(hs[hs.length - 1].point).lerp(at, 0.5); }
        // how wide is it the OTHER way across? A wire is as wide as it is thick. A cover plate is thin one way and a foot wide the other.
        { const e = new T.Vector3().crossVectors(n, d).normalize(), r1 = new T.Raycaster(c.clone().addScaledVector(e, -0.06), e.clone(), 0, 0.06), r2 = new T.Raycaster(c.clone().addScaledVector(e, 0.06), e.clone().negate(), 0, 0.06);
          const h1 = r1.intersectObject(o, false), h2 = r2.intersectObject(o, false); if (h1.length && h2.length) width = h1[h1.length - 1].point.distanceTo(h2[h2.length - 1].point); }
        return { c, d, thick, width, r: Math.min(0.015, Math.max(0.0012, at.clone().sub(c).addScaledVector(d, -at.clone().sub(c).dot(d)).length())) };
      }
    }
    const v = new T.Vector3(), pts = []; let R = 0.02;
    for (let pass = 0; pass < 3 && pts.length < 12; pass++, R *= 2) { pts.length = 0; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); if (v.distanceToSquared(at) < R * R) pts.push(v.clone()); } }
    if (pts.length < 6) return null;
    const c0 = new T.Vector3(); for (const q of pts) c0.add(q); c0.multiplyScalar(1 / pts.length);
    let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
    for (const q of pts) { const a = q.x - c0.x, b = q.y - c0.y, c = q.z - c0.z; xx += a * a; xy += a * b; xz += a * c; yy += b * b; yz += b * c; zz += c * c; }
    let d = new T.Vector3(1, 0.7, 0.4).normalize();
    for (let i = 0; i < 24; i++) d.set(xx * d.x + xy * d.y + xz * d.z, xy * d.x + yy * d.y + yz * d.z, xz * d.x + yz * d.y + zz * d.z).normalize();
    return { c: c0.addScaledVector(d, at.clone().sub(c0).dot(d)), d, r: 0.0025 };
  }
  // Round 83: a dense mesh (a condenser coil is 100,000 triangles) costs a millisecond a ray the ordinary way, and a fit is thousands
  // of rays, so one click took two seconds beside a coil. Every mesh over 600 triangles that is not a conductor gets a grid of 5 cm cells in its OWN space,
  // built once and kept on its geometry: a feeler is turned into that space and only the triangles in the cells it passes are tried,
  // both faces at once. Anything lighter still goes through the ordinary raycaster.
  function triGrid(geo) {
    if (geo.userData.triGrid) return geo.userData.triGrid;
    const P = geo.attributes.position, I = geo.index, nT = Math.floor((I ? I.count : P.count) / 3), C = 0.05, cells = new Map(), big = [];
    const pos = new Float32Array(nT * 9); const ix = k => I ? I.getX(k) : k;
    for (let t = 0; t < nT; t++) { let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
      for (let k = 0; k < 3; k++) { const i = ix(t * 3 + k), x = P.getX(i), y = P.getY(i), z = P.getZ(i); pos[t * 9 + k * 3] = x; pos[t * 9 + k * 3 + 1] = y; pos[t * 9 + k * 3 + 2] = z;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
      const a0 = Math.floor(x0 / C), a1 = Math.floor(x1 / C), b0 = Math.floor(y0 / C), b1 = Math.floor(y1 / C), c0 = Math.floor(z0 / C), c1 = Math.floor(z1 / C);
      if ((a1 - a0 + 1) * (b1 - b0 + 1) * (c1 - c0 + 1) > 256) { big.push(t, x0, y0, z0, x1, y1, z1); continue; }
      for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) for (let c = c0; c <= c1; c++) { const key = ((a + 8192) * 16384 + (b + 8192)) * 16384 + (c + 8192); let L = cells.get(key); if (!L) cells.set(key, L = []); L.push(t); } }
    return (geo.userData.triGrid = { C, cells, big, pos });
  }
  const _ga = new T.Vector3(), _gb = new T.Vector3(), _gm = new T.Matrix4();
  function gridHit(mesh, a, b) {
    const G = triGrid(mesh.geometry), C = G.C, pos = G.pos; _gm.copy(mesh.matrixWorld).invert(); _ga.copy(a).applyMatrix4(_gm); _gb.copy(b).applyMatrix4(_gm);
    const ox = _ga.x, oy = _ga.y, oz = _ga.z, dx = _gb.x - ox, dy = _gb.y - oy, dz = _gb.z - oz;
    const tri = t => { const o = t * 9, e1x = pos[o + 3] - pos[o], e1y = pos[o + 4] - pos[o + 1], e1z = pos[o + 5] - pos[o + 2], e2x = pos[o + 6] - pos[o], e2y = pos[o + 7] - pos[o + 1], e2z = pos[o + 8] - pos[o + 2];
      const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (det > -1e-14 && det < 1e-14) return false;
      const inv = 1 / det, tx = ox - pos[o], ty = oy - pos[o + 1], tz = oz - pos[o + 2], u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) return false;
      const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) return false;
      const w = (e2x * qx + e2y * qy + e2z * qz) * inv; return w >= 0 && w <= 1; };
    { const B = G.big, lx = Math.min(ox, _gb.x), hx = Math.max(ox, _gb.x), ly = Math.min(oy, _gb.y), hy = Math.max(oy, _gb.y), lz = Math.min(oz, _gb.z), hz = Math.max(oz, _gb.z);
      for (let i = 0; i < B.length; i += 7) if (B[i + 1] <= hx && B[i + 4] >= lx && B[i + 2] <= hy && B[i + 5] >= ly && B[i + 3] <= hz && B[i + 6] >= lz && tri(B[i])) return true; }
    const a0 = Math.floor(Math.min(ox, _gb.x) / C), a1 = Math.floor(Math.max(ox, _gb.x) / C), b0 = Math.floor(Math.min(oy, _gb.y) / C), b1 = Math.floor(Math.max(oy, _gb.y) / C), c0 = Math.floor(Math.min(oz, _gb.z) / C), c1 = Math.floor(Math.max(oz, _gb.z) / C);
    for (let x = a0; x <= a1; x++) for (let y = b0; y <= b1; y++) for (let z = c0; z <= c1; z++) { const L = G.cells.get(((x + 8192) * 16384 + (y + 8192)) * 16384 + (z + 8192)); if (L) for (const t of L) if (tri(t)) return true; }
    return false;
  }
  function clampGo(rec) {
    if (!meterObj || !rec || !rec.at || !rec.o) return;
    const F = clampFrame(); let W = wireLine((rec.hit && rec.hit.object) || rec.o, rec.at, rec.hit); if (!F || !W) return;
    const wireObj = (rec.hit && rec.hit.object) || rec.o, unit = unitOf(wireObj) || wireObj.parent, near = [];
    // Round 82: the jaw opens 30 mm and goes round a WIRE. A contactor, a disconnect, a cover or a terminal is on the circuit and used to
    // get a reading, which was never true of a clamp, and now that the meter really goes out to what you click it would have clamped a
    // contactor. Round and no thicker than the jaw, and long enough to be a run of something: otherwise it stays in your hand.
    if (W.thick !== undefined) { if (!wireObj.geometry.boundingBox) wireObj.geometry.computeBoundingBox(); const sz = wireObj.geometry.boundingBox.getSize(new T.Vector3());
      if (W.thick > 0.03 || W.width > 0.03 || Math.max(sz.x, sz.y, sz.z) < 0.025) { rec.clampFit = { notWire: true, thick: +W.thick.toFixed(3), width: +W.width.toFixed(3) }; return; } }
    const shown = x => { for (let q = x; q; q = q.parent) if (!q.visible) return false; return true; };
    const heavy = [], heavyHouse = [], triCount = g_ => Math.floor((g_.index ? g_.index.count : g_.attributes.position.count) / 3);
    // Round 84 (Jake: "currently the meter, it's up underneath the condenser"). Only the UNIT's own parts were felt for, and the pad, the
    // lawn and the house wall are not the unit's: the body went down into the pad beside the base pan and nothing stopped it. Whatever
    // of the house and its pipes comes within the meter's reach of the wire is felt for as well, through the same grids.
    { const reach = F.len + 0.20, bx = new T.Box3(), sp = new T.Sphere(W.c, reach);
      for (const grp of [house, pipes]) grp.traverse(x => { if (!x.isMesh || x === wireObj || x.isSkinnedMesh || !shown(x) || /^(water|flow_|bubbles|grass_blades)/.test(x.name || '')) return;
        if (!x.geometry.boundingBox) x.geometry.computeBoundingBox(); bx.copy(x.geometry.boundingBox).applyMatrix4(x.matrixWorld); if (bx.intersectsSphere(sp)) heavyHouse.push(x); }); }
    unit.traverse(x => { if (x.isMesh && x !== wireObj && shown(x) && !x.isSkinnedMesh && !/^(water|flow_|bubbles)/.test(partName(x) || '')) ((triCount(x.geometry) > 600 && !/^(wire|lead)_(?!duct)|_(wire|lead)(_|$)|conductor|cord/.test(partName(x) || x.name || '')) ? heavy : near).push(x); });     // conductors stay with the raycaster: it is what tells a soft touch from a hard one
    const _hs = new T.Sphere(), rc = new T.Raycaster(), seg = (a, b_) => { const v = b_.clone().sub(a), n = v.length(); if (n < 1e-5) return 0; v.multiplyScalar(1 / n);
      // what it touches matters: another CONDUCTOR gives way to a hand (1), a device, a wall, a duct or the board does not (10)
      const soft = h => /^(wire|lead)_(?!duct)|_(wire|lead)(_|$)|conductor|cord/.test(partName(h.object) || h.object.name || ''), cost = hs => hs.length ? (hs.every(soft) ? 1 : 10) : 0;
      for (const hm of heavyHouse) if (gridHit(hm, a, b_)) return 10;
      for (const hm of heavy) { if (!hm.geometry.boundingSphere) hm.geometry.computeBoundingSphere(); _hs.copy(hm.geometry.boundingSphere).applyMatrix4(hm.matrixWorld); if (_hs.distanceToPoint(a) < n && gridHit(hm, a, b_)) return 10; }
      rc.set(a, v); rc.far = n; const c1 = cost(rc.intersectObjects(near, false)); if (c1 === 10) return 10; rc.set(b_, v.negate()); return Math.max(c1, cost(rc.intersectObjects(near, false))); };
    // what the RING touches at a spot on the wire, standing with its axis along f_
    const ringAt = (c0, f_) => { const e1 = Math.abs(f_.y) < 0.9 ? new T.Vector3(0, 1, 0) : new T.Vector3(1, 0, 0); e1.addScaledVector(f_, -e1.dot(f_)).normalize(); const e2 = new T.Vector3().crossVectors(f_, e1); let n = 0;
      for (let k = 0; k < 8; k++) { const t = k * Math.PI / 4, r_ = e1.clone().multiplyScalar(Math.cos(t)).addScaledVector(e2, Math.sin(t)); n += seg(c0.clone().addScaledVector(r_, 0.007), c0.clone().addScaledVector(r_, F.ring)); }
      return n; };
    if (meterUp) { meterUp = false; meterKeys(); }
    const upW = new T.Vector3(0, 1, 0), eye = camera.getWorldPosition(new T.Vector3()), camUp = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).normalize();
    // Round 81 (Jake: "test your angles a little bit more because you're going through the face of the panel and through the contactor and
    // the components themselves. The user might just have to be a little bit taller to be able to see the screen still"). NOT going
    // through things comes first, reading the screen from where you stand comes second. Every way the meter could sit on this wire is
    // tried: the ring square to the wire or leaned either way, the display facing either way along it, the body swung right round the
    // wire in 30 degree steps. Each one is FELT OUT against the unit's own parts with rays the size of the meter (along the body's four
    // edges and middle, across it at three stations, out round the ring, every ray both ways because a ray that starts inside a part
    // sees nothing). They are tried in the order you would like to read them, and the first one that touches nothing wins; if none is
    // clean it takes the one that touches least, the body counting ten times the ring (a wire lying on the back plate always has the
    // plate inside the ring's reach, and a hand would lift the wire clear).
    const feel = (f_, b_, c0) => {
      const U = b_.clone().negate(), S = new T.Vector3().crossVectors(f_, U), P = (a, u, s_) => c0.clone().addScaledVector(f_, a).addScaledVector(U, u).addScaledVector(S, s_);
      const a0 = F.a0 * 0.85, a1 = F.a1 * 0.85, s0 = F.s0 * 0.85, s1 = F.s1 * 0.85, am = (a0 + a1) / 2, sm = (s0 + s1) / 2, top = -F.ring - 0.004, bot = -F.len + 0.006; let body = 0, ring = 0;
      // the long feelers start AT the wire, not under the ring: a wall 2 cm from the wire sits inside the ring's reach, and feelers that
      // began below the ring stepped over it and stood the meter up through the roof of the box
      for (const [a, s_] of [[a0, s0], [a0, s1], [a1, s0], [a1, s1], [am, sm]]) body += seg(P(a * 0.5, -0.009, s_ * 0.5), P(a, top, s_)) + seg(P(a, top, s_), P(a, bot, s_));
      for (const u of [top - 0.02, (top + bot) / 2, bot + 0.02]) for (const a of [a0, am, a1]) body += seg(P(a, u, s0), P(a, u, s1));
      return body;
    };
    const dead = performance.now() + 1100;     // the whole search gets under a second, whatever it finds
    const fitAt = (Wx, capMs) => {
      const toCam = eye.clone().sub(Wx.c).normalize();
      const d = Wx.d.clone(); if (d.dot(toCam.clone().addScaledVector(upW, 0.3)) < 0) d.negate();
      const c = toCam.clone().addScaledVector(d, -toCam.dot(d)); if (c.lengthSq() < 1e-4) c.copy(upW).addScaledVector(d, -upW.dot(d)); c.normalize();
      const cands = [];
      for (const sign of [1, -1]) for (const lean of [0.70, 0.35, 0]) {
        const f_ = d.clone().multiplyScalar(sign * Math.cos(lean)).addScaledVector(c, Math.sin(lean)).normalize();
        const e1 = toCam.clone().addScaledVector(f_, -toCam.dot(f_)); if (e1.lengthSq() < 1e-4) e1.copy(upW).addScaledVector(f_, -upW.dot(f_)); e1.normalize();
        const e2 = new T.Vector3().crossVectors(f_, e1);
        for (let k = 0; k < 12; k++) { const t = k * Math.PI / 6, b_ = e1.clone().multiplyScalar(Math.cos(t)).addScaledVector(e2, Math.sin(t)).normalize();
          // Round 82 (Jake: "we don't want these turning into upside down. It's okay if it's a weird angle and we can even kind of hang from
          // the wire"). The top of the screen is the jaw end. Seen from where you stand it may point up, sideways or away from you, never down.
          if (b_.dot(camUp) > 0.15) continue;
          // a screen facing UP can be read by standing taller, one facing down cannot
          cands.push({ f: f_, b: b_, like: f_.dot(toCam) * 2 + f_.dot(upW) * 1.2 + b_.dot(toCam) * 0.6 - b_.dot(upW) * 1.0 }); }
      }
      cands.sort((x, y) => y.like - x.like);
      // The wire does not have to sit in the MIDDLE of the jaw. A clamp left on a wire hangs from it: the wire rests against the inside of
      // the jaw's far end and the whole meter drops away by the jaw's inside radius. Each pose is felt both ways, centred first, then
      // hanging, which is what gets the ring out from under the roof of a box or off the back plate.
      const hang = Math.max(0, F.ring - 0.0125 - Wx.r);     // the jaw bar is 11.6 mm across, so its inside radius is the ring's reach less that
      let pickd = null; const t00 = performance.now();
      search: for (const q of cands) for (const off of [0, hang]) {
        const cR = Wx.c.clone().addScaledVector(q.b, off), ring = ringAt(cR, q.f);
        if (ring >= 10) { if (!pickd || ring + 100 < pickd.touch) pickd = { f: q.f, b: q.b, centre: cR, body: 99, ring, touch: ring + 100 }; if ((performance.now() - t00 > (capMs || 250) || performance.now() > dead)) break search; continue; }
        const body = feel(q.f, q.b, cR), touch = body + ring;
        if (!pickd || touch < pickd.touch) pickd = { f: q.f, b: q.b, centre: cR, body, ring, touch, hung: off > 0 };
        if (body <= 2 || (performance.now() - t00 > (capMs || 250) || performance.now() > dead)) break search;
      }
      return { f: pickd.f, b: pickd.b, centre: pickd.centre, hung: !!pickd.hung, body: pickd.body, ring: pickd.ring, touch: pickd.touch, toCam, ms: Math.round(performance.now() - t00) };
    };
    // A jaw cannot close round a wire where it lies in a duct, flat on the back plate or hard under the roof of the box, and a tech
    // does not try: the clamp goes on where that conductor runs CLEAR. If no way of sitting at the spot you clicked is free of hard
    // parts, the same wire is looked along (spots off its own faces, each given a quick six way feel) and the clamp goes to the
    // clearest, the nearer the better, and is fitted properly there. The reading is that wire's either way.
    // a quick yes or no for a spot: five plain ways of sitting there (body toward you, down, between the two, and either side), centred
    // and hanging. Ten milliseconds, against a quarter second for a full fit, so every spot along a wire can be asked.
    const quickClean = Wx => { const toCam = eye.clone().sub(Wx.c).normalize(), d = Wx.d, pr = v_ => v_.clone().addScaledVector(d, -v_.dot(d));
      const c = pr(toCam), dn = pr(upW.clone().negate()), sd = new T.Vector3().crossVectors(d, c.lengthSq() > 1e-4 ? c : dn), hang = Math.max(0, F.ring - 0.0125 - Wx.r);
      for (const b_ of [c, dn, c.clone().add(dn), sd, sd.clone().negate()]) { if (b_.lengthSq() < 1e-4) continue; b_.normalize(); if (b_.dot(camUp) > 0.15) continue;
        for (const off of [0, hang]) { const cR = Wx.c.clone().addScaledVector(b_, off); if (ringAt(cR, d) < 10 && feel(d, b_, cR) < 10) return true; } }
      return false; };
    let moved = false, pulled = null, fit = fitAt(W);
    // Round 82 (Jake: "the wire's flexible... the wires can be pulled out some too, if needed. Pull the wire out just a little bit, just
    // enough to clamp around, so we can get good readings"). When the wire will not take the meter where it lies, it is pulled out where
    // you clicked, the way a hand hooks a finger behind it: the straight run you clicked (from the bend before to the bend after) humps
    // out 3, 5 or 7 cm, whichever is the least that lets the meter on, in whichever way round the wire is open (toward you first). The
    // hump is a tube of the wire's own material and the stretch of the real wire under it is cut out of the picture with a clip box, so
    // it is ONE wire that bows, not a second wire. It goes back when the meter comes off.
    pullBack();
    let pullWhy = '';
    const tryPull = W0 => {
      if (performance.now() > dead) return null;
      const Pw = wireObj.geometry.attributes.position, v = new T.Vector3(); let tA = 0, tB = 0, offA = -0.09, offB = 0.09;
      for (let i = 0; i < Pw.count; i++) { v.fromBufferAttribute(Pw, i).applyMatrix4(wireObj.matrixWorld).sub(W0.c); const t = v.dot(W0.d); if (Math.abs(t) > 0.09) continue;
        // The straight run you clicked, from its own vertices: a ring ON the line (within the wire's thickness of it) is still the run,
        // the first ring OFF the line is where it bends away. A swept wire may have rings only at its bends, a drawn one every inch: both work.
        const off = v.addScaledVector(W0.d, -t).length();
        if (off <= W0.r * 1.7) { if (t < tA) tA = t; if (t > tB) tB = t; } }
      if (tA > -0.004) tA = offA; if (tB < 0.004) tB = offB;     // no ring that side within reach: a long straight run, take the full 9 cm
      if (tB - tA < 0.045) { pullWhy = 'run ' + (tB - tA).toFixed(3); return null; }
      const e1 = eye.clone().sub(W0.c); e1.addScaledVector(W0.d, -e1.dot(W0.d)); if (e1.lengthSq() < 1e-6) e1.copy(upW).addScaledVector(W0.d, -upW.dot(W0.d)); e1.normalize(); const e2 = new T.Vector3().crossVectors(W0.d, e1);
      const tp = performance.now();
      let blocked = 0, ringed = 0, tried = 0; const why1 = [];
      // which ways is it open round this wire? Twelve ways round it, each sounded out to 14 cm; the most open are tried first
      const ways = [0, 1, 11, 2, 10, 3, 9, 4, 8, 5, 7, 6].map(k => { const t = k * Math.PI / 6, out = e1.clone().multiplyScalar(Math.cos(t)).addScaledVector(e2, Math.sin(t)); let free = 0.14;
        rc.set(W0.c.clone().addScaledVector(out, W0.r * 1.5), out); rc.far = 0.14; const hs = rc.intersectObjects(near, false).filter(x => !/^(wire|lead)_(?!duct)/.test(partName(x.object) || x.object.name || '')); if (hs.length) free = hs[0].distance;
        return { k, out, free: free + 0.02 * Math.cos(t) }; }).sort((x, y) => y.free - x.free).slice(0, 5);     // round 83: ALL the way round the wire, the open side wins, your side breaks a tie (a lead in the corner of a condenser's box only comes out one way)
      for (const wy of ways) for (const h of [0.03, 0.05, 0.07, 0.09]) { if (performance.now() - tp > 600 || performance.now() > dead) break; if (h + 0.02 > wy.free) { blocked++; continue; } const out = wy.out, k = wy.k;
        if (seg(W0.c.clone().addScaledVector(out, W0.r * 1.5), W0.c.clone().addScaledVector(out, h + 0.01)) >= 10) { blocked++; continue; }     // something solid is in the way of pulling it that way
        const W1 = { c: W0.c.clone().addScaledVector(out, h), d: W0.d, r: W0.r };
        if (!quickClean(W1)) { ringed++; continue; }
        tried++; const f1 = fitAt(W1); why1.push(h + '/' + k + ':b' + f1.body + 'r' + f1.ring);
        if (f1.body < 10 && f1.ring < 10) return { W: W1, fit: f1, out, h, tA, tB, from: W0 }; }
      pullWhy = 'blocked ' + blocked + ' ringed ' + ringed + ' tried ' + tried + ' ' + why1.join(' '); return null;
    };
    if (fit.body >= 10 || fit.ring >= 10) { const pl = tryPull(W); if (pl) { pulled = pl; W = pl.W; fit = pl.fit; } }
    if (!pulled && (fit.body >= 10 || fit.ring >= 10)) {
      // along the same wire: spots off its own faces, NEAREST the click first, each given a real (short) fit; the first clean one wins.
      // If none is clean as it lies, the nearest few are tried pulled out.
      const P = wireObj.geometry.attributes.position, I = wireObj.geometry.index, nT = Math.floor((I ? I.count : P.count) / 3), step = Math.max(1, Math.floor(nT / 24));
      const v = i => new T.Vector3().fromBufferAttribute(P, i), spots = [], tq = performance.now();
      for (let t = 0; t < nT && performance.now() < dead; t += step) { const a = I ? I.getX(t * 3) : t * 3, b_ = I ? I.getX(t * 3 + 1) : t * 3 + 1, c_ = I ? I.getX(t * 3 + 2) : t * 3 + 2, pa = v(a), pb = v(b_), pc = v(c_);
        const nrm = pb.clone().sub(pa).cross(pc.clone().sub(pa)); if (nrm.lengthSq() < 1e-12) continue; nrm.normalize();
        const cw = pa.clone().add(pb).add(pc).multiplyScalar(1 / 3).applyMatrix4(wireObj.matrixWorld), Wx = wireLine(wireObj, cw, { face: { a, b: b_, c: c_, normal: nrm }, point: cw }); if (Wx) spots.push(Wx); }
      spots.sort((x, y) => x.c.distanceTo(W.c) - y.c.distanceTo(W.c));
      for (const Wx of spots) { if (performance.now() - tq > 500 || performance.now() > dead) break; if (!quickClean(Wx)) continue; const f2 = fitAt(Wx); if (f2.body < 10 && f2.ring < 10) { W = Wx; fit = f2; moved = true; break; } }
      if (fit.body >= 10 || fit.ring >= 10) for (const Wx of spots.filter((_, i) => i % 3 === 0)) { if (performance.now() > dead) break;     // every third spot, nearest first: the near ones share the clicked spot's trouble (the same duct), so reach along the whole wire
        const pl = tryPull(Wx); if (pl) { pulled = pl; W = pl.W; fit = pl.fit; moved = true; break; } }
    }
    // nowhere on this wire takes the meter without the body going through something hard: it does not go. A tech would not force it either
    if (fit.body >= 10 || fit.ring >= 20) { rec.clampFit = { noRoom: true, body: fit.body, ring: fit.ring, pullWhy }; return; }
    if (pulled) pullOut(wireObj, pulled);
    const f = fit.f, b = fit.b; rec.clampFit = { pulled: pulled ? pulled.h : 0, hung: fit.hung, upright: +(-b.dot(camUp)).toFixed(2), moved, body: fit.body, ring: fit.ring, touch: fit.touch, facing: +f.dot(fit.toCam).toFixed(2), ms: fit.ms };
    const Mm = new T.Matrix4().makeBasis(F.f, F.up, new T.Vector3().crossVectors(F.f, F.up));
    const Mw = new T.Matrix4().makeBasis(f, b.clone().negate(), new T.Vector3().crossVectors(f, b.clone().negate()));
    const q1 = new T.Quaternion().setFromRotationMatrix(Mw.multiply(Mm.transpose()));
    const p1 = fit.centre.clone().sub(F.c.clone().applyQuaternion(q1));
    if (meterObj.parent !== scene) { scene.attach(meterObj); meterObj.traverse(x => { x.layers.set(0); if (/^lead_/.test(x.name || '')) x.visible = false; }); }     // the test leads are unplugged for an amp reading     // out of the overlay pass: it is in the room now, behind and in front of things
    const p0 = meterObj.position.clone(), q0 = meterObj.quaternion.clone(), s0 = meterObj.scale.x, t0 = performance.now(), me = meterObj;
    // it backs off the conductor toward you first, so the open jaw comes ON from the side instead of passing through the wire
    const pm = p1.clone().addScaledVector(b, 0.05);
    if (clampTimer) clearInterval(clampTimer);
    clampOn = rec;
    clampTimer = setInterval(() => {
      if (meterObj !== me) { clearInterval(clampTimer); clampTimer = null; return; }
      const k = Math.min(1, (performance.now() - t0) / 900), e = x => x * x * (3 - 2 * x);
      const ka = e(Math.min(1, k / 0.6)), kb = e(Math.min(1, Math.max(0, (k - 0.6) / 0.25))), kc = Math.min(1, Math.max(0, (k - 0.85) / 0.15));
      me.position.copy(p0).lerp(pm, ka).lerp(p1, kb); me.quaternion.copy(q0).slerp(q1, ka); me.scale.setScalar(s0 + (1 - s0) * ka);
      jawSet(k < 0.85 ? Math.min(1, k / 0.25) : 1 - kc);
      if (k >= 1) { clearInterval(clampTimer); clampTimer = null; }
    }, 16);
  }
  // a test hook: clamp a conductor's mesh at a spot along it (frac 0 to 1, by height, of the faces turned toward you), as a click would
  function clampTest(mesh, frac) {
    if (!meter || !mesh || !mesh.geometry) return null; mesh.updateMatrixWorld(true);
    const P = mesh.geometry.attributes.position, I = mesh.geometry.index, nT = Math.floor((I ? I.count : P.count) / 3), eye = camera.getWorldPosition(new T.Vector3()), out = [];
    for (let t = 0; t < nT; t++) { const a = I ? I.getX(t * 3) : t * 3, b = I ? I.getX(t * 3 + 1) : t * 3 + 1, c = I ? I.getX(t * 3 + 2) : t * 3 + 2;
      const pa = new T.Vector3().fromBufferAttribute(P, a), pb = new T.Vector3().fromBufferAttribute(P, b), pc = new T.Vector3().fromBufferAttribute(P, c);
      const n = pb.clone().sub(pa).cross(pc.clone().sub(pa)); if (n.lengthSq() < 1e-14) continue; n.normalize();
      const cw = pa.add(pb).add(pc).multiplyScalar(1 / 3).applyMatrix4(mesh.matrixWorld);
      if (n.clone().transformDirection(mesh.matrixWorld).dot(eye.clone().sub(cw).normalize()) > 0.6) out.push({ a, b, c, n, cw }); }
    if (!out.length) return null; out.sort((x, y) => x.cw.y - y.cw.y); const h = out[Math.min(out.length - 1, Math.floor(out.length * (frac || 0.5)))];
    clampLast = null; const msg = meterClick(mesh, { object: mesh, point: h.cw, face: { a: h.a, b: h.b, c: h.c, normal: h.n } });
    return { msg, fit: clampLast };
  }
  function clampToHand() {
    if (!meterObj) return; clampStop(); jawSet(0);
    if (meterObj.parent !== camera) { camera.add(meterObj); meterObj.traverse(x => { x.layers.set(1); if (/^lead_/.test(x.name || '') && !/_cap$/.test(x.name)) x.visible = true; }); }
    meterPose(meterObj);
  }
  function meterClick(o, hit) {
    // the dial and the buttons on the meter in your hand are not test points
    const dn = partName(o) || base(o.name);
    if (/^dial|^knob|^shell|^holster|^button|^jack/.test(dn) && meterObj && isDescendant(o, meterObj)) return meterDial(1);
    const p = pointFor(o, hit && hit.point ? hit.point : null);
    const rec = { nm: p.nm, p: p.p, why: p.why, o, at: hit && hit.point ? hit.point.clone() : null, hit: hit && hit.face ? hit : null };
    if (meter.kind === 'amps') meter.a = rec;
    else if (!meter.a || (meter.a && meter.b)) { meter.a = rec; meter.b = null; }
    else meter.b = rec;
    meterLeads(); showMeter();
    if (meter.kind === 'amps') { const r = readAmps(o);
      // it only goes out to something a clamp can go round. A click that lands on the box or a device keeps it in your hand and says so
      if (r.text === 'OL') { if (clampOn) clampToHand(); meter.a = null; showMeter(); return 'The clamp goes round ONE conductor. That is ' + pretty(p.nm) + ', ' + r.note + '. Click a wire'; }
      if (meter.fn === 'amps' || meter.fn === 'adc') clampGo(rec); clampLast = rec.clampFit || null;
      if (rec.clampFit && rec.clampFit.notWire) { if (clampOn) clampToHand(); meter.a = null; showMeter(); return rec.clampFit.thick <= 0.03 && rec.clampFit.width <= 0.03 ? 'That bit of ' + pretty(p.nm) + ' is too short to get the jaw round. Clamp the same wire further along.' : 'The jaw goes round a wire, not round the ' + pretty(p.nm) + '. Clamp one of the wires on it.'; }
      if (rec.clampFit && rec.clampFit.noRoom) { if (clampOn) clampToHand(); meter.a = null; showMeter(); return 'There is no room to get the jaw round ' + pretty(p.nm) + ' anywhere along it without the meter going through something: it runs in a duct or tight against the box. Clamp the same circuit on a wire that runs clear.'; }
      { if (clampOn === rec) return clampLine(r); const fit = rec.clampFit, tip = (fit && fit.pulled ? ' The wire is pulled out a little, just enough to get the jaw round it.' : '') + (fit && fit.moved ? ' It went on where that wire runs clear: a jaw cannot close round a wire in a duct or flat on the plate.' : '') + (fit && fit.facing < 0.25 ? ' The screen faces away from where you stand: stand taller or step round it, or Read it close.' : ''); return 'clamped on ' + pretty(p.nm) + ': ' + r.text + '. ' + r.note + tip; } return 'clamped on ' + pretty(p.nm) + ': ' + r.text + '. ' + r.note; }
    if (meter.a && meter.b) { const r = readVolts(meter.a, meter.b); return 'red on ' + pretty(meter.a.nm) + ', black on ' + pretty(meter.b.nm) + ': ' + r.text + '. ' + r.note; }
    return 'red lead on ' + pretty(p.nm) + ' (' + p.why + '). Now click where the black one goes';
  }
  // round 77: a clamp left on a conductor keeps reading, so you can throw the HOA and WATCH the amps come up and settle
  setInterval(() => { if (meter && meter.kind === 'amps' && meter.a) { try { showMeter(); } catch (e) {} } }, 250);
  function meterDown() {
    meter = null; meterUp = false; clampStop();
    if (meterObj) { if (meterObj.parent) meterObj.parent.remove(meterObj); meterObj = null; }
    for (const l of leadLines) { scene.remove(l); if (l.geometry) l.geometry.dispose(); }
    leadLines = [];
    for (const nm of ['lead_red_probe', 'lead_black_probe']) { const p = scene.getObjectByName(nm); if (p && p.userData.meterPart) scene.remove(p); }
    setTool('look'); showMeter(); meterButtons();
  }
  function takeMeter(kind) {
    meter = { kind, a: null, b: null, fn: kind === 'volts' ? 'vac' : 'amps' }; setTool(kind === 'volts' ? 'meter' : 'clamp');
    meterInHand(kind).then(() => { meterSetFn(kind === 'volts' ? 'vac' : 'amps'); showMeter(); meterButtons(); });
    meterLeads(); showMeter();
    return kind === 'volts' ? 'multimeter in hand: click where the red lead goes, then where the black one goes'
      : 'clamp meter in hand: click a conductor and the meter goes out and clamps round it';
  }
  let tool = 'look';
  // Round 21 (Jake: "the first obvious layer: cabinet doors open, the garbage disposal makes a cutaway, the pipe makes a cutaway, riser
  // lids come off, all on the first click. It's when something else needs to function: Elevation takes you zoomed in on the side,
  // and the run tool makes something actually run"). So Look is doors, lids, covers, plugs, cutaways and the handles; Work runs.
  const TOOL_HINT = { meter: 'Multimeter: click where the red lead goes, then where the black one goes, and it reads what is between them',
                      clamp: 'Clamp meter: click a conductor and the meter goes out and clamps round it',
                      grab: 'Pliers: click a lead to pull it off its tab and click a tab to put it back. Kill the power and discharge the capacitor first, or it will teach you why',
                      apart: 'Take apart: click a part of a unit and it comes out in front of you, turning, so you can look it over from every side; click again (or Put it back) and it goes back where it was',
                      look: 'Look: click a part. Doors, lids, covers and plugs come off, a part or a pipe cuts open, handles and switches work',
    elevation: 'Elevation: click a fixture or a unit to pull it up square on', cutaway: 'Cutaway', remove: 'Remove',
    work: 'Run: click a machine or a fixture to run it and watch its water or air; click the sewer line to run water into the tank and watch the yard system work' };
  function setTool(t) { tool = t; for (const b of document.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === t); if (t !== 'look') { labelEl.textContent = TOOL_HINT[t]; labelEl.style.display = 'block'; } }     // round 32: no tool row; the click is the tool and the panel is the rest
  for (const b of document.querySelectorAll('[data-tool]')) b.onclick = () => setTool(b.dataset.tool);
  const isControl = o => /handle|lever|knob|switch|button|hoa|dial|trip|float|stop_|toggle|breaker|thermostat|tstat|head$|^cartridge$|^(blower|blower_pad|blower_internals|compressor|compressor_pad|air_pump|pump_pad|pump_cover|pump_internals|pump)$|^(svc_|bw_|carbon_|riser_tube)/.test(partName(o) || '');
  // Round 27 (Jake: the thermostat needs an ability to set numbers up and down): the set point is counted on the page and written on the
  // stat's screen with a canvas texture; the model's own 72 digits go away the first time a button is pressed
  // ---------------------------------------------------------------- the thermostats (round 45)
  // Jake: "we need to have different thermostats, the ecobee, the Nest, a programmable one, and the settings all need to actually work."
  // Each stat's display is built from real seven segment pieces named head_digit_<set|now>_<digit>_<a..g>, so the page lights the
  // segments a number actually uses. The controls carry the names the builder gave them, and the house reacts: calling for heat or cool
  // runs the unit that would answer the call.
  const SEG7 = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgecd', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
  function statDigits(inst) {
    if (inst.userData.segs) return inst.userData.segs;
    const segs = {};
    inst.traverse(o => { const m = /^head_digit_(set|now)_(\d)_([a-g])$/.exec(o.name || ''); if (m) segs[m[1] + m[2] + m[3]] = o; });
    inst.userData.segs = segs; return segs;
  }
  function statShow(inst, kind, value) {
    const segs = statDigits(inst); const txt = String(Math.max(0, Math.min(99, Math.round(value)))).padStart(2, '0');
    for (let d = 0; d < 2; d++) {
      const on = SEG7[+txt[d]] || '';
      for (const ch of 'abcdefg') { const o = segs[kind + d + ch]; if (o) o.visible = on.includes(ch); }
    }
  }
  function statState(inst) {
    if (!inst.userData.stat) {
      let cfg = null; inst.traverse(o => { if (!cfg && /^stat_config$/.test(o.name || '')) cfg = o; });
      const u = (cfg && cfg.userData) || {};
      inst.userData.stat = { set: 72, now: 70, mode: 'heat', fan: 'auto', hold: false, lo: +(u.set_min || 50), hi: +(u.set_max || 90) };
      statShow(inst, 'set', 72); statShow(inst, 'now', 70);
    }
    return inst.userData.stat;
  }
  function statCall(inst) {
    // what the stat is asking the house for, and the unit that answers it
    const st = statState(inst);
    if (st.mode === 'off') return 'off';
    if (st.mode !== 'cool' && st.set > st.now) return 'heat';
    if (st.mode !== 'heat' && st.set < st.now) return 'cool';
    return 'satisfied';
  }
  function statControl(inst, what) {
    const st = statState(inst);
    if (what === 'up' || what === 'down') { st.set = Math.max(st.lo, Math.min(st.hi, st.set + (what === 'up' ? 1 : -1))); statShow(inst, 'set', st.set); }
    else if (what === 'mode') { const order = ['heat', 'cool', 'auto', 'off']; st.mode = order[(order.indexOf(st.mode) + 1) % order.length]; }
    else if (what === 'fan') { st.fan = st.fan === 'auto' ? 'on' : 'auto'; }
    else if (what === 'hold' || what === 'run') { st.hold = what === 'hold'; }
    else if (what === 'schedule') { st.sched = !st.sched; }
    const call = statCall(inst);
    const runs = [];
    if (call === 'heat' || call === 'cool' || st.fan === 'on') {
      for (const u of equip.children) {
        const md = u.userData.model || '';
        if (/air_handler|furnace|package/.test(md)) { const c = unitRunClip(u); if (c) runs.push(pretty(md)); }     // the mini split has its own stat in the bedroom, this one does not call it
        if (call === 'cool' && /condenser/.test(md)) { const c = unitRunClip(u); if (c) runs.push(pretty(md)); }
      }
    }
    return 'set ' + st.set + ', now ' + st.now + ', ' + st.mode + ', fan ' + st.fan + (st.hold ? ', holding' : '')
      + ', calling for ' + call + (runs.length ? ' (' + runs.join(' and ') + ' running)' : '');
  }
  const STAT_CTL = { head_ctl_up: 'up', head_ctl_down: 'down', head_ctl_mode: 'mode', head_ctl_fan: 'fan', head_ctl_schedule: 'schedule', head_ctl_hold: 'hold', head_ctl_run: 'run', head_ctl_set: 'set', head_ctl_press: 'press', head_ctl_menu: 'schedule', head_ctl_day: 'schedule', head_ctl_system: 'mode' };
  function statSet(inst, d) {
    inst.userData.setpoint = Math.max(50, Math.min(90, (inst.userData.setpoint || 72) + d));
    let scr = null, sp = null; inst.traverse(o => { if (!o.isMesh) return; const p = partName(o); if (p === 'stat_screen') scr = o; if (p === 'stat_setpoint') sp = o; });
    if (sp) sp.visible = false;
    if (scr) {
      // a plane on the screen's face carries the number (a box's own UVs spread the texture over six faces)
      if (!inst.userData.statCanvas) { const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; inst.userData.statCanvas = cv; const tex = new T.CanvasTexture(cv); inst.userData.statTex = tex; const pl = new T.Mesh(new T.PlaneGeometry(0.054, 0.030), new T.MeshBasicMaterial({ map: tex })); pl.position.set(0, 0, 0.0025); scr.add(pl); }
      const cv = inst.userData.statCanvas, g = cv.getContext('2d'); g.fillStyle = '#a9c39d'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#12160f'; g.font = 'bold 46px monospace'; g.textAlign = 'center'; g.fillText(String(inst.userData.setpoint), 64, 50); inst.userData.statTex.needsUpdate = true;
    }
    return 'thermostat set to ' + inst.userData.setpoint;
  }
  // Round 30 (Jake: "a function that's like take apart, so we can go up to the unit and click that part, pull it out, a way to 3D look at
  // it in front of us, and then it goes back in"). The part leaves its unit and hangs in front of the camera on a pivot that turns,
  // centred on its own bounding box, small parts scaled up so a screw reads; Put it back returns it to its parent with the matrix it had.
  let held = null;
  // Round 31 (Jake: "we should be able to pull the spray pump out"): whole=true takes the WHOLE unit (the placed model) out instead of
  // the one mesh, if it is under 2.4 m across: the filter, the pump tank's pump is a part but the spray pump filter is a unit, the outlet.
  // Round 35 (Jake: "several of the take it out features are not taking the entire unit out; the spray filter should take the entire
  // unit out"): the small add ons have no part worth holding on its own, so Take it out on any of their parts is the whole unit.
  // (round 109: the smoke test's kit and plug are worked by tapping them in the test's order, never from the panel's Run and Open rows;
  // and the three new models' own explode clips are left to the page's exploded view, which every unit already has under Take apart)
  const NO_CLIPS = { spray_pump_filter: /^filter_pull$/, smoke_test_kit: /^(blower_run|fog_on|fluid_empty|explode)$/, test_plug: /^(plug_inflate|plug_out|plug_leaking|explode)$/, air_admittance_valve: /^explode$/ };     // clips the panel never offers, by model
  const WHOLE_UNITS = /^(spray_pump_filter|outlet_surge|hvac_surge|easystart|whole_house_spd|flo_shutoff|sweet_air|atu_blower_outlet|thermostat|water_filter)/;
  function wholeOnly(o) { const inst = o && (o.userData.inst || (o.parent === equip ? o : null)); return !!(inst && WHOLE_UNITS.test(inst.userData.model || '')); }
  // ---------------------------------------------------------------- exploded view (round 45)
  // Jake: "I think we need a tool or something that makes an exploded view where if I click on the item it just pulls it all out. It
  // doesn't get removed so you can't see it, but it pulls the handle off, it pulls the trim piece off, it pulls the cartridge out, and
  // it's all where you can just see it all before it then goes back together, so a technician that's in here training can see the parts."
  //
  // Order comes from explode.json where the model ships one (part, direction, distance and why), which is service order. Where it does
  // not, the parts a technician takes off are read off interactions.json (anything that unclips, pulls or comes aside) and ordered
  // outside in, each one pulled along the line from the unit's core to where it sits. Nothing is deleted: every part is still there,
  // spaced out and named, and Put it together walks it back.
  let EXPLODE = {};
  let blown = null;
  const SERVICE = /handle|lever|trim|escutcheon|cap$|cover|index|screw|set_screw|bonnet|packing|retainer|clip|cartridge|stem|seat|spring|aerator|nut$|washer|filter|element|thermostat|anode|element_cover|door|panel|plate$/;
  function explodeParts(inst) {
    const model = inst.userData.model || ''; const table = (INTER && INTER.models[model]) || {};
    const spec = EXPLODE[model] || EXPLODE[(model || '').replace(/\.glb$/, '')] || null;
    const byName = new Map();
    inst.traverse(o => { if (!o.isMesh || !o.visible) return; const p = partName(o); if (!byName.has(p)) byName.set(p, []); byName.get(p).push(o); });
    const out = [];
    if (spec && spec.length) {
      for (const e of spec) { const ms = byName.get(e.part); if (ms) out.push({ part: e.part, meshes: ms, dir: e.dir ? new T.Vector3(e.dir[0], e.dir[1], e.dir[2]) : null, mm: e.mm || 60, why: e.why || '', of: e.of || null, spec: true }); }
      if (out.length) return out;
    }
    for (const [p, ms] of byName) {
      const a = table[p];
      const wanted = (a && /^clip:|^aside$|^pull$/.test(a.look || '')) || SERVICE.test(p);
      if (!wanted) continue;
      out.push({ part: p, meshes: ms, dir: null, mm: 60, why: (a && a.note) || '' });
    }
    return out;
  }
  function explodeUnit(inst) {
    if (blown) return unexplode();
    if (!inst || inst.parent !== equip) return 'click the unit itself, or a part of it, to take it apart';
    const items = explodeParts(inst);
    if (!items.length) return pretty(inst.userData.model) + ': nothing on this one comes apart';
    scene.updateMatrixWorld(true);
    const ub = new T.Box3().setFromObject(inst); const core = ub.getCenter(new T.Vector3()); const reach = Math.max(0.16, ub.getSize(new T.Vector3()).length() * 0.28);
    const list = items.map(it => {
      const bb = new T.Box3(); for (const m of it.meshes) bb.expandByObject(m);
      const c = bb.getCenter(new T.Vector3());
      let dir = it.dir ? it.dir.clone().normalize() : c.clone().sub(core);
      if (dir.lengthSq() < 1e-6) dir = new T.Vector3(0, 1, 0);
      dir.normalize();
      return { ...it, c, dir, out: bb.distanceToPoint(core) };
    });
    if (!list.every(it => it.spec)) list.sort((a, b) => b.out - a.out);     // a model that ships explode.json already has them in service order
    // A part the model lists with a distance uses it. A part that hangs on another part (a screw on an escutcheon, a cap on a handle)
    // is a CHILD in the scene, so it already travels with its host: it only moves the difference, or it flies twice as far.
    const stepOf = {};
    list.forEach((it, i) => { stepOf[it.part] = it.spec ? it.mm / 1000 : reach * (0.55 + i * 0.42); });
    const held_ = list.map((it, i) => {
      let step = stepOf[it.part];
      if (it.of && stepOf[it.of] !== undefined) step = Math.max(0.005, step - stepOf[it.of]);
      return it.meshes.map(m => {
        const rec = { m, home: m.position.clone(), to: null, el: null, part: it.part };
        const lp = m.parent; const wdir = it.dir.clone();
        const local = wdir.clone().applyQuaternion(lp.getWorldQuaternion(new T.Quaternion()).invert()).multiplyScalar(step);
        rec.to = m.position.clone().add(local);
        return rec;
      });
    }).flat();
    for (const rec of held_) {
      const el = document.createElement('div'); el.className = 'xlab'; const xl = plainPart(rec.m.userData.pack || inst.userData.pack || '', rec.part).split(/[:,]\s|\.\s/)[0]; el.textContent = xl.length > 40 ? capFirst(pretty(rec.part)) : xl; document.body.appendChild(el); rec.el = el;
    }
    blown = { inst, recs: held_, t: 0, dir: 1, names: list.map(l => l.part) };
    return pretty(inst.userData.model) + ': coming apart, ' + list.length + ' parts, outside in. Take it apart again or Esc puts it together';
  }
  function unexplode() {
    if (!blown) return 'nothing is apart';
    const nm = pretty(blown.inst.userData.model); blown.dir = -1;
    return nm + ': going back together';
  }
  function stepExplode(dt) {
    if (!blown) return;
    blown.t = Math.max(0, Math.min(1, blown.t + blown.dir * dt * 1.6));
    const k = blown.t * blown.t * (3 - 2 * blown.t);
    for (const r of blown.recs) {
      r.m.position.lerpVectors(r.home, r.to, k);
      if (!r.el) continue;
      if (blown.t < 0.25 || ball) { r.el.style.display = 'none'; continue; }
      const p = r.m.getWorldPosition(new T.Vector3()).project(camera);
      const on = p.z < 1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1;
      r.el.style.display = on ? 'block' : 'none';
      if (on) { r.el.style.left = ((p.x * 0.5 + 0.5) * innerWidth) + 'px'; r.el.style.top = ((-p.y * 0.5 + 0.5) * innerHeight) + 'px'; }
    }
    if (blown.dir < 0 && blown.t <= 0) {
      for (const r of blown.recs) { r.m.position.copy(r.home); if (r.el && r.el.parentNode) r.el.parentNode.removeChild(r.el); }
      blown = null;
    }
  }
  function takeApart(o, whole, partOnly) {
    if (!partOnly && !whole && wholeOnly(o)) whole = true;     // round 39: View wants the part itself even on an add on that comes out whole
    let t = o; if (whole) t = (o && o.userData.inst) || unitOf(o);
    if (!t || (t.isMesh && !t.userData.inst) || (!t.isMesh && t.parent !== equip && !(partOnly && unitOf(t)))) return (o ? partName(o) : 'nothing') + ': only a part of a placed unit, or a whole unit, comes apart';
    if (held) { if (held.obj === t) return putBack(); putBack(); }
    if (!camera.parent) scene.add(camera);
    let c, r; const name = t.isMesh ? partName(t) : (t.parent === equip ? pretty(t.userData.model) : (partName(t) || t.name));
    if (t.isMesh) { const g = t.geometry; if (!g.boundingBox) g.computeBoundingBox(); c = g.boundingBox.getCenter(new T.Vector3()); r = g.boundingBox.getSize(new T.Vector3()).length() / 2 || 0.05; }
    else { const wb = new T.Box3().setFromObject(t); const size = wb.getSize(new T.Vector3()).length(); if (size > 2.4) return name + ': too big to hold, take it apart a piece at a time'; c = wb.getCenter(new T.Vector3()).applyMatrix4(t.matrixWorld.clone().invert()); r = size / 2; }
    const sc = Math.min(4, Math.max(1, 0.12 / r)); const dist = 0.30 + Math.min(0.85, r * sc * 2.6);     // never further than arm's reach: a whole unit 1.7 m out was inside the ground
    held = { obj: t, parent: t.parent, matrix: t.matrix.clone(), auto: t.matrixAutoUpdate, pivot: new T.Group(), name, inst: t.isMesh ? t.userData.inst : (t.parent === equip ? t : unitOf(t)), r, sc };
    held.pivot.position.set(0, -0.02, -dist); camera.add(held.pivot);
    held.pivot.add(t); t.matrixAutoUpdate = true; t.matrix.identity(); t.position.copy(c).negate().multiplyScalar(sc); t.quaternion.identity(); t.scale.setScalar(sc); t.updateMatrix();
    return name + ': out, turning in front of you' + (sc > 1.01 ? ' (' + sc.toFixed(1) + 'x)' : '') + '. Click again or Put it back to return it';
  }
  // Round 39 (Jake: "a double click on a board should zoom into the whole page, a view button that pulls it to the page at the right
  // ratio, so we can see the detail"): the part comes in front of the camera like Take it out, but at the distance where its bounding
  // sphere fills 80 percent of the view, on a dark card, and it does not turn. Esc, a click, or Put it back returns it.
  let viewCard = null;
  // a multi material board loads as a group control_board with children control_board_1..8: the part is the group, not one primitive
  function partRoot(o) { const p = o && o.parent; if (o && o.isMesh && p && p.isGroup && p !== o.userData.inst && p.name && o.name === p.name + '_' + o.name.slice(p.name.length + 1) && /^\d+$/.test(o.name.slice(p.name.length + 1))) return p; return o; }
  // Round 42 (Jake: "it really should be brought up centre and also show the wires coming in and going out; any time something comes out by
  // double clicking, the whole thing comes out"): View no longer lifts the part out of its unit. It builds a copy in front of the camera of the
  // part (the whole group of a multi material part) plus every mesh of the unit that is fitted or wired to it (touching it within 2 cm: the
  // leads, the harness, the connectors, the cord, the stub), centred on the lot and sized to the view. The unit is untouched behind the card.
  const ATTACHED = /wir(e|ing)|harness|lead|cable|cord|connector|plug|terminal|whip|conduit|tube|hose|union|nut|stub|tail|clip|strap|grip/;
  function viewPart(o) {
    if (held) putBack();
    if (!camera.parent) scene.add(camera);     // children of the camera only draw when the camera is in the scene
    const root = partRoot(o); const inst = root.userData.inst || unitOf(root) || null; scene.updateMatrixWorld(true);
    const items = []; root.traverse(m => { if (m.isMesh && m.visible) items.push(m); });
    if (!items.length) return (partName(o) || o.name) + ': nothing to view';
    const rb = new T.Box3(); items.forEach(m => rb.expandByObject(m));
    const near = rb.clone().expandByScalar(0.02); const diag = rb.getSize(new T.Vector3()).length();
    if (inst) inst.traverse(m => {
      if (!m.isMesh || !m.visible || items.includes(m) || m.userData.isStream) return;
      const b = new T.Box3().setFromObject(m); if (!b.intersectsBox(near)) return;
      const nm = partName(m) || m.name || ''; if (/^(water|flow_|bubbles|qa_|ctx_)/.test(nm)) return;
      const bd = b.getSize(new T.Vector3()).length();
      if (!ATTACHED.test(nm) && bd > diag * 0.12) return;     // what is wired or fitted to it, or a small fitting on it; not the burner or blower beside it
      if (bd > Math.max(0.8, diag * 2.2)) return;     // nor a feed that runs off to the house: it would shrink the part to nothing
      items.push(m);
    });
    const inv = root.matrixWorld.clone().invert(); const G = new T.Group(); const lb = new T.Box3(), tb = new T.Box3(); const nRoot = (() => { let n = 0; root.traverse(m => { if (m.isMesh && m.visible) n++; }); return n; })(); const cents = [];
    items.forEach((m, i_) => {
      const c = new T.Mesh(m.geometry, m.material); c.matrixAutoUpdate = false; c.matrix.multiplyMatrices(inv, m.matrixWorld); c.frustumCulled = false; G.add(c);
      if (i_ >= nRoot) return;     // centred and sized on the part itself; its wires run out toward the edges of the card
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); tb.copy(m.geometry.boundingBox).applyMatrix4(c.matrix); if (!isFinite(tb.min.x)) return; lb.union(tb);
      cents.push(tb.getCenter(new T.Vector3()));
    });
    // the median of its pieces' centres: where the part's detail is (the board's components), not halfway up a bracket on its plate
    const med = a_ => { const v = a_.slice().sort((p_, q_) => p_ - q_); return v.length ? v[Math.floor(v.length / 2)] : 0; };
    const ctr = cents.length ? new T.Vector3(med(cents.map(v => v.x)), med(cents.map(v => v.y)), med(cents.map(v => v.z))) : lb.getCenter(new T.Vector3()); const ext = lb.getSize(new T.Vector3()).multiplyScalar(0.5 * (items.length > nRoot ? 1.2 : 1.0));
    const sc = Math.min(4, Math.max(1, 0.12 / Math.max(ext.length(), 0.01)));
    const pivot = new T.Group(); G.position.copy(ctr).negate(); pivot.add(G); pivot.scale.setScalar(sc); camera.add(pivot);
    const name = partName(root) || pretty(root.name); const extras = items.length - (() => { let n = 0; root.traverse(m => { if (m.isMesh && m.visible) n++; }); return n; })();
    held = { view: true, pivot, obj: root, name, sc, r: ext.length(), inst, info: infoEl && infoEl.style.display };
    if (infoEl) infoEl.style.display = 'none';     // centred: the panel would sit over the right of it
    const fov = camera.fov * Math.PI / 180;
    const asp = camera.aspect > 0 ? camera.aspect : (innerWidth / innerHeight || 1.78);     // a hidden pane had the camera at NaN aspect before its first resize
    const ex = ext.x * sc, ey = ext.y * sc, ez = ext.z * sc; const r = Math.max(ez, 0.02);
    let dist = Math.max(0.2, Math.max(ex / asp, ey) / ((/board|pcb/i.test(name) ? 0.97 : 0.9) * Math.tan(fov / 2)) + ez); if (!isFinite(dist)) dist = 0.6;
    pivot.position.set(0, 0, -dist);
    if (!viewCard) { viewCard = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ color: 0x1a1d22, transparent: true, opacity: 0.92, depthWrite: false })); viewCard.name = 'view_card'; scene.traverse(x => { if (x.isLight) x.layers.enable(1); }); }
    const dc = dist + r + 0.05; const h = 2 * dc * Math.tan(fov / 2) * 1.6; viewCard.scale.set(h * asp, h, 1); viewCard.position.set(0, 0, -dc); camera.add(viewCard);
    pivot.traverse(x => x.layers.set(1)); viewCard.layers.set(1);
    return name + (extras > 0 ? ' with what connects to it' : '') + ': in view. Esc or click to put it back';
  }
  function viewPartOld(o) {
    const m = takeApart(partRoot(o), false, true); if (!held) return m;
    const fov = camera.fov * Math.PI / 180; held.view = true;
    // the part's extents along its own axes, which are the screen's axes now (it sits unturned under the camera): the distance where the
    // wider of the two fills 80 percent of the view, not the bounding sphere (that left a board at half size). Local matrices only: the
    // world matrices were NaN on the first View after a load (the camera had just joined the scene) and the part vanished
    const lb = new T.Box3(); const _tb = new T.Box3(); const _M = new T.Matrix4();
    held.obj.traverse(m => { if (!m.isMesh || !m.visible) return; const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox(); _M.identity(); for (let p = m; p && p !== held.obj; p = p.parent) _M.premultiply(p.matrix); _tb.copy(g.boundingBox).applyMatrix4(_M); lb.union(_tb); });
    const cx = -held.obj.position.x / held.sc, cy = -held.obj.position.y / held.sc, cz = -held.obj.position.z / held.sc;
    const ex = Math.max(Math.abs(lb.min.x - cx), Math.abs(lb.max.x - cx)) * held.sc, ey = Math.max(Math.abs(lb.min.y - cy), Math.abs(lb.max.y - cy)) * held.sc, ez = Math.max(Math.abs(lb.min.z - cz), Math.abs(lb.max.z - cz)) * held.sc;
    const asp = camera.aspect > 0 ? camera.aspect : (innerWidth / innerHeight || 1.78);     // a hidden pane had the camera at NaN aspect before its first resize
    const r = Math.max(ez, 0.02); let dist = Math.max(0.2, Math.max(ex / asp, ey) / ((/board|pcb/i.test(held.name) ? 0.97 : 0.9) * Math.tan(fov / 2)) + ez); if (!isFinite(dist)) dist = 0.6;     // round 40 (Jake: boards even closer)
    held.pivot.position.set(0, 0, -dist);
    if (!viewCard) { viewCard = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ color: 0x1a1d22, transparent: true, opacity: 0.92, depthWrite: false })); viewCard.name = 'view_card'; scene.traverse(x => { if (x.isLight) x.layers.enable(1); }); }
    const dc = dist + r + 0.05; const h = 2 * dc * Math.tan(fov / 2) * 1.6; viewCard.scale.set(h * asp, h, 1); viewCard.position.set(0, 0, -dc); camera.add(viewCard);
    held.pivot.traverse(x => x.layers.set(1)); viewCard.layers.set(1);
    return held.name + ': in view. Esc or click to put it back';
  }
  // Round 43 (Jake: "if there's a drain I want to be a ball through the drain: click the toilet, the sink, the shower drain, any drain, go
  // in, and I don't fall, I just roll; W and S to go and back up; I go until wherever the end of the drain is, the septic system, seeing
  // the view from inside the pipe"). drains.json (build_pipes.py, after the yard shift) has every drain run's centreline. The ride goes
  // along a run the way it falls; at its end it takes the run that end joins (a branch into the building drain, the building drain into
  // the sewer) and carries on down it; where nothing takes it, that is the end of the line, named after the equipment it lands in.
  function drainRuns() {
    const out = [];
    for (const [nm, R] of Object.entries(DRAINS)) {
      if (R.config && !inConfig(R.config)) continue;
      const pts = R.pts.map(p => new T.Vector3(p[0], p[2], -p[1])); const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
      out.push({ name: nm, pts, cum, len: cum[cum.length - 1], r: R.r || 0.03 });
    }
    return out;
  }
  function runPoint(R, s_) {
    s_ = Math.max(0, Math.min(R.len, s_)); let i = 1; while (i < R.cum.length - 1 && R.cum[i] < s_) i++;
    const a = R.pts[i - 1], b = R.pts[i], L = R.cum[i] - R.cum[i - 1];
    return a.clone().lerp(b, L > 1e-6 ? (s_ - R.cum[i - 1]) / L : 0);
  }
  function projectOn(R, p) {
    let best = { d: 1e9, s: 0 };
    for (let i = 1; i < R.pts.length; i++) {
      const a = R.pts[i - 1], b = R.pts[i], ab = b.clone().sub(a), L2 = ab.lengthSq(); const t = L2 < 1e-9 ? 0 : Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / L2));
      const d = p.distanceTo(a.clone().add(ab.multiplyScalar(t))); if (d < best.d) best = { d, s: R.cum[i - 1] + t * Math.sqrt(L2) };
    }
    return best;
  }
  function downhillDir(R, s_) { const a = runPoint(R, s_ - 0.25), b = runPoint(R, s_ + 0.25); return b.y <= a.y + 0.001 ? 1 : -1; }
  // round 109: units that stand at a drain's end and are not a way into it (the smoke test's kit and plug, the sure vent)
  const NO_BALL = /^(smoke_test_kit|test_plug|air_admittance_valve)|(^|\/)(dryer|gas_dryer|electric_panel|surge_wh)(\.|$)/;
  function drainStartFor(o) {
    const inst = o && (o.userData.inst || unitOf(o)); if (!inst || !Object.keys(DRAINS).length) return null;
    const bb = new T.Box3(); inst.traverse(m => { if (m.isMesh && m.visible) bb.expandByObject(m); }); if (bb.isEmpty()) return null;
    let best = null;
    for (const R of drainRuns()) for (const [k, s_] of [[0, 0], [R.pts.length - 1, R.len]]) { const d = bb.distanceToPoint(R.pts[k]); if (d < 0.35 && (!best || d < best.d)) best = { R, s: s_, d }; }
    return best;
  }
  function nextRun(runs, R, endPt, seen) {
    seen = seen || new Set([R.name]); let best = null;
    for (const B of runs) {
      if (seen.has(B.name)) continue;
      const pr = projectOn(B, endPt); if (pr.d > B.r + 0.08) continue;
      const dir = downhillDir(B, pr.s); const left = dir > 0 ? B.len - pr.s : pr.s;
      if (left < 0.05) {     // it joins right at B's downstream end: carry on through to whatever B runs into
        const deeper = nextRun(runs, B, runPoint(B, dir > 0 ? B.len : 0), new Set([...seen, B.name]));
        if (deeper && (!best || pr.d < best.pr.d)) best = Object.assign({}, deeper, { pr: Object.assign({}, deeper.pr, { d: pr.d }) });
        continue;
      }
      if (!best || pr.d < best.pr.d) best = { B, pr, dir };
    }
    if (best) return best;
    // a dead end on this run (a cleanout at the end of the building drain): the run that LEAVES this one downhill (the wye out to the sewer)
    for (const B of runs) {
      if (seen.has(B.name)) continue;
      for (const [k, sEnd, dirOut] of [[0, 0, 1], [B.pts.length - 1, B.len, -1]]) {
        const q = projectOn(R, B.pts[k]); if (q.d > R.r + B.r + 0.06) continue;
        const other = B.pts[k === 0 ? B.pts.length - 1 : 0]; if (other.y > B.pts[k].y + 0.01) continue;     // it has to go down away from here
        if (!best || other.y < best.low) best = { B, pr: { s: sEnd, d: q.d }, dir: dirOut, low: other.y };
      }
    }
    if (best) return best;
    // across a trap the drains do not draw (the laundry standpipe drops into its trap, the house drain carries on 19 cm away): the nearest
    // run that starts within 30 cm, below, and runs downhill
    for (const B of runs) {
      if (seen.has(B.name)) continue;
      for (const [k, sEnd, dirOut] of [[0, 0, 1], [B.pts.length - 1, B.len, -1]]) {
        const d = B.pts[k].distanceTo(endPt); if (d > 0.30 || B.pts[k].y > endPt.y + 0.02) continue;
        if (B.pts[k === 0 ? B.pts.length - 1 : 0].y > B.pts[k].y + 0.01) continue;
        if (!best || d < best.pr.d) best = { B, pr: { s: sEnd, d }, dir: dirOut };
      }
    }
    return best;
  }
  function startBall(o, hit) {
    const runs = drainRuns(); if (!runs.length) return 'no drain routes loaded';
    if (NO_BALL.test(String((unitOf(o) || { userData: {} }).userData.model || ''))) return 'no drain starts here';
    let R = null, s0 = 0;
    const pname = base(o.name || ''); const direct = runs.find(r => r.name === pname || r.name === partName(o));
    if (direct) { R = direct; s0 = hit && hit.point ? projectOn(R, hit.point).s : 0; }
    else { const st = drainStartFor(o); if (!st) return (partName(o) || o.name) + ': no drain starts here'; R = runs.find(r => r.name === st.R.name); s0 = st.s; }
    if (held) putBack(); if (elev) elevation();
    // inside the pipe: both faces drawn, the walls a shade darker (white PVC under a headlamp read as a blank white screen), a dark fog so
    // the pipe falls away ahead of you, the sky gone
    const mats_ = new Map(); pipes.traverse(m => { if (m.isMesh && m.material && !mats_.has(m.material)) { mats_.set(m.material, { side: m.material.side, color: m.material.color ? m.material.color.clone() : null }); m.material.side = T.DoubleSide; if (m.material.color) m.material.color.multiplyScalar(0.62); } });
    const fog0 = scene.fog, bg0 = scene.background; scene.fog = new T.Fog(0x15181b, 0.05, 2.6); scene.background = new T.Color(0x15181b); skyDome.visible = false;
    const hidden = []; pipes.traverse(m => { if (m.isMesh && m.visible && (/^flow_/.test(m.name) || m.userData.isStream)) { m.visible = false; hidden.push(m); } });
    const lamp = new T.PointLight(0xffefd8, 1.3, 3.0, 1.6); camera.add(lamp); if (!camera.parent) scene.add(camera);
    ball = { runs, R, s: s0, dir: downhillDir(R, s0), from: pos.clone(), yaw, pitch, near: camera.near, mats: mats_, hidden, lamp, fog0, bg0, trail: [], up: new T.Vector3(0, 1, 0), start: runPoint(R, s0), done: null, ly: 0, lp: 0 };
    camera.near = 0.004; camera.updateProjectionMatrix();
    if (meterObj) meterObj.visible = false;     // round 48: the meter is not in the pipe with you
    showInvert(ball.R, ball.dir);
    if (infoEl) infoEl.style.display = 'none';
    return 'ball mode: W rolls down the drain, S rolls back, Esc gets out';
  }
  // Round 45 (Jake: "maybe there's a double click, I can click and I can see where I am in the pipe"): the run you are in, the
  // size of it, how far you have come down, where you are in the house, and what is next along the way.
  // Round 46 (Jake: "maybe let's put a dot on the screen that should be the centre of the pipe, I should be aiming towards this, or maybe
  // there's a small thin line along the bottom of the pipe, very thin, so we know what's the bottom of the pipe where the flow should be").
  // Both: a line laid on the INVERT of the run you are in, which is where the water runs, and a dot on the centreline a little way ahead,
  // which is what you steer at. The line carries on into the next run so you can see where the drain goes before you get there.
  let invertLine = null, aimDot = null;
  function invertFor(R, dir) {
    const g = new T.BufferGeometry(); const v = [];
    const add = (RR, from, to) => {
      const step = 0.08;
      for (let s_ = from; (to > from ? s_ <= to : s_ >= to); s_ += (to > from ? step : -step)) {
        const p = runPoint(RR, s_); v.push(p.x, p.y - (RR.r * 0.82), p.z);
      }
    };
    add(R, dir > 0 ? 0 : R.len, dir > 0 ? R.len : 0);
    g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
    return new T.Line(g, new T.LineBasicMaterial({ color: 0x2ad4ff, transparent: true, opacity: 0.85, depthTest: false }));
  }
  function showInvert(R, dir) {
    if (invertLine) { scene.remove(invertLine); invertLine.geometry.dispose(); invertLine = null; }
    if (!R) return;
    invertLine = invertFor(R, dir); invertLine.renderOrder = 4; scene.add(invertLine);
  }
  function stepAim() {
    if (!ball) { if (aimDot) { aimDot.style.display = 'none'; } return; }
    if (!aimDot) { aimDot = document.createElement('div'); aimDot.className = 'aimdot'; document.body.appendChild(aimDot); }
    if (ball.cam) { aimDot.style.display = 'none'; return; }
    const ahead = runPoint(ball.R, ball.s + ball.dir * 1.1);
    const p = ahead.clone().project(camera);
    const on = p.z < 1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1;
    aimDot.style.display = on ? 'block' : 'none';
    if (on) { aimDot.style.left = ((p.x * 0.5 + 0.5) * innerWidth) + 'px'; aimDot.style.top = ((-p.y * 0.5 + 0.5) * innerHeight) + 'px'; }
  }
  function ballWhere() {
    const b = ball; if (!b) return '';
    const p = runPoint(b.R, b.s); const nm = labels[b.R.name] || b.R.name.replace(/_/g, ' ');
    const inch = b.R.r ? (Math.round(b.R.r * 2 / 0.0254 * 2) / 2) : null;
    const nx = nextRun(b.runs, b.R, runPoint(b.R, b.dir > 0 ? b.R.len : 0));
    let on = null;
    for (const k in roomBoxes) {
      const bb = roomBoxes[k];
      if (p.x >= bb.min.x && p.x <= bb.max.x && p.z >= bb.min.z && p.z <= bb.max.z) { on = k.replace(/_/g, ' '); break; }
    }
    const parts = ['you are in the ' + nm];
    if (inch) parts.push(inch + ' in pipe');
    parts.push('down ' + Math.max(0, b.start.y - p.y).toFixed(2) + ' m from where you went in');
    if (on) parts.push('under the ' + on);
    parts.push(nx ? 'next: ' + (labels[nx.B.name] || nx.B.name.replace(/_/g, ' ')) : 'this is the last run');
    return parts.join(', ');
  }
  function endBall(msg) {
    if (!ball) return;
    for (const [m, was] of ball.mats) { m.side = was.side; if (was.color && m.color) m.color.copy(was.color); } for (const m of ball.hidden) m.visible = true; camera.remove(ball.lamp);
    scene.fog = ball.fog0; scene.background = ball.bg0; skyDome.visible = true;
    camera.near = ball.near; camera.updateProjectionMatrix(); pos.copy(ball.from); yaw = ball.yaw; pitch = ball.pitch; camera.up.set(0, 1, 0);
    showInvert(null); if (aimDot) aimDot.style.display = 'none';
    if (meterObj) meterObj.visible = true; camClear();
    ball = null; labelEl.textContent = msg || 'out of the drain'; labelEl.style.display = 'block';
  }
  function endOfLine(p) {
    let best = null;
    equip.children.forEach(u => { if (!u.visible) return; const bb = new T.Box3(); u.traverse(m => { if (m.isMesh && m.visible) bb.expandByObject(m); }); if (bb.isEmpty()) return; const d = bb.distanceToPoint(p); if (d < 0.6 && (!best || d < best.d)) best = { d, u, bb }; });
    if (ball && best) ball.tank = best;
    // the house drain comes out in the street, at the city's main
    return best ? pretty(best.u.userData.model) : p.y < GRADE_Y - 0.6 && equip.children.some(u => u.visible && /sewer_line_city/.test(u.userData.model || '')) ? 'the city main' : 'the end of the pipe';
  }
  // Round 48 (Jake: "when I get inside of the Lee's or whatever septic system it is, I should be there, I should be able to see inside the
  // septic"): the ride does not stop at the tank wall, it carries you in. You land in the first chamber above the liquid and the drag looks
  // round in there; S rolls back out the way you came.
  function intoTank(b) {
    if (!b.tank || b.inTank) return;
    const bb = b.tank.bb; const c = bb.getCenter(new T.Vector3());
    const p = runPoint(b.R, b.dir > 0 ? b.R.len : 0);
    const into = new T.Vector3(c.x - p.x, 0, c.z - p.z); if (into.lengthSq() < 1e-6) into.set(0, 0, 1);
    into.normalize();
    b.inTank = p.clone().add(into.multiplyScalar(Math.min(0.9, bb.getSize(new T.Vector3()).length() * 0.16)));
    b.inTank.y = Math.min(p.y + 0.10, bb.max.y - 0.25);
  }
  // our sewer camera goes down the line the way the ball does (2026-12-28). What the screen on the reel says is drawn by whoever holds it
  // what the camera sees: the pipe's own inside, drawn on a tube that follows the run. The bottom of the picture is the bottom of the pipe, so the wet track and the
  // stain it leaves lie where the water runs. No light of ours on it: near is bright and far is black, as under the ring of lights on a camera head
  let camSkin = null;
  function camPicture() {
    if (camSkin) return camSkin; const W_ = 1024, H_ = 512, c = document.createElement('canvas'); c.width = W_; c.height = H_; const k = c.getContext('2d'); let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, TAU = Math.PI * 2;
    k.fillStyle = '#b9b7ae'; k.fillRect(0, 0, W_, H_);
    for (let i = 0; i < 260; i++) { k.fillStyle = `rgba(${rnd() > .5 ? '255,255,250' : '90,84,70'},${.02 + rnd() * .05})`; const y = rnd() * H_, w = 60 + rnd() * 340, x = rnd() * W_; k.fillRect(x, y, w, 1 + rnd() * 5); k.fillRect(x - W_, y, w, 2); }
    const band = (h, col, wob) => { k.fillStyle = col; k.beginPath(); const e = (x, s) => H_ / 2 + s * (h + wob * Math.sin(x / W_ * TAU * 3 + s) + wob * .6 * Math.sin(x / W_ * TAU * 7 + 2 * s)); k.moveTo(0, e(0, -1)); for (let x = 0; x <= W_; x += 8) k.lineTo(x, e(x, -1)); for (let x = W_; x >= 0; x -= 8) k.lineTo(x, e(x, 1)); k.fill(); };
    band(128, 'rgba(120,96,58,.16)', 13); band(100, 'rgba(104,78,42,.24)', 10); band(74, 'rgba(84,62,34,.42)', 8); band(52, 'rgba(58,50,38,.72)', 5); band(46, 'rgba(70,78,76,.80)', 4);
    for (let i = 0; i < 150; i++) { const y = H_ / 2 + (rnd() - .5) * 74, x = rnd() * W_, w = 20 + rnd() * 130; k.fillStyle = `rgba(214,226,228,${.05 + rnd() * .20})`; k.fillRect(x, y, w, 1 + rnd() * 1.6); }
    for (let i = 0; i < 90; i++) { const s = rnd() > .5 ? 1 : -1, y = H_ / 2 + s * (56 + rnd() * 70), x = rnd() * W_, r = 1.5 + rnd() * 7; k.fillStyle = `rgba(${rnd() > .4 ? '96,74,44' : '196,184,150'},${.25 + rnd() * .4})`; k.beginPath(); k.ellipse(x, y, r * (1 + rnd()), r, rnd() * 3, 0, TAU); k.fill(); }
    for (let i = 0; i < 26; i++) { const x = rnd() * W_, s = rnd() > .5 ? 1 : -1, l = 40 + rnd() * 120, g = k.createLinearGradient(0, H_ / 2 + s * (70 + l), 0, H_ / 2 + s * 60); g.addColorStop(0, 'rgba(120,92,54,0)'); g.addColorStop(1, 'rgba(110,82,46,.45)'); k.fillStyle = g; k.fillRect(x, Math.min(H_ / 2 + s * 60, H_ / 2 + s * (70 + l)), 2 + rnd() * 9, l + 10); }
    camSkin = new T.CanvasTexture(c); camSkin.wrapS = camSkin.wrapT = T.RepeatWrapping; camSkin.encoding = T.sRGBEncoding; camSkin.anisotropy = 8; return camSkin;
  }
  // past: metres of pipe drawn on beyond the last point, so a line that runs off to the street goes dark instead of showing the yard
  function camTube(R, past) {
    const g = new T.Group(), r = R.r * 0.84, len = R.len + past, n = Math.max(8, Math.ceil(len / 0.03)), S = 28, P = [], U = [], I = [], up = new T.Vector3(0, 1, 0), side = new T.Vector3(1, 0, 0), t = new T.Vector3(), u = new T.Vector3(), q = new T.Vector3();
    const frame = s => { t.copy(runPoint(R, Math.min(R.len, s + 0.02))).sub(runPoint(R, Math.max(0, Math.min(R.len, s) - 0.02))).normalize(); if (Math.abs(t.y) < 0.93) q.crossVectors(t, up); else q.copy(side).addScaledVector(t, -side.dot(t)); side.copy(q.normalize()); u.crossVectors(side, t).normalize(); };
    for (let i = 0; i <= n; i++) { const s = len * i / n; frame(s); const c = runPoint(R, s).addScaledVector(t, Math.max(0, s - R.len)); for (let j = 0; j <= S; j++) { const a = j / S * Math.PI * 2, x = Math.sin(a) * r, y = Math.cos(a) * r; P.push(c.x + side.x * x + u.x * y, c.y + side.y * x + u.y * y, c.z + side.z * x + u.z * y); U.push(s / 0.42, j / S); } }
    for (let i = 0; i < n; i++) for (let j = 0; j < S; j++) { const a = i * (S + 1) + j, b = a + S + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(P, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); geo.setIndex(I);
    g.add(new T.Mesh(geo, new T.MeshBasicMaterial({ map: camPicture(), side: T.DoubleSide, color: 0xd8d8d4 })));
    // a glued joint either side of each fitting, and one every ten feet of straight pipe
    const at = new Set(); let run = 0; for (let i = 1; i < R.pts.length; i++) { const d = R.pts[i].distanceTo(R.pts[i - 1]); for (const e of [run + R.r * 2.4, run + d - R.r * 2.4]) if (e > 0.05 && e < R.len - 0.05 && d > R.r * 6) at.add(+e.toFixed(3)); for (let k = 3.05; k < d - 0.5; k += 3.05) at.add(+(run + k).toFixed(3)); run += d; }
    const seam = new T.MeshBasicMaterial({ color: 0x4a4338 }), lip = new T.MeshBasicMaterial({ color: 0xe4e2d8 });
    for (const s of at) { frame(s); const c = runPoint(R, s); for (const [m, off, w] of [[seam, 0, R.r * 0.035], [lip, 0.004, R.r * 0.02]]) { const o = new T.Mesh(new T.TorusGeometry(r * 0.985, w, 5, 30), m); o.position.copy(c).addScaledVector(t, off); o.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), t); g.add(o); } }
    if (past) { frame(R.len); const o = new T.Mesh(new T.CircleGeometry(R.r, 24), new T.MeshBasicMaterial({ color: 0x020303, side: T.DoubleSide })); o.position.copy(runPoint(R, R.len)).addScaledVector(t, past); o.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), t); g.add(o); }
    g.traverse(o => { o.raycast = () => { }; o.frustumCulled = false; }); g.name = 'camera_view'; scene.add(g); return g;
  }
  function camClear(keep) { for (const [R, g] of ball && ball.tubes ? [...ball.tubes] : []) if (!keep || !keep.includes(R)) { scene.remove(g); g.traverse(o => { if (o.geometry) o.geometry.dispose(); }); ball.tubes.delete(R); } }
  function camWalls() {
    const b = ball; if (b.wallsFor === b.R) return; b.wallsFor = b.R; b.tubes = b.tubes || new Map();
    const end = runPoint(b.R, b.dir > 0 ? b.R.len : 0), nx = nextRun(b.runs, b.R, end), was = b.trail.length ? b.trail[b.trail.length - 1].R : null, keep = [b.R, nx && nx.B, was].filter(Boolean); camClear(keep);
    let open = false; if (!nx && b.dir > 0) { const t0 = b.tank; b.tank = null; endOfLine(end); open = !b.tank; b.tank = t0; }
    if (open && b.tubes.has(b.R)) { const g = b.tubes.get(b.R); scene.remove(g); g.traverse(o => { if (o.geometry) o.geometry.dispose(); }); b.tubes.delete(b.R); }
    for (const R of keep) if (!b.tubes.has(R)) b.tubes.set(R, camTube(R, open && R === b.R ? 1.9 : 0));
  }
  function camOn() { if (!ball) return; ball.s = Math.max(0, Math.min(ball.R.len, ball.s + ball.dir * Math.min(0.16, ball.R.len / 3))); ball.cam = true; ball.feet = 0; ball.lamp.intensity = 0.62; ball.lamp.distance = 1.7; ball.lamp.color.setHex(0xeef3ff); scene.fog.far = 1.7; scene.fog.color.setHex(0x050607); scene.background.setHex(0x050607); showInvert(null); labelEl.style.display = 'none'; }
  function camInfo() {
    const b = ball; if (!b || !b.cam) return null; const say = n => { n = (labels[n] || n).split(',')[0].replace(/^pipe[_ ](dwv[_ ])?/, '').replace(/[_ ]+(quarter|eighth|half)$/, '').replace(/ alternate$/, '').replace(/[_ ]+/g, ' ').trim(); return /drain|sewer|vent|line|pipe|stack|branch|effluent/i.test(n) ? n : n + ' drain'; }, od = b.R.r * 2 / 0.0254, size = [[6.4, 6], [4.3, 4], [3.3, 3], [2.2, 2], [1.75, 1.5]].find(q => od >= q[0]), end = runPoint(b.R, b.dir > 0 ? b.R.len : 0), nx = b.done ? null : nextRun(b.runs, b.R, end), left = Math.abs((b.dir > 0 ? b.R.len : 0) - b.s) / 0.3048;
    return { feet: Math.round((b.feet || 0) * 10) / 10, pipe: say(b.R.name), inch: size ? size[1] : Math.round(od * 2) / 2 || 0, down: Math.round(Math.max(0, b.start.y - runPoint(b.R, b.s).y) / 0.0254), next: nx ? say(nx.B.name) : '', left: Math.round(left), end: b.done || '', inTank: !!b.inTank };
  }
  function ballStep(dt) {
    const b = ball; const v = (keys.ShiftLeft || keys.ShiftRight ? 3.2 : 1.1) * dt;
    let go = Math.max(-1, Math.min(1, (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) + (b.push || 0))); if (b.cam) go *= 0.55;
    if (go > 0 ? !b.done : go < 0) b.feet = Math.max(0, (b.feet || 0) + go * v / 0.3048);
    if (go > 0 && !b.done) {
      b.s += b.dir * v;
      if (b.s < 0 || b.s > b.R.len) {
        const endS = b.s < 0 ? 0 : b.R.len; const endPt = runPoint(b.R, endS); const nx = nextRun(b.runs, b.R, endPt);
        if (nx) { b.trail.push({ R: b.R, s: endS, dir: b.dir }); b.R = nx.B; b.dir = nx.dir; b.s = nx.pr.s; showInvert(b.R, b.dir); }
        else { b.s = endS; b.done = endOfLine(endPt); }
      }
    } else if (go < 0) {
      b.done = null; b.inTank = null; b.tank = null; b.s -= b.dir * v;
      if ((b.dir > 0 && b.s < 0) || (b.dir < 0 && b.s > b.R.len)) {
        if (b.trail.length) { const t = b.trail.pop(); b.R = t.R; b.dir = t.dir; b.s = t.s; showInvert(b.R, b.dir); } else b.s = b.dir > 0 ? 0 : b.R.len;
      }
    }
    if (b.cam) { showInvert(null); camWalls(); if (aimDot) aimDot.style.display = 'none'; }
    if (b.done && b.tank) intoTank(b);
    if (b.inTank && b.done) {
      camera.position.lerp(b.inTank, Math.min(1, dt * 4)); camera.up.lerp(new T.Vector3(0, 1, 0), Math.min(1, dt * 4)).normalize();
      const fwd = new T.Vector3(0, 0, -1).applyAxisAngle(new T.Vector3(0, 1, 0), b.ly).applyAxisAngle(new T.Vector3(1, 0, 0), b.lp);
      camera.lookAt(camera.position.clone().add(fwd));
      if (b.cam) { labelEl.style.display = 'none'; return; }
      if (b.note > 0) { b.note -= dt; labelEl.style.display = 'block'; return; }
      labelEl.textContent = 'you are inside the ' + b.done + '. Drag to look round in here, S rolls back up the pipe, Esc gets out';
      labelEl.style.display = 'block'; return;
    }
    const here = runPoint(b.R, b.s); let ahead = runPoint(b.R, b.s + b.dir * 0.35);
    if (ahead.distanceTo(here) < 0.05) { const nx = nextRun(b.runs, b.R, here); ahead = nx ? runPoint(nx.B, nx.pr.s + nx.dir * 0.35) : b.cam ? here.clone().multiplyScalar(2).sub(runPoint(b.R, b.s - b.dir * 0.2)) : here.clone().add(new T.Vector3(0, -0.1, 0)); }
    const dirv = ahead.clone().sub(here); if (dirv.lengthSq() < 1e-8) dirv.set(0, -1, 0); dirv.normalize();
    // Round 45 (Jake: "I need to be able to look around while I'm in there, my mouse drag should still work"): the drag turns
    // the head inside the pipe. The roll still follows the pipe, so W keeps going the way the drain goes however you look.
    if (b.ly || b.lp) {
      const side = new T.Vector3().crossVectors(dirv, b.up).normalize();
      const upv = new T.Vector3().crossVectors(side, dirv).normalize();
      dirv.applyAxisAngle(upv, b.ly).applyAxisAngle(side, b.lp).normalize();
    }
    if (Math.abs(dirv.y) < 0.9) b.up.set(0, 1, 0); else { const h = new T.Vector3(dirv.x, 0, dirv.z); if (h.lengthSq() > 1e-6) b.up.copy(h.normalize()); }
    camera.position.lerp(here, Math.min(1, dt * 10)); camera.up.lerp(b.up, Math.min(1, dt * 4)).normalize();
    const look = camera.position.clone().add(dirv); camera.lookAt(look);
    if (b.cam) { labelEl.style.display = 'none'; return; }
    const lab = labels[b.R.name] || b.R.name.replace(/_/g, ' ');
    if (b.note > 0) { b.note -= dt; if (b.note > 0) { labelEl.style.display = 'block'; return; } }     // round 45: the double click answer stays up for a few seconds
    labelEl.textContent = (b.done ? 'end of the line: ' + b.done + '. S rolls back, Esc gets out' : 'ball: ' + lab + '  (fell ' + Math.max(0, b.start.y - here.y).toFixed(2) + ' m)  W down, S back, Esc out');
    labelEl.style.display = 'block';
  }
  function putBack() {
    if (viewCard && viewCard.parent) viewCard.parent.remove(viewCard);
    if (held && held.view) { const h = held; held = null; camera.remove(h.pivot); if (infoEl && h.info) infoEl.style.display = h.info; return h.name + ': back in place'; }     // round 42: View is a copy, nothing to put back
    if (!held) return 'nothing in your hands';
    const h = held; held = null; camera.remove(h.pivot); h.parent.add(h.obj); h.obj.matrixAutoUpdate = h.auto; h.obj.matrix.copy(h.matrix);
    if (h.auto) h.obj.matrix.decompose(h.obj.position, h.obj.quaternion, h.obj.scale); h.obj.updateMatrixWorld(true);
    return h.name + ': back in place';
  }
  function unitOf(o) { for (let p = o; p; p = p.parent) if (p.parent === equip) return p; return o.userData.inst || null; }
  // set a part aside: its own clip if it has one, otherwise lift it and set it beside its place (a riser lid, a box lid, a cap)
  function asideOff(o, any, dist) {
    // the part itself moves: climb only through wrapper nodes that carry the part's own name (a multi material mesh sits under
    // one). Climbing to the model's top group took the whole shower along with its handle (round 22).
    let p = o; while (p.parent && p.parent !== equip && p.parent !== pipes && p.parent.parent !== equip && p.parent.parent !== pipes && partName(p.parent) === partName(o)) p = p.parent;
    const nm = nodeName(o);
    if (!any && !/lid|cover|cap$|door|panel|plate$|hatch|top$/.test(nm)) return null;
    const home = plugs.get(p);
    if (home) { p.position.copy(home); plugs.delete(p); return nm + ' (back on)'; }
    plugs.set(p, p.position.clone());
    const w = new T.Box3().setFromObject(p).getSize(new T.Vector3());
    const q = new T.Vector3(dist || Math.max(0.35, w.x * 1.1), dist ? 0 : 0.02, 0); if (p.parent) { const pq = new T.Quaternion(); p.parent.getWorldQuaternion(pq); q.applyQuaternion(pq.invert()); }
    p.position.add(q); return nm + ' (off, set aside)';
  }
  function removePart(o) {
    const plug = plugOff(o); if (plug) return plug;
    const lid = lidOff(o); if (lid) return lid;
    const played = playClipFor(o, 'remove'); if (played) return nodeName(o) + '  [' + played + ']';
    return asideOff(o);
  }
  // Round 27: the yard system runs as a cycle. Water goes down the sewer into the tank, the tank fills (high_water), the float brings
  // the pump on (pump_run), the level drops (pump_down), and it repeats while the water runs. Each plant plays the clips it has.
  let sysOn = false, sysTimers = [];
  const CYCLES = { 'pump_tank.glb': ['high_water', 'pump_run', 'pump_down'], 'pump_tank_train.glb': ['high_water', 'pump_run', 'pump_down'], 'septic_lee.glb': ['float_test', 'pump_run'], 'septic_lee_trash.glb': ['float_test', 'pump_run'], 'septic_lee_overland.glb': ['float_test'],
                    'lift_station_r12.glb': ['fill_from_house', 'pump_down'] };     // (round 68: every plant that carries a plant_sim is skipped by plantCycle: its floats run it, not this table)
  function playNamed(inst, name, on) {
    const A = inst.userData.anim; if (!A) return 0; const c = A.clips.find(x => x.name === name); if (!c) return 0;
    const act = A.mixer.clipAction(c); act.loop = T.LoopOnce; act.clampWhenFinished = true; const st = A.state[c.name] || (A.state[c.name] = { open: false }); st.open = on;
    if (on) { act.reset(); act.timeScale = 1; act.play(); } else if (ONE_WAY.test(name)) act.stop(); else { act.paused = false; act.enabled = true; act.timeScale = -1; if (act.time <= 0) act.time = c.duration; act.play(); }
    const lp = A.clips.find(x => x.name === name + '_loop'); if (lp) { const la = A.mixer.clipAction(lp); la.loop = T.LoopRepeat; if (on) { la.reset(); la.play(); } else la.stop(); }
    clipReveal(inst); refreshStreams(inst); afterClip(inst, name, on); return c.duration;
  }
  function systemRun() {
    sysOn = !sysOn;
    if (sysOn) running.add('sewer'); else running.delete('sewer'); showFlows();
    plantCycle(sysOn, false);     // round 65: one cycle runner, shared with the water that arrives from a fixture
    if (sysOn && CONFIG.sewer.startsWith('city')) return CONFIG.fault === 'belly' ? 'water down the sewer to the street: cut the lateral open at the belly and see what stands in it (click again to stop)' : 'water down the sewer to the street (click again to stop)';
    return sysOn ? 'water into the tank: watch it fill, flow over and the pump come on (click again to stop)' : 'water off';
  }
  const RUN_PREF = /^(fan_run|fire_up|flush|aerate|pump_run|disposal_run|faucet_run|shower_on|hot_on|backwash|service|fill_from_house|run)$/;
  function unitRunClip(inst) {
    const A = inst && inst.userData.anim; if (!A) return null;
    const runs = A.clips.filter(c => CLIP_WORK.test(c.name) && !/_loop$/.test(c.name));
    return runs.find(c => RUN_PREF.test(c.name)) || runs[0] || null;
  }
  function workPart(o) {
    { const ap = applianceTap(o, true); if (ap) return ap; }
    if (!o.userData.inst && /^(pipe_dwv_sewer|pipe_dwv_building_drain|cleanout_dwv|pipe_dwv_effluent)/.test(nodeName(o))) return systemRun();
    if (o.userData.inst && !powered(o.userData.inst)) return nodeName(o) + ': ' + noPower(o.userData.inst);     // round 29: a dead circuit runs nothing
    { const u = o.userData.inst; if (u && /^electric_tank_/.test(u.userData.model || '')) return pretty(u.userData.model) + ': ' + callHeat(u, !heating.has(u)); const c = u && unitRunClip(u), A = u && u.userData.anim; if (c && !(A.state[c.name] && A.state[c.name].open)) { const no = streetDead(u, c.name); if (no) return pretty(u.userData.model) + ': ' + no; } }
    // Round 52: a lead off a capacitor tab, or on the wrong one, is not a thing the unit shrugs at. This is the payoff of the
    // grab tool: put it back wrong and the machine tells you, the way it would in a driveway.
    const gf = grabFault(o.userData.inst || unitOf(o));
    if (gf) return gf;
    const fk = flowKeyFor(o); let played = playClipFor(o, 'work');
    // Round 28 (Jake: in the elevation on the water filter I am unable to click Run): a part with no run clip of its own runs its unit
    if (!played && o.userData.inst) { const c = unitRunClip(o.userData.inst); if (c) { const A = o.userData.inst.userData.anim; const on = !(A.state[c.name] && A.state[c.name].open); playNamed(o.userData.inst, c.name, on); played = c.name + (on ? '' : ' (back)'); } }
    let f = null; if (fk) f = toggleFlow(fk);
    // the fan: the air in the ducts moves while the blower runs (the furnace's fan_run or fire_up, the air handler's fan_run)
    if (played && /^(fan_run|fire_up|run)\b/.test(played) && /furnace|air_handler|package/.test((o.userData.inst && o.userData.inst.userData.model) || '')) { const on = !/\(back\)/.test(played); if (on) running.add('fan'); else running.delete('fan'); showFlows(); f = (f ? f + '  ' : '') + (on ? FLOW_SETS.fan.label : 'air off'); }
    const bib = !played && !fk ? hoseBib(o) : null; if (bib) return bib;
    if (!played && !f) return null;
    return nodeName(o) + (played ? '  [' + played + ']' : '') + (f ? '  ' + f : '');
  }
  // The Look chain, callable from a click, the panel and the self test: returns what it did (or the name), never null.
  // Round 29 (Jake: "click the attic door, it doesn't actually let the ladder down ... I can't climb up the ladder"). The door, its
  // cord and the frame drop the ladder on its clip (again folds it up); with it down, a click on any section climbs it: up onto the
  // attic walkway at the hatch, or, from up there, back down to the garage slab at its foot.
  function ladderDown(inst) { const A = inst.userData.anim; return !!(A && A.state.ladder_down && A.state.ladder_down.open); }
  function ladderClimb(inst) {
    if (!ladderDown(inst)) return 'the ladder is folded up: click the door to pull it down first';
    // in a building on the street: its own attic, straight over its own ladder (2026-12-28)
    if (inst.userData.st) { const x = inst.userData.st.x, b = new T.Box3(), t = new T.Box3(); inst.traverse(o => { if (o.isMesh && nodeName(o) === 'ladder_frame') b.union(t.setFromObject(o)); }); if (b.isEmpty()) b.setFromObject(inst);
      const c = x.root.worldToLocal(b.getCenter(new T.Vector3())), at_ = (dx, dz) => x.root.localToWorld(new T.Vector3(c.x + dx, c.y, c.z + dz)), up_ = at_(0.95, 0), dn = at_(0.95, -0.9), deck = floorBelow(up_.x, up_.z, b.max.y + 1.2);
      if (deck === null || deck < b.min.y - 0.1) return 'there is no floor to stand on up there';
      eye = EYE; pitch = -0.1; const turn = Math.atan2(at_(1, 0).x - at_(0, 0).x, at_(1, 0).z - at_(0, 0).z);
      if (pos.y < b.max.y + 0.6) { pos.set(up_.x, deck + EYE, up_.z); yaw = turn + Math.PI; return 'you are up in the attic. Tap the ladder to go back down'; }
      const g = floorBelow(dn.x, dn.z, b.min.y - 0.1); pos.set(dn.x, (g === null ? b.min.y - 2.45 : g) + EYE, dn.z); yaw = turn; return 'you are back on the floor'; }
    const top = new T.Vector3(); (waypoints.wp_attic_hatch || inst).getWorldPosition(top);
    if (pos.y < top.y - 0.5) { pos.set(top.x, top.y + EYE, top.z); yaw = 0; pitch = 0; eye = EYE; return 'up the ladder: on the attic walkway over the garage, the hatch at your feet'; }
    const foot = new T.Vector3(); inst.getWorldPosition(foot);
    pos.set(foot.x, GRADE_Y + 0.02 + EYE, foot.z + 2.2); yaw = 0; pitch = 0; eye = EYE; return 'down the ladder, on the garage slab';     // round 39: the slab is at grade now
  }
  function ladderAction(o, inst) {
    const nm = partName(o), down = ladderDown(inst);
    if (/^ladder_sec/.test(nm) || (down && pos.y > new T.Box3().setFromObject(inst).max.y + 0.5)) return ladderClimb(inst);
    // the door seen between the rungs, or from up top, is the ladder too: only its bare back folds it up
    if (down && nm === 'ladder_door') { const c = n => { const b = new T.Box3(), t = new T.Box3(); inst.traverse(q => { if (q.isMesh && nodeName(q) === n) b.union(t.setFromObject(q)); }); return b.getCenter(new T.Vector3()); }, d = c('ladder_door'), v = c('ladder_sec1').sub(d); v.y = 0; if (v.dot(new T.Vector3(pos.x - d.x, 0, pos.z - d.z)) > 0 || pos.y > d.y + 1.6) return ladderClimb(inst); }
    playNamed(inst, 'ladder_down', !down); return down ? 'folded back up into the ceiling' : 'down. Tap the rungs to climb it';
  }
  // Round 74 (Jake wanted manual dampers on every takeoff off the attic trunk; this makes them work). A tap on a damper's lever or
  // blade turns both about the shaft: as the balancer left it (a quarter closed), wide open, half, shut, and round again. The
  // lever lies along the blade, so you can read the blade's position from outside the duct, which is the point of the thing.
  const DAMPER_STEPS = [[25, 'set where the balancer left it, about a quarter closed.'], [0, 'wide open. All the air this run can carry!'], [45, 'half closed. Less air here, a little more for every other room.'],
    [90, 'shut. No air to this room, and the lever sits straight across the duct to tell you so.']];
  function damperTurn(o) {
    let n = o; while (n && !/^takeoff_(handle|damper)_/.test(n.name || '')) n = n.parent; if (!n) return null;
    // a lever with two materials arrives as a group with numbered children (takeoff_handle_bed2_1_1), so peel numbers until the blade is found
    let key = String(n.name).replace(/^takeoff_(handle|damper)_/, ''), blade = null;
    for (let i = 0; i < 3 && !blade; i++) { blade = scene.getObjectByName('takeoff_damper_' + key); if (!blade) key = key.replace(/_\d+$/, ''); }
    if (!blade) return null; const lever = scene.getObjectByName('takeoff_handle_' + key);
    const st = blade.userData.dmp || 0, nx = (st + 1) % DAMPER_STEPS.length; blade.userData.dmp = nx;
    const P = blade.getWorldPosition(new T.Vector3()); let trunkX = P.x; const tr = scene.getObjectByName('duct_hvac_supply_trunk'); if (tr) trunkX = new T.Box3().setFromObject(tr).getCenter(new T.Vector3()).x;
    const d = (P.x < trunkX ? -1 : 1) * (DAMPER_STEPS[nx][0] - DAMPER_STEPS[st][0]) * Math.PI / 180, Y = new T.Vector3(0, 1, 0);
    for (const x of [blade, lever]) { if (!x) continue;
      const w = x.getWorldPosition(new T.Vector3()).sub(P).applyAxisAngle(Y, d).add(P); if (x.parent) x.parent.worldToLocal(w); x.position.copy(w); x.rotateOnWorldAxis(Y, d); x.updateMatrixWorld(true); }
    const room = key.replace(/_\d+$/, '').split('_').map(w_ => PLACE_WORDS[w_] || w_).join(' ').replace(/master bedroom (bath|closet)/, 'master $1');
    return capFirst(room) + ' damper: ' + DAMPER_STEPS[nx][1] + ' Tap it again to turn it.';
  }
  // ================================================================ round 78: the DUPLEX lift station (Jake 2026-09-21)
  // Liberty D3672 on GR20 rails with an SJE Rhombus 122 panel. The basin and the panel are two placed units. What the 122 does, from SJE's
  // sequence of operation: with the OFF float up, the LEAD float starts the lead pump; if the level still climbs to the LAG float the
  // other pump comes on 3 seconds later; both run the basin down to the OFF float; the lead swaps every cycle; the ALARM float lights
  // the beacon. Each pump has its own HOA and its own breaker, and the control circuit has its own breaker. The amps are Liberty's:
  // 15 A full load and 53 A locked rotor for the LSG202M (D3672 spec p4).
  const sameYard = (a, b) => ((a && a.userData.st) || {}).x === ((b && b.userData.st) || {}).x;
  const duplexSim = u => plantSims.find(S => S.cfg.duplex && S.inst.visible && S.inst.parent && sameYard(S.inst, u)) || null;
  const duplexPanel = b => equip.children.find(u => u.visible && sameYard(u, b) && /lift_station_duplex_panel/.test(u.userData.model || '')) || null;
  function duplexState(S) { return S.dx || (S.dx = { lead: 1, on: { 1: false, 2: false }, onAt: { 1: 0, 2: 0 }, hoa: { 1: 'auto', 2: 'auto' }, brk: { 1: true, 2: true, c: true }, lagAt: 0, lagOn: false, cycle: false, cycles: 0, ctlSw: true, sel: 'alt', fuse: { c: true, a: true }, silenced: false, testUntil: 0 }); }
  function duplexOut(S, k) { const A = S.inst.userData.anim, st = (A && A.state) || {}; return { pulled: !!(st['pump_' + k + '_pull'] && st['pump_' + k + '_pull'].open), shut: !!(st['valve_' + k + '_close'] && st['valve_' + k + '_close'].open) }; }
  function duplexStep(S, cfg, dt) {
    const D = duplexState(S), f = r => S.floats.find(F => F.d.role === r), off = f('off'), lead = f('on'), lag = f('lag'), al = f('alarm');
    const panel = duplexPanel(S.inst), now = performance.now(), pw = brkOn(S.inst, 'septic'), ctl = pw && D.brk.c && D.ctlSw && D.fuse.c;
    if (D.sel !== 'alt' && !D.cycle) D.lead = +D.sel;     // round 83: LEAD SELECT held on 1 or 2 stops the alternation and that pump leads every cycle
    if (ctl && off && lead && off.made && lead.made) D.cycle = true;
    if (!off || !off.made || !ctl) { if (D.cycle && off && !off.made) { if (D.sel === 'alt') D.lead = D.lead === 1 ? 2 : 1; D.cycles++; } D.cycle = false; D.lagAt = 0; D.lagOn = false; }
    if (ctl && lag && lag.made && off && off.made) { if (!D.lagAt) D.lagAt = now; if (now - D.lagAt > 3000) { D.lagOn = true; D.cycle = true; } }
    let eff = 0;
    for (const k of [1, 2]) {
      const can = pw && D.brk[k]; let want = false;
      if (D.hoa[k] === 'hand') want = can && pw && D.brk.c && D.ctlSw && D.fuse.c && S.level > cfg.floor_z + 0.12;     // round 83: HAND feeds the coil from the same fused control power
      else if (D.hoa[k] === 'auto') want = can && ctl && D.cycle && (D.lead === k || D.lagOn);
      if (want !== D.on[k]) { D.on[k] = want; if (want) D.onAt[k] = now;
        if (panel) { playNamed(panel, 'contactor_' + k + '_pull', want); const rl = panel.getObjectByName('run_light_' + k + '_lit'); if (rl) rl.traverse(x => { x.visible = want; }); } }
      const o_ = duplexOut(S, k); if (want && !o_.pulled && !o_.shut) eff++;
    }
    S.pumpOn = D.on[1] || D.on[2]; S.gpmNow = eff === 2 ? cfg.pump_gpm * 1.6 : eff * cfg.pump_gpm;     // two pumps into one 2 in header do not double the flow
    const A = S.inst.userData.anim; if (A) (A.state[cfg.run_clip] || (A.state[cfg.run_clip] = { open: false })).open = eff > 0;
    // the alarm side: its own fuse (F2) and the alarm hot, not the control switch. TEST lights it for three seconds. SILENCE quiets the
    // horn until the water drops, the beacon stays on, which is the point of a beacon
    const alarmPw = pw && D.brk.c && D.fuse.a, high = !!(al && al.made); if (!high) D.silenced = false;
    const lit = alarmPw && (high || now < D.testUntil);
    if (lit !== S.alarm) { S.alarm = lit; if (panel) { const o = panel.getObjectByName('alarm_lit'); if (o) o.traverse(x => { x.visible = lit; }); } }
    S.horn = lit && !D.silenced;
  }
  function duplexSay(S) {
    const D = duplexState(S), a = [];
    for (const k of [1, 2]) { const o_ = duplexOut(S, k); a.push('pump ' + k + (D.on[k] ? ' RUNNING' : ' off') + (D.hoa[k] !== 'auto' ? ' (' + D.hoa[k].toUpperCase() + ')' : '') + (D.brk[k] ? '' : ', breaker off') + (o_.pulled ? ', pulled up its rail' : '') + (o_.shut ? ', its ball valve shut' : '')); }
    return a.join('; ') + '. Lead pump next cycle: ' + D.lead + (D.sel === 'alt' ? ' (alternating)' : ' (LEAD SELECT is held on ' + D.sel + ', so it does not alternate)') + '.' + (D.ctlSw ? '' : ' CONTROL POWER is switched OFF on the board.') + (D.fuse.c ? '' : ' Fuse F1 is out: no control power.') + (D.fuse.a ? '' : ' Fuse F2 is out: no alarm.');
  }
  function duplexClick(o) {
    const inst = o.userData.inst || unitOf(o); if (!inst || !/lift_station_duplex/.test(inst.userData.model || '')) return null;
    const S = duplexSim(inst); if (!S) return null; const D = duplexState(S); const nm = partName(o) || base(o.name); let m;
    if ((m = /^hoa_(?:switch|lever)_([12])/.exec(nm))) { const k = +m[1], nx = { auto: 'hand', hand: 'off', off: 'auto' }[D.hoa[k]]; D.hoa[k] = nx;
      playNamed(inst, 'hoa_' + k + '_hand', nx === 'hand'); playNamed(inst, 'hoa_' + k + '_off', nx === 'off');
      return 'Pump ' + k + ' HOA: ' + (nx === 'hand' ? 'HAND. It runs whatever the floats say. Watch the level, a grinder run dry cooks its seal' : nx === 'off' ? 'OFF. This pump is out. The other one carries the basin, and the LAG float still brings it on' : 'AUTO. The floats and the alternator have it') + '. Tap again for the next position.'; }
    if ((m = /^breaker_(pump_1|pump_2|control)/.exec(nm))) { const key = m[1] === 'control' ? 'c' : (m[1] === 'pump_1' ? 1 : 2); D.brk[key] = !D.brk[key]; playNamed(inst, 'breaker_' + m[1] + '_off', !D.brk[key]);
      return (key === 'c' ? 'Control breaker' : 'Pump ' + key + ' breaker') + (D.brk[key] ? ' ON.' : ' OFF. ' + (key === 'c' ? 'No floats, no alternator, no alarm, and no coil power either: HAND will not pull a contactor in with this off' : 'That pump is dead. The panel will try it, nothing pulls, and the other pump does the work')); }
    if ((m = /^(?:valve_handle|ball_valve)_([12])/.exec(nm))) { const k = +m[1], st = inst.userData.anim && inst.userData.anim.state['valve_' + k + '_close'], shut = !(st && st.open); playNamed(inst, 'valve_' + k + '_close', shut);
      return 'Pump ' + k + ' ball valve: ' + (shut ? 'SHUT, handle across the pipe. That pump can run but it moves nothing, and its amps drop. This is the valve you shut to pull a check or a pump with the header still full' : 'OPEN, handle along the pipe') + '.'; }
    if ((m = /^(?:pump|lift_chain)_([12])$/.exec(nm))) { const k = +m[1], st = inst.userData.anim && inst.userData.anim.state['pump_' + k + '_pull'], up = !(st && st.open);
      if (up && D.on[k]) return 'Pump ' + k + ' is RUNNING. Put its HOA to OFF before you pull it: a grinder coming up its rail under power is how fingers get lost.';
      playNamed(inst, 'pump_' + k + '_pull', up);
      return up ? 'Pump ' + k + ' comes off the base elbow and up its rail on the chain. Nothing to unbolt: that is what the rail is for. The other pump keeps the basin.' : 'Pump ' + k + ' goes back down its rail and seats on the base elbow by its own weight.'; }
    if (/^ctl_power_lever/.test(nm)) { D.ctlSw = !D.ctlSw; playNamed(inst, 'ctl_power_off', !D.ctlSw);
      return 'CONTROL POWER: ' + (D.ctlSw ? 'ON. The floats, the alternator and the contactor coils have their 115 volts back' : 'OFF. The floats and the alternator are dead, so nothing starts in AUTO. HAND is on the same control power in a 122, so it will not pull a contactor in either. The alarm is on its own hot and still works'); }
    if (/^lead_select_lever/.test(nm)) { D.sel = { alt: '1', '1': '2', '2': 'alt' }[D.sel]; playNamed(inst, 'lead_select_1', D.sel === '1'); playNamed(inst, 'lead_select_2', D.sel === '2');
      return 'LEAD SELECT: ' + (D.sel === 'alt' ? 'ALT. The lead pump swaps every cycle, so both wear evenly. This is where it lives' : 'pump ' + D.sel + ' leads EVERY cycle and the other only comes on with the LAG float. Use it to keep a weak pump off lead until it is changed, then put it back to ALT'); }
    if ((m = /^fuse_(control|alarm)/.exec(nm))) { const key = m[1] === 'control' ? 'c' : 'a'; if (D.fuse[key] && D.brk.c && brkOn(inst, 'septic')) return 'That fuse is LIVE: 115 volts on its clips. Turn the CONTROL breaker off before you pull it.';
      D.fuse[key] = !D.fuse[key]; playNamed(inst, 'fuse_' + m[1] + '_pull', !D.fuse[key]);
      return (key === 'c' ? 'F1, the 2 amp control fuse' : 'F2, the 1 amp alarm fuse') + (D.fuse[key] ? ' is back in its clips.' : ' is out. Ohm it end to end: a good one reads near zero, a blown one reads OL. ' + (key === 'c' ? 'With F1 out nothing runs in AUTO' : 'With F2 out a high water alarm is silent and dark, which is how basements flood')); }
    if (/^test_button/.test(nm)) { if (!(D.brk.c && D.fuse.a) || !brkOn(inst, 'septic')) return 'TEST: nothing. No beacon, no horn. The alarm circuit has no power: check the control breaker and fuse F2.'; D.testUntil = performance.now() + 3000; return 'TEST: the beacon lights and the horn sounds for as long as you hold it. Do this on every visit. An alarm nobody has tested is not an alarm.'; }
    if (/^silence_button/.test(nm)) { const al = S.floats.find(F => F.d.role === 'alarm'); if (!(al && al.made)) return 'SILENCE: there is no alarm to silence right now.'; D.silenced = true; return 'SILENCE: the horn stops, the beacon STAYS lit until the water drops below the alarm float. Silencing it fixes nothing: find out why the water got that high.'; }
    if (/^control_board|^alternating_relay|^lag_delay/.test(nm)) return 'SJE 122 board. ' + duplexSay(S);
    return null;
  }
  // what the clamp reads in the 122 panel: Liberty's own figures for the LSG202M
  function duplexAmps(o, nm) {
    const inst = o.userData.inst || unitOf(o); if (!inst || !/lift_station_duplex/.test(inst.userData.model || '')) return null;
    const S = duplexSim(inst); if (!S) return null; const D = duplexState(S); let m;
    if (/^pump_cord_[12]$/.test(nm)) return { text: '0.0 A', note: 'the jaw is round the whole pump cord, so its two conductors cancel. Clamp ONE conductor, at the panel' };
    if (/^wire_ctl_(l1|n)$/.test(nm)) return { text: (D.brk.c ? '0.3 A' : '0.0 A'), note: D.brk.c ? 'the 115 volt control feed: the board, the float circuits and the contactor coils. A fraction of an amp' : 'the control breaker is off' };
    if (!(m = /^(?:wire|jumper|lead)_p([12])_/.exec(nm))) return null;
    const k = +m[1], o_ = duplexOut(S, k);
    if (!brkOn(inst, 'septic')) return { text: '0.0 A', note: 'the SEPTIC breaker in the load centre is off, so nothing in this panel is drawing' };
    if (!D.brk[k]) return { text: '0.0 A', note: 'pump ' + k + ' breaker is off in this panel' };
    if (!D.on[k]) return { text: '0.0 A', note: 'pump ' + k + ' is not running. ' + (D.hoa[k] === 'off' ? 'Its HOA is OFF' : 'In AUTO it waits for the floats, and it only takes every other cycle: put its HOA in HAND to test it') };
    const age = performance.now() - D.onAt[k];
    if (age < 900) return { text: '53.0 A', note: 'STARTING: 53 amps is Liberty\'s locked rotor figure for this grinder. It lasts under a second. Watch it fall' };
    if (o_.pulled) return { text: '8.2 A', note: 'pump ' + k + ' is up its rail and running DRY: low amps, no load. Shut it off, the seal is cooking. (A usual figure, Liberty does not print one.)' };
    if (o_.shut) return { text: '10.4 A', note: 'pump ' + k + ' is running against a SHUT ball valve: it moves no water, so it does less work and draws less. Low amps on a running pump means no flow. (A usual figure.)' };
    return { text: '15.0 A', note: 'pump ' + k + ' at full load: 15 amps is Liberty\'s figure for the LSG202M at 230 volts. Both of its conductors read the same' };
  }
  // what a meter lead is on in the 122 panel
  function duplexPoint(o, nm, inst) {
    if (!inst || !/lift_station_duplex_panel/.test(inst.userData.model || '')) return null;
    const S = duplexSim(inst); if (!S) return null; const D = duplexState(S), pw = brkOn(inst, 'septic'); let m;
    const dead = why => ({ nm, p: { v: 0, node: 'dead:' + nm }, why });
    if ((m = /^wire_p([12])_l([12])$/.exec(nm))) return pw ? { nm, p: m[2] === '1' ? HOT_A : HOT_B, why: 'L' + m[2] + ' of the pump ' + m[1] + ' feed, ahead of its breaker' } : dead('the SEPTIC breaker in the load centre is off');
    if ((m = /^jumper_p([12])_l([12])$/.exec(nm))) return pw && D.brk[+m[1]] ? { nm, p: m[2] === '1' ? HOT_A : HOT_B, why: 'L' + m[2] + ' between the pump ' + m[1] + ' breaker and its contactor' } : dead('pump ' + m[1] + ' breaker is off');
    if ((m = /^(?:lead_p|wire_p|p)([12])_t([12])$/.exec(nm))) return pw && D.brk[+m[1]] && D.on[+m[1]] ? { nm, p: m[2] === '1' ? HOT_A : HOT_B, why: 'T' + m[2] + ' to pump ' + m[1] + ', live because its contactor is in' } : dead('T' + m[2] + ' to pump ' + m[1] + ' is only live while its contactor is pulled in');
    if (/^wire_ctl_l1$|^tb1_[12]$/.test(nm)) return pw && (nm === 'wire_ctl_l1' || D.brk.c) ? { nm, p: HOT_A, why: 'the 115 volt control and alarm hot' } : dead('the control circuit is off');
    if (/^wire_ctl_n$|^tb1_3$/.test(nm)) return { nm, p: { v: 0, node: 'N' }, why: 'the control neutral' };
    if (/^ground_bar/.test(nm)) return { nm, p: { v: 0, node: 'G' }, why: 'the ground bar' };
    if ((m = /^tb1_(\d+)$/.exec(nm))) return { nm, p: { v: 0, node: 'tb1:' + m[1] }, why: 'TB1 terminal ' + m[1] };
    return null;
  }
  // a float across its own pair of TB1 screws: stop 3-4, lead 5-6, lag 7-8, alarm 9-10 (SJE's numbering)
  function duplexOhms(a, b) {
    const ia = a.o.userData.inst || unitOf(a.o); if (!ia || !/lift_station_duplex_panel/.test(ia.userData.model || '')) return null;
    const ma = /^tb1_(\d+)$/.exec(a.nm), mb = /^tb1_(\d+)$/.exec(b.nm); if (!ma || !mb) return null;
    const S = duplexSim(ia); if (!S) return null; const D = duplexState(S), lo = Math.min(+ma[1], +mb[1]), hi = Math.max(+ma[1], +mb[1]);
    const PAIR = { '3-4': ['off', 'the STOP float'], '5-6': ['on', 'the LEAD float'], '7-8': ['lag', 'the LAG float'], '9-10': ['alarm', 'the ALARM float'] }[lo + '-' + hi];
    if (!PAIR) return { text: 'OL', note: 'TB1 ' + lo + ' and ' + hi + ' are not one float\'s pair. The pairs are 3-4 stop, 5-6 lead, 7-8 lag, 9-10 alarm' };
    if (D.brk.c && brkOn(ia, 'septic')) return { text: 'OL', note: 'the control circuit is LIVE: there is 115 volts on these terminals. Turn the control breaker off before you put an ohmmeter on a float' };
    const F = S.floats.find(x => x.d.role === PAIR[0]), made = !!(F && F.made);
    return { text: made ? '0.4' : 'OL', note: PAIR[1] + ' across TB1 ' + lo + ' and ' + hi + ': ' + (made ? 'CLOSED, it is tipped up in the water' : 'OPEN, it is hanging down. Lift it with the hook, or run water in, and it should close') };
  }
  function lookAction(o, hit) {
    // round 109: with the smoke test set out, its kit, its plug and this yard's cleanout answer to the test, step by step
    if (smoke) { const sm = smokeAct(o); if (sm !== undefined) return sm; }
    { const dc_ = duplexClick(o); if (dc_) return dc_; }
    { const ap = applianceTap(o); if (ap) return ap; }
    const nm = partName(o) || o.userData.label || base(o.name), pk = o.userData.pack ? o.userData.pack + ': ' : '';
    if (o.userData.inst && /attic_ladder/.test(o.userData.inst.userData.model || '')) return pk + ladderAction(o, o.userData.inst);
    // Look: the first obvious layer. Controls and switches, then whatever comes off (a plug, a lid, a door, a cover), then the
    // cutaways (a section set, a part's section, a pipe), then the name.
    const dm = damperTurn(o); if (dm) return dm;     // round 74: the manual dampers on the attic trunk's takeoffs
    const sv = shutoffValve(o) || meterCover(o); if (sv) return (sv);
    // round 55: a disconnect is a control, like a valve handle. Look pulls it.
    if (/^disconnect(_pullout|_cover)?$/.test(nm) && (o.userData.inst || unitOf(o))) { const m_ = discPull(o.userData.inst || unitOf(o)); if (m_) return pk + m_; }
    if (/electric_panel/.test(o.userData.pack || '')) { const m_ = playClipFor(o, 'look'); if (m_) return 'Electric panel: ' + m_; }      // say which breaker it was and what that did, not the part's name
    const bib = hoseBib(o); if (bib) return (bib);
    const rv = reveal(o); if (rv) return (pk + rv);
    const inst = o.userData.inst;
    // in the opened shower bay: the handle comes off in the hand, then the cartridge pulls out of the body (Jake: 'remove the trim,
    // then the handle, pull out, see the cartridge'). The Work tool runs the water from the bare stem.
    if (inst && /^stat_(up|down)$/.test(nm)) return (pk + statSet(inst, nm === 'stat_up' ? 1 : -1));     // round 27: the thermostat's buttons
    if (inst && STAT_CTL[nm] && /thermostat/.test(inst.userData.model || '')) return (pk + statControl(inst, STAT_CTL[nm]));     // round 45: the three stats
    if (inst && inst.userData.revealOpen && nm === 'handle') { const a = asideOff(o, true); if (a) return (pk + a); }
    if (inst && inst.userData.revealOpen && allowed(o, 'pull')) {
      let hOff = false; inst.traverse(x => { if (x.isMesh && partName(x) === 'handle' && plugs.has(x)) hOff = true; });
      if (!hOff) return (pk + nm + ': take the handle off first');
      const a = asideOff(o, true, 0.14); if (a) return (pk + a.replace('set aside', 'pulled out'));
    }
    if (isControl(o) && (!inst || allowed(o, 'control'))) {
      const fk = flowKeyFor(o), played = playClipFor(o, 'look');
      const f = fk && (played || /handle|lever|knob/.test(nm)) ? toggleFlow(fk) : null;
      if (played || f) return (pk + nm + (played ? '  [' + played + ']' : '') + (f ? '  ' + f : ''));
    }
    if (!inst) {
      // the house's own parts: cleanout plugs, riser lids, and ONE pipe cut at a time
      const plug = plugOff(o); if (plug) return (plug);
      const lid = lidOff(o); if (lid) return (lid);
      if (PIPEY.test(nm) && !NOT_CUT.test(nm)) { const pcut = pipeCutaway(o, hit); if (pcut) return (pcut); }     // round 34: cuts stay until you close them
      return (pk + nm);
    }
    if (allowed(o, 'remove')) {
      const rem = playClipFor(o, 'remove'); if (rem) return (pk + nm + '  [' + rem + ']');
      const aside = asideOff(o, true); if (aside) return (pk + aside);
    }
    if (allowed(o, 'cut')) {
      // a click on the open cut itself closes it; a click on another cuttable part closes whatever is open first (one cutaway per unit)
      const sset = sectionSet(o); if (sset) return (pk + sset);     // round 34: a new cut no longer closes the last one (it used to, round 23)
      const c = pipeCutaway(o, hit); if (c) return (pk + c);
    }
    return pk + nm + (inst.userData.anim && actionOf(o) && actionOf(o).work ? ' (Run runs it)' : '');
  }
  // a solid between you and what you tapped, not the unit's own box
  // a wall in the way is a wall you can see: the walker's bump boxes round a gym rack or a counter are not one (you can reach past those)
  function behindWall(h) { const rc = new T.Raycaster(ray.ray.origin.clone(), ray.ray.direction.clone(), 0.05, Math.max(0.06, h.distance - 0.12)), W = []; for (const x of Object.values(extras)) { if (awayFrom(x) > 8) continue; for (const r of [x.root, x.inside]) if (r && r.isObject3D) r.traverseVisible(o => { if (o.isMesh && /^(wall|roof|ceil)_/.test(nodeName(o)) && !o.userData.shellOf) W.push(o); }); } return rc.intersectObjects(W, false).length > 0; }
  // what a tap did, in words a tech uses: the unit by its name, never the file's, and a motion as on or off (2026-12-28)
  // the line and the card about something are put away once he has walked off from it
  const noteAt = { t: '', p: new T.Vector3(), c: null, q: new T.Vector3() };
  function stepNotes() {
    if (labelEl.style.display !== 'none') { if (labelEl.textContent !== noteAt.t) { noteAt.t = labelEl.textContent; noteAt.p.copy(pos); } else if (pos.distanceTo(noteAt.p) > 3 && !smoke && !elev && !document.body.classList.contains('metering')) labelEl.style.display = 'none'; } else noteAt.t = '';
    if (infoEl.style.display === 'block') { if (noteAt.c !== panelFor) { noteAt.c = panelFor; noteAt.q.copy(pos); } else if (pos.distanceTo(noteAt.q) > 5 && !elev && !held) infoEl.style.display = 'none'; } else noteAt.c = null;
  }
  function plainSay(t, o) {
    if (!t) return ''; const inst = o && o.userData.inst, pack = o && o.userData.pack, unit = inst ? unitNameOf(inst) : ''; let s = String(t), u = '';
    if (pack && s.startsWith(pack + ': ')) { s = s.slice(pack.length + 2); u = unit; }
    const m = /^(.*?)\s{2}\[([^\]]+?)( \(back\))?\](?:\s*(.*))?$/.exec(s);
    if (m) { const clip = m[2].replace(/_loop$/, ''), P = (INFO.packs && INFO.packs[pack]) || {}, lab = (P.clips && P.clips[clip]) || pretty(clip), back = !!m[3]; u = u || unit;
      s = (/^(run|spin)$/.test(clip) ? (back ? 'stopped' : 'running') : CLIP_WORK.test(clip) ? lab + (back ? ': off' : ': on') : back ? lab + ': put back' : lab) + (m[4] ? '. ' + m[4] : ''); }
    s = s.replace(/\b[a-z0-9]+(?:_[a-z0-9]+)+\b/g, w => pretty(w)); s = u ? u + ': ' + s : s; return s.charAt(0).toUpperCase() + s.slice(1);
  }
  // A tap between the rungs of an attic ladder that is down is a tap on the ladder, not on the wall behind it (2026-12-28)
  function rungTap(near) {
    let best = null; const m = new T.Matrix4(), r = new T.Ray(), at = new T.Vector3();
    for (const u of equip.children) { if (!u.visible || !/attic_ladder/.test(u.userData.model || '') || !ladderDown(u)) continue;
      u.traverse(o => { if (!o.isMesh || !/^ladder_sec/.test(nodeName(o)) || !shownInTree(o)) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        r.copy(ray.ray).applyMatrix4(m.copy(o.matrixWorld).invert()); if (!r.intersectBox(o.geometry.boundingBox, at)) return; at.applyMatrix4(o.matrixWorld); const d = at.distanceTo(ray.ray.origin); if (d < Math.min(near, 4.5) && (!best || d < best.distance)) best = { object: o, distance: d, point: at.clone() }; }); }
    return best;
  }
  function pick() {
    ray.setFromCamera(pickNDC || new T.Vector2(0, 0), camera);
    if (shopTap()) { pickNDC = null; labelEl.style.display = 'none'; return; }
    // the cursor, not the crosshair, since round 33. Round 34: this range line sat after a comment on the line above and never ran
    // round 60: a UNIT can be picked from across the room (15 m) so a click carries you to it; everything else still works at arm's reach (REACH)
    const REACH = 6; ray.far = (elev && elev.orbit) ? 80 : 15; pickNDC = null;
    // A click goes THROUGH the contents of a tank to the part under them, and through the tub's glass doors (round 17)
    const ndc_ = new T.Vector2(); { const v = ray.ray.origin.clone().add(ray.ray.direction).project(camera); ndc_.set(v.x, v.y); }
    const hits = ray.intersectObjects([...equip.children, ...pipes.children, ...doors, ...lids, ...taps, ...climbs, ...shellMeshes()], true).filter(h => shownInTree(h.object) && !/^(water|bubbles|mix_arrows|airlift_spurt|scum|sludge|glass_doors)/.test(partName(h.object)));
    // round 109: with the smoke test's fog showing at the leak, a tap on that fog (or on the part it comes out of) is the find
    if (smoke) { const sm = smokeLeakTap(hits); if (sm !== undefined) { labelEl.textContent = sm; labelEl.style.display = 'block'; return; } }
    if (held && (tool === 'apart' || held.view)) { const m = putBack(); if (!hits.length) { labelEl.textContent = m; labelEl.style.display = m ? 'block' : 'none'; return; } }     // round 30: with a part in your hands, the next click puts it back first; round 39: a viewed part too
    if (tool === 'look' && !/^ladder_/.test(hits.length ? nodeName(hits[0].object) : '')) { const rt_ = rungTap(hits.length ? hits[0].distance : 99); if (rt_) hits.unshift(rt_); }
    // the unseen box round a ladder does not take a tap meant for a valve or a faucet seen between its rungs (2026-12-29)
    if (tool === 'look' && hits.length && hits[0].object.name === 'climb_pad') { const i = hits.findIndex(h => h.object.name !== 'climb_pad'); let q = i > 0 && hits[i].distance < 3.2 ? hits[i].object : null; while (q && !q.userData.tapOf) q = q.parent; if (q) hits.splice(0, i); }
    if (!hits.length) { labelEl.style.display = 'none'; return; }
    // r100a4zc: in check mode a tap on the unit being checked is the shell's (window.__checkTap: a part card, a panel off). It answers
    // with the line to show ('' for none), or undefined for anything that is not its own, which goes on as before
    if (CHECK && window.__checkTap && tool === 'look' && !(held && held.view)) { const ct_ = window.__checkTap(hits); if (ct_ !== undefined) { labelEl.textContent = ct_ || ''; labelEl.style.display = ct_ ? 'block' : 'none'; return; } }
    const o = hits[0].object; let dr = o; while (dr && !dr.userData.isDoor) dr = dr.parent;
    const say = t => { labelEl.textContent = plainSay(t, o); labelEl.style.display = t ? 'block' : 'none'; };
    { let q = o; while (q && !q.userData.shellOf && !q.userData.streetPanel) q = q.parent;
      if (q) { if (hits[0].distance > 4.5 || behindWall(hits[0])) { labelEl.style.display = 'none'; return; } return q.userData.shellOf ? void tapShell(q.userData.shellOf, ndc_) : say(streetPanel(q.userData.streetPanel)); } }
    if (tool === 'look' && STOPS.test(nodeName(o)) && !(elev && elev.orbit)) { const u = unitOf(o); if (u && u.parent === equip && !u.userData.st && hits[0].distance < 3.2) return say(stopTap(o, u)); }
    { let q = o; while (q && !q.userData.climbOf) q = q.parent; if (q && tool === 'look') { if (hits[0].distance > 5) { labelEl.style.display = 'none'; return; } return say(climbTap(q.userData.climbOf)); } }
    { let q = o; while (q && !q.userData.tapOf) q = q.parent; if (q && tool === 'look') { if (hits[0].distance > 3.2) { labelEl.style.display = 'none'; return; } return say(tapTurn(q.userData.tapOf)); } }
    if (!(elev && elev.orbit)) {
      // round 60, the working view: a click on a placed unit you are not standing at takes you in front of it and does nothing else
      const u0 = unitOf(o), isUnit = !!u0 && u0.parent === equip;
      // round 109: the smoke test's kit and its plug are worked from wherever you stand within reach (the plug lies a step from the
      // kit, and a click on it used to turn you to face it and do nothing); from further off a click takes you to the kit
      const smokeUnit = !!(smoke && isUnit && (u0 === smoke.kit || u0 === smoke.plug));
      if (smokeUnit && hits[0].distance > REACH) return say(smokeGo());
      if (isUnit && !smokeUnit && !fly && !ball && !held && (tool === 'look' || hits[0].distance > REACH) && !nearUnit(u0)) {
        const m = goToUnit(u0); if (m) { lastUnit = u0; return say(unitNameOf(u0) + ': ' + m + ' (click it again to work its parts; walking lets go)'); }
      }
      if (hits[0].distance > REACH) { labelEl.style.display = 'none'; return; }
    }
    if (dr) { toggleDoor(dr); return say('Door: ' + (dr.userData.open ? 'open' : 'closed') + ' (click again)'); }
    if (o.userData.inst) lastUnit = o.userData.inst;     // the Elevation tool and button frame the last thing you clicked when the crosshair is not on a unit
    const nm = partName(o) || o.userData.label || base(o.name), pk = o.userData.pack ? o.userData.pack + ': ' : '';
    // Round 57 (Jake: "the disconnect on the house for the HVAC unit condenser still doesn't open"). It was not the disconnect. Any
    // part that carries a note in wires.json returned that note HERE and never reached lookAction, so it could not do the thing it
    // does. wires.json has an entry for ^disconnect on the condenser, so every click on it printed a paragraph about disconnects
    // and nothing moved. A part that DOES something now does it, and the note is what you get when it does not. This also had a
    // plain bug in it: openPanel was passed `hit`, which does not exist in this scope, so the click threw before it said anything.
    const wt0 = wireText(o);
    if (wt0 && tool === 'look' && !actionOf(o)) {
      const la = lookAction(o, hits[0]);
      openPanel(o, hits[0]);
      const did = la && la !== nm && la !== pk + nm;
      return say(did ? la : pk + nm + ': ' + wt0);
    }
    if (tool === 'elevation') {
      const root = unitOf(o); if (!root || root === o && !o.userData.inst) return say(nm + ': elevation is for a placed fixture or unit');
      const m = elevation(root); setTool('look'); return say(m);
    }
    if (tool === 'cutaway') {
      const sset = sectionSet(o); if (sset) return say(pk + sset);
      const c = pipeCutaway(o, hits[0]); return say(c ? pk + c : pk + nm + ': nothing to cut here');
    }
    if (tool === 'remove') { const r = removePart(o); return say(r ? pk + r : pk + nm + ': that does not come off'); }
    if (tool === 'apart') { const m = takeApart(o); openPanel(o, hits[0]); return say(m); }
    if (tool === 'work') { const w = workPart(o); openPanel(o, hits[0]); return say(w ? pk + w : pk + nm + ': nothing here runs, the panel lists what does'); }
    if ((tool === 'meter' || tool === 'clamp') && meter) return say(meterClick(o, hits[0]));     // round 47: the meters
    if (tool === 'grab' && pliers) return say(grabClick(o, hits[0]));     // round 52: the pliers
    openPanel(o, hits[0]);
    const was_ = panelFor, did_ = lookAction(o, hits[0]); if (panelFor === was_ && infoEl.style.display !== 'none') openPanel(o, hits[0]);      // its buttons say what they do now, not what they did before the tap
    return say(did_);
  }
  document.getElementById('fly').onclick = e => { fly = !fly; e.target.classList.toggle('on', fly); };
  let crouchOn = false, halfOn = false, crawlOn = false;
  // Round 34 (Jake: "I need a crawl state, not just crouch, I am hitting my head in all the floor joists"): C steps stand, crouch,
  // crawl, stand. Crawling the eye is 30 cm off the ground (the joists are 49 cm up off the crawl dirt), the step and the ground
  // probes drop to shin height, and you move at half pace.
  // Round 52 (Jake: "I'm wondering about the crouch button, if it's not fully adjustable. I click it once and I go to a preset
  // position, but if I click and hold, it brings me down in a percentage so I can stop, and I let go, it holds. A lot of times
  // I'm working on something and I go too low or too high").
  //
  // A tap is still the preset step: stand, crouch, crawl, stand. A HOLD runs the eye height smoothly and freezes it where you
  // let go, and each hold runs the opposite way from the last one, so the same button takes you down and back up. Any tap
  // afterwards drops the free height and puts you back on the presets.
  let freeEye = null, eyeRamp = 0, eyeDir = -1, holdT = null;
  const crouchBtn = document.getElementById('crouch');
  function crouchLabel() {
    crouchBtn.textContent = freeEye !== null ? (Math.round(freeEye * 39.37) + ' in') : (crawlOn ? 'Crawling' : (crouchOn ? 'Crouched' : 'Crouch'));
    crouchBtn.classList.toggle('on', crouchOn || freeEye !== null);
  }
  function showEye() {
    if (freeEye === null) return;
    labelEl.textContent = 'eye height ' + Math.round(freeEye * 39.37) + ' in (' + freeEye.toFixed(2) + ' m). Let go and it holds there, hold again to go back the other way';
    labelEl.style.display = 'block'; crouchLabel();
  }
  // Round 60 (Jake, on his phone: "a slider over to the side. All the way up is standing, all the way down is crawling. They can
  // adjust that position all they want to"). One call that puts the eye at any height between the two, for a slider to drive.
  // Crawling is not only a low eye: it is also the 30 cm step and the half pace that get you through the 16 in crawl door, so the
  // stance goes with the height (crawl at or under 42 cm, crouch at or under 80 cm, standing above). The height itself is the same
  // free height the held Crouch button already sets, so the roof and the joists still cap it and a tap on C still takes it back.
  function setEye(h) {
    h = Math.max(0.30, Math.min(EYE, +h || EYE));     // 30 cm is the crawl: the joists are 49 cm up off the crawl dirt
    crawlOn = h <= 0.42; crouchOn = crawlOn || h <= 0.80; halfOn = false; document.getElementById('crouch2').classList.remove('on');
    freeEye = h >= EYE - 0.03 ? null : h; glideEye = null; eyeRamp = 0; crouchLabel();
    return freeEye === null ? EYE : freeEye;
  }
  function eyeWanted() { return freeEye !== null ? freeEye : (crawlOn ? 0.30 : (crouchOn ? 0.55 : (halfOn ? 1.05 : EYE))); }
  function crouchStep() {
    freeEye = null;
    if (!crouchOn) { crouchOn = true; crawlOn = false; }
    else if (!crawlOn) crawlOn = true;
    else { crouchOn = false; crawlOn = false; }
    if (crouchOn) { halfOn = false; document.getElementById('crouch2').classList.remove('on'); }
    crouchLabel();
  }
  function eyeHoldStart() {
    if (eyeRamp) return;
    if (freeEye === null) freeEye = eye;
    eyeRamp = eyeDir; showEye();
  }
  function eyeHoldStop() {
    if (!eyeRamp) return;
    eyeRamp = 0; eyeDir = -eyeDir; crouchLabel();
    labelEl.textContent = 'holding at ' + Math.round(freeEye * 39.37) + ' in. Hold the button again to go back the other way, tap it for the presets';
    labelEl.style.display = 'block';
  }
  crouchBtn.addEventListener('pointerdown', e => { e.preventDefault(); holdT = setTimeout(() => { holdT = null; eyeHoldStart(); }, 220); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) {
    crouchBtn.addEventListener(ev, () => {
      if (holdT) { clearTimeout(holdT); holdT = null; if (ev === 'pointerup') crouchStep(); return; }
      eyeHoldStop();
    });
  }
  document.getElementById('crouch2').onclick = e => { halfOn = !halfOn; if (halfOn) { crouchOn = false; crawlOn = false; document.getElementById('crouch').classList.remove('on'); document.getElementById('crouch').textContent = 'Crouch'; } e.target.classList.toggle('on', halfOn); };
  // zoom: the button snaps to a close field of view, the wheel trims it. Esc / clicking Zoom again goes back to normal.
  const FOV0 = camera.fov;
  function setFov(f) { camera.fov = Math.max(12, Math.min(FOV0, f)); camera.updateProjectionMatrix(); document.getElementById('zoom').classList.toggle('on', camera.fov < FOV0 - 1); }
  document.getElementById('zoom').onclick = () => setFov(camera.fov < FOV0 - 1 ? FOV0 : 24);
  renderer.domElement.addEventListener('wheel', e => { e.preventDefault();
    if (elev && elev.orbit) { elev.orbit.dist = Math.max(0.25, Math.min(80, elev.orbit.dist * (e.deltaY > 0 ? 1.12 : 0.89))); clearTimeout(corrT); corrT = setTimeout(elevCorridor, 150); return; }
    setFov(camera.fov + (e.deltaY > 0 ? 4 : -4)); }, { passive: false });
  // X-ray takes the whole shell, not just the walls. It used to touch wall_, floor_ and door_ only, so you turned it on
  // and the siding, the trim, the gutters, the windows, the ceilings and the roof were all still solid and the house
  // looked exactly the same from outside (Jake: make everything obey the X-ray command). The ground, the drive and the
  // walk stay solid: you are standing on them.
  const XRAY_ON = ['wall_', 'floor_', 'door_', 'ceil_', 'roof_', 'trim_', 'win_', 'stair_', 'curb_', 'soffit', 'platform_', 'fix_walkway'];
  const XRAY_OFF = ['floor_lot', 'floor_patch_lawn', 'trim_riser_collar', 'floor_driveway', 'floor_walk', 'floor_porch', 'floor_stoop'];
  const isShell = n => XRAY_ON.some(p => n.startsWith(p)) && !XRAY_OFF.some(p => n.startsWith(p));
  let xray = false;
  document.getElementById('xray').onclick = e => {
    xray = !xray; e.target.classList.toggle('on', xray);
    for (const g of [house, pipes]) g.traverse(o => { if (o.isMesh && isShell(o.name)) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { m.transparent = xray; m.opacity = xray ? 0.25 : 1; m.depthWrite = !xray; m.needsUpdate = true; } } });
  };
  // The septic plant, the tank, the sewer and the water service are all BURIED. The cutaways were working the whole
  // time and you were looking at them through the lawn (Jake: "can't see anything from the tanks"). The ground stays
  // out of X-ray on purpose, because you are standing on it, so it gets its own switch.
  document.getElementById('ground').onclick = e => {
    groundOn = !groundOn; e.target.classList.toggle('on', groundOn);
    // Back ON brings back only the ground that belongs in this yard. It used to set every ground-named mesh visible:
    // each tank model's own grass and dirt (hidden by its placement; the 540's is a 60 m sheet at lawn height that
    // flickered against the lawn), their section copies, and the lawn patches of the OTHER layouts, which lie straight
    // over this layout's open risers (Jake 2026-09-13: "that weird stuff... is covering the tanks, and I can't see into
    // the tanks").
    for (const g of [house, equip, pipes]) g.traverse(o => { if (o.isMesh && isGround(o)) o.visible = groundOn && showable(o); });
  };
  // A switch, because a house you walk at night is a different house from one you walk at noon, and because a
  // fixture that is off has to LOOK off: the glow goes with the light.
  document.getElementById('lights').onclick = e => {
    lightsOn = !lightsOn; e.target.classList.toggle('on', lightsOn);
    for (const f of fixtures) for (const m of f.mats) { m.emissiveIntensity = lightsOn ? 1 : 0; m.needsUpdate = true; }
    for (const m of ceilGlow) m.emissive.copy(m.color).multiplyScalar(lightsOn ? 0.36 : 0);
    updateLights();
  };
  // ---------------------------------------------------------------- elevation
  // Jake 2026-09-11: "how would I get, like, an elevation view of the septic? same way with an elevation view of the
  // water filter." Point at the thing and press Elevation. Every part of it that ships a _section is swapped for its
  // section, the ground comes off, and you are put side on to the cut face at a long lens, which is what an elevation
  // is. One part at a time is the click cutaway; this is the whole unit at once, framed.
  // Round 19 (Jake 2026-09-14: "if I could click on a toilet, click elevation, boom, it pops me to this elevation plane where
  // the toilet's perfectly in a good view, and I can manipulate things ... same thing with the air conditioner"). Any placed
  // unit now, not only the ones that ship sections: point at it, or click it first, and press Elevation (or E). It is
  // framed square on at a long lens, level with its middle, from the side its sections open to, or from its front when
  // it has none; its sections are swapped in; the house between you and it goes away. Then the pointer is free: drag
  // to turn round the unit, wheel to move in and out, the letter keys slide it across the view, and a click works a
  // part under the mouse the same as in the walk (covers, cutaways, switches, the shower wall). Elevation or Esc brings
  // you back to where you stood.
  let elev = null, lastUnit = null;
  function unitBox(units) {
    // The unit is its BODY and what sits on it. The biggest solid (the cabinet, the tank, the bowl) sets the box, and
    // every part whose own box comes within 60 cm of it is added. A line that leaves the unit for the house (the
    // condenser's whip and lineset, a plant's spray field, a grass sheet) is not the unit: framing the whole model put
    // the condenser at the bottom of a picture of sky.
    const parts = [];
    for (const u of units) u.traverse(o => {
      if (!o.isMesh || !o.visible || o.userData.isStream || isGround(o)) return;
      const bb = new T.Box3().setFromObject(o); if (bb.isEmpty()) return;
      const sz = bb.getSize(new T.Vector3()); parts.push({ bb, vol: sz.x * sz.y * sz.z, span: Math.max(sz.x, sz.y, sz.z) });
    });
    const body = parts.filter(p => p.span < 8).sort((a, b) => b.vol - a.vol)[0];
    if (!body) return new T.Box3();
    const near = body.bb.clone().expandByScalar(0.6), b = body.bb.clone();
    for (const p of parts) if (p.span < 8 && p.bb.intersectsBox(near)) b.union(p.bb);
    return b;
  }
  // Nothing of the house between the camera and the unit. Every house mesh in the corridor from the camera to the unit is
  // hidden while the elevation is up, and comes back with it; it is worked out again after every turn round the unit.
  // The corridor is as wide as the view where the house is, and runs from below the cut up past the roof: cut off at the
  // cut's own height it left the floor over the camera and the crawl's pipes across the top of the picture. Pipes and
  // the other placed units go too when their middle is inside the house's stem wall (the crawl runs, the hose bib through
  // the wall, the kitchen appliances); the sewer, the air line and the conduit that run out to a yard unit, and the
  // blower on the outside of the wall, are outside it and stay. The yard's own things go wherever they are.
  function elevCorridor() {
    if (!elev) return;
    for (const [o, v] of elev.corr) o.visible = v; elev.corr.clear();
    const c = elev.orbit.centre, size = elev.size, wide = elev.span * 0.62 * camera.aspect + 1.0;
    const corridor = new T.Box3().setFromPoints([pos.clone(), c.clone()]).expandByVector(new T.Vector3(wide, size.y * 0.6, wide));
    corridor.max.y = Math.max(corridor.max.y, 30);
    house.traverse(o => { if (!o.isMesh || !o.visible) return; const bb = new T.Box3().setFromObject(o); if (!bb.intersectsBox(corridor)) return; elev.corr.set(o, o.visible); o.visible = false; });
    let stem = null; house.traverse(o => { if (o.isMesh && (nodeName(o) === 'wall_crawl_stem' || nodeName(o) === 'fix_footing_slab')) stem = (stem || new T.Box3()).expandByObject(o); });
    const inHouse = (bb, m_) => { const m = bb.getCenter(new T.Vector3()); return m.x > stem.min.x - m_ && m.x < stem.max.x + m_ && m.z > stem.min.z - m_ && m.z < stem.max.z + m_; };
    if (stem) for (const grp of [pipes, ...equip.children.filter(u => !elev.roots.includes(u))]) grp.traverse(o => {
      if (!o.isMesh || !o.visible) return; const bb = new T.Box3().setFromObject(o);
      const yardThing = grp !== pipes && /^little\//.test(o.userData.pack || '');
      if (!bb.intersectsBox(corridor) || !(yardThing || inHouse(bb, grp === pipes ? 0.25 : 0))) return;
      elev.corr.set(o, o.visible); o.visible = false;
    });
  }
  function orbitStep(speed) {
    const O = elev.orbit, q = camera.quaternion;
    const right = new T.Vector3(1, 0, 0).applyQuaternion(q), upv = new T.Vector3(0, 1, 0).applyQuaternion(q);
    if (keys.KeyD) O.centre.addScaledVector(right, speed); if (keys.KeyA) O.centre.addScaledVector(right, -speed);
    if (keys.KeyW || keys.Space) O.centre.addScaledVector(upv, speed); if (keys.KeyS || keys.KeyC) O.centre.addScaledVector(upv, -speed);
    const f = new T.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    pos.copy(O.centre).addScaledVector(f, -O.dist);
  }
  function elevation(given) {
    if (elev) {
      for (const [o, m] of (elev.clipped || [])) o.material = m;
      for (const [o, v] of elev.corr) o.visible = v;
      for (const [o, v] of elev.vis) o.visible = v;
      for (const u of (elev.roots || [])) if (u.userData.elevSectionWas !== undefined) { u.userData.sectionOpen = u.userData.elevSectionWas; delete u.userData.elevSectionWas; refreshStreams(u); }
      setFov(elev.fov); pos.copy(elev.pos); yaw = elev.yaw; pitch = elev.pitch;
      if (elev.ground && !groundOn) document.getElementById('ground').click();
      if (fly !== elev.fly) document.getElementById('fly').click();     // you used to come back out of elevation still flying
      elev = null; document.getElementById('elev').classList.remove('on');
      return 'elevation off';
    }
    // a raycaster of its own: the shared one is retuned every frame by the floor and collision probes
    const eray = new T.Raycaster(); eray.setFromCamera(new T.Vector2(0, 0), camera); eray.far = 40;
    const hits = eray.intersectObjects([...equip.children, ...pipes.children], true).filter(h => h.object.visible);
    // the placed unit, which is a child of equip. Walking up to "whatever has no parent" gave the whole equipment
    // group once, and framing that put the camera 260 m away looking at empty sky.
    let root = null;
    if (hits.length) { for (let p = hits[0].object; p; p = p.parent) { if (p.parent === equip) { root = p; break; } } if (!root) root = hits[0].object.userData.inst || null; }
    if (given && given.parent === equip) root = given;
    if (!root) root = lastUnit && equip.children.includes(lastUnit) ? lastUnit : null;
    if (!root) return 'pick the Elevation tool and click a unit or a fixture';
    // A system is cut as a system. The two tank spray plant is the AquaKlear AND the 540 behind it, and cutting only the
    // one you pointed at showed half the train (Jake 2026-09-13: "the elevation of the two part spray system should
    // include the elevation cutaway view of the Infiltrator spray tank as well"). Placements that belong together carry
    // the same elevation_group; each unit's parts are matched within that unit, since both have a water_section.
    const roots = root.userData.elevGroup ? equip.children.filter(c => c.userData.elevGroup === root.userData.elevGroup) : [root];
    const vis = new Map(), secs = [], solids = [];
    for (const unit of roots) {
    const named = {};
    unit.traverse(o => { const k = partName(o); if (k) (named[k] = named[k] || []).push(o); });
    for (const k in named) {
      if (!/_section$/.test(k)) continue;
      // The excavation ships a section too. Swapped in, it stood behind every cutaway as a brown wall of dirt.
      if (/^(soil|grass|backfill)/.test(k)) continue;
      const solid = named[k.slice(0, -8)];
      // A part the placement hides stays hidden in elevation too. Hide patterns hide every section at load, so the
      // section alone cannot say whether it belongs: its SOLID can. The AquaKlear's gray water state is hidden in the
      // house, and without this its section came back in every elevation as a second body of water.
      // Nor does a state part that is switched off: the lift station's drawn down water is a section of its own, and it
      // used to come up in elevation beside the water that was actually in the basin.
      const shown = o => { for (let p = o; p && p !== unit; p = p.parent) if (!p.visible) return false; return true; };
      if (named[k].every(o => o.userData.placeHidden) || (solid && solid.every(o => o.userData.placeHidden || !shown(o)))) continue;
      for (const o of named[k]) { vis.set(o, o.visible); o.visible = true; secs.push(o); }
      if (solid) for (const o of solid) { vis.set(o, o.visible); o.visible = false; solids.push(o); }
    }
    // a placement's section_set (the toilet: tank_shell to tank_section, the bowl, the seat, the waters) is opened the same
    // way, and its also_hide parts (the seat lid and hinges) come off: the tank stayed solid in elevation without this
    const SS = unit.userData.sectionSet;
    if (SS) {
      for (const [a, bname] of Object.entries(SS.pairs || {})) {
        if (!named[bname] || !named[a] || named[a].every(o => o.userData.placeHidden)) continue;
        // the generic pass may have shown the section already (tank_section) without knowing its solid is tank_shell,
        // not "tank": the solid still has to go, or the tank stood solid with its section inside it
        for (const o of named[bname]) { if (secs.includes(o) || o.userData.isStream) continue; vis.set(o, o.visible); o.visible = true; secs.push(o); for (let q = o.parent; q && q !== unit; q = q.parent) q.visible = true; }
        for (const o of named[a]) { if (o.userData.isStream) continue; if (!vis.has(o)) vis.set(o, o.visible); o.visible = false; if (!solids.includes(o)) solids.push(o); }
      }
      unit.userData.elevSectionWas = unit.userData.sectionOpen; unit.userData.sectionOpen = true; refreshStreams(unit);
      for (const a of (SS.also_hide || [])) for (const o of (named[a] || [])) { vis.set(o, o.visible); o.visible = false; }
    }
    }
    // Frame the UNIT (its sections and solids, whatever is showing), not the whole model: the plant's own spray field is
    // part of its GLB and spans the back yard, so framing the model put the camera 260 m out in a field looking at sky.
    // the whole unit is the sections that show plus the solids they replaced, or the "whole" box is the kept halves alone
    // and the open side cannot be told from the solid one (the toilet was framed from its solid side)
    const whole = unitBox(roots);
    for (const o of solids) whole.union(new T.Box3().setFromObject(o));
    if (whole.isEmpty()) { for (const [o, v] of vis) o.visible = v; return nodeName(hits.length ? hits[0].object : root) + ': nothing to frame'; }
    const cut = new T.Box3(); for (const o of secs) cut.expandByObject(o);
    const c = whole.getCenter(new T.Vector3()), size = whole.getSize(new T.Vector3());
    // stand on the side the section took away, which is the open face; a unit with no sections is looked at from its
    // FRONT, which is the socket's +Y in Blender and the placed root's -Z here (the toilet's bowl end, the furnace's doors)
    let dir = null;
    // Round 87 (Jake, the buried filter opened from its closed side: "spin around to the other side, the cutaway is coming from the
    // other end"). The open face is the side of the SOLID the section replaced that the kept half does not cover. Measured against
    // the whole unit's box instead, the excavation's soil block pulled the centre off the housing and the camera stood on the wrong side.
    if (secs.length) {
      const sb = new T.Box3(); for (const o of solids) sb.expandByObject(o);
      const ref = sb.isEmpty() ? c : sb.getCenter(new T.Vector3());
      const away = ref.clone().sub(cut.getCenter(new T.Vector3())); away.y = 0; if (away.lengthSq() > 1e-4) dir = away.normalize();
    }
    if (!dir) { dir = new T.Vector3(0, 0, -1).applyQuaternion(root.getWorldQuaternion(new T.Quaternion())); dir.y = 0; dir = dir.lengthSq() > 1e-4 ? dir.normalize() : new T.Vector3(0, 0, 1); }
    const span = Math.max(size.x, size.y, size.z);
    const FOVE = 22; let d = (span * 0.62) / Math.tan(FOVE * Math.PI / 360) + span * 0.3;
    // A system laid out in a line (the gravity tank and its field, 23 m end to end) is looked at square on, across its
    // length, from the side its sections are open to, and framed by that length in the view's WIDTH. Framed by the
    // open side's average it put the camera 60 m out on the train's own axis looking at the end of the tank.
    if (roots.length > 1) {
      const alongX = size.x >= size.z, axis = alongX ? new T.Vector3(0, 0, 1) : new T.Vector3(1, 0, 0);
      const away = c.clone().sub(cut.isEmpty() ? c : cut.getCenter(new T.Vector3())); away.y = 0;
      dir = axis.multiplyScalar(away.dot(axis) < 0 ? -1 : 1);
      const vf = FOVE * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
      const across = alongX ? size.x : size.z, deep = alongX ? size.z : size.x;
      d = Math.max((across * 0.56) / Math.tan(hf / 2), (size.y * 0.8) / Math.tan(vf / 2)) + deep * 0.5;
    }
    elev = { vis: vis, corr: new Map(), fov: camera.fov, pos: pos.clone(), yaw: yaw, pitch: pitch, ground: groundOn, fly: fly, roots: roots, size: size, span: span, orbit: { centre: c.clone(), dist: d }, clipped: [] };
    // The unit's own shell comes off on the open side too (round 20, the kitchen sink: its sections sat inside a closed cabinet).
    // Every big part that is not a section and encloses things (a cabinet, its doors, a counter, a closet wall, a housing) is
    // clipped at the plane the sections are cut on, on the camera's side. Restored with everything else on the way out.
    if (secs.length) {
      let far = -Infinity; const corner = new T.Vector3();
      for (const o of secs) { const bb = new T.Box3().setFromObject(o); for (let i = 0; i < 8; i++) { corner.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z); far = Math.max(far, dir.dot(corner)); } }
      const plane = new T.Plane(dir.clone().negate(), far - 0.002);
      for (const u of roots) u.traverse(o => {
        if (!o.isMesh || !o.visible || secs.includes(o)) return; const pn = partName(o) || '';
        if (!/cabinet|^door_|counter|closet|wall|platform|housing|shell$|jacket|case$|box$|dishwasher|backsplash/.test(pn)) return;
        const old = o.material, ms = (Array.isArray(old) ? old : [old]).map(m => { const cm = m.clone(); cm.clippingPlanes = [plane]; cm.side = T.DoubleSide; cm.needsUpdate = true; return cm; });
        o.material = Array.isArray(old) ? ms : ms[0]; elev.clipped.push([o, old]);
      });
    }
    // a buried unit needs the lawn off; a fixture in a room does not
    if (groundOn && whole.min.y < -0.3) document.getElementById('ground').click();
    pos.copy(c).addScaledVector(dir, d);
    const f = c.clone().sub(pos).normalize();
    yaw = Math.atan2(-f.x, -f.z); pitch = 0;
    elevCorridor();
    setFov(FOVE); if (!fly) document.getElementById('fly').click();
    if (document.pointerLockElement) document.exitPointerLock();
    document.getElementById('elev').classList.add('on');
    const names = roots.map(u => { let pk = null; u.traverse(o => { if (!pk && o.userData.pack) pk = o.userData.pack; }); return pk || u.name || 'unit'; }).join(' + ');
    return 'elevation: ' + names + (secs.length ? ', ' + secs.length + ' parts sectioned' : '') + '. Drag to turn round it, wheel in and out, click a part to work it, Elevation or Esc to come back';
  }
  document.getElementById('elev').onclick = () => { if (elev) { const m = elevation(); labelEl.textContent = m; labelEl.style.display = 'block'; } else setTool('elevation'); };
  let roofOn = true;
  document.getElementById('roof').onclick = e => { roofOn = !roofOn; e.target.classList.toggle('on', roofOn); house.traverse(o => { if (o.isMesh && (o.name.startsWith('roof_') || o.name.startsWith('ceil_'))) o.visible = roofOn; }); };
  // layout picker: one select per config key, rebuilt equipment on change
  (() => {
    const host = document.getElementById('layout'); if (!host) return;
    // round 109: the new values in plain words (the rest read well enough as they are named)
    const WORDS = { 'kitchen_vent=roof': 'kitchen vent through the roof', 'kitchen_vent=aav': 'sure vent under the kitchen sink', 'condensate_tie=outside': 'condensate runs outside', 'condensate_tie=drain': 'condensate tied into the drain',
      'fault=vent_open_attic': 'smell: open vent in the attic', 'fault=vent_hole_wall': 'smell: hole in a vent in the wall', 'fault=standpipe_no_trap': 'smell: standpipe with no trap', 'fault=condensate_trap_dry': 'smell: dry condensate trap',
      'fault=wax_ring': 'smell: failed wax ring', 'fault=slip_joint': 'smell: leaking slip joint', 'fault=dry_trap': 'smell: dry trap', 'fault=aav_stuck': 'smell: bad sure vent', 'fault=surprise': 'smell: surprise me' };
    for (const [k, vals] of Object.entries(CONFIG_CHOICES)) {
      const sel = document.createElement('select'); sel.title = k;
      for (const v of vals) { const o = document.createElement('option'); o.value = v; o.textContent = WORDS[k + '=' + v] || v.replace(/_/g, ' '); sel.appendChild(o); }
      sel.value = CONFIG[k];
      sel.onchange = async () => { if (k === 'foundation') { await switchFoundation(sel.value); for (const s_ of host.querySelectorAll('select')) s_.value = CONFIG[s_.title]; return; } CONFIG[k] = sel.value; await reconfigure(); };     // 2026-09-25: a new house is a new set of files
      host.appendChild(sel);
    }
  })();
  // Round 45 (Jake: "I need to be able to toggle real quick and make sure all that looks actually good"): the add ons tab. Each one
  // is a config key the placement list reads, so turning it on puts the unit in and turning it off takes it out, with no reload.
  const ADDON_NAME = { reverse_osmosis: 'reverse osmosis system', soft_start: 'soft start', surge_condenser: 'surge protector', locking_caps: 'locking refrigerant caps', cleanout: 'yard cleanout', saddle_tee: 'saddle tee cleanout', surge_panel: 'whole house surge protector', softener: 'water softener', filter: 'spray pump filter', expansion_tank: 'thermal expansion tank',
    bidet: 'bidet seat', co_detector: 'CO detector', uv_light: 'UV coil light', dehumidifier: 'whole home dehumidifier', fresh_air: 'fresh air duct', hammer_arrestors: 'water hammer arrestors', scale_inhibitor: 'scale inhibitor',
    mixing_valve: 'thermostatic mixing valve', surge_wh: 'water heater surge protector', iaq_monitor: 'air quality monitor', media_cabinet: 'media air cleaner', purifier: 'in duct air purifier', erv: 'ERV', sludgehammer: 'SludgeHammer', freeze_cover: 'hose bib freeze cover', vacuum_breaker: 'hose bib vacuum breaker',
    flowsmart: 'YoLink FlowSmart', irrigation: 'irrigation tee', leak_sensor: 'leak sensor', recirc_pump: 'recirculation pump and crossover valve', recirc_return: 'dedicated return line and its pump' };     // round 106     // round 104
  const UNIT_ADDONS = [[/condenser/, ['soft_start', 'surge_condenser', 'locking_caps']], [/^sewer_line/, ['cleanout', 'saddle_tee']], [/electric_panel/, ['surge_panel']], [/kitchen_sink/, ['reverse_osmosis']], [/spray_pump_filter|septic_lee|aquaklear/, ['filter']], [/water_softener/, ['softener']],
    // round 89: the new add ons, offered on the unit they go on (addonFits keeps the offer to layouts where it would actually be placed)
    [/gas_tank_water_heater|electric_tank_water_heater|thermostatic_mixing_valve/, ['mixing_valve']], [/^thermostatic_mixing_valve/, ['recirc_pump', 'recirc_return']], [/electric_tank_water_heater|wh_surge_protector/, ['surge_wh']],
    [/^thermostat_|air_quality_monitor/, ['iaq_monitor']], [/hvac_furnace_std80|media_air_cleaner|induct_purifier/, ['media_cabinet', 'purifier']],
    [/hvac_furnace|hvac_air_handler|^erv/, ['erv']], [/septic_tank_risers|pump_tank_trash|sludgehammer/, ['sludgehammer']],
    [/^flowsmart/, ['irrigation', 'leak_sensor']],     // round 104: offered on the FlowSmart itself
    [/gas_tank_water_heater|electric_tank_water_heater|hybrid_water_heater/, ['expansion_tank']]];     // round 104c: the tank heaters' expansion tank
  // does switching this add on on put anything in THIS layout (a placement whose config names the key, or an add on block on a unit
  // this layout places)? The unit panel only offers what fits: the surge device is an attic electric tank add on, not a closet one.
  // round 89: two add ons that do the same job on the same unit: the ERV and the heat pump air handler's own fresh air duct both bring in
  // outside air (the ERV agent: show one), so switching one on switches the other off
  const ADDON_EXCLUSIVE = { erv: 'fresh_air', fresh_air: 'erv', recirc_pump: 'recirc_return', recirc_return: 'recirc_pump', cleanout: 'saddle_tee', saddle_tee: 'cleanout' };     // round 112: the yard line has the factory cleanout or a saddle tee     // round 106: the crossover or a dedicated return, never both
  function addonExclusive(k) { const o = ADDON_EXCLUSIVE[k]; if (o && CONFIG[k] === 'yes' && CONFIG[o] === 'yes') CONFIG[o] = 'no'; }
  function addonFits(k) {
    const was = CONFIG[k]; CONFIG[k] = 'yes';
    try { return ((placements && placements.placements) || []).some(pl => pl.model && (pl.addon && pl.addon[k] ? wants(pl) : (String(pl.config || '').indexOf(k + '=') >= 0 && wants(pl)))); }
    finally { CONFIG[k] = was; }
  }
  // round 105 (Jake 2026-11-01: the mixing valve goes on tank water heaters only, never a tankless): an add on in this set is offered in the
  // list only where switching it on would place something in this layout, and a layout that cannot have it switches it off (the list is
  // drawn again after every layout change, window.__drawAddons)
  const ADDON_WHERE_PLACED = new Set(['mixing_valve', 'recirc_pump', 'recirc_return', 'saddle_tee']);     // round 112: the saddle tee too
  // round 112: offered in the list only where it fits even when it is in (the factory yard cleanout is in by default, so a layout
  // without a gravity line must not reset it: it is simply not offered there)
  const ADDON_ONLY_WHERE = new Set(['cleanout']);     // round 106: the return too     // round 105b: the pump only with the valve in
  function addonGuard() { if (CONFIG.recirc_pump === 'yes' && CONFIG.recirc_return === 'yes') CONFIG.recirc_pump = 'no';     // round 106: a link that names both gets the return
    for (const k of ADDON_WHERE_PLACED) if (CONFIG[k] === 'yes' && !addonFits(k)) CONFIG[k] = 'no'; }
  const ADDONS = [
    ['reverse_osmosis', 'Reverse osmosis under the kitchen sink'],
    ['soft_start', 'Soft start on the condenser'],
    ['surge_condenser', 'Surge protector at the condenser'],
    ['locking_caps', 'Locking caps on the condenser\'s refrigerant ports'],     // round 111
    ['cleanout', 'Yard cleanout on the sewer line (as built)'],     // round 112
    ['saddle_tee', 'Saddle tee cleanout added on the sewer line'],     // round 112
    ['surge_panel', 'Whole house surge at the panel'],
    ['softener', 'Water softener in the garage'],
    ['filter', 'Filter on the spray pump'],
    // round 89 (Jake 2026-09-23): each shows only where its unit is placed in this layout
    ['bidet', 'Bidet seat on the toilets'],
    ['co_detector', 'CO detector at the furnace'],
    ['uv_light', 'UV light on the coil'],
    ['dehumidifier', 'Whole home dehumidifier (attic air handler)'],
    ['fresh_air', 'Fresh air duct (attic air handler)'],
    ['hammer_arrestors', 'Water hammer arrestors at the washer box'],
    ['scale_inhibitor', 'Scale inhibitor at the water heater'],
    // round 89 integration: the add on models built 2026-09-23
    ['mixing_valve', 'Thermostatic mixing valve at the attic tank water heater (tank heaters only)'],
    ['surge_wh', 'Surge protector on the attic electric water heater'],
    ['iaq_monitor', 'Air quality monitor on the hall wall'],
    ['media_cabinet', 'Media filter cabinet: under the 80% furnace, or on the attic air handler\'s return'],     // round 107
    ['purifier', 'In duct purifier on the furnace plenum (80%)'],
    ['erv', 'ERV in the attic'],
    ['sludgehammer', 'SludgeHammer in the septic tank (gravity or trash tank)'],
    ['freeze_cover', 'Freeze cover on the front hose bib'],
    ['vacuum_breaker', 'Vacuum breaker on the front hose bib'],
    // round 104 (Jake 2026-10-31): the YoLink FlowSmart in a valve box after the meter, with its hub by the router; the irrigation tee and
    // the leak sensor show once the FlowSmart is in
    ['flowsmart', 'YoLink FlowSmart: in a valve box after the meter, or after a well\'s pressure tank (and its hub)'],
    ['irrigation', 'Irrigation tee before the FlowSmart (the sprinklers stay on)'],
    ['leak_sensor', 'YoLink leak sensor by the water heater'],
    // round 104c (Jake 2026-10-31): the check valve in the FlowSmart's box closes the system, so the water heater needs its expansion tank;
    // the tank heaters have carried it as an add on block since round 46, but only a link could switch it on
    ['expansion_tank', 'Thermal expansion tank on the water heater (a check valve closes the system)'],
    // round 105b (Jake 2026-11-01): the recirculation pump goes after the mixing valve, so it pushes mixed water round the house
    ['recirc_pump', 'Recirculation: the pump after the mixing valve, a crossover valve under the far sink (with the mixing valve in)'],
    // round 106 (Jake 2026-11-01): a house that already has a return line; the crossover stays the default
    ['recirc_return', 'Recirculation: a dedicated return line, the pump on the return (with the mixing valve in)'],
  ];
  (() => {
    const host = document.getElementById('addons'); if (!host) return;
    const draw = () => {
      host.innerHTML = '';
      for (const [k, lab] of ADDONS) {
        if (ADDON_WHERE_PLACED.has(k) && CONFIG[k] !== 'yes' && !addonFits(k)) continue;     // round 105
        if (ADDON_ONLY_WHERE.has(k) && !addonFits(k)) continue;     // round 112
        const row = document.createElement('div'); row.className = 'addon';
        const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = lab; row.appendChild(nm);
        const b = document.createElement('button'); const on = CONFIG[k] === 'yes';
        b.textContent = on ? 'remove' : 'add'; b.classList.toggle('on', on);
        b.onclick = async () => {
          CONFIG[k] = on ? 'no' : 'yes'; addonExclusive(k); b.textContent = 'working'; await reconfigure(); draw();
          labelEl.textContent = lab + ': ' + (CONFIG[k] === 'yes' ? 'in' : 'out'); labelEl.style.display = 'block';
        };
        row.appendChild(b); host.appendChild(row);
      }
    };
    draw(); window.__drawAddons = draw;     // round 105: drawn again after a layout change
  })();
  // Round 60, "What can I do here" (Jake: "it's not very conducive to someone being like, what's capable with this app?"). One tap
  // and every unit within 9 m in front of you wears its name for six seconds. A tap on a name is a click on that unit: it takes
  // you in front of it, or if you are already there it opens its verbs. Nothing is lit the rest of the time.
  let canMarks = [], canUntil = 0;
  function unitNameOf(u) {
    const pk = u.userData.pack || u.userData.model || ''; const P = (INFO.packs && INFO.packs[pk]) || {};
    let n = (u.userData.pl && u.userData.pl.title) || P.name || pretty(u.userData.model || u.name);
    // file names are not what a tech calls the thing
    n = n.replace(/^hvac /, '').replace(/\bstd80\b/, '(80%)').replace(/\bcond96\b/, '(96%)').replace(/^thermostat .*/, 'thermostat').replace(/ r\d+$/, '').replace(/\bac$/, 'AC');
    return n.charAt(0).toUpperCase() + n.slice(1);
  }
  // Only what you could SEE: a straight line from your eye to the unit that no WALL crosses. Walls only (the col_ shells, which
  // have the doorways cut out of them): furniture and a unit's own cabinet block are colliders too, and a line to a unit's
  // middle always hits its own block. The first cut listed the fridge, the range and the furnace through a wall.
  function wallBetween(a, b) {
    const d = new T.Vector3().subVectors(b, a), len = d.length(); if (len < 0.05) return false;
    ray.set(a, d.divideScalar(len)); ray.far = Math.max(0, len - 0.25);
    return ray.intersectObjects(colliders.filter(c => c.name.startsWith('col_')), false).length > 0;
  }
  function firstMesh(u) { let m = null; u.traverse(x => { if (!m && x.isMesh && shownInTree(x) && !x.userData.isStream && !isGround(x)) m = x; }); return m; }
  function whatCanIDo() {
    for (const k of canMarks) k.el.remove(); canMarks = [];
    const fwdv = new T.Vector3(); camera.getWorldDirection(fwdv);
    for (const u of equip.children) {
      if (!u.visible) continue; const b = workBox(u); if (b.isEmpty()) continue;
      const c = b.getCenter(new T.Vector3()), to = c.clone().sub(camera.position), d = to.length();
      if (d > 9 || to.normalize().dot(fwdv) < 0.2) continue;
      if (wallBetween(camera.position, new T.Vector3(c.x, Math.min(b.max.y - 0.05, Math.max(c.y, camera.position.y - 0.4)), c.z))) continue;
      const el = document.createElement('div'); el.className = 'canmark'; el.textContent = unitNameOf(u);
      el.onclick = ev => { ev.stopPropagation(); const m = firstMesh(u); if (!m) return;
        if (!nearUnit(u) && !fly && !ball && !held) { const msg = goToUnit(u); lastUnit = u; if (msg) { labelEl.textContent = unitNameOf(u) + ': ' + msg; labelEl.style.display = 'block'; } }
        else { openPanel(m, { point: c, object: m }); }
        canUntil = 0; };
      document.body.appendChild(el); canMarks.push({ el, at: new T.Vector3(c.x, b.max.y + 0.05, c.z) });
    }
    canUntil = performance.now() + 6000;
    return null;
  }
  const _cv = new T.Vector3();
  function stepCanMarks() {
    if (!canMarks.length) return;
    if (performance.now() > canUntil) { for (const k of canMarks) k.el.remove(); canMarks = []; return; }
    for (const k of canMarks) { _cv.copy(k.at).project(camera); const off = _cv.z > 1 || Math.abs(_cv.x) > 1.05 || Math.abs(_cv.y) > 1.05;
      k.el.style.display = off ? 'none' : 'block'; if (!off) { k.el.style.left = ((_cv.x + 1) / 2 * innerWidth) + 'px'; k.el.style.top = ((1 - _cv.y) / 2 * innerHeight) + 'px'; } }
  }
  // Jake, after trying it: "what I don't like is three things you can work here, tap a name. I think it's pretty intuitive to just
  // tap... what can I do here also needs to come off. It needs to be intuitive." The button and its message are gone. The name
  // tags themselves are kept as walk.whatCanIDo() for a test or a lesson to call; nothing on the page calls it.
  // ---------------------------------------------------------------- round 109: the smoke test (Jake 2026-11-12)
  // Jake's video "Something Smells in My House" ends on the test that finds the smell: close the line off at the yard cleanout, toward
  // the tank or the street, and pump fog into the drains and the vents with a fog machine and a blower. Fog out of the roof vents is
  // normal. Fog anywhere inside the house is the leak, and that is where we make the repair. Here the test is a TOOL in the Toolbox.
  // Picking it sets the kit out at this yard's cleanout and takes you there, and the job is done in a tech's order, each step a tap on
  // the real part: the cleanout plug out, the test plug down the riser and blown up, the blower on the riser, the fog machine on. Then
  // the fog fills the system along the pipes' own centrelines and comes out where it really would.
  //
  // What the page reads. smoke_test.json (the pipe build writes one per house beside drains.json): the yard cleanout of each sewer
  // layout, the roof vents, the leak point of each smell that is built into the pipes, and every drain and vent centreline the fog
  // fills with its distance from the cleanout (a trap arm ends at the trap weir: a wet trap stops fog). The kit and the plug are not
  // placements: placements.json carries their packs and hide lists under "tools", and the tool stands them where the cleanout is.
  // The smells the pipes do not carry are staged on the models already in the house (SMELL_AT), each leak point taken from the
  // placed model's own node, each on the sewer side of the trap water. The words of every smell's card are in info.json ("smells").
  // The kit's own names (smoke_test_kit/HANDOFF.md). They are tested by what they begin with, because the kit's layout may be built
  // again: a tap on any blower_ part but its cord (the fan, its handle, the reducer under it) is the blower; a tap on the fog machine
  // (its body, nozzle, base, the bucket or stool it stands on, the remote on the lawn) is the fog. The fluid cap, the tank and the
  // fluid keep their own clicks (cap_off). Every place and direction is read off the placed model: its parts' own boxes, and the
  // markers fog_nozzle_point and blower_inlet_point. The plug's hose ends at test_plug_hose_end_point, its chain at test_plug_ring,
  // and test_plug_hose_valve is the valve the builder left for the far end of the hose.
  const SMOKE_KIT = { kit: 'smoke_test_kit.glb', plug: 'test_plug.glb', blower: /^blower_(?!cord|inlet)/, fogger: /^fog_(?!fluid|puff)/, fogBody: /^fog_(machine|bucket|stand)/, cord: /cord|remote/, blowerSide: /^(blower_|air_packet_)/, bucket: /^fog_(bucket|stand)/, puff: /^fog_puff_/,
    blowerClip: 'blower_run', fogClip: 'fog_on', inflate: 'plug_inflate', nozzle: 'fog_nozzle_point', inlet: 'blower_inlet_point', hoseEnd: 'test_plug_hose_end_point', chainEnd: 'test_plug_ring', hoseValve: 'test_plug_hose_valve' };
  const SMOKE_OPEN_ROADS = false;
  // the fog machine on its bucket, once the fog side stands on the lawn: false tips it by the least that puts its fog into the
  // blower's open top; true aims its nozzle dead at the inlet's middle (34 degrees nose down at the lowest riser there is today)
  const SMOKE_AIM_AT_INLET = false;
  const SMOKE_RULE = 'Fog out of the roof vents is normal. Fog anywhere inside the house is the leak, and that is where we make the repair.';
  // a smell staged by the page: the unit it is on (socket and model), the state parts that show it, the part the fog comes out at
  const SMELL_AT = {
    wax_ring: { socket: 'sock_toilet_hall_bath', model: /^toilet/, show: ['base_stain', 'base_gap'], at: 'base_gap', from: 'wax_ring' },
    slip_joint: { socket: 'sock_vanity_hall_bath', model: /^bath_vanity/, show: ['trap_leak'], at: 'p_trap_arm_washer', cabinet: /^bath_vanity/ },
    dry_trap: { socket: 'sock_tub_hall_bath', model: /^shower/, hide: ['trap_water'], at: 'strainer' },
    aav_stuck: { socket: 'sock_kitchen_sink_kitchen', model: /^air_admittance_valve/, clips: ['stuck_open', 'gas_out'], at: 'aav_inlet_point', cabinet: /^kitchen_sink/ } };
  // what a smell needs of the layout. The pipe layer's own tag on its fault says it where there is one (smellNeeds); these are the
  // page's: a bad sure vent needs a sure vent, a dry condensate trap needs the air handler's condensate tied into the drain
  const TIE_HVAC = ['heatpump_attic', 'electric_attic', 'electric_attic_ra15', 'heatpump_attic_rd18', 'heatpump_attic_rp14', 'heatpump_attic_rp15'];
  const SMELL_NEEDS = { aav_stuck: { kitchen_vent: ['aav'] }, condensate_trap_dry: { foundation: ['crawl'], condensate_tie: ['drain'] } };
  const NEED_WORDS = { kitchen_vent: 'the kitchen vent is a sure vent under the sink', condensate_tie: 'the condensate is tied into the house drain', hvac: 'the heating and cooling is the air handler in the attic' };
  let smoke = null, smokeBusy = false, smellMoved = '';
  const bl3 = q => new T.Vector3(q[0], q[2], -q[1]);
  const _s1 = new T.Vector3(), _s2 = new T.Vector3(), _sOne = new T.Vector3(1, 1, 1), _sUp = new T.Vector3(0, 1, 0), _sX = new T.Vector3(1, 0, 0), _sSize = new T.Vector2();
  const toward = (v, to, step) => v < to ? Math.min(to, v + step) : Math.max(to, v - step);
  const ease3 = k => k * k * (3 - 2 * k);
  // a list out of the map, whether the pipe build wrote it as a list or as an object keyed by name
  function smokeList(v, keyName) { if (!v) return []; return Array.isArray(v) ? v : Object.keys(v).map(k => Object.assign({ [keyName]: k }, v[k])); }
  // the pipe layer's entry for a smell: the one whose tag this layout would pass with that smell staged, else the first of that name
  function smokeFault(key) { const all = smokeList(SMOKE && SMOKE.faults, 'key').filter(f => f.key === key); return all.find(f => inConfig(f.config, { fault: key })) || all[0] || null; }
  function smokeCleanout() { if (CONFIG.cleanout === 'no' && /^(septic|city)_gravity$/.test(CONFIG.sewer)) return null;     // round 112: the factory cleanout is out
    return smokeList(SMOKE && SMOKE.cleanouts, 'sewer').find(c => c.config !== undefined && c.config !== null ? inConfig(c.config) : c.sewer === CONFIG.sewer) || null; }
  // the hvac layouts that have the condensate line to the drain: read off the pipe layer's own tags when the map is in
  function tieHvac() {
    const got = new Set();
    if (SMOKE) for (const e of smokeList(SMOKE.fog_paths, 'name').concat(smokeList(SMOKE.faults, 'key'))) {
      const c = String(e.config || ''); if (c.indexOf('condensate_tie=drain') < 0) continue;
      for (const cl of c.split(';')[0].split('&')) if (cl.indexOf('hvac=') === 0) for (const v of cl.slice(5).split('|')) got.add(v);
    }
    // (the heat pump's air handler first: it is the one in Jake's video, and the one a smell picked by name switches to)
    return got.size ? TIE_HVAC.filter(v => got.has(v)).concat([...got].filter(v => TIE_HVAC.indexOf(v) < 0)) : TIE_HVAC;
  }
  function smellName(key) { const I = INFO.smells && INFO.smells[key]; return (I && I.name) || capFirst(pretty(key)); }
  function smellNeeds(key) {
    const need = {}; for (const [k, v] of Object.entries(SMELL_NEEDS[key] || {})) need[k] = v.slice();
    if (key === 'condensate_trap_dry') need.hvac = tieHvac();
    const f = smokeFault(key);
    if (f && f.config) for (const cl of String(f.config).split(';')[0].split('&')) { const i = cl.indexOf('='), k = cl.slice(0, i); if (k !== 'fault' && CONFIG[k] !== undefined) need[k] = cl.slice(i + 1).split('|'); }
    // (the first of a list is what a smell picked by name switches to: the page's own order of air handlers, not the pipe build's)
    if (need.hvac) need.hvac = TIE_HVAC.filter(v => need.hvac.indexOf(v) >= 0).concat(need.hvac.filter(v => TIE_HVAC.indexOf(v) < 0));
    return need;
  }
  // can this layout show the smell as it stands? (surprise only picks from these)
  function smellCan(key) {
    const need = smellNeeds(key); for (const k in need) if (need[k].indexOf(CONFIG[k]) < 0) return false;
    if (SMELL_PIPE.indexOf(key) >= 0) return !!smokeFault(key);
    const D = SMELL_AT[key]; if (!D) return false; if (!placements) return true;
    return placements.placements.some(pl => pl.model && pl.socket === D.socket && D.model.test(String(pl.slab_of || pl.model)) && inConfig(pl.config, { fault: 'none' }));
  }
  // Settled before the pipes of a layout are chosen. surprise: one smell this layout can show, picked when the choice is made and kept
  // until the choice changes. A smell picked by name takes the layout where it can happen (the bad sure vent brings the sure vent,
  // the dry condensate trap brings the air handler with its condensate tied into the drain) and says so; one this house cannot stage
  // at all is not staged, and smellOff says why.
  // (and the condensate tie itself: asked for where the line is not built, it goes back to outside and says so)
  let tieOff = '';
  function smellGuard() {
    smellGuard0(); tieOff = '';
    if (CONFIG.condensate_tie === 'drain' && !fits('condensate_tie', 'drain')) {
      CONFIG.condensate_tie = 'outside';
      tieOff = 'The condensate can only be tied into the house drain in the crawl space house with an air handler in the attic. Here it runs outside.';
      for (const s_ of document.querySelectorAll('#layout select')) if (CONFIG[s_.title] !== undefined) s_.value = CONFIG[s_.title];
    }
  }
  function smellGuard0() {
    smellOff = ''; smellMoved = '';
    if (CONFIG.fault !== 'surprise') smellPick = null;
    else if (!smellPick || !smellCan(smellPick)) { const pool = SMELL_PIPE.concat(SMELL_PAGE).filter(smellCan); smellPick = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null; }
    const key = CONFIG.fault;
    if (SMELL_PIPE.indexOf(key) < 0 && SMELL_PAGE.indexOf(key) < 0) return;
    const need = smellNeeds(key), moved = [];
    // the house first: a smell that is built into the other house moves nothing here
    if (need.foundation && need.foundation.indexOf(CONFIG.foundation) < 0) { smellOff = '{smell} cannot be staged in this house: it is built into the ' + (need.foundation[0] === 'slab' ? 'slab' : 'crawl space') + ' house only. No smell is staged.'; return; }
    for (const k in need) {
      if (need[k].indexOf(CONFIG[k]) >= 0) continue;
      CONFIG[k] = need[k][0]; moved.push(NEED_WORDS[k] || (pretty(k) + ' is ' + pretty(need[k][0])));
    }
    if (SMELL_PIPE.indexOf(key) >= 0 && SMOKE && !smokeFault(key)) { smellOff = '{smell} is not built into this house\'s pipes yet, so no smell is staged.'; return; }
    if (moved.length) { smellMoved = '{smell}: the layout changed so it can happen. Now ' + moved.join(', and ') + '.'; for (const s_ of document.querySelectorAll('#layout select')) if (CONFIG[s_.title] !== undefined) s_.value = CONFIG[s_.title]; }
  }
  // (the smell's name goes in when the line is read: at start up the line is made before info.json, which holds the name, has come)
  function smellWords(t) { return t ? t.replace('{smell}', smellName(CONFIG.fault)) : ''; }
  function smellSay() { const t = smellWords(smellOff || smellMoved) || tieOff; if (!t) return; labelEl.textContent = t; labelEl.style.display = 'block'; }
  // every node of a part on a placed unit, as one world box (a marker with no mesh gives its own point)
  function partBox(u, name) {
    const b = new T.Box3(); u.updateMatrixWorld(true);
    u.traverse(o => { if (nodeName(o) !== name && o.name !== name) return; if (o.isMesh) b.expandByObject(o); else if (!o.children.length) b.expandByPoint(o.getWorldPosition(new T.Vector3())); });
    return b;
  }
  // The state a staged smell leaves on its unit, at the moment the unit is placed: the model's own fault parts shown (the stain and the
  // gap at the toilet's base, the weeping slip joint), its trap water taken away, its fault clip run. A layout change places every
  // unit again from its rest state, so nothing has to be undone.
  function smellOnPlace(inst) {
    const key = smellNow(), D = SMELL_AT[key]; if (!D) return;
    const pl = inst.userData.pl || {}; if (pl.socket !== D.socket || !D.model.test(String(inst.userData.model || ''))) return;
    const show = D.show || [], hide = D.hide || [];
    inst.traverse(o => {
      const n = nodeName(o);
      if (show.indexOf(n) >= 0 && !o.userData.placeHidden) { o.visible = true; if (o.scale.x < 0.01 && o.scale.y < 0.01 && o.scale.z < 0.01) o.scale.setScalar(1); }
      if (hide.indexOf(n) >= 0 || hide.indexOf(n.replace(/_section$/, '')) >= 0) { o.visible = false; o.userData.placeHidden = true; }
    });
    for (const c of D.clips || []) playNamed(inst, c, true);
    inst.userData.smell = key;
  }
  // The sure vent works when the kitchen sink drains: water going down the trap arm pulls air in through the valve (air_in), and it
  // drops shut when the water stops. Tied to the sink's own faucet and disposal clips; its own Run button still works on its own.
  function syncSureVent() {
    if (CONFIG.kitchen_vent !== 'aav') return;
    let v = null, s = null;
    for (const u of equip.children) { const m = String(u.userData.model || ''); if (/^air_admittance_valve/.test(m)) v = u; else if (/^kitchen_sink/.test(m)) s = u; }
    if (!v || !s || !v.userData.anim || v.userData.smell || !v.userData.anim.clips.some(c => c.name === 'air_in')) return;
    const on = waterOn && FIXTURES.some(f => f.socket === 'sock_kitchen_sink_kitchen' && fixtureOpen(s, f, true));
    if (on === !!v.userData.ventAuto) return;
    v.userData.ventAuto = on; playNamed(v, 'air_in', on);
  }
  // ---- the fog you can see: soft round sprites, no depth write, a fixed count per plume, born IN the opening
  const PLUMES = []; let plumeMaterial = null;
  function plumeMat() {
    if (plumeMaterial) return plumeMaterial;
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.5)'); gr.addColorStop(0.75, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    plumeMaterial = new T.ShaderMaterial({ uniforms: { uMap: { value: new T.CanvasTexture(c) }, uScale: { value: 500 }, uTint: { value: new T.Vector3(0.96, 0.97, 0.98) } }, transparent: true, depthWrite: false,
      vertexShader: 'attribute float aSize; attribute float aAlpha; uniform float uScale; varying float vAlpha;\nvoid main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; float d = max(0.05, -mv.z); gl_PointSize = min(380.0, aSize * uScale / d); vAlpha = aAlpha * smoothstep(0.12, 0.55, d); }',
      fragmentShader: 'uniform sampler2D uMap; uniform vec3 uTint; varying float vAlpha;\nvoid main() { float a = texture2D(uMap, gl_PointCoord).a * vAlpha; if (a < 0.004) discard; gl_FragColor = vec4(uTint, a); }' });
    return plumeMaterial;
  }
  // Indoors the same white fog was lost against a white cabinet front and a white wall. Fog in a room's light is a shade greyer than
  // fog in the sun, so the leak and the wisps over a sink base's doors are drawn that shade: one more material, the same picture.
  let plumeIndoor = null;
  function plumeMatIn() {
    if (plumeIndoor) return plumeIndoor;
    const m = plumeMat();
    plumeIndoor = new T.ShaderMaterial({ uniforms: { uMap: m.uniforms.uMap, uScale: m.uniforms.uScale, uTint: { value: new T.Vector3(0.64, 0.66, 0.70) } }, transparent: true, depthWrite: false, vertexShader: m.vertexShader, fragmentShader: m.fragmentShader });
    return plumeIndoor;
  }
  function plumeMake(e) {
    const n = Math.max(8, Math.round((e.max || 40) * (TOUCH ? 0.7 : 1)));
    const geo = new T.BufferGeometry(), pos = new Float32Array(n * 3), size = new Float32Array(n), alpha = new Float32Array(n);
    geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('aSize', new T.BufferAttribute(size, 1)); geo.setAttribute('aAlpha', new T.BufferAttribute(alpha, 1));
    const pts = new T.Points(geo, e.kind === 'leak' || e.kind === 'wisp' || e.kind === 'stray' ? plumeMatIn() : plumeMat()); pts.frustumCulled = false; pts.renderOrder = 6; scene.add(pts);
    // two axes across the opening, for a birth place anywhere on its disc
    const a1 = new T.Vector3().crossVectors(Math.abs(e.dir.y) < 0.9 ? _sUp : _sX, e.dir).normalize(), a2 = new T.Vector3().crossVectors(e.dir, a1).normalize();
    const P = { e, n, pts, pos, size, alpha, a1, a2, age: new Float32Array(n).fill(1e3), life: new Float32Array(n).fill(1), vel: new Float32Array(n * 3), acc: 0 };
    PLUMES.push(P); return P;
  }
  function plumeDrop(P) { const i = PLUMES.indexOf(P); if (i >= 0) PLUMES.splice(i, 1); scene.remove(P.pts); P.pts.geometry.dispose(); }
  function plumeStep(P, dt, strength) {
    const e = P.e; P.acc = Math.min(3, P.acc + e.rate * strength * dt);
    for (let i = 0; i < P.n; i++) {
      const j = i * 3;
      if (P.age[i] >= P.life[i]) {
        if (P.acc < 1) { P.alpha[i] = 0; P.size[i] = 0; continue; }
        P.acc -= 1; P.age[i] = 0; P.life[i] = e.life * (0.75 + Math.random() * 0.5);
        let x = e.at.x, y = e.at.y, z = e.at.z, dx = e.dir.x, dy = e.dir.y, dz = e.dir.z;
        if (e.seg) { const u = Math.random(); x = e.seg[0].x + (e.seg[1].x - e.seg[0].x) * u; y = e.seg[0].y + (e.seg[1].y - e.seg[0].y) * u; z = e.seg[0].z + (e.seg[1].z - e.seg[0].z) * u; }
        else if (e.rim) {
          // on the edge of a box lying on the floor (the gap at a toilet's base), heading out from the middle ALONG THE FLOOR: the
          // bowl overhangs the base, and fog that left heading up was drawn inside the china and never seen
          const b = e.rim, w = b.max.x - b.min.x, d = b.max.z - b.min.z, u = Math.random() * 2 * (w + d);
          if (u < w) { x = b.min.x + u; z = b.min.z; } else if (u < w + d) { x = b.max.x; z = b.min.z + (u - w); } else if (u < 2 * w + d) { x = b.max.x - (u - w - d); z = b.max.z; } else { x = b.min.x; z = b.max.z - (u - 2 * w - d); }
          y = b.min.y + 0.01; const ox = x - e.from.x, oz = z - e.from.z, ol = Math.hypot(ox, oz) || 1; dx = ox / ol * 1.7; dy = 0.06; dz = oz / ol * 1.7;
        } else { const a = Math.random() * 6.2832, rr = e.r * 0.8 * Math.sqrt(Math.random()), ca = Math.cos(a) * rr, sa = Math.sin(a) * rr; x += P.a1.x * ca + P.a2.x * sa; y += P.a1.y * ca + P.a2.y * sa; z += P.a1.z * ca + P.a2.z * sa; }
        P.pos[j] = x; P.pos[j + 1] = y; P.pos[j + 2] = z;
        P.vel[j] = dx * e.v0 + (Math.random() - 0.5) * e.spread; P.vel[j + 1] = dy * e.v0 + (Math.random() - 0.5) * e.spread * 0.5; P.vel[j + 2] = dz * e.v0 + (Math.random() - 0.5) * e.spread;
      }
      P.age[i] += dt; const k = Math.min(1, P.age[i] / P.life[i]), push = Math.exp(-e.drag * P.age[i]), w = Math.min(1, P.age[i] / 1.2);
      // the push out of the opening dies away; the fog's own lift, and outdoors the wind, take over
      P.pos[j] += (P.vel[j] * push + (e.wind ? e.wind.x * w : 0)) * dt; P.pos[j + 1] += (P.vel[j + 1] * push + e.rise * (1 - push * 0.6)) * dt; P.pos[j + 2] += (P.vel[j + 2] * push + (e.wind ? e.wind.z * w : 0)) * dt;
      // under a roof deck or a ceiling close over the leak the fog stops rising and spreads out along it
      if (e.top !== undefined && P.pos[j + 1] > e.top) { P.pos[j + 1] = e.top; const ox = P.pos[j] - e.at.x, oz = P.pos[j + 2] - e.at.z, ol = Math.hypot(ox, oz) || 1; P.pos[j] += ox / ol * 0.12 * dt; P.pos[j + 2] += oz / ol * 0.12 * dt; }
      if (e.cab) {
        // inside a sink base the fog cannot rise past the counter; with the doors open it rolls out of the front
        const s = e.cab.n.x * P.pos[j] + e.cab.n.z * P.pos[j + 2] - e.cab.d;
        if (s < 0) { if (P.pos[j + 1] > e.cab.ceil) P.pos[j + 1] = e.cab.ceil; P.pos[j] += e.cab.n.x * e.cab.push * dt; P.pos[j + 2] += e.cab.n.z * e.cab.push * dt; }
      }
      // a sway as it goes, each sprite on its own beat, so a plume is not a straight streak
      const sway = e.sway || 0; if (sway) { const ph = P.life[i] * 37 + i; P.pos[j] += Math.sin(P.age[i] * 1.9 + ph) * sway * dt; P.pos[j + 2] += Math.cos(P.age[i] * 1.6 + ph * 1.3) * sway * dt; }
      // full strength almost at once: the fog has to be seen IN the opening it comes out of, not a hand's width beyond it
      P.size[i] = e.s0 + (e.s1 - e.s0) * Math.pow(k, 0.7); P.alpha[i] = e.peak * Math.min(1, P.age[i] / 0.07) * Math.pow(1 - k, 1.3);
    }
    const A = P.pts.geometry.attributes; A.position.needsUpdate = true; A.aSize.needsUpdate = true; A.aAlpha.needsUpdate = true;
  }
  // ---- the map: the fog's paths in this layout, and how far along them a point is from the cleanout
  // (as the pipe build writes them: pts in fog order, r_in the bore, dist0 the metres at the first point measured from the cleanout
  // itself (from: cleanout, and only this cleanout's own) or from where the house's drains begin (from: house: this cleanout's
  // house_dist is added); stop says what ends it: roof, trap, plug, aav, open, cap, unit, fault, or nothing where it runs on)
  function smokePaths(co) {
    const out = [], mine = String((co && (co.name || co.object)) || ''), house = +(co && co.house_dist) || 0;
    for (const p of smokeList(SMOKE && SMOKE.fog_paths, 'name')) {
      if (!inConfig(p.config)) continue; const raw = p.pts || p.points || []; if (raw.length < 2) continue;
      if (p.from === 'cleanout' && p.cleanout && mine && p.cleanout !== mine) continue;
      const pts = raw.map(bl3), acc = [0]; for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + pts[i].distanceTo(pts[i - 1]));
      out.push({ name: p.run || p.name || '', pts, acc, stop: p.stop || null, r: +(p.r_in || p.r || p.radius) || 0.04, d0: (p.from === 'house' ? house : 0) + (+(p.dist0 !== undefined ? p.dist0 : p.dist) || 0) });
    }
    return out;
  }
  function smokeDist(S, at) {
    let best = null;
    for (const p of S.paths) for (let i = 1; i < p.pts.length; i++) {
      const a = p.pts[i - 1], ab = _s1.subVectors(p.pts[i], a), L2 = ab.lengthSq(); if (L2 < 1e-10) continue;
      const t = Math.max(0, Math.min(1, _s2.subVectors(at, a).dot(ab) / L2)), gap = _s2.copy(a).addScaledVector(ab, t).distanceTo(at);
      if (!best || gap < best.gap) best = { gap, d: p.d0 + p.acc[i - 1] + Math.sqrt(L2) * t };
    }
    return best && best.gap < 1.5 ? best.d + best.gap : S.tee.distanceTo(at) * 1.3;
  }
  // the fog INSIDE the pipes, for a pipe that is cut open: one mesh along every path, narrower than its pipe, shown up to the front
  function smokeTubes(paths) {
    const pos = [], dist = [], idx = [], N = 6;
    for (const p of paths) {
      const base0 = pos.length / 3, r = p.r * 0.8, n = p.pts.length;
      for (let i = 0; i < n; i++) {
        const t = _s1.subVectors(p.pts[Math.min(n - 1, i + 1)], p.pts[Math.max(0, i - 1)]).normalize();
        const n1 = new T.Vector3().crossVectors(Math.abs(t.y) < 0.9 ? _sUp : _sX, t).normalize(), n2 = new T.Vector3().crossVectors(t, n1);
        for (let j = 0; j < N; j++) { const a = j / N * 6.2832, c = Math.cos(a) * r, s = Math.sin(a) * r; pos.push(p.pts[i].x + n1.x * c + n2.x * s, p.pts[i].y + n1.y * c + n2.y * s, p.pts[i].z + n1.z * c + n2.z * s); dist.push(p.d0 + p.acc[i]); }
      }
      for (let i = 0; i < n - 1; i++) for (let j = 0; j < N; j++) { const a = base0 + i * N + j, b = base0 + i * N + (j + 1) % N; idx.push(a, b, a + N, b, b + N, a + N); }
    }
    if (!idx.length) return null;
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('aDist', new T.Float32BufferAttribute(dist, 1)); geo.setIndex(idx);
    const mat = new T.ShaderMaterial({ uniforms: { uFront: { value: 0 } }, transparent: true, depthWrite: false, side: T.DoubleSide,
      vertexShader: 'attribute float aDist; varying float vDist;\nvoid main() { vDist = aDist; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uFront; varying float vDist;\nvoid main() { if (vDist > uFront) discard; gl_FragColor = vec4(0.95, 0.96, 0.97, 0.5); }' });
    const m = new T.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = 4; scene.add(m); return m;
  }
  // ---- the tool
  const smokeSay = t => { labelEl.textContent = t; labelEl.style.display = t ? 'block' : 'none'; };
  const smokeAway = () => /^city/.test(CONFIG.sewer) ? 'the street' : 'the tank';
  function smokeRiserOpen(S) { return !S.coPlug || plugs.has(S.coPlug); }
  // a unit the tool stands itself: the same place() every unit goes through, on a socket made where the cleanout is
  async function smokeStand(key, p, q) {
    const T0 = (placements && placements.tools && placements.tools.smoke_test) || {};
    const pl0 = T0[key] || { model: SMOKE_KIT[key], pack: SMOKE_KIT[key].replace(/\.glb$/, '') };
    const sk = new T.Object3D(); sk.name = 'sock_smoke_' + key; sk.matrixWorld.compose(p, q, _sOne); sockets[sk.name] = sk;
    try { await place(Object.assign({}, pl0, { socket: sk.name, yaw: 0, offset: [0, 0, 0] })); } finally { delete sockets[sk.name]; }
    const inst = equip.children.find(c => c.userData.pl && c.userData.pl.socket === sk.name) || null;
    // What a clip brings up from nothing (the air packets, the fog puffs, the remote's lamp) rests at 0.001 scale in the model. Left
    // like that they are specks that still count in the unit's box: the air packets reach 25 cm down the riser, under the lawn, and
    // with them in the box there was no ground to stand on in front of the kit. They are put away the way a placement's states are
    // (hidden, full size), and the clip that keys their scale shows them while it is open (clipReveal).
    if (inst) for (const o of [...inst.children].concat(...inst.children.map(c => c.children))) if (o.scale.x < 0.01 && o.scale.y < 0.01 && o.scale.z < 0.01) { o.scale.setScalar(1); o.traverse(c => { c.visible = false; c.userData.softHidden = true; }); }
    return inst;
  }
  // and takes away again: out of the scene and out of every table place() put it in
  function unplace(inst) {
    inst.traverse(o => { for (const A of [colliders, placedColliders, floors, placedFloors, overhead]) { const i = A.indexOf(o); if (i >= 0) A.splice(i, 1); } });
    const A = inst.userData.anim; if (A) { A.mixer.stopAllAction(); const i = mixers.indexOf(A.mixer); if (i >= 0) mixers.splice(i, 1); }
    equip.remove(inst); if (lastUnit === inst) lastUnit = null; if (atUnit === inst) atUnit = null;
    if (bubble && bubble.inst === inst) { bubble.el.remove(); bubble = null; }
    if (panelFor && panelFor.o && unitOf(panelFor.o) === inst) { infoEl.style.display = 'none'; panelFor = null; }
  }
  // a clear line between two points past everything solid, the units named left out
  function smokeClear(a, b, skip) {
    const d = new T.Vector3().subVectors(b, a), len = d.length(); if (len < 0.05) return true;
    const rc = new T.Raycaster(a, d.divideScalar(len), 0, Math.max(0, len - 0.05));
    return rc.intersectObjects(colliders.filter(o => !(skip && skip.indexOf(o.userData.inst) >= 0)), false).length === 0;
  }
  // Open lawn round a point: a test of one spot that says whether the lawn's own level is under it (a stoop, a pad or a step is
  // higher) and no placed unit stands on it (the air pump on its pad, a condenser). skip: units that do not count (the kit itself).
  function smokeOpen(near, skip) {
    const boxes = [];
    // (each part that stands out of the lawn, not the unit's whole box: a septic system's box is its buried tanks and lines, most
    // of the yard, and with that shut there was no place left to set the kit out)
    for (const u of equip.children) {
      if (skip && skip.indexOf(u) >= 0) continue; const ub = workBox(u); if (ub.isEmpty() || ub.min.y > GRADE_Y + 0.6 || ub.max.y < GRADE_Y + 0.015 || ub.distanceToPoint(near) > 5) continue;
      u.traverse(o => { if (!o.isMesh || !o.geometry || !shownInTree(o) || o.userData.isStream || isGround(o)) return; const b = new T.Box3().setFromObject(o); if (b.max.y > GRADE_Y + 0.015 && b.min.y < GRADE_Y + 0.6 && b.distanceToPoint(near) < 5) boxes.push(b); });
    }
    // (one answer per 4 cm cell is kept: siting the kit asks about the same lawn several thousand times)
    const memo = new Map();
    // The lawn's own mesh runs on under the house wall, so the ground alone called the first half metre inside the wall open lawn
    // and the kit's cords were laid through the siding. A spot is also shut when something solid stands between the riser and it
    // at shin height (the wall, the stoop), the units that do not count left out.
    const solid = colliders.filter(o => !(skip && skip.indexOf(o.userData.inst) >= 0)), from = new T.Vector3(near.x, GRADE_Y + 0.4, near.z), way = new T.Vector3(), rc = new T.Raycaster();
    const open = (x, z) => {
      const key = Math.round(x * 25) * 100003 + Math.round(z * 25); let v = memo.get(key); if (v !== undefined) return v;
      const g = floorBelow(x, z, GRADE_Y + 1.0); v = !(g === null || Math.abs(g - GRADE_Y) > 0.05);
      if (v) for (const b of boxes) if (x > b.min.x - 0.08 && x < b.max.x + 0.08 && z > b.min.z - 0.08 && z < b.max.z + 0.08) { v = false; break; }
      if (v) { way.set(x - from.x, 0, z - from.z); const len = way.length(); if (len > 0.15) { rc.set(from, way.divideScalar(len)); rc.far = len; if (rc.intersectObjects(solid, false).length) v = false; } }
      memo.set(key, v); return v;
    };
    // is it open lawn all the way from one spot toward another, a hand's width at a time, until a test says you have arrived?
    open.way = (x0, z0, x1, z1, arrived) => { const n = Math.max(2, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.1)); for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n; if (arrived && arrived(x, z)) return true; if (!open(x, z)) return false; } return true; };
    return open;
  }
  // One way of turning the kit on the riser, for each of sixteen, and the best of them. fl: which way its fog machine lies from the
  // riser in its own frame. A way is weighed by: every part of the kit on open lawn where it sits on the riser (this counts most),
  // its cords on open lawn, a place beside the riser to set it out first (tried from the open side of the yard round), and the
  // standing spot it leaves (smokeSpot's own score: broadside, on the side the sections open to).
  function smokeSite(S, open, body, cords, fl, outY) {
    const top = S.top, phi0 = Math.atan2(fl.x, fl.z), tried = []; let best = null;
    // the open side of the yard: straight away from the middle of the house
    roomAt(0, 0);
    const hb = new T.Box3(); for (const k in unitRooms) hb.union(unitRooms[k]);
    const away = hb.isEmpty() ? S.dh.clone() : new T.Vector3(top.x, 0, top.z).sub(hb.getCenter(new T.Vector3()).setY(0)).normalize(), aw = Math.atan2(away.x, away.z);
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * 2 * Math.PI, th = a - phi0, c = Math.cos(th), sn = Math.sin(th);
      const side = new T.Vector3(Math.sin(a), 0, Math.cos(a)), kitQ = new T.Quaternion().setFromAxisAngle(_sUp, th), kx = _sX.clone().applyQuaternion(kitQ);
      // a point of the kit's own frame, out in the yard
      const wx = (x, z) => x * c + z * sn, wz = (x, z) => -x * sn + z * c;
      // (pad: room kept round the box, for the place it is set out: the bucket's edge stood inside the side of the stoop's steps)
      const shut = (b, nx, nz, ox, oz, pad) => { let n = 0; pad = pad || 0; for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) { const x = b.min.x - pad + (b.max.x - b.min.x + 2 * pad) * ix / (nx - 1), z = b.min.z - pad + (b.max.z - b.min.z + 2 * pad) * iz / (nz - 1); if (!open(top.x + wx(x, z) + ox, top.z + wz(x, z) + oz)) n++; } return n; };
      const badSeat = shut(body, 4, 5, 0, 0), badCord = cords.isEmpty() ? 0 : shut(cords, 4, 3, 0, 0);
      // Where it is set out first: of the sixteen ways round the riser that have room for it, the one with the most open lawn
      // along it out to three metres (the open yard, not the strip between a pad and the house wall, where the first cut put it
      // half hidden behind the air pump), leaning away from the middle of the house when two ways are as open as each other.
      let out = null;
      for (let j = 0; j < 16; j++) {
        const b2 = aw + (j % 2 ? -1 : 1) * Math.ceil(j / 2) * Math.PI / 8, D = new T.Vector3(Math.sin(b2), 0, Math.cos(b2));
        // far enough along that way that nothing of the kit is over the riser
        let back = 0; for (const x of [body.min.x, body.max.x]) for (const z of [body.min.z, body.max.z]) back = Math.max(back, -(wx(x, z) * D.x + wz(x, z) * D.z));
        if (shut(body, 6, 8, D.x * (back + 0.3), D.z * (back + 0.3), 0.1)) continue;
        let lawn = 0; for (let r = 0.4; r < 3.01; r += 0.2) if (open(top.x + D.x * r, top.z + D.z * r)) lawn++;
        const like = lawn + 1.5 * D.dot(away);
        if (!out || like > out.like) out = { D, d: back + 0.3, like };
      }
      const D = out ? out.D : side, d = out ? out.d : 0.75, kitAt = top.clone(), kitOut = new T.Vector3(top.x + D.x * d, outY, top.z + D.z * d);
      // is a spot under the kit, where it is set out or where it will sit on the riser?
      const underKit = (x, z) => { for (const o of [kitOut, kitAt]) { const dx = x - o.x, dz = z - o.z, lx = dx * c - dz * sn, lz = dx * sn + dz * c; if (lx > body.min.x - 0.12 && lx < body.max.x + 0.12 && lz > body.min.z - 0.12 && lz < body.max.z + 0.12) return true; } return false; };
      const C = { top, kit: S.kit, body, kitQ, kitAt, kitOut, shift: d, kx, side, underKit, yawK: th };
      C.spot = smokeSpot(C, open);
      C.score = (C.spot ? C.spot.score : -3) - 1.5 * badSeat - 0.1 * badCord - (out ? 0 : 2);
      tried.push({ side: [+side.x.toFixed(2), +(-side.z).toFixed(2)], score: +C.score.toFixed(2), spot: C.spot ? +C.spot.score.toFixed(2) : null, badSeat, badCord, out: !!out });
      if (!best || C.score > best.score) best = C;
    }
    best.tried = tried;
    return best;
  }
  // The kit's two cords and the remote on its lead are stiff in the model and lie one way. In a tight yard that way is through the
  // house wall or the stoop however the kit is turned (the city yard's cleanout stands in the corner of the two). Each is a
  // flexible lead, so each is swung about its own machine end (its highest point) to the turn that leaves most of its run on open
  // lawn, where the kit sits on the riser and where it is first set out, and out from under the kit; the least swing wins a tie.
  // The lead is wrapped in a group that carries the swing, so the model's own node and its clips are left as they were built.
  function smokeSwing(S, open) {
    const kit = S.kit, leads = [], out = []; S.leads = [];
    kit.traverse(o => { if (SMOKE_KIT.cord.test(o.name) && !(o.parent && SMOKE_KIT.cord.test(o.parent.name)) && o !== kit) leads.push(o); });
    // measured with the kit on the riser; a spot where it is set out is the same spot moved by the way from one to the other
    S.kit.matrix.compose(S.kitAt, S.kitQ, _sOne); S.kit.updateMatrixWorld(true);
    const dx = S.kitOut.x - S.kitAt.x, dz = S.kitOut.z - S.kitAt.z;
    // (a small part that rides on a lead, the lamp on the remote, goes with it and is not measured)
    const mains = leads.filter(n => !leads.some(L => L !== n && n.name.indexOf(L.name + '_') === 0));
    for (const n of mains) {
      const P = n.parent, inv = new T.Matrix4().copy(P.matrixWorld).invert(), upL = _sUp.clone().transformDirection(inv), pts = [], m = new T.Matrix4(), v = new T.Vector3();
      n.traverse(o => { if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return; const a = o.geometry.attributes.position, step = Math.max(1, Math.floor(a.count / 300)); m.multiplyMatrices(inv, o.matrixWorld);
        for (let i = 0; i < a.count; i += step) pts.push(v.fromBufferAttribute(a, i).applyMatrix4(m).clone()); });
      if (pts.length < 4) continue;
      let pivot = pts[0], lo = Infinity; for (const q of pts) { const h = q.dot(upL); if (h > pivot.dot(upL)) pivot = q; if (h < lo) lo = h; }
      // its run on the lawn, past the first hand's width from the machine
      const run = pts.filter(q => q.dot(upL) < lo + 0.04 && q.distanceTo(pivot) > 0.3); if (run.length < 2) continue;
      const pick = []; for (let i = 0; i < 14; i++) pick.push(run[Math.floor(i * (run.length - 1) / 13)]);
      let best = null;
      for (let k = 0; k < 16; k++) {
        const ang = (k % 2 ? -1 : 1) * Math.ceil(k / 2) * Math.PI / 8, rot = new T.Quaternion().setFromAxisAngle(upL, ang); let shut = 0;
        for (const q of pick) {
          v.copy(q).sub(pivot).applyQuaternion(rot).add(pivot).applyMatrix4(P.matrixWorld);
          if (!open(v.x, v.z) || S.underKit(v.x, v.z)) shut += 1;
          if (!open(v.x + dx, v.z + dz) || S.underKit(v.x + dx, v.z + dz)) shut += 0.5;
        }
        const cost = shut + 0.02 * k; if (!best || cost < best.cost) best = { cost, ang, shut };
      }
      out.push([n.name, Math.round(T.MathUtils.radToDeg(best.ang)), best.shut]);
      const g = new T.Group(); g.name = n.name + '_swing'; g.matrixAutoUpdate = false;
      g.matrix.makeTranslation(pivot.x, pivot.y, pivot.z).multiply(new T.Matrix4().makeRotationAxis(upL, best.ang)).multiply(new T.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
      P.add(g); g.add(n); for (const r of leads) if (r !== n && r.name.indexOf(n.name + '_') === 0) g.add(r);
      // (kept for smokeRig: its machine end, the height its run lies at and a spot of that run as swung, all in the kit's own frame)
      S.leads.push({ g, m0: g.matrix.clone(), name: n.name, pivot: pivot.clone(), lo, mid: pick[7].clone().sub(pivot).applyQuaternion(new T.Quaternion().setFromAxisAngle(upL, best.ang)).add(pivot) });
    }
    S.kit.updateMatrixWorld(true);
    return out;
  }
  // The kit on a riser of any height. It is built for a riser that stands 5 cm out of the lawn; the yards' risers stand from under
  // the lawn to well over it, and seated whole by the riser's top the bucket stood in the turf or in the air. So the kit is two
  // sides once it is on the riser:
  //   the blower side (the blower, its reducer, the air packets in it) stays on the riser's top and leans with the riser;
  //   the fog side (the bucket, the fog machine and its fluid parts, its cord, the remote) moves plumb, as one, until the bucket's
  //   rim rests on the lawn, read under the bucket where it stands.
  // The fog machine then no longer points into the blower's open top, so it is tilted on the bucket the way a person would aim it:
  // nose down turns it on its front foot, nose up on its rear one, so the end that lifts comes off the bucket and nothing goes
  // into it. Each lead keeps its machine end on its machine and its run on the lawn. The model's own puffs between the nozzle
  // and the inlet follow the nozzle. All of it is measured here on the placed model, and all of it is nothing where the kit is
  // first set out on the lawn (smokeKitPose brings it in as the kit goes onto the riser).
  function smokeRig(S) {
    const kit = S.kit; let R = null; S.rig = null;
    kit.traverse(o => { if (!R && SMOKE_KIT.blower.test(o.name) && o.parent) R = o.parent; });
    const nzl = kit.getObjectByName(SMOKE_KIT.nozzle), inl = kit.getObjectByName(SMOKE_KIT.inlet); if (!R || !nzl || !inl) return;
    kit.matrix.compose(S.kitAt, S.kitQ, _sOne); kit.updateMatrixWorld(true);
    const inv = new T.Matrix4().copy(R.matrixWorld).invert(), up = _sUp.clone().transformDirection(inv).normalize(), m = new T.Matrix4();
    const toR = v => v.clone().applyMatrix4(inv), group = name => { const g = new T.Group(); g.name = name; g.matrixAutoUpdate = false; R.add(g); return g; };
    // a sample of every vertex of some nodes, in the kit's own frame
    const points = nodes => { const out = []; for (const n of nodes) n.traverse(o => { if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return; const a = o.geometry.attributes.position, step = Math.max(1, Math.floor(a.count / 400)); m.multiplyMatrices(inv, o.matrixWorld); for (let i = 0; i < a.count; i += step) out.push(new T.Vector3().fromBufferAttribute(a, i).applyMatrix4(m)); }); return out; };
    // which side each of the kit's own nodes is on (the leads are already in their swing groups)
    const kids = [...R.children], isLead = o => S.leads.some(L => L.g === o);
    const blower = kids.filter(o => !isLead(o) && SMOKE_KIT.blowerSide.test(o.name)), puffs = kids.filter(o => SMOKE_KIT.puff.test(o.name)), bucket = kids.filter(o => SMOKE_KIT.bucket.test(o.name));
    const machine = kids.filter(o => !isLead(o) && blower.indexOf(o) < 0 && puffs.indexOf(o) < 0 && bucket.indexOf(o) < 0);
    const bp = points(bucket), mp = points(machine); if (!bp.length || !mp.length) return;
    const n0 = toR(nzl.getWorldPosition(new T.Vector3())), i0 = toR(inl.getWorldPosition(new T.Vector3()));
    // the way the machine's nose points, level: from the nozzle toward the blower's open top. A tilt turns about the level line across it.
    const nose = i0.clone().sub(n0); nose.addScaledVector(up, -nose.dot(up)); if (nose.lengthSq() < 1e-6) return; nose.normalize();
    const axis = new T.Vector3().crossVectors(nose, up).normalize();
    // the nozzle's own aim: the marker's +Y (the builder's +Z), or the line to the inlet as built where the marker does not say
    const built = i0.clone().sub(n0).normalize();
    let aim = new T.Vector3(0, 1, 0).applyQuaternion(nzl.getWorldQuaternion(new T.Quaternion())).transformDirection(inv).normalize();
    const aimBuilt = aim.angleTo(built); if (aimBuilt > 0.44) aim = built.clone();
    // the bucket's rim, and the lawn under it where it stands
    let hB = Infinity; const bc = new T.Vector3(); for (const q of bp) { hB = Math.min(hB, q.dot(up)); bc.add(q); } bc.multiplyScalar(1 / bp.length);
    const rimW = bc.clone().addScaledVector(up, hB - bc.dot(up)).applyMatrix4(R.matrixWorld);
    const lawnAt = (x, z) => { const g = floorBelow(x, z, S.top.y + 0.6); return g === null || Math.abs(g - S.lawnY) > 0.2 ? S.lawnY : g; };
    const lift = lawnAt(rimW.x, rimW.z) - rimW.y;
    // the machine's two feet on the bucket: of its lowest points, the one furthest toward the blower and the one furthest from it
    let hM = Infinity; for (const q of mp) hM = Math.min(hM, q.dot(up));
    let front = null, rear = null; for (const q of mp) { if (q.dot(up) > hM + 0.008) continue; const sN = q.dot(nose); if (!front || sN > front.dot(nose)) front = q; if (!rear || sN < rear.dot(nose)) rear = q; }
    // how far the aim stands off the line from the nozzle to the inlet, once the fog side is moved and the machine turned by th about a foot
    const off = (th, piv) => { const q = new T.Quaternion().setFromAxisAngle(axis, th), n1 = n0.clone().sub(piv).applyQuaternion(q).add(piv).addScaledVector(up, lift), a1 = aim.clone().applyQuaternion(q), t = i0.clone().sub(n1).normalize(); return Math.atan2(new T.Vector3().crossVectors(t, a1).dot(axis), t.dot(a1)); };
    const solve = piv => { let lo = -0.7, hi = 0.7, elo = off(lo, piv); const ehi = off(hi, piv); if (elo * ehi > 0) return Math.abs(elo) < Math.abs(ehi) ? lo : hi; for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2, em = off(mid, piv); if (em * elo <= 0) hi = mid; else { lo = mid; elo = em; } } return (lo + hi) / 2; };
    const off0 = off(0, front); let th = 0, piv = front, how = 'as built';
    // aimed dead at the inlet's middle: the turn that brings the nozzle's line onto it
    // (a turn about the axis is nose UP when it is positive: nose crossed with up is the axis)
    const dead = () => { const tf = solve(front), tr = solve(rear); let t = tf, pv = front; if (!(tf <= 0 && !(tr >= 0 && Math.abs(tr) < Math.abs(tf))) && tr >= 0) { t = tr; pv = rear; } return [Math.max(-0.61, Math.min(0.61, t)), pv]; };
    // The blower's open top, from the blower's own housing: its height, and its radius about the inlet marker at that height.
    const hp = points(blower.filter(o => /housing/.test(o.name) && !/_section$/.test(o.name))); let hT = -Infinity; for (const q of hp) hT = Math.max(hT, q.dot(up));
    const flat = (a, b) => { const d = a.clone().sub(b); d.addScaledVector(up, -d.dot(up)); return d.length(); };
    // (the middle one of the distances of its top edge's points from the inlet's own line: a rim has an inside and an outside)
    const ring = hp.filter(q => q.dot(up) > hT - 0.02).map(q => flat(q, i0)).sort((a, b) => a - b), rim = ring.length ? ring[ring.length >> 1] - 0.005 : Infinity;
    // the bucket's top (it stands upside down: its bottom is up) and how wide that is
    let hBt = -Infinity; for (const q of bp) hBt = Math.max(hBt, q.dot(up));
    let rB = 0; for (const q of bp) if (q.dot(up) > hBt - 0.02) rB = Math.max(rB, flat(q, bc));
    // does a tilt do: the fog's line lands in the middle three quarters of the open top, and nothing of the machine is in the
    // blower's mouth or in the bucket (a thin sample of the machine's points is enough to tell)
    const thin = mp.filter((q, i) => i % 3 === 0), does = (t, pv) => {
      const q = new T.Quaternion().setFromAxisAngle(axis, t), move = v => v.clone().sub(pv).applyQuaternion(q).add(pv).addScaledVector(up, lift), n1 = move(n0), a1 = aim.clone().applyQuaternion(q);
      const drop = n1.dot(up) - hT, fall = -a1.dot(up); if (drop > 0.002) { if (fall < 0.05) return false; if (flat(n1.clone().addScaledVector(a1, drop / fall), i0) > 0.75 * rim) return false; } else if (flat(n1, i0) > rim) return false;
      for (const pnt of thin) { const w = move(pnt), h = w.dot(up); if (h < hT - 0.003 && flat(w, i0) < rim - 0.003) return false; if (h < hBt + lift - 0.005 && h > hBt + lift - 0.2 && flat(w, bc) < rB - 0.01) return false; }
      return true; };
    if (hp.length && isFinite(rim) && !SMOKE_AIM_AT_INLET) {
      // the least tilt that does, nose down on the front foot or nose up on the rear one, half a degree at a time
      let found = false;
      for (let d = 0; d <= 70 && !found; d++) for (const [t, pv] of [[-d * Math.PI / 360, front], [d * Math.PI / 360, rear]]) { if (does(t, pv)) { th = t; piv = pv; found = true; how = d ? 'the least tilt that puts the fog into the open top' : 'as built'; break; } if (!d) break; }
      if (!found) { [th, piv] = dead(); how = 'aimed at the inlet (no tilt to 35 degrees puts the fog in and clears the blower and the bucket)'; }
    } else if (Math.abs(off0) > T.MathUtils.degToRad(3)) { [th, piv] = dead(); how = 'aimed at the inlet'; }
    const offAfter = off(th, piv), deadTilt = dead()[0];
    // the groups: nothing of the model is renamed or changed, its nodes are only hung under these
    const gB = group('blower_side'), gF = group('fog_side'), gM = group('fog_machine_tilt'); gF.add(gM);
    for (const o of blower) gB.add(o); for (const o of bucket) gF.add(o); for (const o of machine) gM.add(o);
    const q1 = new T.Quaternion().setFromAxisAngle(axis, th), turned = v => v.clone().sub(piv).applyQuaternion(q1).add(piv);
    for (const L of S.leads) {
      const fogSide = !SMOKE_KIT.blowerSide.test(L.name); if (fogSide) gF.add(L.g);
      // where its machine end goes (with the machine it is plugged into), and how far its run has to come up or down to lie on the lawn there
      const dTop = fogSide ? turned(L.pivot).sub(L.pivot) : new T.Vector3(), span = Math.max(0.02, L.pivot.dot(up) - L.lo);
      const midW = L.mid.clone().addScaledVector(up, L.lo - L.mid.dot(up)).applyMatrix4(R.matrixWorld), dG = lawnAt(midW.x, midW.z) - (midW.y + (fogSide ? lift : 0));
      L.side = fogSide ? 'fog' : 'blower'; L.w = dTop.clone().addScaledVector(up, -dG).multiplyScalar(1 / span); L.c = up.clone().multiplyScalar(dG).addScaledVector(L.w, -L.lo);
    }
    // the model's own puffs of fog that hang between the nozzle and the inlet: each follows the nozzle by how near it is to it
    const dN = turned(n0).addScaledVector(up, lift).sub(n0), hN = n0.dot(up), hI = i0.dot(up), pg = [];
    for (const o of puffs) { const h = toR(o.getWorldPosition(new T.Vector3())).dot(up), w = hN > hI ? Math.max(0, Math.min(1, (h - hI) / (hN - hI))) : 0; if (w < 0.02) continue; const g = group(o.name + '_follow'); g.add(o); pg.push({ g, d: dN.clone().multiplyScalar(w), name: o.name }); }
    S.rig = { up, gB, gF, gM, lift, th, axis, piv, o: toR(S.kitAt), qR: R.getWorldQuaternion(new T.Quaternion()), puffs: pg, off0, offAfter, aimBuilt, how, deadTilt,
      names: { blower_side: blower.map(o => o.name), fog_side_bucket: bucket.map(o => o.name), fog_side_machine: machine.map(o => o.name), fog_side_leads: S.leads.filter(L => L.side === 'fog').map(L => L.name), blower_lead: S.leads.filter(L => L.side === 'blower').map(L => L.name), puffs_following_the_nozzle: pg.map(P => P.name) } };
  }
  // the box of a placed unit's showing parts in the unit's OWN frame, for the names a test keeps
  function localBox(u, keep) {
    u.updateMatrixWorld(true);
    const b = new T.Box3(), inv = new T.Matrix4().copy(u.matrixWorld).invert(), m = new T.Matrix4(), v = new T.Vector3();
    u.traverse(o => {
      if (!o.isMesh || !shownInTree(o) || !keep(nodeName(o))) return; const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox();
      const bb = g.boundingBox; m.multiplyMatrices(inv, o.matrixWorld);
      for (let i = 0; i < 8; i++) b.expandByPoint(v.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(m));
    });
    return b;
  }
  // the plug as it goes down the riser: let down. It rests blown up tight in its model, and plug_inflate starts let down, so that
  // clip is held on its first frame until the plug is seated
  function smokePlugLetDown(S) {
    const A = S.plug.userData.anim, c = A && A.clips.find(x => x.name === SMOKE_KIT.inflate); if (!c) return;
    const act = A.mixer.clipAction(c); act.loop = T.LoopOnce; act.clampWhenFinished = true; act.reset(); act.play(); act.paused = true; act.time = 0; A.mixer.update(0);
    A.state[c.name] = { open: false };
  }
  async function takeSmoke() {
    if (smokeBusy) return 'Setting the smoke test out...';
    if (smoke) return smokeDown();
    await bootDone;
    if (ball || elev || blown) return 'Finish what you are doing first, then set the smoke test out.';
    if (!SMOKE) return 'The smoke test has no map of this house yet, so it cannot be set out here.';
    const co = smokeCleanout(); if (!co) return 'This yard has no cleanout the smoke test can use.';
    if (meter) meterDown(); if (pliers) pliersDown(); if (held) putBack();
    smellCardShut();
    smokeBusy = true;
    // (a layout change while the set out waits for a model: the yard it was setting out in is gone, so it stops there)
    const epoch = placeEpoch, gone = () => epoch !== placeEpoch;
    try {
      const top = bl3(co.top), depth = +co.depth || 0.45, ds = bl3(co.downstream || [-1, 0, 0]).normalize();
      const dh = new T.Vector3(ds.x, 0, ds.z); if (dh.lengthSq() < 1e-4) dh.set(-1, 0, 0); dh.normalize();
      // (the riser as built: its foot is where its own line meets the pipe's, and it stands about a degree off plumb. The kit is
      // seated on its top along its own line)
      const tee = co.axis_at ? bl3(co.axis_at) : top.clone().setY(top.y - depth);
      const rd = co.riser_dir ? bl3(co.riser_dir).normalize() : _sUp.clone(); if (rd.y < 0) rd.negate();
      const plugAt = co.plug_at ? bl3(co.plug_at) : tee.clone().addScaledVector(ds, 0.35);
      // What stands in the yard near the riser may not have arrived yet (models load as you come near them): set out from inside the
      // house, the kit was stood where the air pump's pad appeared a moment later. Everything this layout places within 8 m of the
      // riser comes in first, so the open lawn is weighed against what is really there.
      // (found afresh each time: the list changes under a loop while one of them is arriving)
      for (;;) { const i = PEND.findIndex(e => e.p && e.p.distanceTo(top) < 8); if (i < 0) break; const e = PEND.splice(i, 1)[0]; await place(e.pl); if (gone()) return ''; }
      pumpsOnByDefault();
      const coPlug = pipeNode((co.plug || ((co.name || co.object) + '_plug')));
      const S = { co, top, tee, ds, dh, plugAt, tilt: new T.Quaternion().setFromUnitVectors(_sUp, rd), coPlug: coPlug && coPlug.userData.plug_dir ? coPlug : null,
        kit: null, plug: null, kitT: 0, kitTo: 0, kitMove: false, plugT: 0, plugTo: 0, plugMove: false, plugWait: 0, plugIn: false, blower: false, blowerRun: false, fogOn: false,
        front: 0, far: 20, speed: 0.8, emit: null, paths: null, tube: null, leak: null, leakKey: null, found: false, said: {}, tightT: 0, hose: null, fluidEmpty: false, plugLeak: false };
      S.plugWasOut = !!(S.coPlug && plugs.has(S.coPlug));
      // The kit is stood on the riser first, square, and MEASURED in its own frame: the box of its parts, the box of its cords, and
      // which way its fog machine lies from the riser. Nothing about its layout is typed here, so a kit that is built again still sits right.
      const kit = S.kit = await smokeStand('kit', top, new T.Quaternion());
      if (gone()) { if (kit) unplace(kit); return ''; }
      if (!kit) return 'The smoke test kit is not in this pack yet.';
      const body = localBox(kit, n => !SMOKE_KIT.cord.test(n)), cords = localBox(kit, n => SMOKE_KIT.cord.test(n)), fogB = localBox(kit, n => SMOKE_KIT.fogBody.test(n) && !SMOKE_KIT.cord.test(n));
      const fl = fogB.isEmpty() ? new T.Vector3(0, 0, -1) : fogB.getCenter(new T.Vector3()).setY(0); if (fl.lengthSq() < 0.0025) fl.set(0, 0, -1); fl.normalize();
      // What rests on the lawn in the model is its lowest part (the bucket, the cords: the kit is built for a riser 5 cm proud of
      // the lawn). On the riser the kit is seated BY THE RISER'S TOP, whatever this yard's riser stands (the coordinator's call:
      // S.proud against S.wants says how far the bucket floats or sinks, for the report); set out beside it, it stands on the lawn.
      const low = Math.min(body.isEmpty() ? 0 : body.min.y, cords.isEmpty() ? 0 : cords.min.y);
      const lawn0 = floorBelow(top.x + dh.x * 0.5, top.z + dh.z * 0.5, top.y + 0.6), lawnY = lawn0 === null || Math.abs(lawn0 - GRADE_Y) > 0.2 ? GRADE_Y : lawn0;
      const kitAt = top.clone(); S.proud = top.y - lawnY; S.wants = -low;
      // Which way the kit is turned on the riser. A yard cleanout is not out in the open: this one has the back stoop a foot to one
      // side, the septic air pump's pad on another and the house wall behind. The first cut stood the whole kit inside the stoop;
      // the second turned it the only way its footprint fitted, and from the one open side the bucket hid the fan. So each of eight
      // ways is weighed whole (smokeSite): the kit on open lawn on the riser, its cords clear, a place to set it out first, and
      // the view it leaves you.
      const open = smokeOpen(top, [kit]), site = smokeSite(S, open, body, cords, fl, lawnY - low);
      const side = site.side, kx = site.kx, yawK = site.yawK, kitQ = site.kitQ, underKit = site.underKit;
      Object.assign(S, { side, kx, lawnY, kitQ, kitAt, kitOut: site.kitOut, body, shift: site.shift, underKit, spot: site.spot, tried: site.tried });
      S.swing = smokeSwing(S, open);
      smokeRig(S);
      smokeKitPose(S);
      // the plug is laid where you can see it from where you will be stood
      const toYou = S.spot ? new T.Vector3(S.spot.px - top.x, 0, S.spot.pz - top.z).normalize() : kx.clone();
      // where the plug lies before it goes in: open lawn a short reach from the riser, clear of the kit, on the side you stand and a
      // little to one side of the riser so neither hides the other
      // (the nearest reach that has room: round this riser, with the stoop, the pad and the kit's own two places, there was none at
      // arm's length and the plug was laid inside the stoop)
      let lie = null, reach = 0.45, liked = -Infinity;
      for (const r of [0.45, 0.65, 0.85, 1.05]) for (let i = 0; i < 16; i++) {
        const a = i / 16 * 2 * Math.PI, d = new T.Vector3(Math.sin(a), 0, Math.cos(a)), x = top.x + d.x * r, z = top.z + d.z * r;
        // room for the whole plug and its hose, which lie along the line
        if (!open(x, z) || !open(x + dh.x * 0.2, z + dh.z * 0.2) || !open(x - dh.x * 0.3, z - dh.z * 0.3) || underKit(x, z) || underKit(x - dh.x * 0.3, z - dh.z * 0.3)) continue;
        // not where the cleanout's own plug is laid when it comes out (plugOff sets it down 26 cm along the page's +x)
        if (Math.hypot(d.x * r - 0.26, d.z * r) < 0.3) continue;
        const face = d.dot(toYou), like = (face > 0.9 ? 0.75 : face) - 0.4 * d.dot(side) - (r - 0.45) * 1.2; if (like > liked) { liked = like; lie = d; reach = r; }
      }
      if (!lie) lie = side.clone().negate();
      S.lie = lie;
      // the plug's poses: lying on the lawn along the line, nose down in the riser, seated in the pipe (its own +x is the way it is
      // pushed; a line that falls gives it its pitch as well as its heading)
      const basis = (x, y) => new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, new T.Vector3().crossVectors(x, y)));
      const upIn = _sUp.clone().addScaledVector(ds, -_sUp.dot(ds)).normalize();
      S.way = { lawn: new T.Vector3(top.x + lie.x * reach, lawnY + 0.055, top.z + lie.z * reach), over: top.clone().add(new T.Vector3(0, 0.22, 0)), tee, at: plugAt,
        qLawn: basis(dh, _sUp), qDown: basis(new T.Vector3(0, -1, 0), dh), qIn: basis(ds, upIn) };
      S.plug = await smokeStand('plug', S.way.lawn, S.way.qLawn);
      if (gone()) { unplace(S.kit); if (S.plug) unplace(S.plug); return ''; }
      if (!S.plug) { unplace(S.kit); return 'The test plug is not in this pack yet, so the smoke test cannot be set out.'; }
      smokePlugLetDown(S);
      smoke = S; smokeGo(); smokeButtons(); smokeKeys();
      return 'Smoke test set out at the yard cleanout. ' + smokeNext();
    } finally { smokeBusy = false; }
  }
  // the smell's card goes with the tool (an About card hides the caption line, so the next thing said would not be seen)
  function smellCardShut() { if (infoEl.querySelector('.smellcard')) { infoEl.style.display = 'none'; infoEl.innerHTML = ''; } }
  function smokeDown(quiet) {
    const S = smoke; if (!S) return quiet ? '' : 'The smoke test is not set out.';
    smoke = null; smellCardShut();
    smokeFogClear(S); smokeHose(S, false);
    for (const u of [S.kit, S.plug]) if (u) unplace(u);
    // the cleanout goes back the way it was found
    if (S.coPlug && !S.plugWasOut && plugs.has(S.coPlug)) plugOff(S.coPlug);
    smokeButtons(); smokeKeys();
    return 'Smoke test put away: fog off, the test plug out, the cleanout plug back in.';
  }
  // The glide to the kit, the way goToUnit glides you to a unit, with the standing place worked out here: goToUnit keeps you in the
  // unit's own room, and a yard cleanout beside the back stoop has its middle inside the stoop's room marker, so it found no place at
  // all. You are stood on open lawn a step back from the riser, at kneeling height, looking at it with the whole kit in view: of the
  // ways round the riser that are open and have a clear line, the one most broadside to the kit, leaning to the plug's side.
  function smokeSpot(S, open) {
    // what to look at: the middle of the kit's parts, half way between where it is set out and where it sits on the riser
    const mid = S.body.getCenter(new T.Vector3()).applyQuaternion(S.kitQ), look = S.kitAt.clone().lerp(S.kitOut, 0.5).add(mid);
    const span = Math.max(S.body.max.x - S.body.min.x, S.body.max.z - S.body.min.z) + S.shift, far = Math.max(1.3, Math.min(2.2, span * 0.75 + 0.6));
    if (!open) open = smokeOpen(S.top, [S.kit, S.plug].filter(Boolean));
    // does the kit, where it is first set out, stand between a place and the riser? (the line from one to the other, in plan,
    // against the kit's own footprint there)
    const qi = S.kitQ.clone().invert(), hv = new T.Vector3();
    const hides = (px, pz) => { for (let t = 0.15; t < 0.92; t += 0.05) { hv.set(px + (S.top.x - px) * t - S.kitOut.x, 0, pz + (S.top.z - pz) * t - S.kitOut.z).applyQuaternion(qi); if (hv.x > S.body.min.x - 0.04 && hv.x < S.body.max.x + 0.04 && hv.z > S.body.min.z - 0.04 && hv.z < S.body.max.z + 0.04) return true; } return false; };
    let best = null;
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * 2 * Math.PI, w = _s1.set(Math.sin(a), 0, Math.cos(a));
      // broadside to the kit shows the blower and the fog machine side by side (end on, one hides the other); its sections open
      // toward its own +x, so that is the side to stand
      // (the lean to +x only breaks a tie: at half the weight of broadside it stood you on a diagonal with the bucket in front of the blower)
      const want = 0.9 * (1 - Math.abs(w.dot(S.side))) + 0.2 * w.dot(S.kx);
      for (const dist of [far, far - 0.25, far + 0.35]) {
        const px = look.x + w.x * dist, pz = look.z + w.z * dist;
        // open lawn the whole way in to the kit, not only where you stand: the air pump on its pad stood between you and the riser
        if (S.underKit(px, pz) || !open.way(px, pz, look.x, look.z, S.underKit)) continue;
        const ground = floorBelow(px, pz, S.top.y + 1.2); if (ground === null) continue;
        // (a clear line to the kit past everything solid but the kit itself: its fog machine is a collider, and hid it from two ways)
        if (!smokeClear(new T.Vector3(px, ground + 1.05, pz), look, [S.kit, S.plug])) continue;
        const score = want - Math.abs(dist - far) * 0.3 - (hides(px, pz) ? 1.5 : 0);
        if (!best || score > best.score) best = { px, pz, ground, score, look };
      }
    }
    return best;
  }
  function smokeGo() {
    const S = smoke; if (!S || !S.kit) return '';
    const best = S.spot || (S.spot = smokeSpot(S)), look = best && best.look;
    if (!best) { const m = goToUnit(S.kit); return m ? 'Smoke test kit: ' + m : ''; }
    const ey = 1.05, to = new T.Vector3(best.px, best.ground + ey, best.pz), dx = look.x - to.x, dz = look.z - to.z;
    const wantYaw = Math.atan2(-dx, -dz), wantPitch = Math.max(-1.2, Math.min(1.2, Math.atan2(look.y - to.y, Math.hypot(dx, dz))));
    let dy = (wantYaw - yaw) % (2 * Math.PI); if (dy > Math.PI) dy -= 2 * Math.PI; if (dy < -Math.PI) dy += 2 * Math.PI;
    if (fly) { fly = false; document.getElementById('fly').classList.remove('on'); }
    glide = { u: S.kit, from: pos.clone(), to, yaw0: yaw, yaw1: yaw + dy, pitch0: pitch, pitch1: wantPitch, t: 0, dur: Math.min(1.0, 0.35 + 0.08 * Math.hypot(to.x - pos.x, to.z - pos.z)), ey };
    return 'Taking you to the smoke test kit at the yard cleanout.';
  }
  // what the tech does next, in a tech's order
  function smokeNext() {
    const S = smoke; if (!S) return '';
    if (!smokeRiserOpen(S)) return 'Tap the cleanout plug to take it out.';
    if (!S.plugIn) return S.blower ? 'There is no plug in the line. Tap the blower to lift it off the riser, then tap the test plug.' : 'Tap the test plug. It goes down the riser and closes the line toward ' + smokeAway() + '.';
    if (!S.blower) return 'Tap the blower. It sets on the riser and starts.';
    if (!S.fogOn) return 'Tap the fog machine to start the fog.';
    if (S.found) return 'You found it. Pick Smoke test in the Toolbox again to put the kit away.';
    return SMOKE_RULE + ' Walk the house and look.';
  }
  function smokePlug() {
    const S = smoke; if (S.plugMove || S.kitMove) return 'Give it a second.';
    if (!S.plugIn) {
      if (!smokeRiserOpen(S)) return 'The cleanout plug is still in. Tap it to take it out first.';
      if (S.kitT > 0.01) return 'The blower is on the riser. Tap the blower to lift it off, then the plug can go down.';
      S.plugTo = 1; S.plugMove = true;
      return 'Test plug going down the riser and into the line toward ' + smokeAway() + '.';
    }
    if (S.kitT > 0.01) return 'The blower is on the riser. Tap the blower to lift it off before you pull the plug.';
    // out: the air is let out first, then it comes back up by its chain
    if (S.plugLeak) playNamed(S.plug, 'plug_leaking', false);
    playNamed(S.plug, SMOKE_KIT.inflate, false); smokeHose(S, false); S.plugIn = false; S.plugTo = 0; S.plugMove = true; S.plugWait = 1.3;
    return 'Air out, and the test plug comes back up the riser by its chain.';
  }
  function smokeBlower() {
    const S = smoke; if (S.kitMove || S.plugMove) return 'Give it a second.';
    if (!S.blower) {
      if (!smokeRiserOpen(S)) return 'The cleanout plug is still in. Tap it to take it out, then the blower can sit on the riser.';
      S.blower = true; S.kitTo = 1; S.kitMove = true;
      return S.plugIn ? 'Blower on the riser and running. It pushes air into the drains and up the vents. Now tap the fog machine.'
        : 'Blower on the riser and running. But there is no plug in the line yet: the air is going down the line to ' + smokeAway() + '.';
    }
    if (S.fogOn) smokeFogSet(S, false);
    playNamed(S.kit, SMOKE_KIT.blowerClip, false); S.blower = false; S.blowerRun = false; S.kitTo = 0; S.kitMove = true;
    return 'Blower off and set beside the riser.';
  }
  function smokeFogger() {
    const S = smoke;
    if (S.fogOn) { smokeFogSet(S, false); return 'Fog machine off. The fog thins out and clears.'; }
    if (!S.blower || S.kitT < 1) return 'Set the blower on the riser first. The fog machine only makes the fog. The blower is what pushes it through the pipes.';
    // a hook for the fog machine's own fault (fluid_empty): staged only by a lesson, never by default
    if (S.fluidEmpty) return 'The fog machine is running but nothing comes out: it is out of fog fluid. Fill it and try again.';
    smokeFogSet(S, true);
    return S.plugIn ? 'Fog on. It fills the drains and the vents from here, away from the plug. Give it half a minute, then go look.'
      : 'Fog on, but there is no plug in the line. The fog takes the easy way, down the line to ' + smokeAway() + ', and never fills the house. Plug the line first.';
  }
  function smokeFogSet(S, on) {
    S.fogOn = on; playNamed(S.kit, SMOKE_KIT.fogClip, on);
    if (on && !S.emit) smokeFogMap(S);
    smokeKeys();
  }
  // the first time the fog comes on: where it will come out in this layout, and how far each place is from the cleanout
  function smokeFogMap(S) {
    const paths = S.paths = smokePaths(S.co); S.emit = [];
    for (const v of smokeList(SMOKE.roof_vents, 'name')) {
      if (!inConfig(v.config)) continue;
      const at = bl3(v.top), r = +(v.radius || v.r) || 0.04;
      S.emit.push({ kind: 'roof', name: v.name || '', at, dir: _sUp.clone(), r, d: smokeDist(S, at), k: 0, rate: 12, life: 5.2, v0: 0.5, drag: 1.1, rise: 0.42, wind: new T.Vector3(0.3, 0, 0.1), spread: 0.16, sway: 0.12, s0: Math.max(0.11, r * 3.2), s1: 1.35, peak: 0.34, max: 46 });
    }
    const roofs = S.emit.map(e => e.d); S.far = roofs.length ? Math.max(8, Math.max.apply(null, roofs)) : 20;
    // at the kit itself: the fog leaves the nozzle and is drawn into the blower, from the model's own two markers
    const nz = S.kit.getObjectByName(SMOKE_KIT.nozzle), il = S.kit.getObjectByName(SMOKE_KIT.inlet);
    if (nz && il) {
      S.kit.updateMatrixWorld(true);
      const a = nz.getWorldPosition(new T.Vector3()), b = il.getWorldPosition(new T.Vector3()), gap = Math.max(0.03, a.distanceTo(b));
      S.emit.push({ kind: 'jet', always: true, name: 'nozzle', at: a, dir: b.clone().sub(a).normalize(), r: 0.008, d: 0, k: 0, rate: 26, life: 0.5, v0: gap / 0.32, drag: 0.4, rise: 0, wind: null, spread: 0.03, s0: 0.03, s1: 0.13, peak: 0.5, max: 18 });
    }
    // a believable pace: the far roof vent in 20 to 40 seconds
    S.speed = S.far / Math.max(20, Math.min(40, S.far / 0.9));
    const key = smellNow(); S.leakKey = SMELL_PIPE.indexOf(key) >= 0 || SMELL_PAGE.indexOf(key) >= 0 ? key : null;
    // An open road the pipe build left in this layout that is not the staged smell (a dehumidifier's drain joins the condensate
    // line past its trap, round109/dwv.md): the fog shows there too, because in that house it would. It has no card.
    const f = SMELL_PIPE.indexOf(key) >= 0 ? smokeFault(key) : null, fAt = f && f.at ? bl3(f.at) : null;
    // SWITCHED OFF (SMOKE_OPEN_ROADS): that layout is not settled, the line is to get a trap of its own, and until it does the
    // page does not present it as a smell to find (the coordinator, with the round 109 house chain).
    for (const p of paths) {
      if (!SMOKE_OPEN_ROADS || (p.stop !== 'unit' && p.stop !== 'open')) continue; const end = p.pts[p.pts.length - 1]; if (fAt && end.distanceTo(fAt) < 0.3) continue;
      S.emit.push({ kind: 'stray', name: p.name, at: end.clone(), dir: _sUp.clone(), r: p.r, d: p.d0 + p.acc[p.acc.length - 1], k: 0, rate: 12, life: 3, v0: 0.3, drag: 2, rise: 0.2, wind: null, spread: 0.06, sway: 0.05, s0: 0.06, s1: 0.45, peak: 0.4, max: 40 });
    }
    S.tube = smokeTubes(paths);
  }
  function smokeFogClear(S) {
    if (S.emit) for (const e of S.emit) { if (e.P) plumeDrop(e.P); if (e.proxy) scene.remove(e.proxy); }
    if (S.tube) { scene.remove(S.tube); S.tube.geometry.dispose(); S.tube.material.dispose(); }
    S.emit = null; S.tube = null; S.leak = null; S.fogOn = false;
  }
  // Two faults of the kit itself, for a lesson to stage (never staged by default; walk.smoke.fault). fluid_empty: the fog machine
  // runs dry, so it makes no fog, and its puffs are never shown (the clip cannot hide them itself). plug_leaking: the plug is not
  // blown up tight, fog slips past it down the line, and the house fills at half the pace.
  function smokeKitFault(name, on) {
    const S = smoke; if (!S) return 'The smoke test is not set out.';
    if (name === 'fluid_empty') { S.fluidEmpty = !!on; if (on && S.fogOn) smokeFogSet(S, false); playNamed(S.kit, 'fluid_empty', !!on); return on ? 'The fog machine is out of fluid.' : 'The fog machine is full again.'; }
    if (name === 'plug_leaking') { S.plugLeak = !!on; if (S.plugIn) playNamed(S.plug, 'plug_leaking', !!on); return on ? 'The test plug is not blown up tight: fog is slipping past it.' : 'The test plug is tight again.'; }
    return 'No such fault: ' + name;
  }
  // the room side face of a wall that stands on a leak's way out, within half a metre: a ray cast back at the leak from out in the room
  function smokeFace(at, dir) {
    const d = new T.Vector3(dir.x, 0, dir.z); if (d.lengthSq() < 0.25) return null; d.normalize();
    const walls = []; house.traverse(o => { if (o.isMesh && o.visible && /^wall_/.test(o.name)) walls.push(o); });
    const rc = new T.Raycaster(at.clone().addScaledVector(d, 0.5), d.clone().negate(), 0, 0.5), hit = rc.intersectObjects(walls, false)[0];
    return hit ? hit.point.clone().addScaledVector(d, 0.012) : null;
  }
  // the unit a staged smell is on may not have arrived yet (models load as you come near): ask for it now
  function smokeNeed(D) {
    if (loadingOne) return; const i = PEND.findIndex(x => x.pl.socket === D.socket && D.model.test(String(x.pl.slab_of || x.pl.model || ''))); if (i < 0) return;
    const x = PEND.splice(i, 1)[0]; loadingOne = true; place(x.pl).catch(() => { }).finally(() => { loadingOne = false; });
  }
  // the doors of the sink base a leak is inside, as the fog needs them: the front plane, the top the fog stops under, the gap over the doors
  function smokeCabinet(u, at) {
    const doors = partBox(u, 'door_left').union(partBox(u, 'door_right')); if (doors.isEmpty()) return null;
    const c = doors.getCenter(new T.Vector3()), n = new T.Vector3(c.x - at.x, 0, c.z - at.z);
    if (Math.abs(n.x) > Math.abs(n.z)) n.set(Math.sign(n.x), 0, 0); else n.set(0, 0, Math.sign(n.z) || 1);
    const face = n.x ? (n.x > 0 ? doors.max.x : doors.min.x) : (n.z > 0 ? doors.max.z : doors.min.z), y = doors.max.y + 0.004;
    const seg = n.x ? [new T.Vector3(face + n.x * 0.012, y, doors.min.z), new T.Vector3(face + n.x * 0.012, y, doors.max.z)] : [new T.Vector3(doors.min.x, y, face + n.z * 0.012), new T.Vector3(doors.max.x, y, face + n.z * 0.012)];
    const open = () => { const A = u.userData.anim; return !!(A && ['doors_open', 'door_left_open', 'door_right_open'].some(k => A.state[k] && A.state[k].open)); };
    return { n, d: n.x ? n.x * face : n.z * face, ceil: doors.max.y - 0.03, seg, open, push: 0 };
  }
  function smokeLeakTry(S) {
    const key = S.leakKey; let e = null, wisp = null;
    if (SMELL_PIPE.indexOf(key) >= 0) {
      const f = smokeFault(key), p = f && (f.at || f.point || f.leak_point); if (!p) { S.leakKey = null; return; }
      e = { at: bl3(p), dir: bl3(f.dir || [0, 0, 1]).normalize(), r: +(f.r_in || f.r) || 0.025 };
      e.near = e.at.clone();
      // A leak the pipe build puts INSIDE a wall (the screw through the vanity's vent) fogs the stud bay, and what the room sees is fog
      // coming out of the wall's face there: the place the fog shows is moved out to the first wall face on the leak's own way out.
      const face = smokeFace(e.at, e.dir); if (face) e.at = face;
      // an opening that faces up inside a recess (the washer box's standpipe) spills toward the room
      if (f.toward_room) e.dir.multiplyScalar(0.5).addScaledVector(bl3(f.toward_room).normalize(), 0.8).normalize();
    } else {
      const D = SMELL_AT[key], u = equip.children.find(c => c.userData.pl && c.userData.pl.socket === D.socket && D.model.test(String(c.userData.model || '')));
      if (!u) { smokeNeed(D); return; }
      const b = partBox(u, D.at); if (b.isEmpty()) { S.leakKey = null; console.warn('smoke test: ' + D.at + ' is not on ' + u.userData.model); return; }
      const at = b.getCenter(new T.Vector3()); at.y = b.max.y;
      e = { at, dir: _sUp.clone(), r: Math.max(0.012, Math.min(0.04, Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2)), unit: u };
      // a marker says which way out as well as where: its own +Y in the GLB (the builder's +Z), the way the gas leaves the sure vent's port
      const mk = u.getObjectByName(D.at); if (mk && !mk.isMesh && !mk.children.length) { e.dir = new T.Vector3(0, 1, 0).applyQuaternion(mk.getWorldQuaternion(new T.Quaternion())).normalize(); e.marker = true; }
      if (D.from) { const fb = partBox(u, D.from); if (!fb.isEmpty()) { e.rim = b; e.from = fb.getCenter(new T.Vector3()); e.near = e.from; e.at = b.getCenter(new T.Vector3()); e.at.y = b.min.y + 0.02; } }
      if (D.cabinet) {
        const cu = D.cabinet.test(String(u.userData.model || '')) ? u : equip.children.find(c => D.cabinet.test(String(c.userData.model || '')) && c.userData.pl && c.userData.pl.socket === D.socket);
        const cab = cu && smokeCabinet(cu, at);
        if (cab) { e.cab = cab; e.at = b.getCenter(new T.Vector3()); if (!e.marker) e.dir = cab.n.clone().multiplyScalar(0.6).add(new T.Vector3(0, 0.5, 0)).normalize();
          wisp = { kind: 'wisp', seg: cab.seg, at: cab.seg[0], dir: cab.n.clone().multiplyScalar(0.5).add(new T.Vector3(0, 0.8, 0)).normalize(), r: 0.01, rate: 9, life: 2.4, v0: 0.14, drag: 2, rise: 0.24, wind: null, spread: 0.04, s0: 0.04, s1: 0.28, peak: 0.5, max: 26, k: 0, gate: () => !cab.open() }; }
      }
    }
    Object.assign(e, { kind: 'leak', key, k: 0, rate: 16, life: 3.2, v0: 0.4, drag: 2.0, rise: 0.2, wind: null, spread: 0.07, sway: 0.05, s0: Math.max(0.05, e.r * 2.2), s1: 0.5, peak: 0.55, max: 54 });
    e.d = smokeDist(S, e.near || e.at);
    // something to tap where the fog is: a ball round the leak that is never drawn
    // What stands over the leak: the fog stops under the first roof, ceiling or floor above it and spreads there (the cut attic vent
    // ends 15 cm under the roof deck; its fog went up through the deck and showed above the roof at the vent that is cut)
    { const over = []; house.traverse(o => { if (o.isMesh && o.visible && /^(roof_|ceil_|floor_)/.test(o.name)) over.push(o); });
      const hit = new T.Raycaster(new T.Vector3(e.at.x, e.at.y + 0.02, e.at.z), _sUp, 0, 3).intersectObjects(over, false)[0]; if (hit) e.top = hit.point.y - 0.03; }
    e.proxy = new T.Mesh(new T.SphereGeometry(0.3, 10, 8), new T.MeshBasicMaterial({ visible: false })); e.proxy.position.copy(e.at).addScaledVector(e.dir, 0.18);
    // (the ball stays under it too, or the leak could be tapped from the other side)
    if (e.top !== undefined && e.proxy.position.y > e.top - 0.1) e.proxy.position.y = Math.max(e.at.y, e.top - 0.1);
    // 2026-12-29: the fog stands about a metre tall, and a tap on the middle of it did nothing. The ball is stretched up over the plume, as far as what is over it allows
    else if (!e.cab) { const lo = e.proxy.position.y - 0.3, hi = Math.min(e.at.y + 1.05, e.top === undefined ? 1e9 : e.top - 0.02); if (hi - lo > 0.6) { e.proxy.scale.y = (hi - lo) / 0.6; e.proxy.position.y = (hi + lo) / 2; } }
    scene.add(e.proxy); e.proxy.updateMatrixWorld(true);
    S.emit.push(e); S.leak = e;
    if (wisp) { wisp.d = e.d + 1.5; S.emit.push(wisp); e.wisp = wisp; }
  }
  // a roof vent with something standing on it (the Sweet Air canister): the fog comes out of the top of that, not out of its middle
  function smokeVentTop(e) {
    for (const u of equip.children) {
      if (!u.visible || u === (smoke && smoke.kit)) continue; const b = workBox(u); if (b.isEmpty()) continue;
      if (e.at.x < b.min.x || e.at.x > b.max.x || e.at.z < b.min.z || e.at.z > b.max.z || b.max.y < e.at.y - 0.05 || b.min.y > e.at.y + 0.3 || b.max.x - b.min.x > 1) continue;
      e.at.y = b.max.y + 0.01; e.r = Math.max(e.r, Math.min(b.max.x - b.min.x, b.max.z - b.min.z) * 0.4); e.s0 = Math.max(e.s0, e.r * 2); return;
    }
  }
  function smokeKitPose(S) {
    const k = ease3(S.kitT), p = _s1.copy(S.kitOut).lerp(S.kitAt, k); p.y += 0.16 * Math.sin(Math.PI * k);
    // On the riser the kit is two sides (smokeRig): the blower leans with its riser about the riser's top, the fog side comes up or
    // down plumb until the bucket's rim is on the lawn, the fog machine is tilted on its foot to aim into the blower again, the
    // leads keep their machine ends and their runs on the lawn, the puffs follow the nozzle. Set out on the lawn (k 0) it is as built.
    const G = S.rig;
    if (G) {
      const m = new T.Matrix4(), m2 = new T.Matrix4(), u = G.up, q = G.qR.clone().invert().multiply(new T.Quaternion().slerp(S.tilt, k)).multiply(G.qR);
      G.gB.matrix.makeTranslation(G.o.x, G.o.y, G.o.z).multiply(m.makeRotationFromQuaternion(q)).multiply(m2.makeTranslation(-G.o.x, -G.o.y, -G.o.z));
      G.gF.matrix.makeTranslation(u.x * G.lift * k, u.y * G.lift * k, u.z * G.lift * k);
      G.gM.matrix.makeTranslation(G.piv.x, G.piv.y, G.piv.z).multiply(m.makeRotationAxis(G.axis, G.th * k)).multiply(m2.makeTranslation(-G.piv.x, -G.piv.y, -G.piv.z));
      for (const P of G.puffs) P.g.matrix.makeTranslation(P.d.x * k, P.d.y * k, P.d.z * k);
      // a lead: every point of it moved by how high it stands between its run (which goes to the lawn) and its machine end (which goes with its machine)
      for (const L of S.leads) { if (!L.w) continue; const w = L.w, c = L.c; m.set(1 + k * w.x * u.x, k * w.x * u.y, k * w.x * u.z, k * c.x, k * w.y * u.x, 1 + k * w.y * u.y, k * w.y * u.z, k * c.y, k * w.z * u.x, k * w.z * u.y, 1 + k * w.z * u.z, k * c.z, 0, 0, 0, 1); L.g.matrix.copy(m).multiply(L.m0); }
    }
    // (a kit with no nozzle or inlet marker cannot be worked out as two sides: it is seated whole along the riser, as it was)
    S.kit.matrix.compose(p, G ? S.kitQ : new T.Quaternion().slerp(S.tilt, k).multiply(S.kitQ), _sOne); S.kit.updateMatrixWorld(true);
  }
  function smokePlugPose(S) {
    const u = S.plugT, W = S.way, p = _s1, q = new T.Quaternion();
    if (u < 0.3) { const k = ease3(u / 0.3); p.copy(W.lawn).lerp(W.over, k); p.y += 0.1 * Math.sin(Math.PI * k); q.copy(W.qLawn).slerp(W.qDown, k); }
    else if (u < 0.7) { p.copy(W.over).lerp(W.tee, (u - 0.3) / 0.4); q.copy(W.qDown); }
    else { const k = ease3((u - 0.7) / 0.3); p.copy(W.tee).lerp(W.at, k); q.copy(W.qDown).slerp(W.qIn, Math.min(1, k * 1.6)); }
    S.plug.matrix.compose(p, q, _sOne); S.plug.updateMatrixWorld(true);
  }
  // The plug's hose and its chain, drawn here because the depth differs by yard: from the plug's own hose end back along the pipe to
  // the foot of the riser, up the riser, over the rim and down onto the lawn where the plug lay.
  function smokeHose(S, on) {
    if (S.hose) { for (const m of S.hose) { scene.remove(m); m.geometry.dispose(); } S.hose = null; }
    if (S.valveHome) { const V = S.valveHome, n = V.node; S.valveHome = null; V.parent.add(n); n.matrixAutoUpdate = V.auto; n.matrix.copy(V.matrix); n.matrix.decompose(n.position, n.quaternion, n.scale); n.traverse(o => { o.visible = false; }); n.updateMatrixWorld(true); }
    if (!on || !S.plug) return;
    let end = null; S.plug.updateMatrixWorld(true); S.plug.traverse(o => { if (!end && o.name === SMOKE_KIT.hoseEnd) end = o.getWorldPosition(new T.Vector3()); });
    if (!end) end = S.plugAt.clone().addScaledVector(S.ds, -0.3);
    const foot = S.tee.clone().addScaledVector(S.ds, 0.03); foot.y += 0.03;
    // it leaves the riser on the side the plug lay, hard against the pipe wall, so the blower's reducer can still seat on the rim
    const rim = S.top.clone().addScaledVector(S.lie, 0.043); rim.y -= 0.012;
    const outR = S.top.clone().addScaledVector(S.lie, 0.085); outR.y = Math.max(S.lawnY + 0.02, S.top.y - 0.02);
    const lay = S.way.lawn.clone(); lay.y = S.lawnY + 0.01;
    const mid = S.top.clone().addScaledVector(S.lie, 0.23); mid.y = S.lawnY + 0.012;
    const riserMid = S.tee.clone().lerp(S.top, 0.55).addScaledVector(S.lie, 0.035);
    const made = [];
    const rb = partBox(S.plug, SMOKE_KIT.chainEnd), ring = rb.isEmpty() ? end.clone() : rb.getCenter(new T.Vector3());
    const run = (from, shift, radius, color, metal) => {
      const pts = [from, from.clone().lerp(foot, 0.6), foot, riserMid, rim, outR, mid, lay].map((p, i) => i ? p.clone().addScaledVector(S.dh, shift) : p.clone());
      const curve = new T.CatmullRomCurve3(pts, false, 'centripetal');
      return { curve, mesh: new T.Mesh(new T.TubeGeometry(curve, 56, radius, 6, false), new T.MeshStandardMaterial({ color, roughness: metal ? 0.45 : 0.85, metalness: metal ? 0.85 : 0 })) };
    };
    const hose = run(end, 0, 0.0032, 0x1c1c1e, false); scene.add(hose.mesh); made.push(hose.mesh);
    // the valve the builder left for the far end of the hose: on the lawn end of the drawn hose, pointing on along it
    const hv = S.plug.getObjectByName(SMOKE_KIT.hoseValve);
    if (hv) {
      const tEnd = hose.curve.getTangentAt(1).normalize(), upV = _sUp.clone().addScaledVector(tEnd, -_sUp.dot(tEnd)).normalize(), xV = tEnd.clone().negate();
      S.valveHome = { node: hv, parent: hv.parent, matrix: hv.matrix.clone(), auto: hv.matrixAutoUpdate };
      scene.attach(hv); hv.matrixAutoUpdate = true; hv.position.copy(hose.curve.getPointAt(1)); hv.scale.setScalar(1);
      hv.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(xV, upV, new T.Vector3().crossVectors(xV, upV))); hv.traverse(o => { o.visible = true; }); hv.updateMatrixWorld(true);
    }
    // the chain: links along a second line beside the hose, every other one turned a quarter
    const ch = run(ring, 0.018, 0.001, 0x8a8f96, true), len = ch.curve.getLength(), nL = Math.min(260, Math.max(8, Math.floor(len / 0.017)));
    const links = new T.InstancedMesh(new T.TorusGeometry(0.0062, 0.0014, 5, 10), ch.mesh.material, nL), M = new T.Matrix4(), q = new T.Quaternion(), q2 = new T.Quaternion(), z = new T.Vector3(0, 0, 1);
    for (let i = 0; i < nL; i++) {
      const u = (i + 0.5) / nL, p = ch.curve.getPointAt(u), t = ch.curve.getTangentAt(u);
      // a torus lies in its own xy plane: stand its plane along the chain, then turn every other link a quarter round the chain
      q.setFromUnitVectors(_sX, t); if (i % 2) q.multiply(q2.setFromAxisAngle(_sX, Math.PI / 2));
      M.compose(p, q, _sOne); links.setMatrixAt(i, M);
    }
    ch.mesh.geometry.dispose(); links.instanceMatrix.needsUpdate = true; links.frustumCulled = false; scene.add(links); made.push(links);
    S.hose = made;
  }
  // a tap, once the fog is showing at the leak: on the fog itself, or on the part it is coming out of
  // (not through a wall: in one test the fog was found from the bedroom next door. What hides it is the house's own drawn walls,
  // ceilings, floors and roof. Not the colliders: the house's collider boxes in the tub and the toilet as well, and a sink base is
  // a collider too, so a leak at a toilet's base or inside a cabinet could not be seen from anywhere)
  function smokeSeen(p, from) {
    const a = from || camera.getWorldPosition(new T.Vector3()), d = new T.Vector3().subVectors(p, a), len = d.length(); if (len < 0.1) return true;
    const walls = []; house.traverse(o => { if (o.isMesh && o.visible && /^(wall_|ceil_|floor_|roof_)/.test(o.name)) walls.push(o); });
    const rc = new T.Raycaster(a, d.divideScalar(len), 0, Math.max(0, len - 0.08));
    return rc.intersectObjects(walls, false).length === 0;
  }
  function smokeLeakTap(hits) {
    const S = smoke, e = S && S.leak; if (!e || !e.on) return undefined;
    const ph = ray.intersectObject(e.proxy, false)[0], h0 = hits[0];
    const onFog = ph && ph.distance < 6 && (!h0 || ph.distance < h0.distance + 0.6) && smokeSeen(ph.point);
    const onPart = h0 && h0.distance < 6 && h0.point.distanceTo(e.at) < 0.35 && smokeSeen(h0.point);
    if (!onFog && !onPart) return undefined;
    S.found = true; if (window.walk.job) { smokeKeys(); return 'There is the fog, right here. Now what is letting it out?'; } smellCard(e.key, true); smokeKeys();     // on a job he has to say what it is himself
    return 'You found it: ' + smellName(e.key) + '.';
  }
  // a click on the kit, the plug or this yard's cleanout while the test is set out
  function smokeAct(o) {
    const S = smoke; if (!S) return undefined;
    const u = unitOf(o), nm = partName(o) || '';
    if (u === S.kit) { if (SMOKE_KIT.fogger.test(nm)) return smokeFogger(); if (SMOKE_KIT.blower.test(nm)) return smokeBlower(); return undefined; }
    if (u === S.plug) return smokePlug();
    if (o.userData.inst) return undefined;
    const n = nodeName(o), base0 = String(S.co.name || S.co.object || '');
    if (!base0 || n.indexOf(base0) !== 0) return undefined;
    if (S.coPlug && /_plug$/.test(n)) {
      if (plugs.has(S.coPlug) && (S.plugIn || S.plugMove || S.kitT > 0.01)) return 'The test is set up in this riser. Put the smoke test away before the cleanout plug goes back in.';
      plugOff(S.coPlug);
      return plugs.has(S.coPlug) ? 'Cleanout plug out. ' + smokeNext() : 'Cleanout plug back in.';
    }
    // the open riser itself: the plug goes down it
    if (smokeRiserOpen(S) && !S.plugIn && S.kitT < 0.01) return smokePlug();
    return undefined;
  }
  // the smell's card: what it is, why it smells, the repair (info.json "smells")
  function smellCard(key, found) {
    const I = (INFO.smells && INFO.smells[key]) || {}, esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    let h = '<div class="about smellcard"><h3>' + esc((found ? 'You found it: ' : '') + (I.name || capFirst(pretty(key)))) + '</h3>';
    for (const [lab, t] of [['What it is', I.what], ['Why it smells', I.why], ['Where we find it', I.where], ['The repair', I.fix]]) if (t) h += '<p><b>' + lab + '.</b> ' + esc(t) + '</p>';
    h += '<button id="about_close">close</button></div>';
    infoEl.innerHTML = h; infoEl.style.display = 'block'; panelFor = null;
    const cb = document.getElementById('about_close'); if (cb) cb.onclick = () => { infoEl.style.display = 'none'; };
    return I.name || key;
  }
  // every frame: the sure vent, and with the test set out its moving parts, the fog's front and every plume
  function stepSmoke(dt) {
    syncSureVent();
    const S = smoke; if (!S) return;
    if (S.kitT !== S.kitTo) {
      S.kitT = toward(S.kitT, S.kitTo, dt / 0.9); smokeKitPose(S);
      if (S.kitT === S.kitTo) { S.kitMove = false; if (S.blower && S.kitTo === 1 && !S.blowerRun) { playNamed(S.kit, SMOKE_KIT.blowerClip, true); S.blowerRun = true; } }
    }
    if (S.plugWait > 0) S.plugWait -= dt;
    else if (S.plugT !== S.plugTo) {
      S.plugT = toward(S.plugT, S.plugTo, dt / 1.7); smokePlugPose(S);
      if (S.plugT === S.plugTo) {
        S.plugMove = false;
        if (S.plugTo === 1) { S.plugIn = true; playNamed(S.plug, SMOKE_KIT.inflate, true); if (S.plugLeak) playNamed(S.plug, 'plug_leaking', true); smokeHose(S, true); smokeSay('Test plug in and blown up tight. The line toward ' + smokeAway() + ' is closed off. ' + smokeNext()); }
        else smokeSay('Test plug out and back on the lawn.');
      }
    }
    if (!S.emit) return;
    const filling = S.fogOn && S.blower && S.plugIn && S.kitT >= 1;
    // The front keeps the clock's time, not the frame's: the loop's own step is capped at a twentieth of a second, so on a slow phone
    // (or a busy computer: the far vent took 41 s instead of 25 in one test) the fog crawled. A quarter second is the most one frame takes it.
    const clock = performance.now(), real = Math.min(0.25, (clock - (S.clock || clock)) / 1000); S.clock = clock;
    // (a plug that is not blown up tight lets half of it slip by down the line: the plug_leaking hook)
    S.front = Math.max(0, Math.min(S.far + 6, S.front + (filling ? S.speed * (S.plugLeak ? 0.5 : 1) : -1.6 * S.speed) * real));
    if (S.tube) S.tube.material.uniforms.uFront.value = S.front;
    if (S.leakKey && !S.leak) smokeLeakTry(S);
    plumeMat().uniforms.uScale.value = renderer.getDrawingBufferSize(_sSize).y * 0.5 / Math.tan(camera.fov * Math.PI / 360);
    let roofOn = 0, roofs = 0, stray = 0;
    for (const e of S.emit) {
      const want = e.always ? (S.fogOn && S.blower && S.kitT >= 1) : (filling && S.front >= e.d && (!e.gate || e.gate()));
      if (want && !e.P) { if (e.kind === 'roof') smokeVentTop(e); e.P = plumeMake(e); }
      e.k = toward(e.k, want ? 1 : 0, dt / (want ? 2.5 : 1.2));
      if (e.cab) e.cab.push = e.cab.open() ? 0.3 : 0;
      if (e.P) plumeStep(e.P, dt, e.k);
      if (e.kind === 'roof') { roofs++; if (e.k > 0.5) roofOn++; }
      if (e.kind === 'leak') e.on = e.k > 0.3;
      if (e.kind === 'stray' && e.k > 0.5) stray++;
    }
    if (stray && !S.said.stray) { S.said.stray = true; smokeSay('Fog is showing inside the house at a line that was not picked as the smell: in this layout a drain line has no trap between the sewer and its unit. Walk the house and look.'); }
    if (roofOn && !S.said.rule) { S.said.rule = true; smokeSay(SMOKE_RULE + ' Walk the house and look.'); }
    if (roofs && roofOn === roofs && !S.leakKey && !S.said.tight && !S.emit.some(e => e.kind === 'stray')) {
      S.tightT += dt;
      if (S.tightT > 6) { S.said.tight = true; smokeSay('Fog at every roof vent and none inside: this house is tight. ' + (smellWords(smellOff) || 'Pick a smell on the House layout screen and run the test again.')); }
    }
  }
  // where to look for the staged smell: the pipe layer's own words for its fault, or the card's
  function smokeHint() {
    const S = smoke; if (!S || !S.leakKey) return '';
    const f = smokeFault(S.leakKey), I = (INFO.smells && INFO.smells[S.leakKey]) || {};
    return 'Hint: ' + (I.hint || (f && f.where) || 'follow the fog. It only shows inside the house at the leak.');
  }
  // the Toolbox button stays lit while the kit is out, and three thumb buttons sit over it: what next, back to the kit, put it away
  function smokeButtons() { const b = document.getElementById('smokebtn'); if (b) b.classList.toggle('on', !!smoke); }
  function smokeKeys() {
    let el = document.getElementById('smokekeys');
    document.body.classList.toggle('smoking', !!smoke);
    if (!smoke || meter) { if (el) el.style.display = 'none'; return; }
    if (!el) { el = document.createElement('div'); el.id = 'smokekeys'; document.body.appendChild(el); }
    el.innerHTML = '';
    const add = (k, lab, fn) => { const b = document.createElement('button'); b.dataset.k = k; b.textContent = lab; b.onclick = ev => { ev.stopPropagation(); const m = fn(); if (typeof m === 'string' && m) smokeSay(m); smokeKeys(); }; el.appendChild(b); };
    // with the fog on and a smell staged that has not been found, the first button is where to look (it does not name the smell)
    if (smoke.fogOn && smoke.leakKey && !smoke.found) add('hint', 'Hint', smokeHint); else add('next', 'What next', smokeNext);
    add('kit', 'Back to the kit', smokeGo);
    add('away', 'Put it away', () => smokeDown());
    el.style.display = 'flex';
  }
  // Round 60: the Toolbox. Jake: "we have the toolbox, so you can remove anything that's in the training house that's in the
  // toolbox". It is its own little menu over its own button, bottom right, and holds the three tools and nothing else. Picking
  // one closes it; so does a tap anywhere else.
  { const tb = document.getElementById('toolbox'), menu = document.getElementById('toolboxmenu');
    if (tb && menu) {
      // The pictures: each tool's own model, rendered once into a small picture the first time the drawer opens. One throwaway
      // renderer does all of them and is released straight after, so a phone is not left holding a second 3D context.
      let drawn = false;
      const drawTools = async () => {
        if (drawn) return; drawn = true;
        let r = null;
        try {
          r = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setSize(252, 192, false); r.outputEncoding = renderer.outputEncoding;
          for (const b of menu.querySelectorAll('button[data-model]')) {
            let g; try { g = await loadModel(b.dataset.model); } catch (e) { continue; }
            const o = g.scene.clone(true); tuneMaterials(o);
            // the body of the tool, not its two metres of test lead: frame on what is not a lead, a probe or a tip
            const box = new T.Box3(); o.updateMatrixWorld(true);
            o.traverse(x => { if (x.isMesh && !/lead|probe|tip_|wire|cord/i.test(x.name || '')) box.expandByObject(x); });
            if (box.isEmpty()) box.setFromObject(o);
            const c = box.getCenter(new T.Vector3()), sz = box.getSize(new T.Vector3()), rad = Math.max(sz.x, sz.y, sz.z) * 0.5;
            const sc = new T.Scene(); sc.add(o); sc.add(new T.AmbientLight(0xffffff, 0.75)); const dl = new T.DirectionalLight(0xffffff, 0.9); dl.position.set(1, 2, 3); sc.add(dl);
            // seen from the FACE side (these models face -z: the hand pose turns them half round to read them), close enough to fill the tile
            const cam = new T.PerspectiveCamera(30, 252 / 192, 0.01, 50); const dist = Math.max(sz.y, sz.x * 0.8, sz.z * 0.5) * 0.5 / Math.tan(15 * Math.PI / 180) * 1.12;
            cam.position.set(c.x - dist * 0.30, c.y + dist * 0.22, c.z - dist * 0.93); cam.lookAt(c);
            r.render(sc, cam); const img = b.querySelector('img'); if (img) img.src = r.domElement.toDataURL('image/png');
          }
        } catch (e) { console.warn('toolbox pictures', e); }
        if (r) { r.dispose(); if (r.forceContextLoss) r.forceContextLoss(); }
      };
      tb.onclick = ev => { ev.stopPropagation(); menu.classList.toggle('open'); if (menu.classList.contains('open')) drawTools(); };
      for (const b of menu.querySelectorAll('button')) b.addEventListener('click', () => menu.classList.remove('open'));
      renderer.domElement.addEventListener('mousedown', () => menu.classList.remove('open'));
    } }
  for (const b of document.querySelectorAll('[data-tab]')) b.onclick = () => {
    for (const o of document.querySelectorAll('[data-tab]')) o.classList.toggle('on', o === b);
    for (const p of document.querySelectorAll('[data-page]')) p.classList.toggle('on', p.dataset.page === b.dataset.tab);
  };
  // Round 49 (Jake: "I click the multimeter, it should stay lit up over on the side for tools, and then be able to click it again and make
  // it go away"): the button holds the on state while the meter is in your hand and the same click puts it down.
  function meterButtons() {
    const mb_ = document.getElementById('meterbtn'), cb_ = document.getElementById('clampbtn');
    if (mb_) mb_.classList.toggle('on', !!meter && meter.kind === 'volts');
    if (cb_) cb_.classList.toggle('on', !!meter && meter.kind === 'amps');
  }
  function toolToggle(kind) {
    if (meter && meter.kind === kind) { meterDown(); return kind === 'volts' ? 'multimeter down' : 'clamp meter down'; }
    return takeMeter(kind);
  }
  const mb = document.getElementById('meterbtn'); if (mb) mb.onclick = () => { labelEl.textContent = toolToggle('volts'); labelEl.style.display = 'block'; };
  const cb = document.getElementById('clampbtn'); if (cb) cb.onclick = () => { labelEl.textContent = toolToggle('amps'); labelEl.style.display = 'block'; };
  const gb = document.getElementById('grabbtn'); if (gb) gb.onclick = () => { takePliers().then(m => { labelEl.textContent = m; labelEl.style.display = 'block'; }); };
  // round 109: the smoke test, the fourth tool. The same button sets the kit out at the yard cleanout and puts it away again.
  const sb = document.getElementById('smokebtn'); if (sb) sb.onclick = () => { takeSmoke().then(m => { labelEl.textContent = m; labelEl.style.display = m ? 'block' : 'none'; }).catch(e => { labelEl.textContent = 'That did not work: ' + e.message; labelEl.style.display = 'block'; }); };
  for (const b of document.querySelectorAll('[data-go]')) b.onclick = () => goTo(b.dataset.go);
  for (const c of document.querySelectorAll('[data-layer]')) c.onchange = () => { const k = c.dataset.layer; if (k === 'equipment') equip.visible = c.checked; else if (layers[k]) layers[k].visible = c.checked; };
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); if (meterObj && !clampOn) meterPose(meterObj); });
  // ---------------------------------------------------------------- go
  (async () => {
    // Round 60 (Jake, on his phone: a minute and a half on "Building the house"): you are let in as soon as there is a house to
    // stand in. The shell (site, first floor, attic, crawl) comes first and the frame loop starts; window.__walkCanEnter tells
    // the app's loading screen it may open the door. The furniture, the framing, the pipes (which are inside the walls and
    // under the floor) and the placed models arrive behind you, in the same order as before, and 'ready:' still means all of it.
    // The layout tags are applied as soon as the site is in, or every layout's lawn and street patch would show at once.
    try {
      setFiles(); prefetch(HOUSE_FIRST.concat('house_street').map(f => './' + f + '.glb')); if (FETCH_PIPE_WITH_HOUSE) prefetch(['./' + PIPE_FILES[0] + '.glb']);     // round 98 (speed lever 4)
      await loadHouse(HOUSE_FIRST); poseGarageDoor(); applyPipeConfig(); goTo('spawn_door'); step();
      window.__walkCanEnter = true; status.textContent = 'the house is up: furniture, pipes and equipment are still arriving';
      await loadStreet();
      prefetch(HOUSE_REST.map(f => './' + f + '.glb'));     // round 98 (speed lever 4): the furniture and the framing side by side, behind the door
      const goOn = async (what, f) => { try { await f(); } catch (e) { console.error('went on without ' + what, e); } };      // one part that fails does not take the rest with it
      await goOn('some furniture', () => loadHouse(HOUSE_REST)); collectFixtures(); updateLights();
      await goOn('some pipes', loadPipes); applyPipeConfig(); await loadPlacements(); chooseDoorSides(); status.textContent = 'ready: ' + Object.keys(sockets).length + ' sockets, ' + equip.children.length + ' models placed'; loadEl.style.display = 'none'; }
    catch (e) { status.textContent = 'error: ' + e.message; console.error(e); }
    bootFinished();
    // round 109: a saved layout or a link that asked for a smell the layout had to be moved for (or that cannot be staged) says so now
    smellSay();
  })();
  function ballRoll(steps, back) { if (!ball) return null; const kw = keys.KeyW, ks = keys.KeyS; keys.KeyW = !back; keys.KeyS = !!back; const seen = []; for (let i = 0; i < steps; i++) { ballStep(0.05); if (!seen.length || seen[seen.length - 1] !== ball.R.name) seen.push(ball.R.name); if (ball.done) break; } keys.KeyW = kw; keys.KeyS = ks; return { runs: seen, done: ball.done, at: camera.position.toArray().map(v => +v.toFixed(2)) }; }     // round 43: a test and demo helper
  // round 44: a snap the page can take itself. requestAnimationFrame does not fire while the preview pane is hidden, so a capture that
  // waits for a frame hangs; this renders once on demand and hands back the PNG.
  // round 51: a snap has to draw the overlay pass too, or the meter in your hand (and a part you are viewing) is missing from
  // every picture we take of the page, which is exactly the thing we are trying to look at
  function snap() {
    renderer.render(scene, camera);
    if ((held && held.view) || meterObj || pliers || (window.walk && window.walk.over)) {
      const bg = scene.background; scene.background = null;
      renderer.autoClear = false; renderer.clearDepth(); camera.layers.set(1); renderer.render(scene, camera); camera.layers.set(0); renderer.autoClear = true; scene.background = bg;
    }
    return renderer.domElement.toDataURL("image/png");
  }
  // 2026-09-25, the slab house: change houses without leaving the page. Nothing loaded is ever unloaded anywhere else, so this takes down
  // everything the house, the pipes and the equipment put in the page's tables, then runs the start up again with the other house's files.
  // The frame loop and the controls keep running. selfTestFoundation() proves a crawl, slab, crawl round trip ends where it began.
  async function switchFoundation(f, stay) {     // stay: you walked there (whichHouse), so you keep your place on the street
    await bootDone;
    if (f === CONFIG.foundation) return 'already the ' + f + ' house';
    if (ball) { try { endBall(); } catch (e) { } }
    // round 109: the smoke test's kit stands in the yard that is about to go
    smokeDown(true);
    const was = CONFIG.foundation; Object.assign(CONFIG, foundationSet(f)); setFiles(); placeEpoch++;
    for (const grp of [house, pipes, equip]) for (const c of [...grp.children]) { if (c === street) continue; grp.remove(c); c.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
    for (const A of [colliders, floors, overhead, doors, doorAnim, lids, taps, flows, mixers, placedFloors, placedColliders, fixtures, garageDoor.nodes, plantSims]) A.length = 0;
    for (const O of [sockets, waypoints, houseByName, layers, roomBoxes]) for (const k of Object.keys(O)) delete O[k];
    PEND = []; plugs.clear(); bibsOn.clear(); pumpOn = false; sprayOn = false; garageDoor.t = 0; garageDoor.target = 0; pipeParts.clear();     // round 99: the other house's parts have their own names
    status.textContent = 'building the ' + (f === 'slab' ? 'slab' : 'crawl space') + ' house'; if (!stay) loadEl.style.display = '';
    placeStreet(f); for (const o of streetFloors) floors.push(o); for (const x of Object.values(extras)) listExtra(x);
    const shift = [LOTS[was].x - LOTS[f].x, LOTS[f].up - LOTS[was].up]; if (stay) { pos.x += shift[0]; pos.y += shift[1]; camera.position.copy(pos); }
    if (streetFloors.length) { if (outsides[f]) await outside(f, true); await outside(was, true); }
    window.dispatchEvent(new CustomEvent('walk:lot', { detail: { house: f, shift } }));     // for whoever parks things beside the walk page (Comms)
    await loadHouse(HOUSE_FIRST); await outside(f, false); poseGarageDoor(); applyPipeConfig(); if (!stay) goTo('spawn_door');
    await loadHouse(HOUSE_REST); collectFixtures(); updateLights();
    await loadPipes(); applyPipeConfig();
    queuePlacements(placements.placements.filter(wants)); await placeNearest(6); pumpsOnByDefault(); chooseDoorSides();
    status.textContent = 'ready: ' + Object.keys(sockets).length + ' sockets, ' + equip.children.length + ' models placed'; loadEl.style.display = 'none';
    return 'now the ' + f + ' house';
  }
  async function selfTestFoundation() {
    // the house's own: a unit's walls and floors come in as you walk near it, so they depend on where you have been
    const count = () => ({ colliders: colliders.length - placedColliders.length, floors: floors.length - placedFloors.length, sockets: Object.keys(sockets).length, doors: doors.length, lids: lids.length, layers: Object.keys(layers).length, fixtures: fixtures.length, placed: equip.children.length + PEND.length });
    await bootDone; const f0 = CONFIG.foundation, a = count(); const other = f0 === 'slab' ? 'crawl' : 'slab';
    await switchFoundation(other); const b = count(); await switchFoundation(f0); const c = count();
    return { start: f0, first: a, other: b, back: c, same: JSON.stringify(a) === JSON.stringify(c) };
  }
  window.walk = { mains: on => { mainsOut = !!on; }, loadFile: load, packed: packed.stats, redoShade: shadowsDirty, sunLook: { renderer, sun, sky, scene, redo: shadowsDirty, day: DAY }, job: null, liftSwitch, discPull, pipeNode, shutoffValve, meterCover, over: false, heldMeter: () => meterObj, heldPliers: () => pliers, loadLike, unseen, hidList, hid: () => hid, waterOn: () => waterOn, camOn, camInfo, stay: false, tapTurn, taps, units: { standUp, sitDown, tapShell, step: stepUnits, panel: streetPanel, breaker: streetBreaker, UNITS }, toggleDoor, street, LOTS, extras, shop: { shop, take: shopTake, add: shopNew, put: shopPut, cancel: shopCancel, away: shopAway, undo: shopUndo, fits: shopFits, mode: shopMode, text: shopText }, goPlace, switchFoundation, selfTestFoundation, pipeParts: () => [...pipeParts], pipeGroups: () => PIPE_GROUPS, fits, foundationSet, plantSims, waters, stepFlow, syncFixtureFlows, syncPlant, running, startBall, endBall, ballRoll, ball: () => ball, loadAll, selfTestAll, snap, explodeUnit, unexplode, blown: () => blown, takeMeter, meter: () => meter, meterDial, meterSetFn, meterPull, takePliers, pliersDown, grabClick, clampTest, grabState, grabFault, grabMarkShow, grabMarks: () => grabMarks, pliers: () => pliers, inHand: () => inHand, pending: () => PEND.length, takeApart, putBack, held: () => held, breakers, powered, setBreaker, ladderClimb, selfTest, openPanel, viewPart, lookAction, playNamed, systemRun, unitRunClip, scene, camera, pos, fixtures, pool, updateLights, flows, toggleFlow, elevation, pick, partName, sockets, waypoints, equip, pipes, house, goTo, doors, toggleDoor, stepDoors, playClipFor, toggleCutaway, pipeCutaway, hasSection, plugOff, cutPipes, plugs, setView: (y, p) => { yaw = y; pitch = p || 0; }, setFly: f => { fly = f; document.getElementById('fly').classList.toggle('on', f); },
    // round 90 verification: would a step from Blender (x, y) at the current eye height along (dx, dy) be stopped, and how many
    // colliders the walker has (the house's col_ walls and furniture must survive a reconfigure)
    blockedAt: (bx, by, dx, dy) => blocked(new T.Vector3(bx, pos.y, -by), new T.Vector3(dx, 0, -dy).normalize()), colliderCount: () => colliders.length,
    // verification: put a lead on a named part, the same call a click on it makes
    meterTest: (nm, hitAt) => { const o = scene.getObjectByName(nm); if (!o) return 'no part called ' + nm;
      const at = hitAt ? new T.Vector3(hitAt[0], hitAt[1], hitAt[2]) : new T.Box3().setFromObject(o).getCenter(new T.Vector3());
      return meterClick(o, { point: at, object: o }); },
    // verification: stand at a Blender point and look at another, then work the same switches a visitor does
    look: (cx, cy, cz, tx, ty, tz) => { fly = true; document.getElementById('fly').classList.add('on'); pos.set(cx, cz, -cy);
      const d = new T.Vector3(tx - cx, tz - cz, -(ty - cy)).normalize(); yaw = Math.atan2(-d.x, -d.z); pitch = Math.asin(Math.max(-1, Math.min(1, d.y))); },
    setFov, pumpSwitch, spraySwitch, runClips, lidOff, nodeName, reveal, elevCorridor, inElevation: () => !!elev, orbit: () => elev && elev.orbit, setTool, tool: () => tool, removePart, workPart, unitOf,
    // round 60 verification: the working view's own pieces, and where you are standing and looking
    whatCanIDo, setEye, eyeWanted, eyeRange: [0.30, EYE], setStandEye: h => { EYE = Math.max(1.2, Math.min(1.9, +h || 1.6)); return EYE; }, meterOn: meterClick, meterDown, check: () => CHECK, setTurn: v => { turnRate = Math.max(-4, Math.min(4, +v || 0)); }, setLookScale: v => { lookScale = Math.max(0.25, Math.min(4, +v || 1)); },
    // round 109: the smoke test and the smells, for the House layout screen and for tests. state() is the tool as it stands; a fog
    // place reads [kind, metres from the cleanout, how strongly it is fogging 0 to 1, where (Blender axes)]
    smoke: { take: takeSmoke, down: smokeDown, next: smokeNext, go: smokeGo, act: smokeAct, hint: smokeHint, data: () => SMOKE,
      state: () => { const S = smoke; if (!S) return null; return { cleanout: S.co.name || S.co.object || S.co.sewer || '', riserProud: +S.proud.toFixed(3), kitWants: +S.wants.toFixed(3), rig: S.rig ? { fogSideMoved: +S.rig.lift.toFixed(4), machineTiltDeg: +T.MathUtils.radToDeg(S.rig.th).toFixed(1), noseUp: S.rig.th > 0, onFoot: S.rig.piv === undefined ? null : (S.rig.th === 0 ? 'none' : (S.rig.th > 0 ? 'rear' : 'front')), aimOffBeforeDeg: +T.MathUtils.radToDeg(S.rig.off0).toFixed(1), aimOffAfterDeg: +T.MathUtils.radToDeg(S.rig.offAfter).toFixed(1), how: S.rig.how, tiltToAimDeadAtInletDeg: +T.MathUtils.radToDeg(S.rig.deadTilt).toFixed(1), markerAgainstBuiltLineDeg: +T.MathUtils.radToDeg(S.rig.aimBuilt).toFixed(1), names: S.rig.names } : null, riserOpen: smokeRiserOpen(S), plugIn: S.plugIn, plugT: +S.plugT.toFixed(2), blower: S.blower, onRiser: +S.kitT.toFixed(2), fogOn: S.fogOn,
        front: +S.front.toFixed(2), far: +S.far.toFixed(2), speed: +S.speed.toFixed(3), leakKey: S.leakKey, found: S.found, hose: !!S.hose,
        places: (S.emit || []).map(e => [e.kind, +e.d.toFixed(2), +e.k.toFixed(2), [e.at.x, -e.at.z, e.at.y].map(v => +v.toFixed(3)), e.name || e.key || '']), sprites: PLUMES.reduce((n, P) => n + P.n, 0) }; },
      fault: smokeKitFault, names: SMOKE_KIT, kit: () => smoke && smoke.kit, plug: () => smoke && smoke.plug, leak: () => smoke && smoke.leak, seen: smokeSeen, get: k => smoke && smoke[k], open: smokeOpen, set: (k, v) => { if (smoke) smoke[k] = v; } },
    smell: { now: smellNow, pick: () => smellPick, off: () => smellWords(smellOff), moved: () => smellWords(smellMoved), needs: smellNeeds, can: smellCan, card: smellCard, name: smellName, pipe: SMELL_PIPE, page: SMELL_PAGE, at: SMELL_AT },
    inConfig, cfgVal, tieHvac, partBox, roomAt, floorBelow, clearLine, workBox,
    // verification: the layout as it stands, and one call that changes several keys and waits for the yard to be rebuilt
    layout: () => Object.assign({}, CONFIG), setLayout: async set => { Object.assign(CONFIG, set || {}); await reconfigure(); for (const s_ of document.querySelectorAll('#layout select')) if (CONFIG[s_.title] !== undefined) s_.value = CONFIG[s_.title]; return Object.assign({}, CONFIG); },
    goToUnit, nearUnit, gliding: () => !!glide, where: () => ({ pos: pos.toArray().map(v => +v.toFixed(3)), yaw: +yaw.toFixed(3), pitch: +pitch.toFixed(3), eye: +eye.toFixed(3), fly }), setFly: v => { fly = !!v; document.getElementById('fly').classList.toggle('on', fly); }, equip };
})();
