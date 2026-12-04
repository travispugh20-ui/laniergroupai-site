/* PREVIEW (not live): subtle pop on the hero circle-and-dot motif.
   Hover on desktop, tap on touch. No new libraries. */
(function () {
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  var cycleMs = 2000;
  var softMs = 700;

  document.querySelectorAll(".aio-hero-motif").forEach(function (el) {
    var locked = false;

    function pop() {
      if (locked) return;
      locked = true;

      if (reduce.matches) {
        el.classList.add("is-soft-pop");
        window.setTimeout(function () {
          el.classList.remove("is-soft-pop");
          locked = false;
        }, softMs);
        return;
      }

      el.classList.remove("is-popping");
      void el.offsetWidth;
      el.classList.add("is-popping");
      window.setTimeout(function () {
        el.classList.remove("is-popping");
        locked = false;
      }, cycleMs);
    }

    el.addEventListener("mouseenter", pop);
    el.addEventListener("click", pop);
  });
})();
