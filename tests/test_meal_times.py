"""Tests for meal-time settings validation (no running Home Assistant needed)."""
import importlib.util
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1] / "custom_components/skydark_calendar"
spec = importlib.util.spec_from_file_location("skydark_meal_times_under_test", ROOT / "meal_times.py")
mt = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = mt
spec.loader.exec_module(mt)


class NormalizeMealTimesTests(unittest.TestCase):
    def test_keeps_only_what_differs_from_the_defaults(self):
        out = mt.normalize_meal_times(
            {
                "Snacks": {"label": "  Treats ", "hidden": True},
                "Lunch": {"label": "lunch", "hidden": False},  # same as default / not hidden
                "Dinner": {"label": ""},
            }
        )
        self.assertEqual(out, {"Snacks": {"label": "Treats", "hidden": True}})

    def test_empty_and_none_reset_everything(self):
        self.assertEqual(mt.normalize_meal_times({}), {})
        self.assertEqual(mt.normalize_meal_times(None), {})

    def test_collapses_inner_whitespace(self):
        self.assertEqual(mt.normalize_meal_times({"Dinner": {"label": "Family   supper"}}), {"Dinner": {"label": "Family supper"}})

    def test_rejects_unknown_meal_time_and_bad_types(self):
        with self.assertRaises(mt.MealTimesError):
            mt.normalize_meal_times({"Brunch": {"hidden": True}})
        with self.assertRaises(mt.MealTimesError):
            mt.normalize_meal_times({"Lunch": {"hidden": "yes"}})
        with self.assertRaises(mt.MealTimesError):
            mt.normalize_meal_times({"Lunch": {"label": 5}})
        with self.assertRaises(mt.MealTimesError):
            mt.normalize_meal_times({"Lunch": "Midday"})
        with self.assertRaises(mt.MealTimesError):
            mt.normalize_meal_times([])

    def test_rejects_too_long_label(self):
        with self.assertRaises(mt.MealTimesError):
            mt.normalize_meal_times({"Lunch": {"label": "x" * (mt.LABEL_MAX + 1)}})
        mt.normalize_meal_times({"Lunch": {"label": "x" * mt.LABEL_MAX}})

    def test_rejects_duplicate_names_including_untouched_defaults(self):
        with self.assertRaises(mt.MealTimesError):
            mt.normalize_meal_times({"Lunch": {"label": "dinner"}})  # clashes with Dinner's default name
        with self.assertRaises(mt.MealTimesError):
            mt.normalize_meal_times({"Breakfast": {"label": "Eats"}, "Snacks": {"label": "EATS"}})
        # Swapping two names is fine as long as the final names are different.
        mt.normalize_meal_times({"Lunch": {"label": "Dinner"}, "Dinner": {"label": "Lunch"}})

    def test_at_least_one_meal_time_must_stay_visible(self):
        everything = {k: {"hidden": True} for k in mt.MEAL_TYPES}
        with self.assertRaises(mt.MealTimesError):
            mt.normalize_meal_times(everything)
        everything["Dinner"]["hidden"] = False
        self.assertEqual(set(mt.normalize_meal_times(everything)), {"Breakfast", "Lunch", "Snacks"})


if __name__ == "__main__":
    unittest.main()
