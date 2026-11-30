"""
Equipment offset probe (READ-ONLY).

Per-member *equipped* gear (weapon / gun / armor / accessory / outfit) is NOT
mapped in this editor yet. Project rules (D005, D008) forbid wiring a save
offset from inference, so this module only helps FIND the offsets safely:

  scan_member()  one save   -> every u16 inside a member struct that looks like
                              an item id of a gear category (candidates)
  diff_member()  two saves  -> every u16 inside a member struct that changed,
                              decoded as item ids when possible

Nothing here writes to a save. Pure functions over the decrypted payload bytes
so they are unit-testable without a real save.
"""

import struct
from typing import Callable, Dict, List, Optional, Tuple

PARTY_BASE = 0x2C        # mirrors SaveEditor.PC31_OFFSET_PARTY_BASE
PARTY_STRIDE = 0x2B0     # mirrors SaveEditor.PC31_PARTY_STRIDE

# Item id prefixes that can plausibly be "equipped" (CATEGORY_MAP in editor.py)
GEAR_PREFIXES: Dict[int, str] = {
    0x1000: "Melee",
    0x3000: "Accessory",
    0x5000: "Protector",
    0x7000: "Ranged",
    0xA000: "Outfit",
}

# Regions inside a member struct the editor already maps (verified). Relative
# to the member base. Skipped so they do not drown the real candidates.
KNOWN_REGIONS: List[Tuple[int, int, str]] = [
    (0x00, 0x02, "HP"),
    (0x04, 0x06, "SP"),
    (0x0C, 0x0E, "LV (leader)"),
    (0x10, 0x14, "EXP (leader)"),
    (0x18, 0x1C, "EXP (member)"),
    (0x38, 0x38 + 12 * 0x30, "persona stock (12 x 0x30)"),
]

Resolver = Callable[[int], Tuple[str, str]]          # id -> (name, category)
Placeholder = Callable[[str], bool]                  # name -> is placeholder?


def member_base(slot: int) -> int:
    return PARTY_BASE + slot * PARTY_STRIDE


def _known_region(rel: int) -> Optional[str]:
    for lo, hi, label in KNOWN_REGIONS:
        if lo <= rel < hi:
            return label
    return None


def _u16(buf: bytes, off: int) -> int:
    return struct.unpack_from("<H", buf, off)[0]


def scan_member(payload: bytes, slot: int, resolve: Resolver,
                is_placeholder: Optional[Placeholder] = None) -> List[Dict]:
    """Return candidate (offset, item) pairs inside one member struct."""
    base = member_base(slot)
    if base + PARTY_STRIDE > len(payload):
        return []
    out: List[Dict] = []
    for rel in range(0, PARTY_STRIDE - 1, 2):
        if _known_region(rel) or _known_region(rel + 1):
            continue
        v = _u16(payload, base + rel)
        prefix = v & 0xF000
        if prefix not in GEAR_PREFIXES or (v & 0x0FFF) == 0:
            continue
        name, _cat = resolve(v)
        if is_placeholder and is_placeholder(name):
            continue
        out.append({
            "slot": slot, "rel": rel, "abs": base + rel, "value": v,
            "category": GEAR_PREFIXES[prefix], "name": name,
        })
    return out


def diff_member(before: bytes, after: bytes, slot: int, resolve: Resolver,
                is_placeholder: Optional[Placeholder] = None) -> List[Dict]:
    """Return every changed u16 in one member struct (outside known regions)."""
    base = member_base(slot)
    n = min(len(before), len(after))
    if base + PARTY_STRIDE > n:
        return []
    out: List[Dict] = []
    for rel in range(0, PARTY_STRIDE - 1, 2):
        if _known_region(rel) or _known_region(rel + 1):
            continue
        a, b = _u16(before, base + rel), _u16(after, base + rel)
        if a == b:
            continue
        row = {"slot": slot, "rel": rel, "abs": base + rel, "before": a, "after": b}
        for key, val in (("before_item", a), ("after_item", b)):
            prefix = val & 0xF000
            if prefix in GEAR_PREFIXES and (val & 0x0FFF):
                name, _ = resolve(val)
                if not (is_placeholder and is_placeholder(name)):
                    row[key] = f"{GEAR_PREFIXES[prefix]}: {name}"
        row["gear_like"] = "before_item" in row or "after_item" in row
        out.append(row)
    return out


def format_scan(rows: List[Dict]) -> str:
    if not rows:
        return "  (no gear-like u16 found outside already-mapped fields)"
    lines = []
    for r in rows:
        lines.append(f"  +0x{r['rel']:03X}  abs 0x{r['abs']:05X}  0x{r['value']:04X}  "
                     f"{r['category']:<9} {r['name']}")
    return "\n".join(lines)


def format_diff(rows: List[Dict]) -> str:
    if not rows:
        return "  (no change outside already-mapped fields)"
    lines = []
    # gear-like changes first: those are the real equipment slots
    for r in sorted(rows, key=lambda x: (not x["gear_like"], x["rel"])):
        tag = "GEAR " if r["gear_like"] else "other"
        left = r.get("before_item", f"0x{r['before']:04X}")
        right = r.get("after_item", f"0x{r['after']:04X}")
        lines.append(f"  [{tag}] +0x{r['rel']:03X}  abs 0x{r['abs']:05X}  {left}  ->  {right}")
    return "\n".join(lines)
