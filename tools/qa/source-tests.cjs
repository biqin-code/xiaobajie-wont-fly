// Deterministic source tests. cc stubs cover event/audio contracts only, not rendering.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('/Applications/Cocos/Creator/3.8.8/CocosCreator.app/Contents/Resources/app.asar.unpacked/node_modules/typescript');
const root = path.resolve(__dirname, '../..');
const results = [];
const metrics = {};
function test(id, title, fn) {
  try { const detail = fn(); results.push({ id, title, pass: true, detail }); }
  catch (e) { results.push({ id, title, pass: false, error: e.message }); }
}
function assert(ok, message = 'assertion failed') { if (!ok) throw new Error(message); }
class Events {
  constructor() { this.listeners = []; }
  on(event, fn, target) { this.listeners.push({ event, fn, target }); }
  off(event, fn, target) { this.listeners = this.listeners.filter(l => l.event !== event || l.fn !== fn || l.target !== target); }
  emit(event, ...args) { this.listeners.filter(l => l.event === event).forEach(l => l.fn.apply(l.target, args)); }
}
class Node extends Events {
  constructor(name) { super(); this.name = name; this.children = []; this.components = []; this.position = { x: 0, y: 0, z: 0 }; this.active = true; }
  addChild(n) { this.children.push(n); n.parent = this; }
  addComponent(C) { const c = new C(); c.node = this; this.components.push(c); return c; }
  getComponent(C) { return this.components.find(c => c instanceof C) || null; }
  setPosition(x, y, z) { this.position = { x, y, z }; }
  setScale() {}
  setRotationFromEuler() {}
}
class Component { constructor() { this.node = new Node('test'); this.isValid = true; } }
class UITransform { setContentSize(width, height) { this.contentSize = { width, height }; } }
class Graphics { clear() {} roundRect() {} circle() {} fill() {} stroke() {} moveTo() {} lineTo() {} }
class Sprite {}
Sprite.SizeMode = { CUSTOM: 0 };
class Collider { constructor() { this.enabled = false; this.size = { set() {} }; } }
class AudioSource {
  constructor() { this.playing = false; this.plays = 0; this.oneShots = []; }
  play() { this.playing = true; this.plays++; }
  pause() { this.playing = false; }
  stop() { this.playing = false; }
  playOneShot(clip, gain) { this.oneShots.push({ clip, gain }); }
}
const pendingLoads = [];
const savedStorage = new Map();
const cc = {
  _decorator: { ccclass: () => C => C, property: () => {} },
  Node, Component, UITransform, Graphics, Sprite, SpriteFrame: class {},
  BoxCollider2D: Collider, CircleCollider2D: Collider, AudioSource, AudioClip: class {},
  Color: class { constructor(r, g, b, a) { Object.assign(this, { r, g, b, a }); } },
  resources: { load: (p, type, cb) => pendingLoads.push({ p, cb }) },
  sys: { localStorage: { getItem: key => savedStorage.get(key) ?? null, setItem: (key, value) => savedStorage.set(key, value) } },
  EventMouse: { BUTTON_LEFT: 0 }, Game: { EVENT_HIDE: 'hide', EVENT_SHOW: 'show' },
  Input: { EventType: { TOUCH_START: 'ts', TOUCH_END: 'te', TOUCH_CANCEL: 'tc', MOUSE_DOWN: 'md', MOUSE_UP: 'mu' } },
  input: new Events(), game: new Events(),
};
const originalLoad = Module._load;
Module._load = function(request, ...args) { return request === 'cc' ? cc : originalLoad.call(this, request, ...args); };
require.extensions['.ts'] = function(module, filename) {
  const source = fs.readFileSync(filename, 'utf8');
  module._compile(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020,
    module: ts.ModuleKind.CommonJS, experimentalDecorators: true } }).outputText, filename);
};
const { FLIGHT_CONFIG: flight, getFlightBounds } = require(path.join(root, 'assets/scripts/config/FlightConfig.ts'));
const { PlayerFlight } = require(path.join(root, 'assets/scripts/gameplay/PlayerFlight.ts'));
const { PLAYER_FALL_EVENT, PLAYER_DEATH_COMPLETE_EVENT, PLAYER_RESTART_REQUEST_EVENT } = require(path.join(root, 'assets/scripts/gameplay/FlightTelemetry.ts'));
const { OBSTACLE_COURSE_CONFIG: cfg, getDifficultyTier } = require(path.join(root, 'assets/scripts/config/ObstacleCourseConfig.ts'));
const { stepFlight, velocityToTilt } = require(path.join(root, 'assets/scripts/gameplay/FlightMath.ts'));
const { SeededRandom } = require(path.join(root, 'assets/scripts/gameplay/SeededRandom.ts'));
const { ObstacleGenerator } = require(path.join(root, 'assets/scripts/gameplay/ObstacleGenerator.ts'));
const { FlightInput } = require(path.join(root, 'assets/scripts/input/FlightInput.ts'));
const { DynamicObstacle } = require(path.join(root, 'assets/scripts/gameplay/DynamicObstacle.ts'));
const { FixedObstacleCourse } = require(path.join(root, 'assets/scripts/gameplay/FixedObstacleCourse.ts'));
const { GameAudio } = require(path.join(root, 'assets/scripts/audio/GameAudio.ts'));
const { normalizeSavedGame, loadSavedGame, saveGame, SAVE_KEY } = require(path.join(root, 'assets/scripts/systems/GameStorage.ts'));
const { computeHudLayout } = require(path.join(root, 'assets/scripts/platform/ScreenLayout.ts'));
test('S01', 'First flap immediately sets upward impulse', () => { assert(stepFlight(-300, true, 1 / 60, flight).velocityY === 405); });
test('S02', 'Gravity without repeated input', () => { assert(stepFlight(405, false, 1 / 60, flight).velocityY < 405); });
test('S03', 'Rise/fall caps over 10000 steps', () => {
  let velocity = 0;
  for (let i = 0; i < 10000; i++) { velocity = stepFlight(velocity, i % 71 === 0, 1 / 60, flight).velocityY;
    assert(velocity >= flight.maxFallSpeed && velocity <= flight.maxRiseSpeed); }
});
test('S04', 'One-second stall bounded to configured delta', () => { assert(stepFlight(0, false, 1, flight).deltaY === stepFlight(0, false, flight.maxDeltaTime, flight).deltaY); });
test('S05', 'Negative delta does not move physics', () => { assert(stepFlight(0, false, -1, flight).deltaY === 0); });
test('S06', 'Visual tilt bounded', () => { for (const v of [-9999, -760, 0, 535, 9999]) { const t = velocityToTilt(v, flight); assert(t >= flight.fallTilt && t <= flight.riseTilt); } });
test('S07', 'Seeded randomness repeatable, range bounded', () => {
  const a = new SeededRandom(123), b = new SeededRandom(123);
  for (let i = 0; i < 10000; i++) { const x = a.next(); assert(x === b.next() && x >= 0 && x < 1); }
});
test('S08', 'Difficulty boundary transitions 0/10/24/42', () => { for (const [s, speed] of [[0,176],[9,176],[10,190],[23,190],[24,204],[41,204],[42,218],[9999,218]]) assert(getDifficultyTier(s).moveSpeed === speed); });
test('S09', '100000 generated channels: bounds, spacing, center continuity, phases, dynamic guard', () => {
  let total = 0;
  const kinds = {}, sizes = {}, pairs = {};
  for (const score of [0, 10, 24, 42]) for (let seed = 1; seed <= 100; seed++) {
    const gen = new ObstacleGenerator(seed); let previous = 0, consecutive = 0;
    const tier = getDifficultyTier(score);
    for (let i = 0; i < 250; i++) {
      const c = gen.generate(score); total++;
      Object.values(c).filter(x => typeof x === 'number').forEach(x => assert(Number.isFinite(x)));
      assert(c.gapHeight >= tier.gapHeightMin && c.gapHeight <= tier.gapHeightMax);
      assert(c.spacing >= tier.spacingMin && c.spacing <= tier.spacingMax);
      assert(c.obstacleWidth >= tier.widthMin && c.obstacleWidth <= tier.widthMax);
      assert(Math.abs(c.gapCenterY - previous) <= tier.maxCenterStep + 1); previous = c.gapCenterY;
      const clearance = flight.colliderRadius + cfg.pathSafetyMargin;
      assert(c.gapCenterY - c.gapHeight / 2 - c.bottomAmplitude - clearance >= cfg.playfieldBottom - 0.5);
      assert(c.gapCenterY + c.gapHeight / 2 + c.topAmplitude + clearance <= cfg.playfieldTop + 0.5);
      if (i < 2) assert(c.dynamicKind === 'none');
      consecutive = c.dynamicKind === 'none' ? 0 : consecutive + 1; assert(consecutive <= 2);
      kinds[c.dynamicKind] = (kinds[c.dynamicKind] || 0) + 1;
      sizes[c.size] = (sizes[c.size] || 0) + 1;
      const pair = c.groundKind + '/' + c.skyKind + '/' + c.size;
      pairs[pair] = (pairs[pair] || 0) + 1;
    }
  }
  assert(Object.keys(kinds).length === 4 && Object.keys(sizes).length === 3);
  assert(Object.values(pairs).every(n => n >= 20)); metrics.generated = { total, kinds, sizes, pairs };
  return metrics.generated;
});
test('S10', 'Generator reset reproduces complete sequence', () => {
  const gen = new ObstacleGenerator(42); const first = Array.from({ length: 100 }, () => gen.generate(24));
  gen.reset(42); assert(JSON.stringify(first) === JSON.stringify(Array.from({ length: 100 }, () => gen.generate(24))));
});
test('S11', 'Long hold does not repeat flap', () => { const input = new FlightInput(); input.onTouchStart({ getID: () => 1 }); assert(input.consumeFlapPressed()); for (let i = 0; i < 100; i++) assert(!input.consumeFlapPressed()); });
test('S12', 'Multiple fingers same frame produce one flap', () => { const input = new FlightInput(); input.onTouchStart({ getID: () => 1 }); input.onTouchStart({ getID: () => 2 }); assert(input.consumeFlapPressed() && !input.consumeFlapPressed()); });
test('S13', 'Cancelled touch released, next touch works', () => { const input = new FlightInput(); input.onTouchStart({ getID: () => 1 }); input.consumeFlapPressed(); input.onTouchEnd({ getID: () => 1 }); assert(!input.activeTouches.size); input.onTouchStart({ getID: () => 1 }); assert(input.consumeFlapPressed()); });
test('S14', 'Background resets pending input', () => { const input = new FlightInput(); input.attach(); input.onTouchStart({ getID: () => 1 }); cc.game.emit('hide'); assert(!input.consumeFlapPressed() && input.activeTouches.size === 0); input.detach(); });
test('S15', 'Attach twice/detach leaves no input listeners', () => { const input = new FlightInput(); input.attach(); input.attach(); assert(cc.input.listeners.length === 5); input.detach(); assert(!cc.input.listeners.length && !cc.game.listeners.length); });
test('S16', 'Static collision boundary and clear center', () => {
  const course = new FixedObstacleCourse(), c = new ObstacleGenerator(1).generate(0);
  assert(!course.intersectsPlayer(0, 0, c.gapCenterY, c, 0, 0));
  assert(course.intersectsPlayer(0, 0, c.gapCenterY + c.gapHeight / 2 - flight.colliderRadius, c, 0, 0));
  assert(!course.intersectsPlayer(999, 0, 9999, c, 0, 0));
});
test('S17', 'Moving gap minimum over 36000 simulated frames (10 minutes at 60Hz)', () => {
  const course = new FixedObstacleCourse(), gen = new ObstacleGenerator(99);
  let c; for (let i = 0; i < 4; i++) c = gen.generate(42);
  const group = { channel: c, motionStarted: false, motionElapsed: 0, top: { root: new Node('t') }, bottom: { root: new Node('b') }, gate: new Node('g'), baseTopY: 0, baseBottomY: 0, baseGateY: 0, dynamic: { configure() {} } };
  let minimum = Infinity;
  for (let i = 0; i < 36000; i++) { course.updateIndependentMotion(group, 0, 1 / 60); minimum = Math.min(minimum, group.effectiveGap); assert(group.effectiveGap >= cfg.minimumMovingGap - 1e-9); }
  return { frames: 36000, minimumGap: minimum, simulatedSeconds: 600, notWallClockPerformance: true };
});
test('S18', 'Lightning warning/active/ending collision state', () => {
  const d = new DynamicObstacle(); d.initialize(new Map());
  d.configure({ ...new ObstacleGenerator(4).generate(42), dynamicKind: 'lightning', dynamicSide: 'top' });
  assert(d.lightningState === 'warning' && !d.collisionEnabled);
  d.tick(0.71); assert(d.lightningState === 'active' && d.collisionEnabled);
  d.tick(0.32); assert(d.lightningState === 'ending' && !d.collisionEnabled);
  d.tick(1.10); assert(d.lightningState === 'warning' && !d.collisionEnabled);
});
test('S19', 'Dynamic nodes reset tint, rotation, collision after reuse', () => {
  const d = new DynamicObstacle(); d.initialize(new Map()); const c = new ObstacleGenerator(4).generate(42);
  d.configure({ ...c, dynamicKind: 'lightning' });
  d.configure({ ...c, dynamicKind: 'fireball' }); assert(d.collisionEnabled && d.circleCollider.enabled && !d.boxCollider.enabled && d.sprite.color.a === 255);
  d.configure({ ...c, dynamicKind: 'none' }); assert(!d.node.active && !d.collisionEnabled);
});
test('S20', 'Dynamic shapes stay outside central 240px corridor (10000 samples/type)', () => {
  let minimum = Infinity;
  for (const kind of ['fireball', 'fire_wheel', 'lightning']) for (const side of ['top', 'bottom']) {
    const d = new DynamicObstacle(); d.initialize(new Map()); const c = { ...new ObstacleGenerator(21).generate(42), dynamicKind: kind, dynamicSide: side };
    d.configure(c);
    for (let i = 0; i < 10000; i++) {
      let top = Math.sin(i * 0.11) * 48, bottom = Math.sin(i * 0.07) * 48;
      const rawGap = c.gapHeight + top - bottom;
      if (rawGap < cfg.minimumMovingGap) {
        const correction = (cfg.minimumMovingGap - rawGap) / 2;
        top += correction; bottom -= correction;
      }
      d.tick(1 / 60, top, bottom);
      const center = c.gapCenterY + (d.topOffsetY + d.bottomOffsetY) / 2;
      const edgeDistance = Math.abs(d.node.position.y - center) - (kind === 'lightning' ? d.collisionHeight / 2 : d.collisionRadius);
      minimum = Math.min(minimum, edgeDistance); assert(edgeDistance >= 120 - 1e-9, `${kind}/${side}: edge=${edgeDistance}`);
    }
  }
  return { samples: 60000, minimumObstacleEdgeDistance: minimum };
});
test('S21', 'BGM repeated start uses one source', () => {
  pendingLoads.length = 0; const audio = new GameAudio(); audio.onLoad();
  pendingLoads.find(x => x.p.includes('cloud_flight')).cb(null, {});
  audio.playBgm(); audio.playBgm(); audio.playBgm(); assert(audio.musicSource.plays === 1);
});
test('S22', 'BGM must remain paused if clip arrives after pause', () => {
  pendingLoads.length = 0; const audio = new GameAudio(); audio.onLoad();
  audio.playBgm(); audio.pauseBgm(); pendingLoads.find(x => x.p.includes('cloud_flight')).cb(null, {});
  assert(!audio.musicSource.playing, 'Confirmed: delayed load callback starts BGM despite pause');
});
test('S23', 'Rapid flap burst is throttled and uses fixed reusable voices', () => {
  pendingLoads.length = 0; const audio = new GameAudio(); audio.onLoad();
  pendingLoads.find(x => x.p.endsWith('/flap')).cb(null, {});
  for (let i = 0; i < 20; i++) audio.playFlap();
  assert(audio.sfxSources.size === 5 && audio.sfxSources.get('flap').plays === 1);
  assert([...audio.sfxSources.values()].every(source => source.oneShots.length === 0));
});
test('S24', 'Audio load failure degrades without throwing or queued stale SFX', () => {
  pendingLoads.length = 0; const audio = new GameAudio(); audio.onLoad();
  const warn = console.warn; let warnings = 0;
  console.warn = () => warnings++;
  try { pendingLoads.forEach(x => x.cb(new Error('QA simulated missing file'), null)); }
  finally { console.warn = warn; }
  audio.playBgm(); audio.playFlap(); assert(warnings === 6 && audio.clips.size === 0 && !audio.musicSource.playing && [...audio.sfxSources.values()].every(source => !source.playing));
});
function courseFixture(hit) {
  const course = new FixedObstacleCourse();
  course.playerRoot = new Node('Player');
  const group = { node: new Node('Group'), channel: new ObstacleGenerator(1).generate(0), scored: false,
    topOffsetY: 0, bottomOffsetY: 0, dynamic: { tick() {}, intersectsPlayer: () => hit } };
  group.node.setPosition(1,0,0); course.groups.push(group);
  course.updateIndependentMotion = () => {};
  course.intersectsPlayer = () => false;
  course.startCourse(); return { course, group };
}
test('S25', 'Crossing a score gate counts once', () => {
  const {course}=courseFixture(false); let events=0; course.node.on('course-score',()=>events++);
  for(let i=0;i<20;i++) course.update(1/60);
  assert(course.currentScore===1 && events===1);
});
test('S26', 'Collision takes precedence over score', () => {
  const {course}=courseFixture(true); let hits=0;course.node.on('course-player-hit',()=>hits++);
  course.update(1/60);assert(course.currentScore===0&&!course.running&&hits===1);
});
test('S27', 'Stopped course neither moves nor scores', () => {
  const {course,group}=courseFixture(false);course.stopCourse();const x=group.node.position.x;
  for(let i=0;i<600;i++)course.update(1/60);assert(group.node.position.x===x&&course.currentScore===0);
});
test('S28', 'One-second stall cannot teleport obstacle across screen', () => {
  const {course,group}=courseFixture(false);const x=group.node.position.x;course.update(1);
  assert(Math.abs(group.node.position.x-x)<=getDifficultyTier(0).moveSpeed*0.05+1e-9);
});
test('S29', 'Best score and independent sound settings persist', () => {
  assert(saveGame({bestScore:42,musicEnabled:false,sfxEnabled:true}));
  assert(JSON.stringify(loadSavedGame()) === JSON.stringify({bestScore:42,musicEnabled:false,sfxEnabled:true}));
});
test('S30', 'Corrupted, missing, NaN and wrong-type saves use safe defaults', () => {
  savedStorage.set(SAVE_KEY, '{broken'); assert(loadSavedGame().bestScore===0 && loadSavedGame().musicEnabled);
  for (const value of [null,[],{bestScore:NaN},{bestScore:Infinity},{bestScore:'999',musicEnabled:'false'}]) {
    const data=normalizeSavedGame(value);assert(data.bestScore===0&&data.musicEnabled&&data.sfxEnabled);
  }
  assert(normalizeSavedGame({bestScore:-5}).bestScore===0);
  assert(normalizeSavedGame({bestScore:8.9}).bestScore===8);
});
test('S31', 'Storage unavailable/quota errors cannot crash game', () => {
  const old=cc.sys.localStorage;cc.sys.localStorage={getItem(){throw Error('blocked');},setItem(){throw Error('quota');}};
  try { assert(loadSavedGame().bestScore===0 && !saveGame({bestScore:5,musicEnabled:true,sfxEnabled:true})); }
  finally {cc.sys.localStorage=old;}
});
test('S32', 'Music and effects switches are independent', () => {
  pendingLoads.length=0;const audio=new GameAudio();audio.onLoad();pendingLoads.forEach(x=>x.cb(null,{}));
  audio.setSoundSettings(false,true);audio.playBgm();audio.playScore();
  assert(!audio.musicSource.playing&&audio.sfxSources.get('score').playing);
  audio.setSoundSettings(true,false);assert(audio.musicSource.playing&&[...audio.sfxSources.values()].every(source=>!source.playing));
  audio.playFlap();assert(!audio.sfxSources.get('flap').playing);
});
test('S33', 'Restart stops BGM and every effect voice', () => {
  pendingLoads.length=0;const audio=new GameAudio();audio.onLoad();pendingLoads.forEach(x=>x.cb(null,{}));
  audio.playBgm();audio.playGameOver();audio.resetForNewRun();
  assert(!audio.musicSource.playing&&!audio.shouldPlayMusic&&[...audio.sfxSources.values()].every(source=>!source.playing));
});
test('S34', 'HUD clears top safe area and capsule across 16:9, 19.5:9, 20:9', () => {
  for(const [width,height,menuBottom] of [[375,667,60],[390,844,76],[360,800,80]]) {
    const viewHeight=750*height/width;
    const layout=computeHudLayout(750,viewHeight,{width,height,safeTop:47,safeBottom:34,safeLeft:0,safeRight:0,menuBottom});
    const buttonTop=(viewHeight/2-layout.topY-41)*height/viewHeight;
    const panelTop=(viewHeight/2-layout.topY-58)*height/viewHeight;
    assert(buttonTop>menuBottom&&panelTop>menuBottom&&layout.pauseX+41<=375);
  }
});
test('S35', 'Touching UI controls cannot trigger flight input', () => {
  const input=new FlightInput();input.setInputGuard(p=>p.x<100);
  input.onTouchStart({getID:()=>1,getUILocation:()=>({x:150,y:0})});assert(!input.consumeFlapPressed());
  input.onTouchStart({getID:()=>2,getUILocation:()=>({x:50,y:0})});assert(input.consumeFlapPressed());
});
test('S36', 'Background and foreground do not auto-resume paused music', () => {
  pendingLoads.length=0;const audio=new GameAudio();audio.onLoad();pendingLoads.forEach(x=>x.cb(null,{}));
  audio.playBgm();audio.pauseBgm();audio.onHide();audio.onShow();assert(!audio.musicSource.playing);
  audio.resumeBgm();assert(audio.musicSource.playing);
});
test('S37', 'Pending asynchronous music start is not queued repeatedly', () => {
  pendingLoads.length=0;const audio=new GameAudio();audio.onLoad();pendingLoads.forEach(x=>x.cb(null,{}));
  audio.musicSource.play=function(){this.plays++;this.playing=false;};
  audio.playBgm();audio.playBgm();audio.playBgm();assert(audio.musicSource.plays===1);
});
test('S38', 'Falling without any obstacle causes death on the first bottom crossing', () => {
  const player=new PlayerFlight();player.resetFlight();let falls=0;
  player.node.on(PLAYER_FALL_EVENT,()=>falls++);
  player.flightInput.flapPending=true;player.update(1/60);
  let previousY=player.node.position.y, frames=0;
  while(!player.hasDied&&frames++<240) { previousY=player.node.position.y;player.update(1/60); }
  assert(player.hasDied&&falls===1&&previousY>getFlightBounds().bottom);
  assert(player.node.position.y<=getFlightBounds().bottom&&player.boundary==='Bottom');
  assert(player.impactFreezeRemaining===0&&player.deathVelocityY<0);
});
test('S39', 'Normal descent remains playable and a flap recovers altitude', () => {
  const player=new PlayerFlight();player.resetFlight();
  player.flightInput.flapPending=true;player.update(1/60);
  for(let i=0;i<40;i++)player.update(1/60);
  assert(player.velocityY<0&&!player.hasDied&&player.node.position.y>getFlightBounds().bottom);
  const y=player.node.position.y;player.flightInput.flapPending=true;player.update(1/60);
  assert(!player.hasDied&&player.velocityY>0&&player.node.position.y>y);
});
test('S40', 'Fall death completes once and allows restart input', () => {
  const player=new PlayerFlight();player.resetFlight();player.hasStarted=true;
  player.node.setPosition(0,getFlightBounds().bottom+1,0);player.velocityY=-100;
  let falls=0, complete=0, restarts=0;
  player.node.on(PLAYER_FALL_EVENT,()=>falls++);
  player.node.on(PLAYER_DEATH_COMPLETE_EVENT,()=>complete++);
  player.node.on(PLAYER_RESTART_REQUEST_EVENT,()=>restarts++);
  player.update(1/60);const deathY=player.node.position.y;player.update(1/60);
  assert(player.node.position.y<deathY,'fall must continue without an impact freeze');
  for(let i=0;i<240;i++)player.update(1/60);
  assert(falls===1&&complete===1&&player.deathComplete&&restarts===0);
  player.flightInput.flapPending=true;player.update(1/60);assert(restarts===1);
});
test('S41', 'Ready and paused players do not fall or die', () => {
  const player=new PlayerFlight();player.resetFlight();const y=player.node.position.y;
  for(let i=0;i<180;i++)player.update(1/60);
  assert(!player.hasDied&&player.node.position.y===y);
  player.hasStarted=true;player.node.setPosition(0,getFlightBounds().bottom+1,0);
  player.velocityY=-760;player.setPaused(true);
  for(let i=0;i<180;i++)player.update(1/60);
  assert(!player.hasDied&&player.node.position.y===getFlightBounds().bottom+1);
  player.setPaused(false);player.update(1/60);assert(player.hasDied);
});
test('S42', 'Restart restores collider and permits another independent fall death', () => {
  const player=new PlayerFlight();const collider=player.node.addComponent(cc.CircleCollider2D);
  let falls=0;player.node.on(PLAYER_FALL_EVENT,()=>falls++);
  for(let run=0;run<2;run++) {
    player.resetFlight();assert(!player.hasDied&&collider.enabled&&!player.deathComplete);
    player.hasStarted=true;player.node.setPosition(0,getFlightBounds().bottom+1,0);player.velocityY=-100;
    player.update(1/60);assert(player.hasDied&&!collider.enabled);
  }
  assert(falls===2);
});
test('S43', 'Top bound still limits height without causing fall death', () => {
  const player=new PlayerFlight();player.resetFlight();player.hasStarted=true;
  player.node.setPosition(0,getFlightBounds().top-1,0);player.velocityY=405;
  player.update(1/60);assert(!player.hasDied&&player.node.position.y===getFlightBounds().top&&player.velocityY===0);
});
test('S44', 'Obstacle death retains impact freeze and ignores duplicate kills', () => {
  const player=new PlayerFlight();player.resetFlight();player.kill();
  assert(player.hasDied&&player.impactFreezeRemaining>0&&player.deathVelocityY===0);
  const freeze=player.impactFreezeRemaining;player.kill('fall');assert(player.impactFreezeRemaining===freeze);
});
test('S45', 'Fall death replaces struggling animation, clears the result backdrop, and resets visuals', () => {
  const player=new PlayerFlight();player.visualRoot=new Node('BajieVisual');
  const states=[];player.animator={playState(state){states.push(state);}};
  player.resetFlight();player.hasStarted=true;
  player.node.setPosition(0,getFlightBounds().bottom+1,0);player.velocityY=-760;
  player.update(1/60);
  assert(player.hasDied&&states[states.length-1]==='dead'&&player.visualRoot.active);
  const deathStateIndex=states.length;
  for(let i=0;i<240;i++)player.update(1/60);
  assert(player.deathComplete&&!player.visualRoot.active);
  assert(!states.slice(deathStateIndex).includes('fall'),'dead player must never resume struggling');
  player.resetFlight();assert(player.visualRoot.active&&!player.hasDied&&states[states.length-1]==='idle');
});
test('S46', 'Obstacle death also clears the character at settlement on tall screens', () => {
  const player=new PlayerFlight();player.visualRoot=new Node('BajieVisual');player.resetFlight();player.kill();
  for(let i=0;i<240;i++)player.update(1/60);
  assert(player.deathComplete&&!player.visualRoot.active);
  player.resetFlight();assert(player.visualRoot.active);
});
const report = { date: '2026-12-08', method: 'Actual TypeScript source transpiled with Cocos-bundled TypeScript; cc API stubs, no renderer.',
  passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass).length, results, metrics };
fs.mkdirSync(path.join(root, 'outputs/qa-fixes-20261208'), { recursive: true });
fs.writeFileSync(path.join(root, 'outputs/qa-fixes-20261208/source-tests.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.failed ? 1 : 0;
