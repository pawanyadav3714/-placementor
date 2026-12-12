/**
 * Safely stringifies an object to JSON, handling circular references and non-serializable types.
 */
export const safeStringify = (obj: any, indent = 2): string => {
  const cache = new Set();
  try {
    const ret = JSON.stringify(
      obj,
      (key, value) => {
        if (value === null) return null;
        if (value === undefined) return undefined;
        if (value instanceof Error) return `${value.name}: ${value.message}`;
        if (typeof value === "function") return "[Function]";
        if (typeof value === "symbol") return value.toString();
        
        if (typeof value === "object" && value !== null) {
          if (cache.has(value)) {
            return "[Circular]";
          }
          cache.add(value);
        }
        return value;
      },
      indent
    );
    cache.clear();
    return ret;
  } catch (err) {
    return String(obj);
  }
};

// Global protection against circular structure conversion errors across the entire app and dependencies
if (typeof globalThis !== 'undefined' && globalThis.JSON && !(globalThis.JSON as any).__circular_safe__) {
  const originalStringify = globalThis.JSON.stringify;
  const patchedStringify = function (value: any, replacer?: any, space?: any): string {
    const seen = new WeakSet();
    const circularReplacer = (key: string, val: any) => {
      if (typeof val === 'object' && val !== null) {
        if (seen.has(val)) {
          return '[Circular]';
        }
        seen.add(val);
      }
      if (typeof replacer === 'function') {
        return replacer(key, val);
      }
      return val;
    };

    try {
      if (Array.isArray(replacer)) {
        return originalStringify(value, replacer, space);
      }
      return originalStringify(value, circularReplacer, space);
    } catch (err) {
      try {
        return originalStringify(
          value,
          (k, v) => (typeof v === 'object' && v !== null && seen.has(v) ? '[Circular]' : v),
          space
        );
      } catch {
        return String(value);
      }
    }
  };
  (patchedStringify as any).__circular_safe__ = true;
  globalThis.JSON.stringify = patchedStringify;
}

