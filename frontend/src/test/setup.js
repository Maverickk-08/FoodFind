import '@testing-library/jest-dom';
import { vi } from 'vitest';

// Provide a reliable in-memory localStorage for Node 25+ / jsdom when --localstorage-file isn't passed
function createMemoryStorage() {
  let store = {};
  return {
    getItem: (key) => (Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null),
    setItem: (key, value) => { store[key] = String(value); },
    removeItem: (key) => { delete store[key]; },
    clear: () => { store = {}; },
    key: (idx) => Object.keys(store)[idx] ?? null,
    get length() { return Object.keys(store).length; },
  };
}

if (!globalThis.localStorage || typeof globalThis.localStorage.clear !== 'function') {
  const memoryStorage = createMemoryStorage();
  Object.defineProperty(globalThis, 'localStorage', {
    value: memoryStorage,
    configurable: true,
    writable: true,
  });
  if (typeof window !== 'undefined') {
    Object.defineProperty(window, 'localStorage', {
      value: memoryStorage,
      configurable: true,
      writable: true,
    });
  }
}

// Mock canvas-confetti and qrcode canvas calls in jsdom
vi.mock('canvas-confetti', () => ({
  default: vi.fn(),
}));

vi.mock('qrcode', () => ({
  default: {
    toCanvas: vi.fn((_canvas, _text, _opts, cb) => {
      if (cb) cb(null);
    }),
  },
}));
