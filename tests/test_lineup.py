"""Tests for core/lineup.py: the 4-member Line-Up (Party Configuration).

Ground truth: three test saves built from one base save and checked in-game. Only the
copy at 0x1B00 changed the Line-Up the game shows; the mirror (+0x18510 = 0x1A010) alone
did nothing. The base save itself had a stale mirror ([1,2,4,9] vs main [1,2,5,9]).
"""

import base64
import http.client
import json
import os
import pathlib
import struct
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from core import lineup
from core.editor import SaveEditor

FIXTURE = pathlib.Path(__file__).parent / "fixtures" / "canonical_save.dat"
OFF = lineup.PC31_OFFSET_LINEUP
DELTA = lineup.PC31_MIRROR_DELTA


def _editor():
    return SaveEditor(FIXTURE.read_bytes())


def _ids(editor):
    return [a["id"] for a in lineup.get_lineup(editor)["available"]]


class _P:
    pass


class _FakeEditor:
    """Payload-only stand-in that reproduces the verified base save (main [1,2,5,9], mirror [1,2,4,9])."""

    def __init__(self, joined=range(10)):
        d = bytearray(0x1B30 + DELTA + 0x40)
        struct.pack_into("<4H", d, OFF, 1, 2, 5, 9)
        struct.pack_into("<4H", d, OFF + DELTA, 1, 2, 4, 9)
        self.parser = _P()
        self.parser.data_payload = bytes(d)
        self._joined = set(joined)

    def is_real_save(self):
        return True

    def is_member_joined(self, slot):
        return slot == 0 or slot in self._joined


class TestLineupGroundTruth(unittest.TestCase):
    def test_mirror_delta_matches_editor(self):
        self.assertEqual(DELTA, SaveEditor.PC31_MIRROR_DELTA)

    def test_layout_matches_verified_test_saves(self):
        self.assertEqual(OFF, 0x1B00)
        self.assertEqual(OFF + DELTA, 0x1A010)
        self.assertEqual(lineup.PC31_LINEUP_SLOTS, 4)

    def test_character_ids_match_editor_party_slots(self):
        # character id = editor party slot + 1 (Joker 0 ... Violet 9)
        self.assertEqual([lineup.CHARACTERS[i] for i in (1, 3, 6, 7)], ["Joker", "Mona", "Queen", "Noir"])

    def test_reads_base_save_and_reports_stale_mirror(self):
        r = lineup.get_lineup(_FakeEditor())
        self.assertEqual(r["names"], ["Joker", "Skull", "Fox", "Crow"])
        self.assertFalse(r["mirror_ok"])

    def test_verified_in_game_lineup_is_written_to_both_copies(self):
        ed = _FakeEditor()
        self.assertEqual(lineup.set_lineup(ed, ["Joker", "Queen", "Noir", "Mona"])["status"], "ok")
        d = ed.parser.data_payload
        self.assertEqual(list(struct.unpack_from("<4H", d, OFF)), [1, 6, 7, 3])
        self.assertEqual(list(struct.unpack_from("<4H", d, OFF + DELTA)), [1, 6, 7, 3])
        self.assertTrue(lineup.get_lineup(ed)["mirror_ok"])

    def test_only_lineup_bytes_change(self):
        ed = _FakeEditor()
        before = ed.parser.data_payload
        lineup.set_lineup(ed, [1, 6, 7, 3])
        after = ed.parser.data_payload
        allowed = {OFF + k + s for k in range(8) for s in (0, DELTA)}
        changed = {i for i in range(len(before)) if before[i] != after[i]}
        self.assertTrue(changed <= allowed, sorted(hex(i) for i in changed - allowed))

    def test_invalid_lineups_are_refused_and_change_nothing(self):
        for bad in ([1, 6, 6, 3], [2, 6, 7, 3], [1, 8, 7, 3], [1, 6, 7], [1, 6, 7, 3, 4], [1, 6, 7, 99], "x", None):
            ed = _FakeEditor()
            before = ed.parser.data_payload
            self.assertEqual(lineup.set_lineup(ed, bad)["status"], "invalid", bad)
            self.assertEqual(ed.parser.data_payload, before, bad)

    def test_unjoined_member_is_refused_and_not_offered(self):
        ed = _FakeEditor(joined=[1, 2, 3, 4])  # Queen (slot 5) and later have not joined
        self.assertEqual(lineup.set_lineup(ed, [1, 6, 7, 3])["status"], "invalid")
        names = [a["name"] for a in lineup.get_lineup(ed)["available"]]
        self.assertEqual(names, ["Skull", "Mona", "Panther", "Fox"])

    def test_oracle_is_never_offered(self):
        names = [a["name"] for a in lineup.get_lineup(_FakeEditor())["available"]]
        self.assertNotIn("Oracle", names)

    def test_empty_slot_only_when_already_empty(self):
        ed = _FakeEditor()
        self.assertEqual(lineup.set_lineup(ed, [1, 0, 7, 3])["status"], "invalid")
        d = bytearray(ed.parser.data_payload)
        struct.pack_into("<H", d, OFF + 2, 0)
        ed.parser.data_payload = bytes(d)
        self.assertEqual(lineup.set_lineup(ed, [1, 0, 7, 3])["status"], "ok")


class TestLineupOnRealFixture(unittest.TestCase):
    def test_read_shape(self):
        r = lineup.get_lineup(_editor())
        self.assertEqual(len(r["members"]), 4)
        self.assertEqual(r["members"][0], 1)

    def test_set_survives_save_and_reload(self):
        ed = _editor()
        ids = _ids(ed)
        if len(ids) < 3:
            self.skipTest("fixture has fewer than 3 joined members")
        new = [1] + ids[-3:][::-1]
        self.assertEqual(lineup.set_lineup(ed, new)["status"], "ok")
        again = SaveEditor(ed.save_to_bytes())
        self.assertTrue(again.integrity_report()["ok"])
        r = lineup.get_lineup(again)
        self.assertEqual(r["members"], new)
        self.assertTrue(r["mirror_ok"])


ANDROID_PY = pathlib.Path(__file__).resolve().parent.parent / "android" / "app" / "src" / "main" / "python"


@unittest.skipUnless((ANDROID_PY / "android_entry.py").is_file(), "android_entry.py not present")
class TestAndroidBackendLineup(unittest.TestCase):
    """Load -> edit the Line-Up -> save, through the real Android backend over HTTP."""

    @classmethod
    def setUpClass(cls):
        sys.path.insert(0, str(ANDROID_PY))
        import android_entry
        cls.android_entry = android_entry
        cls.tmp = tempfile.TemporaryDirectory()
        root = str(pathlib.Path(__file__).resolve().parent.parent)
        cls.port = android_entry.start(root, cls.tmp.name, "testtoken")

    @classmethod
    def tearDownClass(cls):
        cls.android_entry.stop()
        cls.tmp.cleanup()

    def _post(self, path, body):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=30)
        conn.request("POST", path, body=json.dumps(body).encode(),
                     headers={"Content-Type": "application/json", "Cookie": "coh_token=testtoken"})
        resp = conn.getresponse()
        data = json.loads(resp.read().decode("utf-8"))
        conn.close()
        return resp.status, data

    def _load(self):
        raw = base64.b64encode(FIXTURE.read_bytes()).decode()
        status, payload = self._post("/api/load-upload", {"data": raw, "filename": "DATA.DAT"})
        self.assertEqual(status, 200)
        return payload

    def test_load_payload_has_lineup(self):
        payload = self._load()
        self.assertEqual(len(payload["lineup"]["members"]), 4)
        self.assertEqual(payload["lineup"]["members"][0], 1)
        self.assertIn("available", payload["lineup"])

    def test_save_writes_posted_lineup(self):
        payload = self._load()
        ids = [a["id"] for a in payload["lineup"]["available"]]
        if len(ids) < 3:
            self.skipTest("fixture has fewer than 3 joined members")
        new = [1] + ids[-3:][::-1]
        payload["lineup"]["members"] = new
        status, resp = self._post("/api/save", payload)
        self.assertEqual(status, 200, resp)
        saved = SaveEditor(base64.b64decode(resp["download_data"]))
        self.assertTrue(saved.integrity_report()["ok"])
        r = lineup.get_lineup(saved)
        self.assertEqual(r["members"], new)
        self.assertTrue(r["mirror_ok"])

    def test_unchanged_lineup_leaves_both_copies_alone(self):
        payload = self._load()
        status, resp = self._post("/api/save", payload)
        self.assertEqual(status, 200, resp)
        saved = SaveEditor(base64.b64decode(resp["download_data"])).parser.data_payload
        orig = SaveEditor(FIXTURE.read_bytes()).parser.data_payload
        for base in (OFF, OFF + DELTA):
            self.assertEqual(saved[base:base + 8], orig[base:base + 8])

    def test_invalid_lineup_is_ignored_and_save_still_works(self):
        payload = self._load()
        before = payload["lineup"]["members"]
        payload["lineup"]["members"] = [1, 8, 8, 99]
        status, resp = self._post("/api/save", payload)
        self.assertEqual(status, 200, resp)
        after = lineup.get_lineup(SaveEditor(base64.b64decode(resp["download_data"])))["members"]
        self.assertEqual(after, before)

    def test_malformed_lineup_does_not_break_save(self):
        payload = self._load()
        payload["lineup"] = {"members": "not-a-list"}
        status, resp = self._post("/api/save", payload)
        self.assertEqual(status, 200, resp)

    def test_save_without_lineup_keeps_it(self):
        payload = self._load()
        before = payload["lineup"]["members"]
        payload.pop("lineup")
        status, resp = self._post("/api/save", payload)
        self.assertEqual(status, 200, resp)
        after = lineup.get_lineup(SaveEditor(base64.b64decode(resp["download_data"])))["members"]
        self.assertEqual(after, before)


if __name__ == "__main__":
    unittest.main()
