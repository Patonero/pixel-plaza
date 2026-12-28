import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FieldsForm, Inspector } from '../client/editor/Inspector';
import { ADDABLE_KINDS, newObject } from '../client/editor/objectPalette';
import { MapFile } from '../shared/mapSchema';
import { ROOM_MAPS } from '../shared/maps/index';

const noop = () => {};
const MAPS = ROOM_MAPS.map((m) => MapFile.parse(m));
const render = (node: React.ReactElement) => {
  const html = renderToStaticMarkup(node);
  expect(html, 'a field has no editor').not.toContain('data-unsupported-field');
  return html;
};

// The v0.29.1 crash: selecting an NPC threw in the inspector. Render every object of every repo map, every new
// object kind and every room form, so a field whose editor throws or is missing fails here, not in prod
describe('map editor inspector', () => {
  it('renders every object in every repo map', () => {
    for (const map of MAPS) {
      for (const object of map.objects) {
        expect(() => render(<Inspector object={object} onChange={noop} />), `${map.id}/${object.id}`).not.toThrow();
      }
    }
  });

  it('renders a new object of every addable kind', () => {
    const map = MAPS[0]!;
    for (const kind of ADDABLE_KINDS) {
      expect(() => render(<Inspector object={newObject(map, kind, 100, 100)} onChange={noop} />), kind).not.toThrow();
    }
  });

  it('renders the room form for every repo map', () => {
    for (const map of MAPS) {
      render(<FieldsForm value={map} shape={MapFile.innerType().shape} schema={MapFile} skip={['id', 'objects']} onChange={noop} />);
    }
  });

  it('NPC id is read-only (#366)', () => {
    const npc = MAPS.flatMap((m) => m.objects).find((o) => o.kind === 'npc')!;
    const html = render(<Inspector object={npc} onChange={noop} />);
    expect(html).toContain('data-readonly-field="id"');
    expect(html).not.toContain('aria-label="id"');
  });

  it('NPC waypoints get the point editor', () => {
    const npc = MAPS.flatMap((m) => m.objects).find((o) => o.kind === 'npc' && o.waypoints.length > 0)!;
    expect(render(<Inspector object={npc} onChange={noop} />)).toContain('waypoints 0 x');
  });
});
