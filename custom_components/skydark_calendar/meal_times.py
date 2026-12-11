"""Meal-time settings: which of the four meal times show in the planner, and what they are called.

The four meal types are fixed (they are what each planned meal is stored under), so
renaming only changes the label that is shown. Settings are kept sparse: only what
differs from the defaults is stored.
"""
from __future__ import annotations

from typing import Any

MEAL_TYPES = ("Breakfast", "Lunch", "Dinner", "Snacks")
LABEL_MAX = 20


class MealTimesError(ValueError):
    """The meal-time settings sent are not valid (the message is shown to the user)."""


def normalize_meal_times(raw: Any) -> dict[str, dict[str, Any]]:
    """Validate meal-time settings and return only what differs from the defaults.

    ``raw`` maps a meal type to ``{"label": str, "hidden": bool}`` (both optional).
    A blank label, or one equal to the default name, means "use the default".
    Raises MealTimesError if the settings can't be used.
    """
    if raw is None:
        return {}
    if not isinstance(raw, dict):
        raise MealTimesError("Meal times must be an object.")

    result: dict[str, dict[str, Any]] = {}
    for key, value in raw.items():
        if key not in MEAL_TYPES:
            raise MealTimesError(f"Unknown meal time: {key}.")
        if not isinstance(value, dict):
            raise MealTimesError(f"Settings for {key} must be an object.")
        entry: dict[str, Any] = {}

        label = value.get("label")
        if label is not None:
            if not isinstance(label, str):
                raise MealTimesError(f"The name for {key} must be text.")
            label = " ".join(label.split())
            if len(label) > LABEL_MAX:
                raise MealTimesError(f"Names can be at most {LABEL_MAX} characters.")
            if label and label.lower() != key.lower():
                entry["label"] = label

        hidden = value.get("hidden")
        if hidden is not None:
            if not isinstance(hidden, bool):
                raise MealTimesError(f"Hidden for {key} must be true or false.")
            if hidden:
                entry["hidden"] = True

        if entry:
            result[key] = entry

    labels = [result.get(k, {}).get("label", k).lower() for k in MEAL_TYPES]
    if len(set(labels)) != len(labels):
        raise MealTimesError("Each meal time needs a different name.")
    if all(result.get(k, {}).get("hidden") for k in MEAL_TYPES):
        raise MealTimesError("At least one meal time must stay visible.")
    return result
