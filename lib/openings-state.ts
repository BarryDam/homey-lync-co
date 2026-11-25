interface OpeningDefinition {
  path: string;
  en: string;
  nl: string;
}

export interface OpeningsStatus {
  state: 'closed' | 'open' | 'unknown';
  openItems: string[];
  unknownItems: string[];
  summary: string;
  notClosedItems: string;
}

const OPENINGS: OpeningDefinition[] = [
  { path: 'vls.doorOpenStatusDriver', en: 'Driver door', nl: 'Bestuurdersdeur' },
  { path: 'vls.doorOpenStatusDriverRear', en: 'Rear left door', nl: 'Linker achterdeur' },
  { path: 'vls.doorOpenStatusPassenger', en: 'Passenger door', nl: 'Passagiersdeur' },
  { path: 'vls.doorOpenStatusPassengerRear', en: 'Rear right door', nl: 'Rechter achterdeur' },
  { path: 'vls.windowStatusDriver', en: 'Driver window', nl: 'Bestuurdersraam' },
  { path: 'vls.windowStatusDriverRear', en: 'Rear left window', nl: 'Linker achterraam' },
  { path: 'vls.windowStatusPassenger', en: 'Passenger window', nl: 'Passagiersraam' },
  { path: 'vls.windowStatusPassengerRear', en: 'Rear right window', nl: 'Rechter achterraam' },
  { path: 'vls.sunroofOpenStatus', en: 'Sunroof', nl: 'Schuifdak' },
  { path: 'vls.trunkOpenStatus', en: 'Trunk', nl: 'Kofferbak' },
  { path: 'vls.engineHoodStatus', en: 'Hood', nl: 'Motorkap' },
];

function getPath(source: Record<string, unknown>, path: string): unknown {
  let value: unknown = source;
  for (const key of path.split('.')) {
    if (!value || typeof value !== 'object' || !(key in value)) return undefined;
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

function parseOpeningState(value: unknown): 'open' | 'closed' | 'unknown' {
  if (typeof value === 'boolean') return value ? 'open' : 'closed';
  if (typeof value === 'number') {
    if (value === 1) return 'open';
    if (value === 0) return 'closed';
    return 'unknown';
  }
  if (typeof value !== 'string') return 'unknown';

  const normalized = value.trim().toLowerCase().replace(/[_-]+/g, ' ');
  if (!normalized) return 'unknown';
  if (/\b(?:not open|closed|close|shut|false|0)\b/.test(normalized)) return 'closed';
  if (/\b(?:open|opened|true|1)\b/.test(normalized)) return 'open';
  return 'unknown';
}

function localized(language: string, en: string, nl: string): string {
  return language.toLowerCase().startsWith('nl') ? nl : en;
}

export function getOpeningsStatus(
  shadow: Record<string, unknown>,
  language: string,
): OpeningsStatus {
  const openItems: string[] = [];
  const unknownItems: string[] = [];

  for (const opening of OPENINGS) {
    const state = parseOpeningState(getPath(shadow, opening.path));
    const label = localized(language, opening.en, opening.nl);
    if (state === 'open') openItems.push(label);
    if (state === 'unknown') unknownItems.push(label);
  }

  const state = openItems.length > 0 ? 'open' : unknownItems.length > 0 ? 'unknown' : 'closed';
  const closedSummary = localized(
    language,
    'All doors, windows and openings are closed',
    'Alle deuren, ramen en kleppen zijn gesloten',
  );
  const parts: string[] = [];
  if (openItems.length > 0) {
    parts.push(`${localized(language, 'Open', 'Open')}: ${openItems.join(', ')}`);
  }
  if (unknownItems.length > 0) {
    parts.push(
      `${localized(language, 'Unknown', 'Onbekend')}: ${unknownItems.join(', ')}`,
    );
  }

  const summary = parts.length > 0 ? parts.join('; ') : closedSummary;
  return {
    state,
    openItems,
    unknownItems,
    summary,
    notClosedItems: summary,
  };
}
