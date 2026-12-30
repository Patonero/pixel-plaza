/** Hand-authored crypt rooms for the Deepways pool (#383). Map files live in shared/deepways; open them in the map editor's Deepways group. */
import type { DeepwaysTemplateEntry } from './deepwaysTemplates.js';
import alcoves from './deepways/dw-crypt-alcoves.json' with { type: 'json' };
import hollowNave from './deepways/dw-crypt-hollow-nave.json' with { type: 'json' };
import idolAltar from './deepways/dw-crypt-idol-altar.json' with { type: 'json' };
import ironGallery from './deepways/dw-crypt-iron-gallery.json' with { type: 'json' };
import ironVault from './deepways/dw-crypt-iron-vault.json' with { type: 'json' };
import lowCover from './deepways/dw-crypt-low-cover.json' with { type: 'json' };
import openHall from './deepways/dw-crypt-open-hall.json' with { type: 'json' };
import pillarHall from './deepways/dw-crypt-pillar-hall.json' with { type: 'json' };
import ring from './deepways/dw-crypt-ring.json' with { type: 'json' };
import rubbleChoke from './deepways/dw-crypt-rubble-choke.json' with { type: 'json' };
import shrineRest from './deepways/dw-crypt-shrine-rest.json' with { type: 'json' };
import stairArches from './deepways/dw-crypt-stair-arches.json' with { type: 'json' };
import thornSnare from './deepways/dw-crypt-thorn-snare.json' with { type: 'json' };
import tombRest from './deepways/dw-crypt-tomb-rest.json' with { type: 'json' };
import tombRows from './deepways/dw-crypt-tomb-rows.json' with { type: 'json' };
import urnWarren from './deepways/dw-crypt-urn-warren.json' with { type: 'json' };

export const CRYPT_TEMPLATE_ENTRIES: DeepwaysTemplateEntry[] = [
  { map: pillarHall, roles: ['combat', 'ambush'], families: [] },
  { map: openHall, roles: ['combat'], families: [] },
  { map: lowCover, roles: ['combat', 'ambush'], families: [] },
  { map: ring, roles: ['combat', 'ambush'], families: [] },
  { map: alcoves, roles: ['treasure', 'combat'], families: [] },
  { map: shrineRest, roles: ['rest'], families: [] },
  { map: rubbleChoke, roles: ['combat', 'treasure'], families: ['thorned'] },
  { map: thornSnare, roles: ['ambush'], families: ['thorned'] },
  { map: ironGallery, roles: ['combat', 'ambush'], families: ['ironbound'] },
  { map: ironVault, roles: ['treasure'], families: ['ironbound'] },
  { map: tombRows, roles: ['combat'], families: ['restless'] },
  { map: tombRest, roles: ['rest', 'treasure'], families: ['restless'] },
  { map: urnWarren, roles: ['ambush', 'combat'], families: ['skittering'] },
  { map: hollowNave, roles: ['combat', 'treasure'], families: ['hollow'] },
  { map: stairArches, roles: ['stairs'], families: [] },
  { map: idolAltar, roles: ['idol'], families: [] },
];
