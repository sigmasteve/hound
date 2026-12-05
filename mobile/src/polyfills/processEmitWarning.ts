// React Native's `process` is only `{ env }`, but three's CommonJS entry
// (three.cjs, what `require('three')` gets, and so React Three Fiber) calls
// process.emitWarning(...) for its deprecation notice before re-exporting
// the ES module. With no emitWarning that's "undefined is not a function",
// which closed the app at the 3D check's step 3 (Dec 2026). A no-op here,
// first thing, before anything can require three.
const p = (globalThis as unknown as { process?: { emitWarning?: unknown } }).process;
if (p && typeof p.emitWarning !== 'function') {
  p.emitWarning = () => {};
}
export {};
