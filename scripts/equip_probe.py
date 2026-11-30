#!/usr/bin/env python3
"""
equip_probe.py — find where a party member's EQUIPPED gear lives in the save.

READ-ONLY. Never writes a save. See docs/EQUIPMENT.md.

  One save  : python scripts/equip_probe.py DATA01.DAT
              -> lists every gear-like u16 in each joined member's struct.

  Two saves : python scripts/equip_probe.py before.DAT after.DAT --slot 1
              -> lists what changed. Make `after.DAT` by changing ONE thing in
                 game (e.g. Ryuji's weapon) and saving. Repeat per slot type.
"""
import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from core.editor import SaveEditor                       # noqa: E402
from core import equipment_probe as ep                   # noqa: E402

NAMES = ["Joker", "Ryuji", "Morgana", "Ann", "Yusuke", "Makoto", "Haru",
         "Futaba", "Akechi", "Kasumi"]


def load(path: str) -> SaveEditor:
    ed = SaveEditor(Path(path).read_bytes())
    if not ed.is_real_save():
        sys.exit(f"{path}: not a native PC (0x31) save — probe supports PC saves only.")
    return ed


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("before", help="save file (or the 'before' save when diffing)")
    ap.add_argument("after", nargs="?", help="'after' save for diff mode")
    ap.add_argument("--slot", type=int, help="party slot 0-9 (default: every joined member)")
    args = ap.parse_args()

    a = load(args.before)
    b = load(args.after) if args.after else None
    resolve = a._resolve_item_info
    placeholder = SaveEditor.is_placeholder_item
    slots = [args.slot] if args.slot is not None else [s for s in range(10) if s == 0 or a.is_member_joined(s)]

    for s in slots:
        print(f"\n== Slot {s} · {NAMES[s]}  (struct @ 0x{ep.member_base(s):05X}) ==")
        if b is None:
            rows = ep.scan_member(a.parser.data_payload, s, resolve, placeholder)
            print(ep.format_scan(rows))
        else:
            rows = ep.diff_member(a.parser.data_payload, b.parser.data_payload, s, resolve, placeholder)
            print(ep.format_diff(rows))
    print("\nNothing was written. Offsets are CANDIDATES until confirmed in-game (docs/EQUIPMENT.md).")


if __name__ == "__main__":
    main()
