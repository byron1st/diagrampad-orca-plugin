// @plantuml/core ships no type declarations; these cover the parts the app uses.
declare module "@plantuml/core" {
  export type RenderOptions = { dark?: boolean; maxSvgSize?: number };
  export function renderToString(lines: string[], onSuccess: (svg: string) => void, onError: (message: string) => void, options?: RenderOptions): void;
}

declare module "@plantuml/core/viz-global.js" {
  export function instance(): Promise<unknown>;
}

// Imported only for their side effect of registering globals.
declare module "@plantuml/core/themes.js" {}
declare module "@plantuml/core/openiconic.js" {}
