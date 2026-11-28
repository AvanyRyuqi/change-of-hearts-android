"""Party Configuration: the 4-member battle Line-Up.

Ground truth (AGENTS.md invariant 2): found with three test saves built from one base save
and checked in-game (2026-11-29). Only the copy at 0x1B00 changed the Line-Up the game shows.
The copy at 0x1A010 (= 0x1B00 + 0x18510, the usual mirror) did nothing when written alone.
The Cheat Engine table offsets are *memory* offsets, so the file offset was found by diffing.

Layout inside the decrypted payload (``parser.data_payload``):

* Line-Up: 4 x u16 (little endian) at 0x1B00. Each value is a character id (1-based):
  1 Joker, 2 Skull, 3 Mona, 4 Panther, 5 Fox, 6 Queen, 7 Noir, 8 Oracle, 9 Crow, 10 Violet.
  Slot 0 is always Joker (1). Character id = party slot index + 1 in core/editor.py.
* The mirror at +0x18510 holds the same 8 bytes. The game reads the main copy. A genuine
  save can have a stale mirror (the base save of the test had one), so ``mirror_ok`` is only
  information. Writes update both copies, like every other mirrored field in this project.

Public API takes the ``SaveEditor`` so ``core/editor.py`` stays untouched.
"""

from __future__ import annotations

import struct

PC31_OFFSET_LINEUP = 0x1B00
PC31_LINEUP_SLOTS = 4
PC31_MIRROR_DELTA = 0x18510  # must equal SaveEditor.PC31_MIRROR_DELTA (see tests)
JOKER_ID = 1

CHARACTERS = {
    1: "Joker", 2: "Skull", 3: "Mona", 4: "Panther", 5: "Fox",
    6: "Queen", 7: "Noir", 8: "Oracle", 9: "Crow", 10: "Violet",
}
# Oracle (Futaba) is navigator only: she has no battle slot (and no Baton Pass slot).
NOT_IN_LINEUP = {8}
_BY_NAME = {n.lower(): i for i, n in CHARACTERS.items()}


def _size() -> int:
    return PC31_LINEUP_SLOTS * 2


def _has_mirror(payload) -> bool:
    return len(payload) >= PC31_OFFSET_LINEUP + PC31_MIRROR_DELTA + _size()


def _read(payload, base: int):
    return list(struct.unpack_from("<%dH" % PC31_LINEUP_SLOTS, payload, base))


def _joined(editor, cid: int) -> bool:
    # party slot index = character id - 1 (Joker slot 0 ... Violet slot 9)
    return cid == JOKER_ID or bool(editor.is_member_joined(cid - 1))


def get_lineup(editor) -> dict:
    """Return {"members": [id, ...], "names": [...], "available": [{"id","name"}], "mirror_ok": bool}.

    ``available`` lists the characters that can be put in slots 1-3 (joined, not Oracle).
    Returns {} if the save is not a supported PC save.
    """
    if not editor.is_real_save():
        return {}
    d = editor.parser.data_payload
    if len(d) < PC31_OFFSET_LINEUP + _size():
        return {}
    members = _read(d, PC31_OFFSET_LINEUP)
    mirror_ok = True
    if _has_mirror(d):
        mirror_ok = _read(d, PC31_OFFSET_LINEUP + PC31_MIRROR_DELTA) == members
    available = [
        {"id": cid, "name": name}
        for cid, name in CHARACTERS.items()
        if cid != JOKER_ID and cid not in NOT_IN_LINEUP and _joined(editor, cid)
    ]
    return {
        "members": members,
        "names": [CHARACTERS.get(m, "") for m in members],
        "available": available,
        "mirror_ok": mirror_ok,
    }


def _to_id(v):
    if isinstance(v, dict):
        v = v.get("id", v.get("name", 0))
    if isinstance(v, str):
        s = v.strip()
        return _BY_NAME.get(s.lower(), int(s) if s.lstrip("-").isdigit() else -1)
    return int(v)


def set_lineup(editor, members) -> dict:
    """Set the Line-Up from a list of 4 character ids (or names), slot 0 first.

    Rules (nothing is written if one fails):
    * exactly 4 entries, slot 0 is Joker;
    * slots 1-3: joined members only, no Oracle, no duplicates;
    * an empty slot (0) is accepted only when the save already has 0 in that slot.
    Only the 8 Line-Up bytes change, in the main copy and in the mirror.
    """
    if not editor.is_real_save():
        return {"status": "noop", "message": "Line-Up needs a real save"}
    d = bytearray(editor.parser.data_payload)
    if len(d) < PC31_OFFSET_LINEUP + _size():
        return {"status": "noop", "message": "Payload too short for the Line-Up"}
    if not isinstance(members, (list, tuple)) or len(members) != PC31_LINEUP_SLOTS:
        return {"status": "invalid", "message": "Line-Up needs exactly 4 members."}
    try:
        ids = [_to_id(m) for m in members]
    except (TypeError, ValueError):
        return {"status": "invalid", "message": "Line-Up members must be ids or names."}
    current = _read(d, PC31_OFFSET_LINEUP)
    if ids[0] != JOKER_ID:
        return {"status": "invalid", "message": "Slot 1 is always Joker."}
    seen = set()
    for slot, cid in enumerate(ids):
        if cid == 0 and current[slot] == 0:
            continue
        if cid not in CHARACTERS:
            return {"status": "invalid", "message": "Unknown character id %r in slot %d." % (cid, slot + 1)}
        if cid in NOT_IN_LINEUP:
            return {"status": "invalid", "message": "%s cannot fight, so she cannot be in the Line-Up." % CHARACTERS[cid]}
        if cid in seen:
            return {"status": "invalid", "message": "%s is in the Line-Up twice." % CHARACTERS[cid]}
        if not _joined(editor, cid):
            return {"status": "invalid", "message": "%s has not joined the party yet." % CHARACTERS[cid]}
        seen.add(cid)
    packed = struct.pack("<%dH" % PC31_LINEUP_SLOTS, *ids)
    shifts = [0, PC31_MIRROR_DELTA] if _has_mirror(d) else [0]
    for shift in shifts:
        d[PC31_OFFSET_LINEUP + shift:PC31_OFFSET_LINEUP + shift + _size()] = packed
    editor.parser.data_payload = bytes(d)
    return {"status": "ok", "members": ids}
