"""Tests for putting a planned meal into the meal library (no running Home Assistant needed)."""
import importlib.util
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1] / "custom_components/skydark_calendar"


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, ROOT / filename)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


ING = [{"name": "Pasta", "quantity": "1", "unit": "lb"}, {"name": "Sauce", "quantity": "1", "unit": "jar"}]


class SaveToLibraryTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        mod = load("skydark_db_save_to_library", "database.py")
        self.db = mod.SkydarkDatabase(Path(self.tmp.name) / "test.db")
        self.db.init()
        self.cat = self.db.add_meal_category("Pasta night", "#336699")
        # A new database starts with some library meals; tests compare against that.
        self.start_count = len(self.db.get_meal_recipes_with_ingredients())

    def tearDown(self):
        self.tmp.cleanup()

    def _recipe(self, name):
        found = [r for r in self.db.get_meal_recipes_with_ingredients() if r["name"] == name]
        self.assertEqual(len(found), 1, f"expected exactly one library meal called {name}")
        return found[0]

    def _meal(self, meal_id):
        return next(m for m in self.db.get_meals() if m["id"] == meal_id)

    def test_new_meal_saved_to_library_goes_in_the_chosen_category(self):
        self.db.add_meal("Spaghetti", "2026-12-09", "Dinner", ingredients=ING, instructions="Boil", save_to_library=True, category_id=self.cat)
        recipe = self._recipe("Spaghetti")
        self.assertEqual(recipe["category_id"], self.cat)
        self.assertEqual([i["name"] for i in recipe["ingredients"]], ["Pasta", "Sauce"])

    def test_new_meal_without_save_to_library_ignores_the_category(self):
        self.db.add_meal("One-off", "2026-12-09", "Dinner", ingredients=ING, category_id=self.cat)
        self.assertEqual(len(self.db.get_meal_recipes_with_ingredients()), self.start_count)

    def test_one_off_meal_can_be_saved_to_the_library_when_edited(self):
        meal_id = self.db.add_meal("Soup", "2026-12-09", "Lunch", ingredients=ING[:1], instructions="Old steps")
        self.db.update_meal(meal_id, name="Tomato soup", ingredients=ING, instructions="Simmer", save_to_library=True, category_id=self.cat)

        recipe = self._recipe("Tomato soup")  # library has the edited details
        self.assertEqual(recipe["instructions"], "Simmer")
        self.assertEqual([i["name"] for i in recipe["ingredients"]], ["Pasta", "Sauce"])
        self.assertEqual(recipe["category_id"], self.cat)

        meal = self._meal(meal_id)  # the day now points at it, with no private copy
        self.assertEqual(meal["meal_recipe_id"], recipe["id"])
        self.assertFalse(meal["is_custom"])
        self.assertEqual(meal["name"], "Tomato soup")

    def test_saving_to_library_without_other_changes_uses_the_meals_current_details(self):
        meal_id = self.db.add_meal("Chili", "2026-12-09", "Dinner", ingredients=ING, instructions="Stew")
        self.db.update_meal(meal_id, save_to_library=True)
        recipe = self._recipe("Chili")
        self.assertEqual(recipe["instructions"], "Stew")
        self.assertEqual(len(recipe["ingredients"]), 2)
        self.assertEqual(self._meal(meal_id)["meal_recipe_id"], recipe["id"])

    def test_meal_already_in_the_library_is_not_duplicated(self):
        meal_id = self.db.add_meal("Tacos", "2026-12-09", "Dinner", ingredients=ING, save_to_library=True)
        before = len(self.db.get_meal_recipes_with_ingredients())
        self.db.update_meal(meal_id, name="Tacos", save_to_library=True, category_id=self.cat)
        self.assertEqual(len(self.db.get_meal_recipes_with_ingredients()), before)

    def test_plain_edit_still_keeps_a_one_off_meal_out_of_the_library(self):
        meal_id = self.db.add_meal("Toast", "2026-12-09", "Lunch", ingredients=ING[:1])
        self.db.update_meal(meal_id, name="Cinnamon toast")
        self.assertEqual(len(self.db.get_meal_recipes_with_ingredients()), self.start_count)
        self.assertEqual(self._meal(meal_id)["name"], "Cinnamon toast")


if __name__ == "__main__":
    unittest.main()
