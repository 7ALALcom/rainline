import * as THREE from 'three';

const CHUNKS: Readonly<Record<string, string>> = { ...THREE.ShaderChunk };
const MADE = /^[ \t]*(?:(?:highp|mediump|lowp)\s+)?(?:void|bool|int|float|[iu]?vec[234]|mat[234]|[A-Z]\w+)\s+(\w+)\s*\([^()]*\)\s*\{/gm;

export const wholeShader = (source: string): string => source.replace(/^[ \t]*#include +<([\w.]+)>/gm, (_, name: string) => wholeShader(CHUNKS[name] ?? ''));

export function calledTooEarly(source: string): string[] {
  const text = wholeShader(source).replace(/\/\*[^]*?\*\//g, '').replace(/\/\/.*$/gm, ''), made = new Map<string, number>();
  for (const { 1: name = '', index } of text.matchAll(MADE)) if (!made.has(name)) made.set(name, index);
  return [...made].filter(([name, from]) => (new RegExp(`\\b${name}\\s*\\(`).exec(text)?.index ?? Infinity) < from).map(([name]) => name);
}
