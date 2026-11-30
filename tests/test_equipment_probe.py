import struct
import unittest

from core import equipment_probe as ep


def fake_resolve(item_id):
    return (f"Item{item_id & 0xFFF}", "x")


def fake_placeholder(name):
    return name == "Item999"


def blank_payload(slots=3):
    return bytearray(ep.PARTY_BASE + slots * ep.PARTY_STRIDE + 16)


def put(buf, slot, rel, val):
    struct.pack_into("<H", buf, ep.member_base(slot) + rel, val)


class ScanTests(unittest.TestCase):
    def test_finds_gear_like_values(self):
        p = blank_payload()
        put(p, 1, 0x280, 0x1005)   # melee id 5
        put(p, 1, 0x282, 0x5002)   # protector id 2
        rows = ep.scan_member(bytes(p), 1, fake_resolve)
        self.assertEqual([(r["rel"], r["category"]) for r in rows],
                         [(0x280, "Melee"), (0x282, "Protector")])

    def test_ignores_known_regions(self):
        p = blank_payload()
        put(p, 1, 0x00, 0x1005)    # HP field
        put(p, 1, 0x60, 0x7001)    # inside persona stock
        self.assertEqual(ep.scan_member(bytes(p), 1, fake_resolve), [])

    def test_ignores_zero_index_and_non_gear_prefix(self):
        p = blank_payload()
        put(p, 0, 0x290, 0x1000)   # prefix only, index 0
        put(p, 0, 0x292, 0x2005)   # consumable prefix
        self.assertEqual(ep.scan_member(bytes(p), 0, fake_resolve), [])

    def test_placeholder_names_skipped(self):
        p = blank_payload()
        put(p, 2, 0x280, 0x1000 | 999)
        self.assertEqual(ep.scan_member(bytes(p), 2, fake_resolve, fake_placeholder), [])

    def test_slot_out_of_range(self):
        self.assertEqual(ep.scan_member(bytes(100), 5, fake_resolve), [])


class DiffTests(unittest.TestCase):
    def test_reports_changed_slot_and_marks_gear(self):
        a, b = blank_payload(), blank_payload()
        put(a, 1, 0x284, 0x1003)
        put(b, 1, 0x284, 0x1007)    # weapon changed
        put(b, 1, 0x2A0, 0x0042)    # unrelated change
        rows = ep.diff_member(bytes(a), bytes(b), 1, fake_resolve)
        gear = [r for r in rows if r["gear_like"]]
        self.assertEqual(len(rows), 2)
        self.assertEqual(len(gear), 1)
        self.assertEqual(gear[0]["rel"], 0x284)
        self.assertIn("Melee", gear[0]["after_item"])

    def test_known_region_changes_ignored(self):
        a, b = blank_payload(), blank_payload()
        put(b, 1, 0x00, 300)        # HP
        self.assertEqual(ep.diff_member(bytes(a), bytes(b), 1, fake_resolve), [])

    def test_format_puts_gear_first(self):
        a, b = blank_payload(), blank_payload()
        put(b, 1, 0x2A0, 0x0042)
        put(b, 1, 0x2B0 - 0x10, 0x3002)
        rows = ep.diff_member(bytes(a), bytes(b), 1, fake_resolve)
        text = ep.format_diff(rows).splitlines()
        self.assertIn("GEAR", text[0])


if __name__ == "__main__":
    unittest.main()
