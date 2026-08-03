/**
 * Preload before Vite config evaluation.
 * RPGJS/canvasengine/joypad touch browser globals at import time when the
 * Vite config pulls in `./src/server`.
 */
function noop() {}

if (typeof globalThis.window === 'undefined') {
  globalThis.window = globalThis
}

const doc = {
  body: { appendChild: noop, removeChild: noop, style: {} },
  head: { appendChild: noop, removeChild: noop },
  documentElement: { style: {} },
  createElement: () => ({
    style: {},
    setAttribute: noop,
    getAttribute: () => null,
    appendChild: noop,
    removeChild: noop,
    addEventListener: noop,
    removeEventListener: noop,
    classList: { add: noop, remove: noop, contains: () => false },
  }),
  createElementNS: () => ({ style: {}, setAttribute: noop }),
  createTextNode: (t) => ({ textContent: t }),
  getElementById: () => null,
  getElementsByTagName: () => [],
  getElementsByClassName: () => [],
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: noop,
  removeEventListener: noop,
}

if (typeof globalThis.document === 'undefined') {
  globalThis.document = doc
} else {
  for (const [k, v] of Object.entries(doc)) {
    if (typeof globalThis.document[k] === 'undefined') {
      globalThis.document[k] = v
    }
  }
}

const win = globalThis.window
if (typeof win.addEventListener !== 'function') win.addEventListener = noop
if (typeof win.removeEventListener !== 'function') win.removeEventListener = noop
if (typeof win.dispatchEvent !== 'function') win.dispatchEvent = () => true
if (typeof win.getComputedStyle !== 'function') {
  win.getComputedStyle = () => ({ getPropertyValue: () => '' })
}
if (typeof win.matchMedia !== 'function') {
  win.matchMedia = () => ({ matches: false, addListener: noop, removeListener: noop, addEventListener: noop, removeEventListener: noop })
}
if (typeof globalThis.navigator === 'undefined') {
  globalThis.navigator = { userAgent: 'node', platform: 'node', language: 'en' }
}
if (typeof globalThis.location === 'undefined') {
  globalThis.location = { href: 'http://localhost/', pathname: '/', search: '', hash: '', origin: 'http://localhost' }
}
if (typeof globalThis.HTMLElement === 'undefined') {
  globalThis.HTMLElement = class HTMLElement {}
}
if (typeof globalThis.customElements === 'undefined') {
  globalThis.customElements = { define: noop, get: () => undefined, whenDefined: async () => {} }
}
if (typeof globalThis.CustomEvent === 'undefined') {
  globalThis.CustomEvent = class CustomEvent {
    constructor(type, init = {}) {
      this.type = type
      this.detail = init.detail
    }
  }
}
if (typeof globalThis.requestAnimationFrame !== 'function') {
  globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16)
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id)
}
if (typeof globalThis.Image === 'undefined') {
  globalThis.Image = class Image {
    constructor() {
      this.width = 0
      this.height = 0
      this.onload = null
      this.onerror = null
    }
    set src(_v) {
      queueMicrotask(() => this.onload && this.onload())
    }
  }
}
if (typeof globalThis.localStorage === 'undefined') {
  const store = new Map()
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
    key: (i) => [...store.keys()][i] ?? null,
    get length() {
      return store.size
    },
  }
}
