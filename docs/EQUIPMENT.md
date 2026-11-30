# Equipment (per party member)

## What works now

**GEAR tab** (Velvet Room → pick a member → `GEAR`)
- Per member: melee weapons, guns, armor, outfits, accessories.
- Tap an item to own / un-own it. Accessories use a −/+ count.
- Each section has its own search (tap the section title).
- Changes go through the existing staging path (`INVENTORY_ITEM_COUNTS`), so
  SAVE, DISCARD, automatic backup and CRC/AES re-sign behave exactly as for the Bag.
- Outfits are shown read-only (decision D008).

This edits what a member **owns**. It does not change which item is **worn**.

## What is NOT done: the equipped slot

The per-member "equipped" fields (weapon / gun / armor / accessory / outfit) are
not mapped. A member struct is `0x2B0` bytes at `0x2C + slot * 0x2B0`; the mapped
parts are HP, SP, level, EXP and the 12-slot persona stock. The equipped item ids
are probably in the rest, but that is a guess, and D005 / D008 say not to wire
offsets from inference.

### Find the offsets (read-only)

```
# one save: every gear-like u16 in each member struct
python scripts/equip_probe.py DATA01.DAT

# two saves: change ONE thing in game, save, then diff
python scripts/equip_probe.py before.DAT after.DAT --slot 1
```

Recipe per slot type (melee, gun, armor, accessory, outfit):
1. Save A. Change only that one equipped item for one member. Save B.
2. Run the diff. A real slot shows as `[GEAR ]` with `before -> after` item names.
3. Repeat with a different member and a different item. The same relative offset
   (`+0x...`) must come out. Two confirmations before it counts.

Nothing is written by the probe. Candidates are not facts until confirmed in game.

### After the offsets are confirmed

Add to `core/editor.py`: `get_equipped_gear(slot)` / `set_equipped_gear(slot, ...)`
that validate the id against the member's owner list and own flags, write primary
and mirror (`+0x18510`), then add one route in `server.py` and an "EQUIPPED" row
to the GEAR tab. Add a regression test with the diffed byte positions.
