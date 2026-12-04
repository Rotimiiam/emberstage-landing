/* One intro+film playhead; browser-native scrolling remains untouched. */
(function (root) {
  "use strict";
  class FilmClock {
    constructor() {
      this.intro = 5; this.end = 45; this.time = 0;
      this.held = false; this.focused = false; this.hidden = false;
      this.offscreen = false; this.reduced = false;
      this.last = null; this.lastInput = -Infinity;
    }
    get blocked() { return this.held || this.focused || this.hidden || this.offscreen || this.reduced; }
    setGate(name, value) {
      if (!["held", "focused", "hidden", "offscreen", "reduced"].includes(name)) throw new Error("Unknown gate");
      if (this[name] !== !!value) { this[name] = !!value; this.last = null; }
    }
    seek(time, now) {
      this.time = Math.max(0, Math.min(this.end, time));
      this.last = now; this.lastInput = now;
      return this.time;
    }
    scroll(delta, now) {
      if (this.hidden || this.offscreen) { this.last = now; return this.time; }
      // 9600px-equivalent full story, cap one native-scroll burst at 2 playhead seconds.
      return this.seek(this.time + Math.max(-2, Math.min(2, delta * this.end / 9600)), now);
    }
    tick(now) {
      if (this.last === null) { this.last = now; return this.time; }
      const dt = Math.max(0, Math.min(0.1, (now - this.last) / 1000));
      this.last = now;
      if (this.blocked || now - this.lastInput < 400) return this.time;
      const opening = Math.min(dt, Math.max(0, this.intro - this.time));
      this.time = Math.min(this.end, this.time + opening + (dt - opening) * 0.5);
      return this.time;
    }
    get authored() { return Math.max(0, this.time - this.intro); }
  }
  root.EmberstageFilmClock = FilmClock;
})(typeof globalThis !== "undefined" ? globalThis : window);
