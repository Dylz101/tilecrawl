# Room key and content plan (key engineer)

Files: `src/code.js`, `src/key/{plan,keygen,index,util}.js`, `src/key/tables/*`, `test/code.test.mjs`,
`test/key.test.mjs`, `test/fixtures/make.mjs`, `notes/key-samples.md`.

Pipeline: `generateLayout -> planContents -> dress -> generateKey`. `generateKey` calls `planContents`
itself if any numbered region has no `plan`, so it also works on a bare layout. `planContents` is
idempotent: calling it twice gives identical plans (it never reads `dungeon.props`).

## `region.plan` (dresser contract)

Set on every region with `number > 0`; corridors and tunnels get `plan = null`.

```js
region.plan = {
  encounter: null | { tier: 1..4, lair: boolean },
  trap:      null | { kind: 'pressure_plate' | 'spikes' | 'trapdoor' | 'hidden', severity: 1..3 },
  treasure:  null | { tier: 1..4, hidden: boolean },
  feature:   null | string,   // a key of PROPS that the catalogue allows in the style
  climax:    boolean,         // exactly one region per dungeon: the deepest large non-secret room
  quiet:     boolean,         // no encounter and no trap (area 1 is never "quiet", it is "safe")
}
```

What the dresser should place so the written key matches the table:

| plan field | prop(s) to place | notes |
|---|---|---|
| `feature` | one prop of that type, any floor spot | the key calls it the room's notable fixture and mentions it first. Throne, altar, sarcophagus, statue, brazier, pedestal, well, crystal, cage, bookshelf, weapon_rack, obelisk, campfire, mushrooms, lava_vent can appear. |
| `trap.kind` `pressure_plate`, `spikes`, `trapdoor` | one prop of exactly that type | when present, the read-aloud mentions it ("a stone plate is set in the floor") and the Trap note says the visible item is the trap. If you skip it, the key silently falls back to a hidden-trap wording. |
| `trap.kind` `hidden` | nothing | no visible prop by design. |
| `treasure` with `hidden: false` | `chest` for tier 2 to 4, `treasure` heap for tier 1 | if the room's feature is `pedestal`, `altar` or `sarcophagus` the key says the treasure is on or in that fixture instead of the chest. The key also uses an existing `chest` to host a mimic, so one chest per room is enough. |
| `treasure` with `hidden: true` | nothing | the key puts a hidden cache under Secret. |
| `encounter.lair` | optionally a `mini_monster` | purely a tabletop cue. |
| `encounter` without lair | optionally a `mini_monster` too | your call. |

Anything else the dresser places (barrels, torches, bones...) is free: the key mentions up to two
or three of the props actually present in the region (the plan feature first), and never mentions a
fixture noun that is neither the plan feature nor a prop in that region (the test enforces this).
`pillar` props are described as pillars. Props whose region is not the numbered area are ignored.

## Pacing rules (all deterministic from seed + region facts)

- Area 1 (entrance): no encounter, trap or treasure. It may have a scenery feature.
- Danger tier of an encounter grows with `depth / maxDepth` (plus a small size bonus and jitter):
  tier 1 early, tier 4 only deep (guard rooms are capped at tier 2).
- The climax is the deepest large non-secret room: tier 4 encounter with `lair: true`, tier 4
  treasure (never hidden), a throne-like feature (throne where the style has one).
- Vaults always have treasure, tier 3 or better (tier 4 when deep).
- Roughly a third of the rooms after the entrance are quiet: after the first pass the plan converts
  or arms rooms until the quiet count is within one of 33%.
- `settings.hazards` scales the trap chance (0: none, 1: normal, 2: about 2.2 times) and
  `trap.severity` (1..3) scales saves and damage by depth. Styles without catalogue trap props
  (cavern, lava, ice) only get `hidden` traps (rockfall, steam, crevasse and similar).
- Repeated fixtures are down-weighted so a dungeon does not hold six altars.

## `generateKey(dungeon)` output

```js
{ title, hook, wandering: string[6],
  entries: [{ number, regionId, name, size: '20 x 30 ft', readAloud,
              notes: [{ label: 'Encounter'|'Trap'|'Feature'|'Treasure'|'Secret'|'Exits', text }] }] }
```

`regionId` is an extra field (not in the original brief) so the UI can map entries back to regions.
Notes appear in the order Encounter, Trap, Feature, Treasure, Secret, Exits. Only Exits is always
present. `wandering` is a d6 table (six plain strings, no numbering). Size is the region's tile
bounding box at 10 ft per tile.

Agreement with the dungeon:
- Exits come from `dungeon.doors` (both sides of each door, direction flipped for the `b` side),
  from open edges between walkable tiles of different regions (`canStep`), and from `region.links`
  that neither explains (listed as "Elsewhere"). Doors of type SECRET never appear in read-aloud or
  under Exits; they appear under Secret with a find DC.
- Corridor exits are followed through corridor regions to the numbered areas they reach.
- Liquid, bridges, stairs and raised or sunken floor tiles are always mentioned in read-aloud.
  `dungeon.liquid` (LIQ flavour) is used when present: CHASM gets chasm wording.
- Style purity is enforced by data: each of the six styles has its own titles, hooks, room names by
  role, light, smell, sound, floor detail, door words, liquid text, creature tables by tier, traps,
  treasure and wandering events. Creature cues are written so they are safe in every style that uses
  the creature.
- Everything is picked from `makeRng(seed|style|key)` forked per region, and a per-dungeon "used"
  table steers away from repeating a fragment until its list is exhausted.

## Known limits / things worth knowing

- The read-aloud generator is a small grammar (about a dozen sentence skeletons, a few hundred
  fragments per style), not free text. Over a long session you will notice the skeletons.
- When the dungeon has many parallel openings between a cavern and its tunnels, the Exits note lists
  each one by compass side, which is accurate but long.
- `test/fixtures/make.mjs` contains `mockDress`, a stand-in dresser used only by tests and samples.
