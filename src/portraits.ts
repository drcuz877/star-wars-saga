import type { CharacterId } from "./data/types";
import { portraitUrl } from "./render/art";

export function portraitMarkup(id: CharacterId): string {
  return `<div class="face portrait-art"><img src="${portraitUrl(id)}" alt="" draggable="false" /></div>`;
}
