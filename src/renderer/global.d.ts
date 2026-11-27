import type { SaywiseApi } from '../main/preload';

declare global {
  interface Window {
    saywise: SaywiseApi;
  }
}

export {};
