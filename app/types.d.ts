declare module "react" { export function createElement(type: unknown, props?: Record<string, unknown> | null, ...children: unknown[]): unknown; }
declare module "next/link" { const Link: unknown; export default Link; }
declare namespace JSX { interface IntrinsicElements { [elementName: string]: Record<string, unknown>; } }
