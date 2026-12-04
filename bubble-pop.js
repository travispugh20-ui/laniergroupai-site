/* PREVIEW (not live): subtle pop on the hero circle-and-dot motif.
   Hover on desktop, tap on touch. No new libraries.
   Soft Web Audio pop plays with the flash after a user gesture. */
(function () {
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  var cycleMs = 2000;
  var softMs = 700;
  var soundDebounceMs = 400;
  var audioCtx = null;
  var lastSoundAt = 0;

  function audioApi() {
    return window.AudioContext || window.webkitAudioContext || null;
  }

  function createOrResumeContext() {
    try {
      var AC = audioApi();
      if (!AC) return Promise.resolve(null);
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === "running") return Promise.resolve(audioCtx);
      return audioCtx.resume().then(function () {
        return audioCtx && audioCtx.state === "running" ? audioCtx : null;
      }).catch(function () {
        return null;
      });
    } catch (err) {
      return Promise.resolve(null);
    }
  }

  function unlockFromGesture() {
    createOrResumeContext();
  }

  ["pointerdown", "click", "touchstart", "keydown"].forEach(function (type) {
    window.addEventListener(type, unlockFromGesture, { capture: true, passive: true });
  });

  /* Shared voice: pitch-dropping sine + a tiny filtered noise click, ~90 ms. */
  function schedulePop(ctx, when) {
    var start = when;
    var toneDur = 0.09;
    var clickDur = 0.016;
    var master = ctx.createGain();
    master.gain.value = 1;
    master.connect(ctx.destination);

    var osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(900, start);
    osc.frequency.exponentialRampToValueAtTime(240, start + 0.08);

    var oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.0001, start);
    oscGain.gain.exponentialRampToValueAtTime(0.16, start + 0.006);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, start + toneDur);

    osc.connect(oscGain);
    oscGain.connect(master);
    osc.start(start);
    osc.stop(start + toneDur + 0.02);

    var n = Math.max(1, Math.ceil(ctx.sampleRate * clickDur));
    var buf = ctx.createBuffer(1, n, ctx.sampleRate);
    var ch = buf.getChannelData(0);
    var i;
    for (i = 0; i < n; i++) {
      ch[i] = (Math.random() * 2 - 1) * (1 - i / n);
    }
    var src = ctx.createBufferSource();
    src.buffer = buf;
    var bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(2100, start);
    bp.Q.setValueAtTime(1.1, start);
    var clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.07, start);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, start + clickDur);
    src.connect(bp);
    bp.connect(clickGain);
    clickGain.connect(master);
    src.start(start);
    src.stop(start + clickDur + 0.01);
  }

  function playPopSound() {
    if (reduce.matches) return;
    if (!audioCtx || audioCtx.state !== "running") return;
    var nowMs = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    if (nowMs - lastSoundAt < soundDebounceMs) return;
    lastSoundAt = nowMs;
    try {
      schedulePop(audioCtx, audioCtx.currentTime);
    } catch (err) {}
  }

  function tryPlayFromGesture() {
    if (reduce.matches) return;
    createOrResumeContext().then(function (ctx) {
      if (ctx) playPopSound();
    });
  }

  /* Expose the exact voice so the preview WAV can be rendered offline. */
  window.__lanierBubblePop = {
    schedulePop: schedulePop,
    duration: 0.12
  };

  document.querySelectorAll(".aio-hero-motif").forEach(function (el) {
    var locked = false;
    var soundPlayed = false;

    function pop(fromGesture) {
      if (locked) {
        if (fromGesture && !soundPlayed) tryPlayFromGesture();
        return;
      }
      locked = true;
      soundPlayed = false;

      if (reduce.matches) {
        el.classList.add("is-soft-pop");
        window.setTimeout(function () {
          el.classList.remove("is-soft-pop");
          locked = false;
          soundPlayed = false;
        }, softMs);
        return;
      }

      el.classList.remove("is-popping");
      void el.offsetWidth;
      el.classList.add("is-popping");

      if (fromGesture) {
        createOrResumeContext().then(function (ctx) {
          if (ctx) {
            playPopSound();
            soundPlayed = true;
          }
        });
      } else if (audioCtx && audioCtx.state === "running") {
        playPopSound();
        soundPlayed = true;
      }

      window.setTimeout(function () {
        el.classList.remove("is-popping");
        locked = false;
        soundPlayed = false;
      }, cycleMs);
    }

    el.addEventListener("mouseenter", function () { pop(false); });
    el.addEventListener("click", function () { pop(true); });
  });
})();
