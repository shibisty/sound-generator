// Export / import file: a bundle with the blueprint and its listening settings (weather, states), or a plain blueprint.
import { normalizeBlueprint } from '@blueprintsjs/core';
import type { Blueprint } from '@blueprintsjs/core';
import { registry } from '../registry';
import type { ProjectPreview } from './projects';

export const BUNDLE_FORMAT = 'sound-blueprints';
export const BUNDLE_VERSION = 1;

export interface Bundle {
  format: typeof BUNDLE_FORMAT;
  version: number;
  blueprint: Blueprint;
  preview?: ProjectPreview;
}

/** The import file is neither a blueprint nor a bundle. */
export class BadImportError extends Error {
  constructor(message = 'Not a Sound Blueprints graph or bundle') {
    super(message);
    this.name = 'BadImportError';
  }
}

export function makeExport(blueprint: Blueprint, preview?: ProjectPreview): Bundle {
  return { format: BUNDLE_FORMAT, version: BUNDLE_VERSION, blueprint, ...(preview ? { preview } : {}) };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Reads an import file's parsed JSON. Throws `BadImportError` on anything else. */
export function parseImport(data: unknown): { blueprint: Blueprint; preview?: ProjectPreview } {
  if (!isObject(data)) throw new BadImportError();
  const isBundle = 'blueprint' in data;
  if (isBundle && data.format !== undefined && data.format !== BUNDLE_FORMAT) throw new BadImportError();
  if (isBundle && typeof data.version === 'number' && data.version > BUNDLE_VERSION) throw new BadImportError(`Unsupported bundle version ${data.version}`);
  const raw = isBundle ? data.blueprint : data;
  if (!isObject(raw) || !Array.isArray(raw.nodes)) throw new BadImportError();
  const preview = isBundle && isObject(data.preview) ? (data.preview as ProjectPreview) : undefined;
  return { blueprint: normalizeBlueprint(raw, registry), ...(preview ? { preview } : {}) };
}

/** A file-name-safe version of a project name. */
export const fileBase = (name: string): string =>
  name
    .trim()
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 80) || 'sound';
