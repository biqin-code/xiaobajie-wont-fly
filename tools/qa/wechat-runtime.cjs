// Executed in the DevTools local runtime; changes are temporary and disappear on reload.
module.exports = function runtimeQA(mode) {
  if (mode.indexOf('recheck-') === 0) mode = mode.slice(8);
  var w = GameGlobal.__gameContextWindow;
  var cc = w && w.cc;
  if (!cc) throw new Error('Cocos game context unavailable');
  var scene = cc.director.getScene();
  if (!scene) throw new Error('Game scene is still loading; retry QA after startup completes.');
  function nodes(root) {
    var all = [];
    function visit(n) { all.push(n); n.children.forEach(visit); }
    visit(root);
    return all;
  }
  function component(type) {
    var found = null;
    nodes(scene).some(function(n) { found = n.getComponent(type); return !!found; });
    return found;
  }
  var panel = component('PrototypePanel');
  var player = component('PlayerFlight');
  var course = component('FixedObstacleCourse');
  var audio = component('GameAudio');
  var effectsVoices = audio && audio.sfxSources ? Array.from(audio.sfxSources.values()) : audio && audio.sfxSource ? [audio.sfxSource] : [];
  function snapshot() {
    var device = cc.director.root && cc.director.root.device;
    var memory = device && device.memoryStatus;
    return {
      scene: scene.name, nodes: nodes(scene).length, groups: course && course.groups.length,
      score: course && course.currentScore, status: panel && panel.lastFlightStatus,
      paused: panel && panel.isPaused, playerY: player && player.node.position.y,
      playerVelocity: player && player.velocityY,
      playerDead: player && player.hasDied,
      deathComplete: player && player.deathComplete,
      playerVisualActive: player && player.visualRoot && player.visualRoot.active,
      playerAnimation: player && player.animator && player.animator.currentState,
      audioClips: audio ? Array.from(audio.clips.keys()) : [],
      bgmPlaying: !!(audio && audio.musicSource && audio.musicSource.playing),
      drawCalls: device && device.numDrawCalls, triangles: device && device.numTris,
      gfxMemory: memory ? { textureBytes: memory.textureSize, bufferBytes: memory.bufferSize } : null,
      jsHeap: w.performance && w.performance.memory ? {
        used: w.performance.memory.usedJSHeapSize, total: w.performance.memory.totalJSHeapSize,
      } : null,
      visible: cc.view.getVisibleSize(), frameRate: cc.game.frameRate,
      readyActive: panel && panel.formalUI.home.active,
      pauseActive: panel && panel.formalUI.pause.active,
      resultActive: panel && panel.formalUI.result.active,
      qaStatePresent: !!w.__bajieQA,
      qaActive: !!(w.__bajieQA && w.__bajieQA.active),
      bestScore: panel && panel.savedGame ? panel.savedGame.bestScore : null,
      soundSettings: panel && panel.savedGame ? { music: panel.savedGame.musicEnabled, sfx: panel.savedGame.sfxEnabled } : null,
      effectVoiceCount: effectsVoices.length,
    };
  }
  if (mode === 'snapshot' || mode === 'after-ui-tap' || mode === 'final-snapshot' || mode.indexOf('screen-') === 0) return snapshot();
  if (!panel || !player || !course || !audio) throw new Error('Game components missing');
  if (mode === 'audio-diagnose' || mode === 'audio-after-stops' || mode === 'audio-repeat') {
    function voice(name) {
      var source=audio.sfxSources.get(name),clip=audio.clips.get(name);
      var p=source&&source._player;
      return {name:name,clipLoaded:!!clip,nativeUrl:clip&&clip.nativeUrl,duration:clip&&clip.getDuration(),
        enabled:source&&source.enabledInHierarchy,volume:source&&source.volume,playing:source&&source.playing,
        engineLoaded:source&&source._isLoaded,queued:source&&source._operationsBeforeLoading,
        playerState:p&&p.state,currentTime:p&&p.currentTime,operationQueue:p&&p._player&&p._player._operationQueue.map(function(op){return {op:op.op,invoking:op.invoking};}),
        hasSourceClip:!!(source&&source.clip)};
    }
    var names=['flap','score','hit','gameOver','uiClick'];
    var before=names.map(voice);
    return new Promise(function(resolve) {
      if(mode==='audio-after-stops') {audio.stopEffects();audio.stopEffects();audio.stopEffects();}
      names.forEach(function(name){audio.playSound(name);});
      if(mode==='audio-repeat') {
        setTimeout(function(){names.forEach(function(name){audio.playSound(name);});},100);
        setTimeout(function(){names.forEach(function(name){audio.playSound(name);});},200);
      }
      setTimeout(function(){resolve({sfxEnabled:audio.sfxEnabled,backgrounded:audio.backgrounded,
        before:before,after:names.map(voice)});},mode==='audio-repeat'?320:120);
    });
  }
  if (mode === 'fall-live') {
    panel.onRestartRequested();
    return new Promise(function(resolve,reject) {
      var started=Date.now(), falls=0, hits=0, fallAt=null, deathAnimation=null;
      function onFall() { falls++;fallAt=Date.now()-started;deathAnimation=player.animator.currentState; }
      function onHit() { hits++; }
      function cleanup() {
        clearInterval(timer);
        player.node.off('player-fall',onFall);
        course.node.off('course-player-hit',onHit);
      }
      player.node.on('player-fall',onFall);
      course.node.on('course-player-hit',onHit);
      player.flightInput.flapPending=true;
      var timer=setInterval(function() {
        if(player.deathComplete) {
          cleanup();resolve({pass:falls===1&&hits===0&&course.currentScore===0&&panel.formalUI.result.active&&deathAnimation==='dead'&&!player.visualRoot.active,
            method:'Normal engine frame loop, one flap and no further input; no manual physics updates.',
            fallEvents:falls,hitEvents:hits,deathAnimation:deathAnimation,fallAfterMs:fallAt,resultAfterMs:Date.now()-started,snapshot:snapshot()});
        } else if(Date.now()-started>8000) {
          cleanup();reject(new Error('Natural fall did not complete in eight seconds'));
        }
      },20);
    });
  }
  if (mode === 'fall-regression') {
    var checks = [], falls = 0, hits = 0, completions = 0;
    function check(id, pass, detail) { checks.push({id:id,pass:!!pass,detail:detail}); }
    function onFall() { falls++; }
    function onHit() { hits++; }
    function onComplete() { completions++; }
    player.node.on('player-fall',onFall);
    player.node.on('player-death-complete',onComplete);
    course.node.on('course-player-hit',onHit);
    try {
      panel.onRestartRequested();
      player.flightInput.flapPending=true;player.update(1/60);
      for(var normal=0;normal<40;normal++)player.update(1/60);
      check('F01_NORMAL_DESCENT_PLAYABLE',!player.hasDied&&player.velocityY<0);
      var descendingY=player.node.position.y;
      player.flightInput.flapPending=true;player.update(1/60);
      check('F02_FLAP_RECOVERS',!player.hasDied&&player.velocityY>0&&player.node.position.y>descendingY);
      var frames=0;
      while(!player.hasDied&&frames++<240)player.update(1/60);
      var fallY=player.node.position.y;
      check('F03_FALL_WITHOUT_OBSTACLE',player.hasDied&&falls===1&&hits===0&&course.currentScore===0,
        {y:fallY,frames:frames,fallEvents:falls,hitEvents:hits,obstacleX:course.groups[0].node.position.x});
      check('F04_GAMEPLAY_STOPS_ON_FALL',!course.running&&!audio.shouldPlayMusic&&panel.lastFlightStatus==='Dead');
      check('F09_DEATH_ANIMATION_REPLACES_STRUGGLE',player.animator.currentState==='dead'&&player.visualRoot.active);
      player.update(1/60);
      check('F05_NO_BOTTOM_HOVER',player.node.position.y<fallY&&player.impactFreezeRemaining===0);
      for(var dead=0;dead<240;dead++)player.update(1/60);
      check('F06_SINGLE_RESULT',completions===1&&falls===1&&panel.formalUI.result.active&&!player.visualRoot.active);
      player.flightInput.flapPending=true;player.update(1/60);
      check('F07_RESTART_WORKS',!player.hasDied&&panel.lastFlightStatus==='Ready'&&panel.formalUI.home.active&&player.visualRoot.active&&player.animator.currentState==='idle');
      player.flightInput.flapPending=true;player.update(1/60);
      for(var repeat=0;repeat<240&&!player.hasDied;repeat++)player.update(1/60);
      for(var end=0;end<240;end++)player.update(1/60);
      check('F08_SECOND_FALL_WORKS',falls===2&&hits===0&&completions===2&&panel.formalUI.result.active);
      return {checks:checks,passed:checks.filter(function(c){return c.pass;}).length,total:checks.length,
        method:'Actual Cocos components in WeChat simulator; deterministic player updates with obstacles left at their initial positions.'};
    } finally {
      player.node.off('player-fall',onFall);
      player.node.off('player-death-complete',onComplete);
      course.node.off('course-player-hit',onHit);
      panel.onRestartRequested();
    }
  }
  if (mode === 'result-preview') {
    panel.onRestartRequested();
    player.flightInput.flapPending=true;player.update(1/60);
    panel.onPlayerHit();
    for (var deathStep=0;deathStep<240;deathStep++) player.update(1/60);
    return snapshot();
  }
  if (mode === 'visibility') {
    function docInfo(doc) {
      return doc ? { hidden:doc.hidden, visibility:doc.visibilityState,
        hasFocus:typeof doc.hasFocus==='function' ? doc.hasFocus() : null,
        type:Object.prototype.toString.call(doc) } : null;
    }
    var output={gameDocument:docInfo(w.document)};
    try { output.driverDocument=docInfo(typeof document==='undefined'?null:document); } catch(error) {output.driverDocument=String(error);}
    try { output.globalWindowDocument=docInfo(GameGlobal.window&&GameGlobal.window.document); } catch(error) {output.globalWindowDocument=String(error);}
    return output;
  }
  if (mode === 'release-keys') {
    var telemetry = null;
    function capture(value) { telemetry = value; }
    player.node.on('flight-telemetry', capture);
    player.publishTelemetry(panel.lastFlightStatus);
    var before = { gravity: telemetry.gravity, flapVelocity: telemetry.flapVelocity };
    [81,65,87,83,82].forEach(function(key) { panel.onKeyDown({keyCode:key}); });
    player.publishTelemetry(panel.lastFlightStatus);
    player.node.off('flight-telemetry', capture);
    return { pass:before.gravity===telemetry.gravity&&before.flapVelocity===telemetry.flapVelocity,
      before:before, after:{gravity:telemetry.gravity,flapVelocity:telemetry.flapVelocity} };
  }
  if (mode === 'persistence') {
    var key = 'flying-bajie.save.v1';
    var oldText = cc.sys.localStorage.getItem(key);
    var oldData = JSON.parse(JSON.stringify(panel.savedGame));
    var targetScore = Math.min(oldData.bestScore + 3, 999999999);
    panel.onCourseScore(targetScore);
    panel.toggleMusic(); panel.toggleSfx();
    var expected = JSON.parse(JSON.stringify(panel.savedGame));
    return new Promise(function(resolve, reject) {
      cc.director.loadScene('Game', function(error) {
        if (error) { if (oldText === null) cc.sys.localStorage.removeItem(key); else cc.sys.localStorage.setItem(key, oldText); reject(error); return; }
        scene = cc.director.getScene();
        var fresh = component('PrototypePanel');
        var actual = JSON.parse(JSON.stringify(fresh.savedGame));
        var checks = [
          { id:'P01_BEST_SURVIVES_SCENE_RELOAD',pass:actual.bestScore===expected.bestScore },
          { id:'P02_SOUND_SURVIVES_SCENE_RELOAD',pass:actual.musicEnabled===expected.musicEnabled&&actual.sfxEnabled===expected.sfxEnabled },
        ];
        Object.assign(fresh.savedGame,oldData);
        fresh.formalUI.setBestScore(oldData.bestScore);
        fresh.formalUI.setSoundSettings(oldData.musicEnabled,oldData.sfxEnabled);
        fresh.gameAudio.setSoundSettings(oldData.musicEnabled,oldData.sfxEnabled);
        if (oldText === null) cc.sys.localStorage.removeItem(key); else cc.sys.localStorage.setItem(key, oldText);
        resolve({ checks:checks, expected:expected, actual:actual, restored:oldData, note:'QA restores the original user score/settings after verification.' });
      });
    });
  }
  if (mode === 'soak-analysis') {
    var data = w.__bajieQA;
    var buckets = [], cumulative = 0;
    data.samples.forEach(function(dt) {
      cumulative += dt;
      var index = Math.floor(cumulative / 60000);
      if (!buckets[index]) buckets[index] = { minute: index + 1, frames: 0, intervalSum: 0, maxMs: 0, over100ms: 0 };
      var bucket = buckets[index]; bucket.frames++; bucket.intervalSum += dt;
      bucket.maxMs = Math.max(bucket.maxMs, dt); if (dt > 100) bucket.over100ms++;
    });
    buckets.forEach(function(b) { b.averageFPS = 1000 * b.frames / b.intervalSum; });
    return { minuteBuckets: buckets, enginePaused: cc.game.isPaused, targetFPS: cc.game.frameRate,
      documentHidden: w.document && w.document.hidden, documentVisibility: w.document && w.document.visibilityState,
      note: 'Frame timestamps alone cannot prove whether long stalls came from DevTools background throttling, host scheduling, or game execution.' };
  }
  if (mode === 'functional' || mode === 'functional-v2') {
    var checks = [];
    var savedSfxVolume = effectsVoices.map(function(source) { return source.volume; });
    effectsVoices.forEach(function(source) { source.volume = 0; });
    function check(id, ok, detail) { checks.push({ id: id, pass: !!ok, detail: detail }); }
    var ids = course.groups.map(function(g) { return g.node.uuid; }).join(',');
    panel.onRestartRequested();
    check('R01_RESET', course.currentScore === 0 && !panel.courseStarted && !player.isDead && panel.formalUI.home.active, snapshot());
    player.flightInput.flapPending = true;
    player.update(1 / 60);
    check('R02_FIRST_FLAP', panel.courseStarted && panel.lastFlightStatus === 'Flying' && player.velocityY > 0, snapshot());
    panel.pauseGame();
    var px = player.node.position.x, py = player.node.position.y;
    var positions = course.groups.map(function(g) { return g.node.position.x; });
    player.update(1 / 60); course.update(1 / 60);
    check('R03_PAUSE_FREEZE', player.node.position.x === px && player.node.position.y === py && course.groups.every(function(g, i) { return g.node.position.x === positions[i]; }) && !course.running, snapshot());
    panel.resumeGame();
    check('R04_RESUME', !panel.isPaused && course.running && !player.isPaused && !panel.formalUI.pause.active, snapshot());
    player.update(1 / 60);
    panel.onEnterBackground();
    check('R05_HIDE_PAUSES', panel.isPaused && !course.running && !player.isDead, snapshot());
    panel.resumeGame();
    panel.onPlayerHit();
    check('R06_HIT_STOPS', player.isDead && !course.running && !audio.shouldPlayMusic, snapshot());
    var deaths = 0;
    function onDeath() { deaths++; }
    player.node.on('player-death-complete', onDeath);
    for (var i = 0; i < 240; i++) player.update(1 / 60);
    player.node.off('player-death-complete', onDeath);
    check('R07_DEATH_ONCE', deaths === 1 && panel.formalUI.result.active, { events: deaths, state: snapshot() });
    var countBefore = nodes(scene).length;
    for (var j = 0; j < 50; j++) {
      panel.onRestartRequested();
      if (course.currentScore !== 0 || player.isDead || player.velocityY !== 0 || course.running) break;
    }
    check('R08_RESTART_50', j === 50 && nodes(scene).length === countBefore && course.groups.map(function(g) { return g.node.uuid; }).join(',') === ids,
      { resets: j, nodesBefore: countBefore, nodesAfter: nodes(scene).length, samePool: course.groups.map(function(g) { return g.node.uuid; }).join(',') === ids });
    check('R09_SIX_AUDIO_LOADED', audio.clips.size === 6, Array.from(audio.clips.keys()));
    var sourceBefore = audio.musicSource;
    var before = audio.musicSource.node._components.length;
    audio.playBgm(); audio.playBgm(); audio.playBgm();
    check('R10_SINGLE_MUSIC_SOURCE', before === 1 && audio.musicSource === sourceBefore && audio.musicSource.node._components.length === 1, { componentsOnMusicNode: before });
    audio.stopBgm();
    panel.onRestartRequested();
    effectsVoices.forEach(function(source, index) { source.volume = savedSfxVolume[index]; });
    return { checks: checks, after: snapshot(), note: 'Direct engine component integration checks; not UI touch end-to-end.' };
  }
  if (mode === 'edge-cases') {
    var checks = [];
    function check(id, ok, detail) { checks.push({ id: id, pass: !!ok, detail: detail }); }
    panel.onRestartRequested(); player.flightInput.flapPending = true; player.update(1/60);
    panel.pauseGame(); panel.resumeGame(); panel.onEnterBackground();
    check('E01_RESUME_HIDE_SAME_FRAME', panel.isPaused && !course.running, snapshot());
    panel.onRestartRequested();
    player.flightInput.flapPending = true; player.update(1/60);
    panel.pauseGame();
    var y = player.node.position.y;
    panel.onResumeTouch({ getUILocation: function() { return { x: 0, y: 0 }; } });
    player.flightInput.flapPending = true; player.update(1/60);
    check('E02_RESUME_TOUCH_NO_EXTRA_FLAP', player.velocityY !== 405, { yBefore: y, yAfter: player.node.position.y, velocity: player.velocityY,
      note: 'Models both global TOUCH_START listeners; resume touch should not also act as gameplay flap.' });
    panel.onRestartRequested();
    var effect = panel.effects;
    if (effect) {
      effect.playScore(player.node.position);
      check('E03_NO_SCORE_FLASH', !effect.flashNode.active, { flashActive: effect.flashNode.active });
    }
    var hud = panel.formalUI.hud, pauseButton = hud.getChildByName('PauseButton');
    var visible = cc.view.getVisibleSize();
    var wxApi = w.wx || wx;
    var info = wxApi.getSystemInfoSync();
    var capsule = wxApi.getMenuButtonBoundingClientRect ? wxApi.getMenuButtonBoundingClientRect() : null;
    var x = (pauseButton.position.x + 375) * info.windowWidth / 750;
    var yPx = (visible.height / 2 - pauseButton.position.y) * info.windowHeight / visible.height;
    var halfWidth = 41 * info.windowWidth / 750;
    var halfHeight = 41 * info.windowHeight / visible.height;
    var box = { left:x-halfWidth,right:x+halfWidth,top:yPx-halfHeight,bottom:yPx+halfHeight };
    var overlap = capsule && box.left < capsule.right && box.right > capsule.left && box.top < capsule.bottom && box.bottom > capsule.top;
    check('E04_PAUSE_CLEAR_OF_CAPSULE', !overlap, { pauseBounds:box,capsule: capsule });
    panel.onRestartRequested();
    return { checks: checks, after: snapshot() };
  }
  if (mode === 'start-soak') {
    if (w.__bajieQA && w.__bajieQA.active) throw new Error('QA sampler already running');
    panel.onRestartRequested();
    var q = w.__bajieQA = {
      active: true, started: Date.now(), samples: [], frames: 0, restarts: 0,
      highScore: 0, timeline: [], lastFrame: 0, lastSnapshot: 0,
      initial: snapshot(), pool: course.groups.map(function(g) { return g.node.uuid; }),
      savedMusicVolume: audio.musicSource.volume, savedSfxVolume: effectsVoices.map(function(source) { return source.volume; }),
      savedData: panel.savedGame ? JSON.stringify(panel.savedGame) : null,
      frameCosts: [], cpuStart: 0,
    };
    audio.musicSource.volume = 0; effectsVoices.forEach(function(source) { source.volume = 0; });
    q.before = function() {
      if (!q.active) return;
      q.cpuStart = w.performance.now();
      if (player.isDead) {
        if (player.deathComplete) { panel.onRestartRequested(); q.restarts++; }
        return;
      }
      var nearest = null, distance = Infinity;
      course.groups.forEach(function(g) {
        var dx = g.node.position.x - player.node.position.x;
        if (dx > -g.channel.obstacleWidth / 2 - 45 && dx < distance) { nearest = g; distance = dx; }
      });
      var target = nearest ? nearest.channel.gapCenterY + (nearest.topOffsetY + nearest.bottomOffsetY) / 2 : 0;
      if (!player.hasStarted || (player.velocityY <= 0 && player.node.position.y < target - 15)) player.flightInput.flapPending = true;
    };
    q.after = function() {
      if (!q.active) return;
      var now = Date.now();
      q.frameCosts.push(w.performance.now() - q.cpuStart);
      if (q.lastFrame) q.samples.push(now - q.lastFrame);
      q.lastFrame = now; q.frames++;
      q.highScore = Math.max(q.highScore, course.currentScore);
      if (now - q.lastSnapshot >= 10000) {
        q.lastSnapshot = now;
        q.timeline.push(Object.assign({ elapsedMs: now - q.started }, snapshot()));
      }
    };
    cc.director.on(cc.Director.EVENT_BEFORE_UPDATE, q.before);
    cc.director.on(cc.Director.EVENT_AFTER_DRAW, q.after);
    return { started: q.started, initial: q.initial, note: 'Real engine frames, temporary automated flap input; release build.' };
  }
  if (mode === 'soak-status' || mode === 'stop-soak' || mode === 'soak-export') {
    var qa = w.__bajieQA;
    if (!qa) throw new Error('No QA sample');
    var finalBeforeStop = qa.finalSnapshot || snapshot();
    if (mode === 'stop-soak') {
      qa.finishedAt = Date.now();
      qa.finalSnapshot = finalBeforeStop;
      qa.active = false;
      cc.director.off(cc.Director.EVENT_BEFORE_UPDATE, qa.before);
      cc.director.off(cc.Director.EVENT_AFTER_DRAW, qa.after);
      panel.onRestartRequested();
      audio.musicSource.volume = qa.savedMusicVolume;
      effectsVoices.forEach(function(source, index) { source.volume = qa.savedSfxVolume[index]; });
      if (qa.savedData && panel.savedGame) {
        var restoredData = JSON.parse(qa.savedData);
        Object.assign(panel.savedGame, restoredData);
        panel.formalUI.setBestScore(restoredData.bestScore);
        w.cc.sys.localStorage.setItem('flying-bajie.save.v1', JSON.stringify(Object.assign({ version: 1 }, restoredData)));
      }
    }
    var sorted = qa.samples.slice().sort(function(a, b) { return a - b; });
    var sum = qa.samples.reduce(function(a, b) { return a + b; }, 0);
    function quantile(p) { return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : null; }
    var costs = (qa.frameCosts || []).slice().sort(function(a,b) { return a-b; });
    return {
      active: qa.active, elapsedMs: (qa.active ? Date.now() : qa.finishedAt || qa.lastFrame) - qa.started, frames: qa.frames,
      averageFPS: sum ? qa.samples.length * 1000 / sum : null,
      intervalMs: { p50: quantile(0.5), p95: quantile(0.95), p99: quantile(0.99), max: sorted[sorted.length - 1] },
      over33ms: qa.samples.filter(function(v) { return v > 33.34; }).length,
      over100ms: qa.samples.filter(function(v) { return v > 100; }).length,
      restarts: qa.restarts, maxScore: qa.highScore, initial: qa.initial, final: finalBeforeStop, restored: mode === 'stop-soak' ? snapshot() : null,
      timeline: qa.timeline.map(function(row) { return { elapsedMs: row.elapsedMs, nodes: row.nodes, score: row.score,
        status: row.status, drawCalls: row.drawCalls, gfxMemory: row.gfxMemory, effectVoiceCount:row.effectVoiceCount }; }),
      samePool: course.groups.every(function(g, i) { return g.node.uuid === qa.pool[i]; }),
      updateAndSubmitMs: { p50: costs[Math.floor(costs.length * 0.5)], p95: costs[Math.floor(costs.length * 0.95)], max: costs[costs.length-1] },
    };
  }
  throw new Error('Unknown QA mode: ' + mode);
};
