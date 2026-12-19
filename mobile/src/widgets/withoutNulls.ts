// The same value with every null (and undefined) left out, in objects and
// arrays at any depth: what an iPhone widget's timeline can be saved with
// (pushToWidgets.ios.ts).
export function withoutNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.filter((v) => v != null).map(withoutNulls);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v != null) out[k] = withoutNulls(v);
    }
    return out;
  }
  return value;
}
