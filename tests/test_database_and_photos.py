"""Tests for the SQLite layer and photo storage helpers (no running Home Assistant needed)."""
import base64
import importlib.util
import json
from pathlib import Path
import sys
import tempfile
import types
import unittest

ROOT = Path(__file__).resolve().parents[1] / "custom_components/skydark_calendar"


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, ROOT / filename)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


PNG_1PX = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
)


class DatabaseTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db_mod = load("skydark_db_under_test", "database.py")
        self.db = self.db_mod.SkydarkDatabase(Path(self.tmp.name) / "test.db")
        self.db.init()

    def tearDown(self):
        self.tmp.cleanup()

    def test_delete_member_with_points_and_rewards(self):
        """Regression: points_log rows used to block the delete with a foreign-key error."""
        member = self.db.add_family_member(name="Kid", color="#FFD4D4")
        self.db.add_points(member, 30, "Chores")
        reward = self.db.add_reward("Movie night", 20)
        self.assertTrue(self.db.redeem_reward(member, reward))

        self.db.delete_family_member(member)

        self.assertNotIn(member, [m["id"] for m in self.db.get_family_members()])
        self.assertEqual(self.db.get_points(member), 0)

    def test_redeem_requires_enough_points(self):
        member = self.db.add_family_member(name="Kid", color="#FFD4D4")
        reward = self.db.add_reward("Ice cream", 50)
        self.db.add_points(member, 10, "Chores")
        self.assertFalse(self.db.redeem_reward(member, reward))
        self.assertEqual(self.db.get_points(member), 10)

    def _members(self, n=3):
        return [self.db.add_family_member(name=f"Member {i}", color="#FFD4D4") for i in range(n)]

    def _event(self, **kwargs):
        from datetime import datetime
        return self.db.add_event(title="Dinner", start_time=datetime(2026, 12, 14, 18, 0), **kwargs)

    def test_event_keeps_every_assignee(self):
        """Regression: only the first assignee used to be saved."""
        a, b, c = self._members()
        event = self.db.get_event(self._event(calendar_ids=[a, b, c]))
        self.assertEqual(event["calendar_id"], a)
        self.assertEqual(json.loads(event["calendar_ids"]), [a, b, c])

    def test_single_assignee_uses_the_plain_column_only(self):
        a, b, _ = self._members()
        event = self.db.get_event(self._event(calendar_id=a))
        self.assertEqual(event["calendar_id"], a)
        self.assertIsNone(event["calendar_ids"])
        event = self.db.get_event(self._event(calendar_ids=[b]))
        self.assertEqual(event["calendar_id"], b)
        self.assertIsNone(event["calendar_ids"])

    def test_update_assignees(self):
        a, b, c = self._members()
        event_id = self._event(calendar_ids=[a, b])
        self.db.update_event(event_id, calendar_ids=[c, a, b])
        event = self.db.get_event(event_id)
        self.assertEqual(event["calendar_id"], c)
        self.assertEqual(json.loads(event["calendar_ids"]), [c, a, b])
        # Down to one assignee: the list is dropped.
        self.db.update_event(event_id, calendar_ids=[b])
        event = self.db.get_event(event_id)
        self.assertEqual((event["calendar_id"], event["calendar_ids"]), (b, None))
        # An empty list clears the assignees.
        self.db.update_event(event_id, calendar_ids=[a, b])
        self.db.update_event(event_id, calendar_ids=[])
        event = self.db.get_event(event_id)
        self.assertEqual((event["calendar_id"], event["calendar_ids"]), (None, None))

    def test_setting_a_single_calendar_id_drops_a_stale_list(self):
        a, b, _ = self._members()
        event_id = self._event(calendar_ids=[a, b])
        self.db.update_event(event_id, calendar_id=b)
        event = self.db.get_event(event_id)
        self.assertEqual((event["calendar_id"], event["calendar_ids"]), (b, None))

    def test_changes_that_skip_assignees_leave_them_alone(self):
        a, b, _ = self._members()
        event_id = self._event(calendar_ids=[a, b])
        self.db.update_event(event_id, title="Late dinner")
        event = self.db.get_event(event_id)
        self.assertEqual(json.loads(event["calendar_ids"]), [a, b])

    def test_unknown_and_duplicate_assignees_are_dropped(self):
        a, b, _ = self._members()
        event = self.db.get_event(self._event(calendar_ids=[a, "nobody", a, b]))
        self.assertEqual(json.loads(event["calendar_ids"]), [a, b])

    def test_deleting_a_member_keeps_the_other_assignees(self):
        a, b, c = self._members()
        shared = self._event(calendar_ids=[a, b, c])
        pair = self._event(calendar_ids=[a, b])
        solo = self._event(calendar_id=a)
        self.db.delete_family_member(a)
        shared_row, pair_row, solo_row = (self.db.get_event(i) for i in (shared, pair, solo))
        self.assertEqual((shared_row["calendar_id"], json.loads(shared_row["calendar_ids"])), (b, [b, c]))
        self.assertEqual((pair_row["calendar_id"], pair_row["calendar_ids"]), (b, None))
        self.assertIsNone(solo_row["calendar_id"])

    def test_existing_database_gets_the_assignee_column(self):
        import sqlite3
        path = Path(self.tmp.name) / "old.db"
        conn = sqlite3.connect(path)
        conn.executescript(
            "CREATE TABLE family_members (id TEXT PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL, initial TEXT, sort_order INTEGER, created_at TEXT);"
            "CREATE TABLE events (id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT, start_time TEXT NOT NULL, end_time TEXT, all_day INTEGER DEFAULT 0, location TEXT, calendar_id TEXT, external_id TEXT, external_source TEXT, recurrence_rule TEXT, color TEXT, created_at TEXT, updated_at TEXT, FOREIGN KEY (calendar_id) REFERENCES family_members(id));"
            "INSERT INTO family_members VALUES ('m1', 'Mom', '#FFD4D4', 'M', 1, '2026-01-01');"
            "INSERT INTO events (id, title, start_time, calendar_id) VALUES ('e1', 'Old event', '2026-12-14T10:00:00', 'm1');"
        )
        conn.commit()
        conn.close()
        old = self.db_mod.SkydarkDatabase(path)
        old.init()
        event = old.get_event("e1")
        self.assertEqual((event["calendar_id"], event["calendar_ids"]), ("m1", None))
        old.update_event("e1", calendar_ids=["m1"])
        self.assertEqual(old.get_event("e1")["calendar_id"], "m1")

    def test_photo_round_trip(self):
        photo_id = self.db.add_photo(file_path="/media/local/Calendar%20Images/a.jpg", caption="Beach")
        self.assertEqual(self.db.get_photo(photo_id)["caption"], "Beach")
        self.db.delete_photo(photo_id)
        self.assertIsNone(self.db.get_photo(photo_id))


class PhotoMediaTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.media_root = root / "media"
        self.config_dir = root / "config"
        self.config_dir.mkdir()

        ha = types.ModuleType("homeassistant")
        core = types.ModuleType("homeassistant.core")
        core.HomeAssistant = object
        self._saved = {k: sys.modules.get(k) for k in ("homeassistant", "homeassistant.core")}
        sys.modules["homeassistant"] = ha
        sys.modules["homeassistant.core"] = core
        self.pm = load("skydark_photo_media_under_test", "photo_media.py")

        config = types.SimpleNamespace(
            media_dirs={"local": str(self.media_root)},
            path=lambda *parts: str(self.config_dir.joinpath(*parts)),
        )
        self.hass = types.SimpleNamespace(config=config)

    def tearDown(self):
        for key, module in self._saved.items():
            if module is None:
                sys.modules.pop(key, None)
            else:
                sys.modules[key] = module
        self.tmp.cleanup()

    def test_save_data_url_writes_into_calendar_images(self):
        data_url = "data:image/png;base64," + base64.b64encode(PNG_1PX).decode()
        url = self.pm.save_data_url(self.hass, data_url)
        self.assertTrue(url.startswith("/media/local/Calendar%20Images/"))
        self.assertTrue(url.endswith(".png"))
        path = self.pm.managed_file(self.hass, url)
        self.assertEqual(path.read_bytes(), PNG_1PX)

    def test_extension_comes_from_content_not_claimed_type(self):
        data_url = "data:image/jpeg;base64," + base64.b64encode(PNG_1PX).decode()
        self.assertTrue(self.pm.save_data_url(self.hass, data_url).endswith(".png"))

    def test_rejects_svg_and_non_images(self):
        svg = base64.b64encode(b"<svg onload='alert(1)'/>").decode()
        with self.assertRaises(self.pm.PhotoError):
            self.pm.save_data_url(self.hass, f"data:image/svg+xml;base64,{svg}")
        text = base64.b64encode(b"just some text").decode()
        with self.assertRaises(self.pm.PhotoError):
            self.pm.save_data_url(self.hass, f"data:image/png;base64,{text}")

    def test_rejects_oversized_payload(self):
        huge = "A" * (self.pm.MAX_PHOTO_BYTES * 2)
        with self.assertRaises(self.pm.PhotoError):
            self.pm.save_data_url(self.hass, f"data:image/png;base64,{huge}")

    def test_delete_ignores_paths_outside_the_photo_folder(self):
        secret = self.media_root / "secret.jpg"
        secret.parent.mkdir(parents=True, exist_ok=True)
        secret.write_bytes(PNG_1PX)
        for url in (
            "/media/local/Calendar%20Images/..%2Fsecret.jpg",
            "/media/local/Calendar%20Images/../secret.jpg",
            "/config/secrets.yaml",
            "",
        ):
            self.assertIsNone(self.pm.managed_file(self.hass, url), url)
            self.pm.delete_file(self.hass, url)
        self.assertTrue(secret.exists())

    def test_delete_removes_managed_file(self):
        url = self.pm.save_data_url(
            self.hass, "data:image/png;base64," + base64.b64encode(PNG_1PX).decode()
        )
        path = self.pm.managed_file(self.hass, url)
        self.pm.delete_file(self.hass, url)
        self.assertFalse(path.exists())

    def test_copy_file_checks_type(self):
        good = self.config_dir / "snap.png"
        good.write_bytes(PNG_1PX)
        url = self.pm.copy_file(self.hass, good)
        self.assertTrue(self.pm.managed_file(self.hass, url).is_file())

        fake = self.config_dir / "secrets.png"
        fake.write_text("api_key: hunter2")
        with self.assertRaises(self.pm.PhotoError):
            self.pm.copy_file(self.hass, fake)
        yaml = self.config_dir / "secrets.yaml"
        yaml.write_text("api_key: hunter2")
        with self.assertRaises(self.pm.PhotoError):
            self.pm.copy_file(self.hass, yaml)


if __name__ == "__main__":
    unittest.main()
