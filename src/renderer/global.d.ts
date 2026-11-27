import type { SaywiseApi } from '../main/preload';

declare module '*.png' {
  const src: string;
  export default src;
}

declare global {
  interface Window {
    saywise: SaywiseApi;
  }
}

export {};
