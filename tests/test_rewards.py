"""Star rewards: limits, chore-linked progress and one-off rewards (no Home Assistant needed)."""
import importlib
from pathlib import Path
import sys
import tempfile
import types
import unittest

ROOT = Path(__file__).resolve().parents[1] / "custom_components/skydark_calendar"
pkg = types.ModuleType("skydark_rewards_pkg")
pkg.__path__ = [str(ROOT)]
sys.modules[pkg.__name__] = pkg
database = importlib.import_module("skydark_rewards_pkg.database")


class RewardTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = database.SkydarkDatabase(Path(tmp.name) / "t.db")
        self.db.init()
        with self.db._connection() as conn:
            for m in ("a", "b"):
                conn.execute("INSERT INTO family_members (id, name, color) VALUES (?, ?, ?)", (m, m, "#000"))
            conn.execute("INSERT INTO tasks (id, title, assignee_id) VALUES ('bed', 'Bed', 'a')")

    def test_balance_stops_at_ten(self):
        self.db.add_points("a", 8, "x")
        self.db.add_points("a", 8, "x")
        self.assertEqual(self.db.get_points("a"), 10)

    def test_chore_reward_counts_only_its_chore_and_resets(self):
        rid = self.db.add_reward("Ice cream", 1, task_id="bed")
        self.db.add_points("a", 5, "x")
        self.assertFalse(self.db.redeem_reward("a", rid))
        self.db.complete_task_and_award_points("bed", points=1)
        self.assertFalse(self.db.redeem_reward("b", rid))
        self.assertTrue(self.db.redeem_reward("a", rid))
        self.assertEqual(self.db.get_points("a"), 6)
        # Unchecking and rechecking the same day cannot earn it twice.
        self.db.uncomplete_task("bed")
        self.db.complete_task_and_award_points("bed", points=1)
        self.assertFalse(self.db.redeem_reward("a", rid))

    def test_one_off_goes_once_everyone_has_claimed_it(self):
        rid = self.db.add_reward("Movie", 2, repeatable=False, member_ids=["a", "b"])
        for m in ("a", "b"):
            self.db.add_points(m, 10, "x")
        self.assertTrue(self.db.redeem_reward("a", rid))
        self.assertFalse(self.db.redeem_reward("a", rid))
        self.assertTrue(self.db.redeem_reward("b", rid))
        self.assertEqual(self.db.get_rewards(), [])


if __name__ == "__main__":
    unittest.main()
