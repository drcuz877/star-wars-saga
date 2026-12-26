import type { CharacterId } from "./data/types";

const PORTRAITS: Record<CharacterId, string> = {
  luke: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" fill="#1b2838"/>
      <ellipse cx="32" cy="58" rx="20" ry="12" fill="#c4a46a"/>
      <circle cx="32" cy="30" r="16" fill="#f0c9a0"/>
      <path d="M16 28c2-14 30-16 32 0-6-8-26-8-32 0z" fill="#e6c36a"/>
      <path d="M18 26c4-10 24-12 28 2-8-4-20-4-28-2z" fill="#f0d27a"/>
      <circle cx="26" cy="31" r="1.7" fill="#2a2118"/>
      <circle cx="38" cy="31" r="1.7" fill="#2a2118"/>
      <path d="M28 38c3 2 6 2 8 0" stroke="#b57a62" fill="none" stroke-width="1.4"/>
      <rect x="22" y="44" width="20" height="8" rx="2" fill="#d8c39a"/>
    </svg>`,
  leia: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" fill="#2a2030"/>
      <ellipse cx="32" cy="58" rx="18" ry="12" fill="#f4f1ea"/>
      <circle cx="32" cy="32" r="15" fill="#f3d2b5"/>
      <circle cx="16" cy="30" r="7" fill="#5a3a28"/>
      <circle cx="48" cy="30" r="7" fill="#5a3a28"/>
      <path d="M18 26c4-12 24-12 28 0v6c-8-6-20-6-28 0z" fill="#6a4632"/>
      <circle cx="26" cy="33" r="1.6" fill="#2a2118"/>
      <circle cx="38" cy="33" r="1.6" fill="#2a2118"/>
      <path d="M28 39c3 2 6 2 8 0" stroke="#c48478" fill="none" stroke-width="1.3"/>
    </svg>`,
  han: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" fill="#1a2230"/>
      <ellipse cx="32" cy="58" rx="20" ry="12" fill="#2c3548"/>
      <path d="M18 46h28l-4 14H22z" fill="#3d4a63"/>
      <circle cx="32" cy="30" r="15" fill="#e2b892"/>
      <path d="M17 28c3-14 28-14 30 2-8-6-22-8-30-2z" fill="#2a211c"/>
      <circle cx="26" cy="31" r="1.6" fill="#241c16"/>
      <circle cx="38" cy="31" r="1.6" fill="#241c16"/>
      <path d="M27 38c4 2 8 1 10-1" stroke="#a56b58" fill="none" stroke-width="1.4"/>
      <rect x="24" y="44" width="16" height="6" fill="#d9c7a2"/>
    </svg>`,
  chewie: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" fill="#24180f"/>
      <ellipse cx="32" cy="40" rx="20" ry="22" fill="#6b4224"/>
      <ellipse cx="32" cy="34" rx="14" ry="12" fill="#8a5a32"/>
      <circle cx="25" cy="32" r="2.2" fill="#1a120c"/>
      <circle cx="39" cy="32" r="2.2" fill="#1a120c"/>
      <ellipse cx="32" cy="40" rx="5" ry="3" fill="#3a2416"/>
      <path d="M14 48c8 6 28 6 36 0" stroke="#c9843a" stroke-width="3" fill="none"/>
      <circle cx="22" cy="50" r="2" fill="#d7b06a"/>
      <circle cx="32" cy="52" r="2" fill="#d7b06a"/>
      <circle cx="42" cy="50" r="2" fill="#d7b06a"/>
    </svg>`,
  obiwan: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" fill="#241c18"/>
      <ellipse cx="32" cy="58" rx="20" ry="12" fill="#8a7358"/>
      <circle cx="32" cy="30" r="15" fill="#e0b892"/>
      <path d="M17 28c2-12 28-14 30 2-10-4-22-4-30-2z" fill="#d9d3c8"/>
      <path d="M20 36c4 10 20 10 24 0-6 4-18 4-24 0z" fill="#cfc6ba"/>
      <circle cx="26" cy="31" r="1.6" fill="#2a2118"/>
      <circle cx="38" cy="31" r="1.6" fill="#2a2118"/>
      <path d="M18 22c8-8 22-8 28 2" stroke="#efe8dc" fill="none" stroke-width="3"/>
    </svg>`,
  r2: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" fill="#152033"/>
      <rect x="18" y="28" width="28" height="26" rx="4" fill="#e7eef8"/>
      <path d="M18 30a14 14 0 0 1 28 0z" fill="#d5deea"/>
      <circle cx="32" cy="24" r="5" fill="#2f6fbf"/>
      <rect x="24" y="36" width="16" height="6" rx="1" fill="#3ec6ff"/>
      <rect x="22" y="46" width="6" height="6" fill="#3a6ea5"/>
      <rect x="36" y="46" width="6" height="6" fill="#cfd8e6"/>
      <circle cx="32" cy="18" r="2" fill="#9ad8ff"/>
    </svg>`,
  c3po: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" fill="#2a2414"/>
      <rect x="20" y="34" width="24" height="22" rx="3" fill="#d4af37"/>
      <circle cx="32" cy="26" r="14" fill="#e0b84a"/>
      <circle cx="26" cy="26" r="3.2" fill="#3a2a10"/>
      <circle cx="38" cy="26" r="3.2" fill="#3a2a10"/>
      <circle cx="26" cy="26" r="1.4" fill="#ffe08a"/>
      <circle cx="38" cy="26" r="1.4" fill="#ffe08a"/>
      <rect x="28" y="32" width="8" height="2" fill="#8a6a20"/>
      <rect x="30" y="14" width="4" height="4" fill="#f0d27a"/>
    </svg>`,
};

export function portraitMarkup(id: CharacterId): string {
  return `<div class="face portrait-art">${PORTRAITS[id]}</div>`;
}
