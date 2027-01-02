"""SQLite database for Skydark Family Calendar."""

from __future__ import annotations

import json
import logging
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Generator

_LOGGER = logging.getLogger(__name__)

# Whitelist for _column_exists to prevent SQL injection (PRAGMA table_info doesn't support params).
_ALLOWED_TABLES = frozenset({
    "family_members", "events", "tasks", "lists", "list_items",
    "meal_recipes", "meal_categories", "meal_ingredients", "meals", "app_settings",
    "photos", "rewards", "points_log",
    "calendar_sync_links", "calendar_sync_maps", "calendar_sync_tombstones",
})

MAX_STARS = 10

SCHEMA = """
CREATE TABLE IF NOT EXISTS family_members (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  avatar_url TEXT,
  initial TEXT,
  sort_order INTEGER,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  start_time TEXT NOT NULL,
  end_time TEXT,
  all_day INTEGER DEFAULT 0,
  location TEXT,
  calendar_id TEXT,
  calendar_ids TEXT,
  external_id TEXT,
  external_source TEXT,
  recurrence_rule TEXT,
  color TEXT,
  created_at TEXT,
  updated_at TEXT,
  FOREIGN KEY (calendar_id) REFERENCES family_members(id)
);

CREATE INDEX IF NOT EXISTS idx_events_start ON events(start_time);
CREATE INDEX IF NOT EXISTS idx_events_calendar ON events(calendar_id);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  assignee_id TEXT NOT NULL,
  category TEXT,
  frequency TEXT,
  custom_schedule TEXT,
  icon TEXT,
  points INTEGER DEFAULT 0,
  completed_date TEXT,
  created_at TEXT,
  due_date TEXT,
  FOREIGN KEY (assignee_id) REFERENCES family_members(id)
);

CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due_date);

CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON tasks(assignee_id);
CREATE INDEX IF NOT EXISTS idx_tasks_completed ON tasks(completed_date);

CREATE TABLE IF NOT EXISTS lists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT,
  icon TEXT,
  sort_order INTEGER,
  created_at TEXT,
  owner_id TEXT,
  list_type TEXT DEFAULT 'general',
  FOREIGN KEY (owner_id) REFERENCES family_members(id)
);

CREATE TABLE IF NOT EXISTS list_items (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL,
  content TEXT NOT NULL,
  completed INTEGER DEFAULT 0,
  sort_order INTEGER,
  created_at TEXT,
  FOREIGN KEY (list_id) REFERENCES lists(id)
);

CREATE INDEX IF NOT EXISTS idx_list_items_list ON list_items(list_id);

CREATE TABLE IF NOT EXISTS meal_recipes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT,
  instructions TEXT
);

CREATE TABLE IF NOT EXISTS meal_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS meal_ingredients (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL,
  name TEXT NOT NULL,
  quantity TEXT,
  unit TEXT,
  FOREIGN KEY (recipe_id) REFERENCES meal_recipes(id)
);

CREATE TABLE IF NOT EXISTS meals (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  recipe_url TEXT,
  ingredients TEXT,
  meal_date TEXT NOT NULL,
  meal_type TEXT NOT NULL,
  created_at TEXT,
  meal_recipe_id TEXT,
  instructions TEXT,
  is_custom INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (meal_recipe_id) REFERENCES meal_recipes(id)
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY,
  file_path TEXT NOT NULL,
  caption TEXT,
  uploaded_by TEXT,
  album_id TEXT,
  created_at TEXT,
  FOREIGN KEY (uploaded_by) REFERENCES family_members(id)
);

CREATE TABLE IF NOT EXISTS rewards (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  points_required INTEGER NOT NULL,
  description TEXT,
  icon TEXT
);

-- Completions that count toward a chore-linked reward; used = already redeemed.
CREATE TABLE IF NOT EXISTS reward_progress (
  reward_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  completion_date TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (reward_id, member_id, completion_date)
);

CREATE TABLE IF NOT EXISTS points_log (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  points INTEGER,
  reason TEXT,
  task_id TEXT,
  created_at TEXT,
  FOREIGN KEY (member_id) REFERENCES family_members(id)
);

CREATE INDEX IF NOT EXISTS idx_points_log_member ON points_log(member_id);

CREATE INDEX IF NOT EXISTS idx_meals_date ON meals(meal_date);

CREATE TABLE IF NOT EXISTS calendar_sync_links (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL UNIQUE,
  name TEXT,
  pull_enabled INTEGER DEFAULT 0,
  push_enabled INTEGER DEFAULT 0,
  import_existing INTEGER DEFAULT 0,
  last_synced_at TEXT,
  last_error TEXT,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS calendar_sync_maps (
  id TEXT PRIMARY KEY,
  link_id TEXT NOT NULL,
  skydark_event_id TEXT NOT NULL,
  remote_uid TEXT NOT NULL,
  origin TEXT NOT NULL,
  last_hash TEXT,
  UNIQUE(link_id, skydark_event_id),
  UNIQUE(link_id, remote_uid)
);

CREATE INDEX IF NOT EXISTS idx_sync_maps_event ON calendar_sync_maps(skydark_event_id);
CREATE INDEX IF NOT EXISTS idx_sync_maps_link ON calendar_sync_maps(link_id);

CREATE TABLE IF NOT EXISTS calendar_sync_tombstones (
  link_id TEXT NOT NULL,
  remote_uid TEXT NOT NULL,
  created_at TEXT,
  PRIMARY KEY (link_id, remote_uid)
);
"""


def _row_to_dict(cursor: sqlite3.Cursor, row: tuple) -> dict[str, Any]:
    return {cursor.description[i][0]: row[i] for i in range(len(row))}


def _iso(value: datetime | str | None) -> str | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.isoformat()
    return str(value)


def _encode_task_schedule(extra: dict[str, Any] | None) -> str | None:
    if not extra:
        return None
    payload = {k: v for k, v in extra.items() if v is not None}
    return json.dumps(payload) if payload else None


def _decode_task_row(row: dict[str, Any]) -> dict[str, Any]:
    """Expand JSON stored in tasks.custom_schedule onto the row."""
    raw = row.get("custom_schedule")
    if not raw or not isinstance(raw, str) or not raw.startswith("{"):
        return row
    try:
        extra = json.loads(raw)
    except json.JSONDecodeError:
        return row
    if not isinstance(extra, dict):
        return row
    out = dict(row)
    if "weekdays" in extra:
        out["weekdays"] = extra["weekdays"]
    for key in (
        "custom_schedule",
        "custom_monthday",
        "custom_month",
        "custom_weekday",
        "custom_week_of_month",
    ):
        if key in extra:
            out[key] = extra[key]
    return out


def _parse_ingredients(raw: Any) -> list[dict] | None:
    if not raw:
        return None
    if isinstance(raw, list):
        return raw
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, list):
                return parsed
        except json.JSONDecodeError:
            return [{"name": raw, "quantity": "", "unit": ""}]
    return None


_DEFAULT_MEMBERS = (
    ("Mom", "#FFD4D4", "M"),
    ("Dad", "#C8E6F5", "D"),
    ("Harper", "#C8F5E8", "H"),
    ("Liam", "#FFF4D4", "L"),
)


class SkydarkDatabase:
    """SQLite database wrapper for Skydark Calendar."""

    def __init__(self, path: str | Path) -> None:
        self._path = str(path)

    @contextmanager
    def _connection(self) -> Generator[sqlite3.Connection, None, None]:
        conn = sqlite3.connect(
            self._path,
            timeout=30,
            check_same_thread=False,
        )
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA foreign_keys=ON")
            conn.execute("PRAGMA busy_timeout=30000")
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _column_exists(self, conn: sqlite3.Connection, table: str, column: str) -> bool:
        if table not in _ALLOWED_TABLES:
            return False
        cur = conn.execute("PRAGMA table_info(%s)" % table)
        return any(row[1] == column for row in cur.fetchall())

    def init(self) -> None:
        """Create tables if they don't exist and run migrations for new columns."""
        def _init(conn: sqlite3.Connection) -> None:
            new_categories = not conn.execute(
                "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'meal_categories'"
            ).fetchone()
            conn.executescript(SCHEMA)
            if not self._column_exists(conn, "meal_recipes", "category_id"):
                conn.execute("ALTER TABLE meal_recipes ADD COLUMN category_id TEXT")
            if new_categories:
                self._seed_meal_categories(conn)
            # Migrations for existing DBs: add new columns if missing
            if not self._column_exists(conn, "tasks", "points"):
                conn.execute("ALTER TABLE tasks ADD COLUMN points INTEGER DEFAULT 0")
            if not self._column_exists(conn, "tasks", "due_date"):
                conn.execute("ALTER TABLE tasks ADD COLUMN due_date TEXT")
            if not self._column_exists(conn, "lists", "owner_id"):
                conn.execute("ALTER TABLE lists ADD COLUMN owner_id TEXT")
            if not self._column_exists(conn, "lists", "list_type"):
                conn.execute("ALTER TABLE lists ADD COLUMN list_type TEXT DEFAULT 'general'")
            if not self._column_exists(conn, "meals", "meal_recipe_id"):
                conn.execute("ALTER TABLE meals ADD COLUMN meal_recipe_id TEXT")
            if not self._column_exists(conn, "meals", "instructions"):
                conn.execute("ALTER TABLE meals ADD COLUMN instructions TEXT")
            if not self._column_exists(conn, "meal_recipes", "instructions"):
                conn.execute("ALTER TABLE meal_recipes ADD COLUMN instructions TEXT")
            if not self._column_exists(conn, "meals", "is_custom"):
                # Planned meals used to copy library details; switch them to links.
                conn.execute("ALTER TABLE meals ADD COLUMN is_custom INTEGER NOT NULL DEFAULT 0")
                self._migrate_meals_to_links(conn)
            if not self._column_exists(conn, "events", "sync_push_targets"):
                conn.execute("ALTER TABLE events ADD COLUMN sync_push_targets TEXT")
            if not self._column_exists(conn, "events", "calendar_ids"):
                # All assignees of an event (JSON list). calendar_id keeps the first one, since it is a foreign key.
                conn.execute("ALTER TABLE events ADD COLUMN calendar_ids TEXT")
            if not self._column_exists(conn, "points_log", "completion_date"):
                conn.execute("ALTER TABLE points_log ADD COLUMN completion_date TEXT")
            if not self._column_exists(conn, "rewards", "repeatable"):
                self._migrate_to_stars(conn)
            self._seed_if_empty(conn)

        with self._connection() as conn:
            _init(conn)

    def _migrate_to_stars(self, conn: sqlite3.Connection) -> None:
        """Add the reward options and cap existing values at MAX_STARS (runs once)."""
        for column in ("member_ids TEXT", "task_id TEXT", "redeemed_by TEXT", "repeatable INTEGER NOT NULL DEFAULT 1"):
            conn.execute(f"ALTER TABLE rewards ADD COLUMN {column}")
        conn.execute(
            "UPDATE rewards SET points_required = MIN(MAX(points_required, 1), ?)", (MAX_STARS,)
        )
        conn.execute("UPDATE tasks SET points = ? WHERE points > ?", (MAX_STARS, MAX_STARS))
        now = datetime.now(timezone.utc).isoformat()
        over = conn.execute(
            "SELECT member_id, SUM(points) FROM points_log GROUP BY member_id HAVING SUM(points) > ?",
            (MAX_STARS,),
        ).fetchall()
        for member_id, total in over:
            conn.execute(
                "INSERT INTO points_log (id, member_id, points, reason, created_at) VALUES (?, ?, ?, ?, ?)",
                (str(uuid.uuid4()), member_id, MAX_STARS - total, "Trimmed to star limit", now),
            )

    @staticmethod
    def _room_for_stars(conn: sqlite3.Connection, member_id: str, points: int) -> int:
        """How many of `points` fit under the star limit (removals pass through)."""
        if points <= 0:
            return points
        current = conn.execute(
            "SELECT COALESCE(SUM(points), 0) FROM points_log WHERE member_id = ?", (member_id,)
        ).fetchone()[0]
        return max(0, min(points, MAX_STARS - current))

    def _seed_if_empty(self, conn: sqlite3.Connection) -> None:
        cur = conn.execute("SELECT COUNT(*) FROM family_members")
        if (cur.fetchone()[0] or 0) > 0:
            return
        now = datetime.now(timezone.utc).isoformat()
        for i, (name, color, initial) in enumerate(_DEFAULT_MEMBERS, start=1):
            conn.execute(
                "INSERT INTO family_members (id, name, color, initial, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                (str(uuid.uuid4()), name, color, initial, i, now),
            )
        conn.execute(
            "INSERT OR IGNORE INTO app_settings (key, value) VALUES ('family_name', 'My Family')"
        )

    # Family members
    def get_family_members(self) -> list[dict]:
        with self._connection() as conn:
            cur = conn.execute(
                "SELECT * FROM family_members ORDER BY sort_order, name"
            )
            return [dict(row) for row in cur.fetchall()]

    def add_family_member(
        self,
        name: str,
        color: str,
        initial: str | None = None,
        avatar_url: str | None = None,
    ) -> str:
        id_ = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        init = (initial or (name[0].upper() if name else "?"))
        with self._connection() as conn:
            cur = conn.execute("SELECT COALESCE(MAX(sort_order), 0) + 1 FROM family_members")
            sort_order = cur.fetchone()[0]
            conn.execute(
                "INSERT INTO family_members (id, name, color, initial, avatar_url, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (id_, name, color, init, avatar_url, sort_order, now),
            )
        return id_

    def update_family_member(
        self,
        id_: str,
        name: str | None = None,
        color: str | None = None,
        initial: str | None = None,
        avatar_url: str | None = None,
        sort_order: int | None = None,
    ) -> None:
        updates = []
        values: list[Any] = []
        if name is not None:
            updates.append("name = ?")
            values.append(name)
        if color is not None:
            updates.append("color = ?")
            values.append(color)
        if initial is not None:
            updates.append("initial = ?")
            values.append(initial)
        if avatar_url is not None:
            updates.append("avatar_url = ?")
            values.append(avatar_url)
        if sort_order is not None:
            updates.append("sort_order = ?")
            values.append(sort_order)
        if not updates:
            return
        values.append(id_)
        with self._connection() as conn:
            conn.execute(
                f"UPDATE family_members SET {', '.join(updates)} WHERE id = ?",
                values,
            )

    def _clean_assignee_ids(self, ids: list[str] | None) -> list[str]:
        """Ids of existing family members from `ids`, in order and without duplicates."""
        if not ids:
            return []
        with self._connection() as conn:
            known = {row[0] for row in conn.execute("SELECT id FROM family_members")}
        cleaned: list[str] = []
        for raw in ids:
            member_id = str(raw).strip()
            if member_id in known and member_id not in cleaned:
                cleaned.append(member_id)
        return cleaned

    @staticmethod
    def _encode_assignees(ids: list[str]) -> str | None:
        """calendar_ids column value: a JSON list when an event has several assignees, else NULL."""
        return json.dumps(ids) if len(ids) > 1 else None

    def delete_family_member(self, id_: str) -> None:
        """Remove a member and detach related rows so FKs cannot block the delete."""
        with self._connection() as conn:
            # Events shared with other members keep the remaining assignees.
            shared = conn.execute(
                "SELECT id, calendar_ids FROM events WHERE calendar_ids LIKE ?", (f"%{id_}%",)
            ).fetchall()
            for row in shared:
                try:
                    current = json.loads(row["calendar_ids"])
                except (TypeError, ValueError):
                    current = []
                remaining = [m for m in current if m != id_]
                conn.execute(
                    "UPDATE events SET calendar_id = ?, calendar_ids = ? WHERE id = ?",
                    (remaining[0] if remaining else None, self._encode_assignees(remaining), row["id"]),
                )
            conn.execute("UPDATE events SET calendar_id = NULL WHERE calendar_id = ?", (id_,))
            conn.execute("DELETE FROM tasks WHERE assignee_id = ?", (id_,))
            conn.execute("UPDATE lists SET owner_id = NULL WHERE owner_id = ?", (id_,))
            conn.execute("UPDATE photos SET uploaded_by = NULL WHERE uploaded_by = ?", (id_,))
            conn.execute("DELETE FROM points_log WHERE member_id = ?", (id_,))
            conn.execute("DELETE FROM reward_progress WHERE member_id = ?", (id_,))
            for reward_id, raw in conn.execute("SELECT id, member_ids FROM rewards").fetchall():
                members = json.loads(raw or "[]")
                if id_ in members:
                    remaining = [m for m in members if m != id_]
                    if remaining:
                        conn.execute("UPDATE rewards SET member_ids = ? WHERE id = ?", (json.dumps(remaining), reward_id))
                    else:
                        # An empty list would turn a personal reward into everyone's.
                        conn.execute("DELETE FROM rewards WHERE id = ?", (reward_id,))
            conn.execute("DELETE FROM family_members WHERE id = ?", (id_,))

    # Events
    def get_events(
        self,
        start: datetime | str | None = None,
        end: datetime | str | None = None,
    ) -> list[dict]:
        """Return events overlapping [start, end]. Includes events that started before the range."""
        with self._connection() as conn:
            start_iso = _iso(start)
            end_iso = _iso(end)
            if start_iso and end_iso:
                cur = conn.execute(
                    """
                    SELECT * FROM events
                    WHERE start_time <= ?
                      AND COALESCE(end_time, start_time) >= ?
                    ORDER BY start_time
                    """,
                    (end_iso, start_iso),
                )
            else:
                cur = conn.execute("SELECT * FROM events ORDER BY start_time")
            return [dict(row) for row in cur.fetchall()]

    def add_event(
        self,
        title: str,
        start_time: datetime,
        end_time: datetime | None = None,
        all_day: bool = False,
        calendar_id: str | None = None,
        description: str | None = None,
        location: str | None = None,
        color: str | None = None,
        recurrence_rule: str | None = None,
        external_id: str | None = None,
        external_source: str | None = None,
        sync_push_targets: str | None = None,
        event_id: str | None = None,
        calendar_ids: list[str] | None = None,
    ) -> str:
        id_ = event_id or str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        encoded_ids = None
        if calendar_ids is not None:
            # Several assignees: calendar_id holds the first, calendar_ids the whole list.
            assignees = self._clean_assignee_ids(calendar_ids)
            calendar_id = assignees[0] if assignees else None
            encoded_ids = self._encode_assignees(assignees)
        with self._connection() as conn:
            conn.execute(
                """INSERT INTO events (id, title, description, start_time, end_time, all_day, location, calendar_id, calendar_ids, external_id, external_source, recurrence_rule, color, created_at, updated_at, sync_push_targets)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    id_,
                    title,
                    description or "",
                    start_time.isoformat() if hasattr(start_time, "isoformat") else str(start_time),
                    end_time.isoformat() if end_time and hasattr(end_time, "isoformat") else (str(end_time) if end_time else None),
                    1 if all_day else 0,
                    location or "",
                    calendar_id,
                    encoded_ids,
                    external_id,
                    external_source,
                    recurrence_rule,
                    color,
                    now,
                    now,
                    sync_push_targets,
                ),
            )
        return id_

    def get_event(self, id_: str) -> dict | None:
        with self._connection() as conn:
            cur = conn.execute("SELECT * FROM events WHERE id = ?", (id_,))
            row = cur.fetchone()
            return dict(row) if row else None

    def update_event(self, id_: str, **kwargs: Any) -> None:
        allowed = {
            "title",
            "description",
            "start_time",
            "end_time",
            "all_day",
            "location",
            "calendar_id",
            "calendar_ids",
            "color",
            "recurrence_rule",
            "external_id",
            "external_source",
            "sync_push_targets",
        }
        updates = []
        values = []
        if "calendar_ids" in kwargs:
            # Full assignee list: calendar_id follows the first one; an empty list clears both.
            assignees = self._clean_assignee_ids(kwargs["calendar_ids"])
            updates += ["calendar_id = ?", "calendar_ids = ?"]
            values += [assignees[0] if assignees else None, self._encode_assignees(assignees)]
        for k, v in kwargs.items():
            if k not in allowed or k == "calendar_ids":
                continue
            if k == "calendar_id":
                if "calendar_ids" in kwargs:
                    continue
                # A single assignee: drop any stale multi-assignee list.
                updates.append("calendar_ids = ?")
                values.append(None)
            if k in ("start_time", "end_time") and hasattr(v, "isoformat"):
                v = v.isoformat()
            if k == "all_day":
                v = 1 if v else 0
            updates.append(f"{k} = ?")
            values.append(v)
        if not updates:
            return
        values.append(datetime.now(timezone.utc).isoformat())
        values.append(id_)
        updates.append("updated_at = ?")
        with self._connection() as conn:
            conn.execute(
                f"UPDATE events SET {', '.join(updates)} WHERE id = ?",
                values,
            )

    def delete_event(self, id_: str) -> None:
        with self._connection() as conn:
            conn.execute("DELETE FROM calendar_sync_maps WHERE skydark_event_id = ?", (id_,))
            conn.execute("DELETE FROM events WHERE id = ?", (id_,))

    # Calendar sync
    def get_sync_links(self) -> list[dict]:
        with self._connection() as conn:
            cur = conn.execute("SELECT * FROM calendar_sync_links ORDER BY name, entity_id")
            return [dict(row) for row in cur.fetchall()]

    def get_sync_link(self, link_id: str) -> dict | None:
        with self._connection() as conn:
            cur = conn.execute("SELECT * FROM calendar_sync_links WHERE id = ?", (link_id,))
            row = cur.fetchone()
            return dict(row) if row else None

    def get_sync_link_by_entity(self, entity_id: str) -> dict | None:
        with self._connection() as conn:
            cur = conn.execute("SELECT * FROM calendar_sync_links WHERE entity_id = ?", (entity_id,))
            row = cur.fetchone()
            return dict(row) if row else None

    def upsert_sync_link(
        self,
        entity_id: str,
        name: str | None = None,
        pull_enabled: bool | None = None,
        push_enabled: bool | None = None,
        import_existing: bool | None = None,
    ) -> str:
        existing = self.get_sync_link_by_entity(entity_id)
        now = datetime.now(timezone.utc).isoformat()
        with self._connection() as conn:
            if existing:
                fields = []
                values: list[Any] = []
                if name is not None:
                    fields.append("name = ?")
                    values.append(name)
                if pull_enabled is not None:
                    fields.append("pull_enabled = ?")
                    values.append(1 if pull_enabled else 0)
                if push_enabled is not None:
                    fields.append("push_enabled = ?")
                    values.append(1 if push_enabled else 0)
                if import_existing is not None:
                    fields.append("import_existing = ?")
                    values.append(1 if import_existing else 0)
                if fields:
                    values.append(existing["id"])
                    conn.execute(
                        f"UPDATE calendar_sync_links SET {', '.join(fields)} WHERE id = ?",
                        values,
                    )
                return existing["id"]
            id_ = str(uuid.uuid4())
            conn.execute(
                """INSERT INTO calendar_sync_links
                   (id, entity_id, name, pull_enabled, push_enabled, import_existing, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?)""",
                (
                    id_,
                    entity_id,
                    name or entity_id,
                    1 if pull_enabled else 0,
                    1 if push_enabled else 0,
                    1 if import_existing else 0,
                    now,
                ),
            )
            return id_

    def delete_sync_link(self, link_id: str) -> None:
        with self._connection() as conn:
            conn.execute("DELETE FROM calendar_sync_maps WHERE link_id = ?", (link_id,))
            conn.execute("DELETE FROM calendar_sync_tombstones WHERE link_id = ?", (link_id,))
            conn.execute("DELETE FROM calendar_sync_links WHERE id = ?", (link_id,))

    def set_sync_link_status(self, link_id: str, last_error: str | None = None) -> None:
        now = datetime.now(timezone.utc).isoformat()
        with self._connection() as conn:
            conn.execute(
                "UPDATE calendar_sync_links SET last_synced_at = ?, last_error = ? WHERE id = ?",
                (now, last_error, link_id),
            )

    def get_sync_maps(self, link_id: str) -> list[dict]:
        with self._connection() as conn:
            cur = conn.execute("SELECT * FROM calendar_sync_maps WHERE link_id = ?", (link_id,))
            return [dict(row) for row in cur.fetchall()]

    def get_sync_maps_for_event(self, event_id: str) -> list[dict]:
        with self._connection() as conn:
            cur = conn.execute(
                "SELECT * FROM calendar_sync_maps WHERE skydark_event_id = ?",
                (event_id,),
            )
            return [dict(row) for row in cur.fetchall()]

    def upsert_sync_map(
        self,
        link_id: str,
        skydark_event_id: str,
        remote_uid: str,
        origin: str,
        last_hash: str | None,
    ) -> None:
        with self._connection() as conn:
            cur = conn.execute(
                "SELECT id FROM calendar_sync_maps WHERE link_id = ? AND skydark_event_id = ?",
                (link_id, skydark_event_id),
            )
            row = cur.fetchone()
            if row:
                conn.execute(
                    "UPDATE calendar_sync_maps SET remote_uid = ?, origin = ?, last_hash = ? WHERE id = ?",
                    (remote_uid, origin, last_hash, row["id"]),
                )
                return
            conn.execute(
                """INSERT INTO calendar_sync_maps (id, link_id, skydark_event_id, remote_uid, origin, last_hash)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                (str(uuid.uuid4()), link_id, skydark_event_id, remote_uid, origin, last_hash),
            )

    def delete_sync_map(self, link_id: str, skydark_event_id: str) -> None:
        with self._connection() as conn:
            conn.execute(
                "DELETE FROM calendar_sync_maps WHERE link_id = ? AND skydark_event_id = ?",
                (link_id, skydark_event_id),
            )

    def add_tombstone(self, link_id: str, remote_uid: str) -> None:
        now = datetime.now(timezone.utc).isoformat()
        with self._connection() as conn:
            conn.execute(
                "INSERT OR IGNORE INTO calendar_sync_tombstones (link_id, remote_uid, created_at) VALUES (?, ?, ?)",
                (link_id, remote_uid, now),
            )

    def is_tombstoned(self, link_id: str, remote_uid: str) -> bool:
        with self._connection() as conn:
            cur = conn.execute(
                "SELECT 1 FROM calendar_sync_tombstones WHERE link_id = ? AND remote_uid = ?",
                (link_id, remote_uid),
            )
            return cur.fetchone() is not None

    # Tasks
    def get_tasks(
        self,
        assignee_id: str | None = None,
        due_date: str | None = None,
        completed_date: str | None = None,
        include_completed: bool = True,
    ) -> list[dict]:
        with self._connection() as conn:
            q = "SELECT * FROM tasks WHERE 1=1"
            params: list[Any] = []
            if assignee_id:
                q += " AND assignee_id = ?"
                params.append(assignee_id)
            if due_date is not None:
                q += " AND (due_date = ? OR due_date IS NULL)"
                params.append(due_date)
            if completed_date is not None:
                q += " AND completed_date = ?"
                params.append(completed_date)
            if not include_completed:
                q += " AND completed_date IS NULL"
            q += " ORDER BY created_at"
            cur = conn.execute(q, params)
            return [_decode_task_row(dict(row)) for row in cur.fetchall()]

    def add_task(
        self,
        title: str,
        assignee_id: str,
        category: str | None = None,
        frequency: str = "daily",
        icon: str | None = None,
        points: int = 0,
        due_date: str | None = None,
        custom_schedule: dict[str, Any] | str | None = None,
    ) -> str:
        id_ = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        schedule = (
            custom_schedule
            if isinstance(custom_schedule, str)
            else _encode_task_schedule(custom_schedule)
        )
        with self._connection() as conn:
            conn.execute(
                "INSERT INTO tasks (id, title, assignee_id, category, frequency, icon, points, due_date, custom_schedule, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (id_, title, assignee_id, category, frequency, icon, points, due_date, schedule, now),
            )
        return id_

    def update_task(
        self,
        task_id: str,
        title: str | None = None,
        assignee_id: str | None = None,
        category: str | None = None,
        frequency: str | None = None,
        icon: str | None = None,
        points: int | None = None,
        due_date: str | None = None,
        custom_schedule: dict[str, Any] | str | None = None,
    ) -> None:
        updates = []
        values: list[Any] = []
        if title is not None:
            updates.append("title = ?")
            values.append(title)
        if assignee_id is not None:
            updates.append("assignee_id = ?")
            values.append(assignee_id)
        if category is not None:
            updates.append("category = ?")
            values.append(category)
        if frequency is not None:
            updates.append("frequency = ?")
            values.append(frequency)
        if icon is not None:
            updates.append("icon = ?")
            values.append(icon)
        if points is not None:
            updates.append("points = ?")
            values.append(points)
        if due_date is not None:
            updates.append("due_date = ?")
            values.append(due_date)
        if custom_schedule is not None:
            updates.append("custom_schedule = ?")
            values.append(
                custom_schedule
                if isinstance(custom_schedule, str)
                else _encode_task_schedule(custom_schedule)
            )
        if not updates:
            return
        values.append(task_id)
        with self._connection() as conn:
            conn.execute(
                f"UPDATE tasks SET {', '.join(updates)} WHERE id = ?",
                values,
            )

    def get_task(self, task_id: str) -> dict | None:
        with self._connection() as conn:
            cur = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,))
            row = cur.fetchone()
            return _decode_task_row(dict(row)) if row else None

    def complete_task(self, task_id: str, completed_date: datetime | None = None) -> None:
        d = (completed_date or datetime.now(timezone.utc)).date().isoformat()
        with self._connection() as conn:
            conn.execute(
                "UPDATE tasks SET completed_date = ? WHERE id = ?",
                (d, task_id),
            )

    def complete_task_and_award_points(
        self,
        task_id: str,
        completed_date: datetime | None = None,
        points: int = 0,
    ) -> None:
        """Mark task complete and award points to assignee in one transaction.

        Completing the same task again on the same calendar day is a no-op so
        points are not awarded twice. Completing on a new day overwrites the
        date and awards points again (daily/weekly chores).
        """
        d = (completed_date or datetime.now(timezone.utc)).date().isoformat()
        with self._connection() as conn:
            conn.execute("BEGIN IMMEDIATE")
            cur = conn.execute(
                "SELECT assignee_id, completed_date FROM tasks WHERE id = ?", (task_id,)
            )
            row = cur.fetchone()
            if not row:
                return
            assignee_id = row[0]
            if row[1] == d:
                return
            conn.execute(
                "UPDATE tasks SET completed_date = ? WHERE id = ?",
                (d, task_id),
            )
            if assignee_id:
                conn.execute(
                    "INSERT OR IGNORE INTO reward_progress (reward_id, member_id, completion_date) "
                    "SELECT id, ?, ? FROM rewards WHERE task_id = ?",
                    (assignee_id, d, task_id),
                )
                points = self._room_for_stars(conn, assignee_id, points)
            if points > 0 and assignee_id:
                id_ = str(uuid.uuid4())
                now = datetime.now(timezone.utc).isoformat()
                conn.execute(
                    "INSERT INTO points_log (id, member_id, points, reason, task_id, created_at, completion_date) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (id_, assignee_id, points, "Task completed", task_id, now, d),
                )

    def uncomplete_task(self, task_id: str) -> None:
        self.uncomplete_task_and_revoke_points(task_id)

    def uncomplete_task_and_revoke_points(self, task_id: str) -> None:
        """Clear completion and remove today's 'Task completed' points for this task."""
        with self._connection() as conn:
            conn.execute("BEGIN IMMEDIATE")
            cur = conn.execute("SELECT completed_date FROM tasks WHERE id = ?", (task_id,))
            row = cur.fetchone()
            if not row:
                return
            completed = row[0]
            conn.execute(
                "UPDATE tasks SET completed_date = NULL WHERE id = ?",
                (task_id,),
            )
            if completed:
                conn.execute(
                    "DELETE FROM reward_progress WHERE used = 0 AND completion_date = ? "
                    "AND reward_id IN (SELECT id FROM rewards WHERE task_id = ?)",
                    (completed, task_id),
                )
                conn.execute(
                    """
                    DELETE FROM points_log
                    WHERE task_id = ?
                      AND reason = 'Task completed'
                      AND COALESCE(completion_date, date(created_at)) = date(?)
                    """,
                    (task_id, completed),
                )

    def delete_task(self, task_id: str) -> None:
        with self._connection() as conn:
            conn.execute("DELETE FROM tasks WHERE id = ?", (task_id,))

    # Lists
    def get_lists(self) -> list[dict]:
        with self._connection() as conn:
            cur = conn.execute("SELECT * FROM lists ORDER BY sort_order, name")
            return [dict(row) for row in cur.fetchall()]

    def add_list(
        self,
        name: str,
        color: str | None = None,
        owner_id: str | None = None,
        list_type: str = "general",
    ) -> str:
        id_ = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        with self._connection() as conn:
            cur = conn.execute("SELECT COALESCE(MAX(sort_order), 0) + 1 FROM lists")
            sort_order = cur.fetchone()[0]
            conn.execute(
                "INSERT INTO lists (id, name, color, sort_order, created_at, owner_id, list_type) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (id_, name, color or "#E8D8F5", sort_order, now, owner_id, list_type),
            )
        return id_

    def delete_list(self, list_id: str) -> None:
        with self._connection() as conn:
            conn.execute("DELETE FROM list_items WHERE list_id = ?", (list_id,))
            conn.execute("DELETE FROM lists WHERE id = ?", (list_id,))

    def get_list_items(self, list_id: str) -> list[dict]:
        with self._connection() as conn:
            cur = conn.execute(
                "SELECT * FROM list_items WHERE list_id = ? ORDER BY sort_order, created_at",
                (list_id,),
            )
            return [dict(row) for row in cur.fetchall()]

    def get_all_list_items(self) -> dict[str, list[dict]]:
        """Return all list items keyed by list_id (single query, avoids N+1)."""
        with self._connection() as conn:
            cur = conn.execute(
                "SELECT * FROM list_items ORDER BY list_id, sort_order, created_at"
            )
            rows = [dict(row) for row in cur.fetchall()]
        result: dict[str, list[dict]] = {}
        for row in rows:
            lid = row["list_id"]
            if lid not in result:
                result[lid] = []
            result[lid].append(row)
        return result

    def add_list_item(self, list_id: str, content: str) -> str:
        id_ = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        with self._connection() as conn:
            cur = conn.execute(
                "SELECT COALESCE(MAX(sort_order), 0) + 1 FROM list_items WHERE list_id = ?",
                (list_id,),
            )
            sort_order = cur.fetchone()[0]
            conn.execute(
                "INSERT INTO list_items (id, list_id, content, completed, sort_order, created_at) VALUES (?, ?, ?, 0, ?, ?)",
                (id_, list_id, content, sort_order, now),
            )
        return id_

    def toggle_list_item(self, item_id: str) -> None:
        with self._connection() as conn:
            conn.execute(
                "UPDATE list_items SET completed = 1 - completed WHERE id = ?",
                (item_id,),
            )

    def delete_list_item(self, item_id: str) -> None:
        with self._connection() as conn:
            conn.execute("DELETE FROM list_items WHERE id = ?", (item_id,))

    # Meals
    # ------------------------------------------------------------------
    # Planned meals
    #
    # A planned meal is one of three kinds:
    #   * linked:  meal_recipe_id set, is_custom = 0. Name, ingredients and
    #              instructions come from the library recipe (nothing copied).
    #   * custom:  meal_recipe_id set, is_custom = 1. The day keeps its own
    #              details; the pointer is kept so the UI can compare it with
    #              the library meal it came from.
    #   * one-off: no meal_recipe_id. The day keeps its own details.
    # ------------------------------------------------------------------

    @staticmethod
    def _norm_ingredients(ingredients: Any) -> list[dict]:
        if isinstance(ingredients, str):
            parsed = _parse_ingredients(ingredients)
            ingredients = parsed if isinstance(parsed, list) else []
        out: list[dict] = []
        for ing in ingredients or []:
            if not isinstance(ing, dict):
                continue
            name = str(ing.get("name") or "").strip()
            if not name:
                continue
            out.append(
                {
                    "name": name,
                    "quantity": str(ing.get("quantity") or "").strip(),
                    "unit": str(ing.get("unit") or "").strip(),
                }
            )
        return out

    @classmethod
    def _details_equal(cls, a: dict, b: dict) -> bool:
        """Compare two {name, ingredients, instructions} dicts, ignoring order/case of names."""

        def key(d: dict) -> tuple:
            ings = sorted(
                (i["name"].lower(), i["quantity"], i["unit"])
                for i in cls._norm_ingredients(d.get("ingredients"))
            )
            return (
                str(d.get("name") or "").strip(),
                str(d.get("instructions") or "").strip(),
                tuple(ings),
            )

        return key(a) == key(b)

    def _recipes_by_id(self, conn: sqlite3.Connection, ids: set[str]) -> dict[str, dict]:
        ids = {i for i in ids if i}
        if not ids:
            return {}
        marks = ",".join("?" for _ in ids)
        recipes = {
            row["id"]: {
                "id": row["id"],
                "name": row["name"],
                "instructions": row["instructions"],
                "ingredients": [],
            }
            for row in conn.execute(
                f"SELECT id, name, instructions FROM meal_recipes WHERE id IN ({marks})",
                tuple(ids),
            ).fetchall()
        }
        for row in conn.execute(
            f"SELECT recipe_id, name, quantity, unit FROM meal_ingredients WHERE recipe_id IN ({marks}) ORDER BY rowid",
            tuple(ids),
        ).fetchall():
            if row["recipe_id"] in recipes:
                recipes[row["recipe_id"]]["ingredients"].append(
                    {"name": row["name"], "quantity": row["quantity"] or "", "unit": row["unit"] or ""}
                )
        return recipes

    def _meal_details(self, row: dict) -> dict:
        return {
            "name": row.get("name") or "",
            "ingredients": self._norm_ingredients(row.get("ingredients")),
            "instructions": row.get("instructions"),
        }

    def _store_meal_as_linked(self, conn: sqlite3.Connection, meal_id: str) -> None:
        conn.execute(
            "UPDATE meals SET name = '', ingredients = NULL, instructions = NULL, is_custom = 0 WHERE id = ?",
            (meal_id,),
        )

    def _store_meal_details(
        self, conn: sqlite3.Connection, meal_id: str, details: dict, is_custom: bool
    ) -> None:
        conn.execute(
            "UPDATE meals SET name = ?, ingredients = ?, instructions = ?, is_custom = ? WHERE id = ?",
            (
                details["name"],
                json.dumps(self._norm_ingredients(details.get("ingredients"))),
                details.get("instructions"),
                1 if is_custom else 0,
                meal_id,
            ),
        )

    def _relink_matching_custom_meals(self, conn: sqlite3.Connection, recipe_id: str) -> None:
        """Turn custom copies that now match their library meal back into links."""
        recipe = self._recipes_by_id(conn, {recipe_id}).get(recipe_id)
        if recipe is None:
            return
        rows = conn.execute(
            "SELECT * FROM meals WHERE meal_recipe_id = ? AND is_custom = 1", (recipe_id,)
        ).fetchall()
        for row in rows:
            if self._details_equal(self._meal_details(dict(row)), recipe):
                self._store_meal_as_linked(conn, row["id"])

    def _migrate_meals_to_links(self, conn: sqlite3.Connection) -> None:
        """One-time upgrade: drop copies from planned meals that match their library meal."""
        rows = [dict(r) for r in conn.execute(
            "SELECT * FROM meals WHERE meal_recipe_id IS NOT NULL AND meal_recipe_id != ''"
        ).fetchall()]
        recipes = self._recipes_by_id(conn, {r["meal_recipe_id"] for r in rows})
        for row in rows:
            recipe = recipes.get(row["meal_recipe_id"])
            if recipe is None:
                conn.execute("UPDATE meals SET meal_recipe_id = NULL, is_custom = 0 WHERE id = ?", (row["id"],))
            elif self._details_equal(self._meal_details(row), recipe):
                self._store_meal_as_linked(conn, row["id"])
            else:
                conn.execute("UPDATE meals SET is_custom = 1 WHERE id = ?", (row["id"],))

    def get_meals(self, start_date: str | None = None, end_date: str | None = None) -> list[dict]:
        """Return planned meals with name/ingredients/instructions resolved.

        Each meal also carries ``is_custom`` (True when it is a custom version
        of a library meal).
        """
        with self._connection() as conn:
            if start_date and end_date:
                cur = conn.execute(
                    "SELECT * FROM meals WHERE meal_date >= ? AND meal_date <= ? ORDER BY meal_date, meal_type",
                    (start_date, end_date),
                )
            else:
                cur = conn.execute("SELECT * FROM meals ORDER BY meal_date")
            rows = [dict(row) for row in cur.fetchall()]
            recipes = self._recipes_by_id(conn, {r.get("meal_recipe_id") for r in rows})
        meals = []
        for item in rows:
            recipe = recipes.get(item.get("meal_recipe_id") or "")
            if recipe is None:
                item["meal_recipe_id"] = None
                item["is_custom"] = False
                parsed = _parse_ingredients(item.get("ingredients"))
                if parsed is not None:
                    item["ingredients"] = parsed
            elif item.get("is_custom"):
                item["is_custom"] = True
                parsed = _parse_ingredients(item.get("ingredients"))
                if parsed is not None:
                    item["ingredients"] = parsed
            else:
                item["is_custom"] = False
                item["name"] = recipe["name"]
                item["ingredients"] = [dict(i) for i in recipe["ingredients"]]
                item["instructions"] = recipe["instructions"]
            meals.append(item)
        return meals

    def add_meal(
        self,
        name: str,
        meal_date: str,
        meal_type: str = "dinner",
        recipe_url: str | None = None,
        ingredients: str | list | None = None,
        meal_recipe_id: str | None = None,
        instructions: str | None = None,
        save_to_library: bool = False,
        category_id: str | None = None,
    ) -> str:
        """Plan a meal.

        With ``meal_recipe_id`` the meal links to that library meal (details
        are read from the library). With ``save_to_library`` a new library
        meal is created from the details (in ``category_id``, if given) and
        the planned meal links to it. Otherwise a one-off meal with its own
        details is stored.
        """
        id_ = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        with self._connection() as conn:
            if save_to_library and not meal_recipe_id:
                meal_recipe_id = self._insert_recipe(
                    conn, name, self._norm_ingredients(ingredients), instructions
                )
                if category_id:
                    conn.execute("UPDATE meal_recipes SET category_id = ? WHERE id = ?", (category_id, meal_recipe_id))
            if meal_recipe_id and self._recipes_by_id(conn, {meal_recipe_id}):
                conn.execute(
                    "INSERT INTO meals (id, name, recipe_url, ingredients, meal_date, meal_type, created_at, meal_recipe_id, instructions, is_custom) VALUES (?, '', ?, NULL, ?, ?, ?, ?, NULL, 0)",
                    (id_, recipe_url, meal_date, meal_type, now, meal_recipe_id),
                )
            else:
                ing = ingredients if isinstance(ingredients, str) or ingredients is None else json.dumps(ingredients)
                conn.execute(
                    "INSERT INTO meals (id, name, recipe_url, ingredients, meal_date, meal_type, created_at, meal_recipe_id, instructions, is_custom) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, 0)",
                    (id_, name, recipe_url, ing, meal_date, meal_type, now, instructions),
                )
        return id_

    def update_meal(
        self,
        meal_id: str,
        name: str | None = None,
        meal_recipe_id: str | None = None,
        meal_date: str | None = None,
        meal_type: str | None = None,
        ingredients: str | list | None = None,
        recipe_url: str | None = None,
        instructions: str | None = None,
        save_to_library: bool = False,
        category_id: str | None = None,
    ) -> None:
        """Update a planned meal.

        For a meal tied to a library meal, new details are compared with the
        library: identical details keep (or restore) the link, different
        details make the day a custom version.

        With ``save_to_library`` a one-off meal (not linked to the library)
        becomes a new library meal made from its details (in ``category_id``,
        if given) and the day links to it. It does nothing for a meal that is
        already in the library.
        """
        with self._connection() as conn:
            row = conn.execute("SELECT * FROM meals WHERE id = ?", (meal_id,)).fetchone()
            if row is None:
                return
            row = dict(row)
            simple: list[str] = []
            values: list[Any] = []
            for col, val in (("meal_date", meal_date), ("meal_type", meal_type), ("recipe_url", recipe_url)):
                if val is not None:
                    simple.append(f"{col} = ?")
                    values.append(val)
            if meal_recipe_id is not None:
                simple.append("meal_recipe_id = ?")
                values.append(meal_recipe_id or None)
            if simple:
                conn.execute(f"UPDATE meals SET {', '.join(simple)} WHERE id = ?", (*values, meal_id))
                row = dict(conn.execute("SELECT * FROM meals WHERE id = ?", (meal_id,)).fetchone())

            recipe_id = row.get("meal_recipe_id")
            recipe = self._recipes_by_id(conn, {recipe_id}).get(recipe_id) if recipe_id else None
            touching_details = name is not None or ingredients is not None or instructions is not None

            if save_to_library and recipe is None:
                current = self._meal_details(row)
                new_name = (name if name is not None else current["name"]).strip() or current["name"]
                if new_name:
                    new_recipe_id = self._insert_recipe(
                        conn,
                        new_name,
                        self._norm_ingredients(ingredients if ingredients is not None else current["ingredients"]),
                        instructions if instructions is not None else current["instructions"],
                    )
                    if category_id:
                        conn.execute(
                            "UPDATE meal_recipes SET category_id = ? WHERE id = ?", (category_id, new_recipe_id)
                        )
                    conn.execute("UPDATE meals SET meal_recipe_id = ? WHERE id = ?", (new_recipe_id, meal_id))
                    self._store_meal_as_linked(conn, meal_id)
                    return

            if recipe is None:
                if recipe_id:
                    conn.execute("UPDATE meals SET meal_recipe_id = NULL WHERE id = ?", (meal_id,))
                if touching_details:
                    current = self._meal_details(row)
                    self._store_meal_details(
                        conn,
                        meal_id,
                        {
                            "name": name if name is not None else current["name"],
                            "ingredients": ingredients if ingredients is not None else current["ingredients"],
                            "instructions": instructions if instructions is not None else current["instructions"],
                        },
                        is_custom=False,
                    )
                return

            # Start from what the day currently shows (library or its own copy).
            current = self._meal_details(row) if row.get("is_custom") else dict(recipe)
            if not touching_details and not row.get("is_custom"):
                return
            details = {
                "name": name if name is not None else current["name"],
                "ingredients": ingredients if ingredients is not None else current["ingredients"],
                "instructions": instructions if instructions is not None else current["instructions"],
            }
            if self._details_equal(details, recipe):
                self._store_meal_as_linked(conn, meal_id)
            else:
                self._store_meal_details(conn, meal_id, details, is_custom=True)

    def delete_meal(self, meal_id: str) -> None:
        with self._connection() as conn:
            conn.execute("DELETE FROM meals WHERE id = ?", (meal_id,))

    # Meal recipes and ingredients (the meal library)
    # ---------------- Meal categories ----------------
    # Each library meal has at most one category (meal_recipes.category_id).

    _SEED_CATEGORIES: list[tuple[str, str, list[str]]] = [
        ("Chicken", "#F59E0B", [
            "Chicken Quesadillas", "Hot Honey Chicken", "Honey Chicken", "Chicken & Biscuits",
            "Instant Pot Tuscan Chicken", "Fiesta Chicken Rice Bowls",
        ]),
        ("Beef", "#DC2626", ["Balsamic Meatloaf", "Tacos", "Cottage Pie"]),
        ("Tofu", "#8B5CF6", ["Asian Garlic Tofu", "Orange Tofu", "Tofu & Peanut Sauce"]),
        ("Vegan/Veg", "#16A34A", ["Veggie Bibimbap", "Quiche", "Veggie Enchilada Casserole"]),
        ("Soup", "#0EA5E9", [
            "Chicken & Dumpling Soup", "Chicken Enchilada Soup", "Crockpot Lasagna Soup",
            "Sweet Potato Lentil Soup", "White Bean & Kale", "White Bean & Barley",
        ]),
        ("Misc", "#64748B", ["Pizza", "Breakfast Braid", "Pierogi & Kielbasa", "Mac & Cheese"]),
        ("Pasta", "#EAB308", []),
    ]

    def _seed_meal_categories(self, conn: sqlite3.Connection) -> None:
        """First run only: the family's categories and their meals (names only)."""
        existing = {
            row["name"].strip().lower(): row["id"]
            for row in conn.execute("SELECT id, name FROM meal_recipes").fetchall()
        }
        for pos, (name, color, meals) in enumerate(self._SEED_CATEGORIES):
            cat_id = str(uuid.uuid4())
            conn.execute(
                "INSERT INTO meal_categories (id, name, color, position) VALUES (?, ?, ?, ?)",
                (cat_id, name, color, pos),
            )
            for meal in meals:
                rid = existing.get(meal.lower())
                if rid:
                    conn.execute(
                        "UPDATE meal_recipes SET category_id = ? WHERE id = ? AND category_id IS NULL",
                        (cat_id, rid),
                    )
                else:
                    rid = self._insert_recipe(conn, meal, [], None)
                    conn.execute("UPDATE meal_recipes SET category_id = ? WHERE id = ?", (cat_id, rid))

    def get_meal_categories(self) -> list[dict]:
        with self._connection() as conn:
            cur = conn.execute("SELECT * FROM meal_categories ORDER BY position, name")
            return [dict(row) for row in cur.fetchall()]

    def add_meal_category(self, name: str, color: str | None = None) -> str:
        with self._connection() as conn:
            pos = conn.execute("SELECT COALESCE(MAX(position), -1) + 1 FROM meal_categories").fetchone()[0]
            id_ = str(uuid.uuid4())
            conn.execute(
                "INSERT INTO meal_categories (id, name, color, position) VALUES (?, ?, ?, ?)",
                (id_, name, color, pos),
            )
            return id_

    def update_meal_category(
        self, category_id: str, name: str | None = None, color: str | None = None, position: int | None = None
    ) -> None:
        with self._connection() as conn:
            if name is not None:
                conn.execute("UPDATE meal_categories SET name = ? WHERE id = ?", (name, category_id))
            if color is not None:
                conn.execute("UPDATE meal_categories SET color = ? WHERE id = ?", (color, category_id))
            if position is not None:
                # Move to the new position and renumber the rest.
                ids = [r["id"] for r in conn.execute(
                    "SELECT id FROM meal_categories ORDER BY position, name").fetchall()]
                if category_id in ids:
                    ids.remove(category_id)
                    ids.insert(max(0, min(position, len(ids))), category_id)
                    for i, cid in enumerate(ids):
                        conn.execute("UPDATE meal_categories SET position = ? WHERE id = ?", (i, cid))

    def delete_meal_category(self, category_id: str) -> None:
        """Delete a category; its meals stay in the library, uncategorised."""
        with self._connection() as conn:
            conn.execute("UPDATE meal_recipes SET category_id = NULL WHERE category_id = ?", (category_id,))
            conn.execute("DELETE FROM meal_categories WHERE id = ?", (category_id,))

    def get_meal_recipes(self) -> list[dict]:
        with self._connection() as conn:
            cur = conn.execute("SELECT * FROM meal_recipes ORDER BY name")
            return [dict(row) for row in cur.fetchall()]

    def _insert_recipe(
        self,
        conn: sqlite3.Connection,
        name: str,
        ingredients: list[dict] | None,
        instructions: str | None,
    ) -> str:
        id_ = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        conn.execute(
            "INSERT INTO meal_recipes (id, name, created_at, instructions) VALUES (?, ?, ?, ?)",
            (id_, name, now, instructions),
        )
        self._replace_recipe_ingredients(conn, id_, ingredients or [])
        return id_

    def _replace_recipe_ingredients(
        self, conn: sqlite3.Connection, recipe_id: str, ingredients: list[dict]
    ) -> None:
        conn.execute("DELETE FROM meal_ingredients WHERE recipe_id = ?", (recipe_id,))
        for ing in ingredients:
            conn.execute(
                "INSERT INTO meal_ingredients (id, recipe_id, name, quantity, unit) VALUES (?, ?, ?, ?, ?)",
                (
                    str(uuid.uuid4()),
                    recipe_id,
                    ing.get("name", ""),
                    ing.get("quantity", ""),
                    ing.get("unit", ""),
                ),
            )

    def add_meal_recipe(
        self,
        name: str,
        ingredients: list[dict] | None = None,
        instructions: str | None = None,
        category_id: str | None = None,
    ) -> str:
        with self._connection() as conn:
            id_ = self._insert_recipe(conn, name, ingredients, instructions)
            if category_id:
                conn.execute("UPDATE meal_recipes SET category_id = ? WHERE id = ?", (category_id, id_))
            return id_

    def update_meal_recipe(
        self,
        recipe_id: str,
        name: str | None = None,
        ingredients: list[dict] | None = None,
        instructions: str | None = None,
        category_id: str | None = None,
    ) -> None:
        """Update a library meal. category_id "" clears the category. Linked planned meals pick this up automatically;
        custom versions keep their own details (and re-link if they now match)."""
        with self._connection() as conn:
            if name is not None:
                conn.execute("UPDATE meal_recipes SET name = ? WHERE id = ?", (name, recipe_id))
            if instructions is not None:
                conn.execute(
                    "UPDATE meal_recipes SET instructions = ? WHERE id = ?", (instructions, recipe_id)
                )
            if category_id is not None:
                conn.execute(
                    "UPDATE meal_recipes SET category_id = ? WHERE id = ?", (category_id or None, recipe_id)
                )
            if ingredients is not None:
                self._replace_recipe_ingredients(conn, recipe_id, ingredients)
            self._relink_matching_custom_meals(conn, recipe_id)

    def get_meal_recipe_ingredients(self, recipe_id: str) -> list[dict]:
        with self._connection() as conn:
            cur = conn.execute(
                "SELECT * FROM meal_ingredients WHERE recipe_id = ? ORDER BY rowid",
                (recipe_id,),
            )
            return [dict(row) for row in cur.fetchall()]

    def get_meal_recipes_with_ingredients(self) -> list[dict]:
        """Return recipes with an ingredients list attached (single extra query)."""
        recipes = self.get_meal_recipes()
        if not recipes:
            return recipes
        with self._connection() as conn:
            cur = conn.execute("SELECT * FROM meal_ingredients ORDER BY rowid")
            by_recipe: dict[str, list[dict]] = {}
            for row in cur.fetchall():
                item = dict(row)
                by_recipe.setdefault(item["recipe_id"], []).append(item)
        for recipe in recipes:
            recipe["ingredients"] = by_recipe.get(recipe["id"], [])
        return recipes

    def get_meal_recipe_usage(self, recipe_id: str) -> dict:
        """How many planned meals use a library meal (linked + custom versions)."""
        with self._connection() as conn:
            row = conn.execute(
                """
                SELECT COUNT(*) AS total,
                       COALESCE(SUM(CASE WHEN is_custom = 1 THEN 1 ELSE 0 END), 0) AS custom,
                       MIN(meal_date) AS first_date,
                       MAX(meal_date) AS last_date
                FROM meals WHERE meal_recipe_id = ?
                """,
                (recipe_id,),
            ).fetchone()
        return {
            "total": row["total"] or 0,
            "custom": row["custom"] or 0,
            "first_date": row["first_date"],
            "last_date": row["last_date"],
        }

    def delete_meal_recipe(self, recipe_id: str, planned_meals: str = "keep") -> None:
        """Delete a library meal.

        planned_meals="keep":   every planned meal that uses it keeps a full copy
                                of the details and becomes a one-off meal.
        planned_meals="delete": every planned meal that uses it is removed.
        """
        with self._connection() as conn:
            if planned_meals == "delete":
                conn.execute("DELETE FROM meals WHERE meal_recipe_id = ?", (recipe_id,))
            else:
                recipe = self._recipes_by_id(conn, {recipe_id}).get(recipe_id)
                if recipe is not None:
                    for row in conn.execute(
                        "SELECT id FROM meals WHERE meal_recipe_id = ? AND is_custom = 0", (recipe_id,)
                    ).fetchall():
                        self._store_meal_details(conn, row["id"], recipe, is_custom=False)
                conn.execute(
                    "UPDATE meals SET meal_recipe_id = NULL, is_custom = 0 WHERE meal_recipe_id = ?",
                    (recipe_id,),
                )
            conn.execute("DELETE FROM meal_ingredients WHERE recipe_id = ?", (recipe_id,))
            conn.execute("DELETE FROM meal_recipes WHERE id = ?", (recipe_id,))

    def get_shopping_list(self, start_date: str, end_date: str) -> list[dict]:
        """Ingredients of the meals planned in a date range.

        Each row has name, quantity, unit, meal_date, meal_type and meal_name. Uses the
        details each day actually shows (library meal, custom version or one-off meal).
        """
        rows: list[dict] = []
        for meal in self.get_meals(start_date, end_date):
            for ing in self._norm_ingredients(meal.get("ingredients")):
                rows.append(
                    {
                        **ing,
                        "meal_date": meal.get("meal_date"),
                        "meal_type": meal.get("meal_type"),
                        "meal_name": meal.get("name") or "",
                    }
                )
        rows.sort(key=lambda r: (r["name"].lower(), r["meal_date"] or ""))
        return rows

    # App settings (e.g. PIN hash)
    def get_settings(self) -> dict[str, str]:
        with self._connection() as conn:
            cur = conn.execute("SELECT key, value FROM app_settings")
            return {row[0]: row[1] for row in cur.fetchall()}

    def save_setting(self, key: str, value: str) -> None:
        with self._connection() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)",
                (key, value),
            )

    # Photos
    def add_photo(
        self,
        file_path: str,
        caption: str | None = None,
        uploaded_by: str | None = None,
    ) -> str:
        id_ = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        with self._connection() as conn:
            conn.execute(
                "INSERT INTO photos (id, file_path, caption, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?)",
                (id_, file_path, caption, uploaded_by, now),
            )
        return id_

    def get_photos(self) -> list[dict]:
        with self._connection() as conn:
            cur = conn.execute("SELECT * FROM photos ORDER BY created_at DESC")
            return [dict(row) for row in cur.fetchall()]

    def get_photo(self, photo_id: str) -> dict | None:
        with self._connection() as conn:
            cur = conn.execute("SELECT * FROM photos WHERE id = ?", (photo_id,))
            row = cur.fetchone()
            return dict(row) if row else None

    def delete_photo(self, photo_id: str) -> None:
        with self._connection() as conn:
            conn.execute("DELETE FROM photos WHERE id = ?", (photo_id,))

    # Rewards / points
    def get_points(self, member_id: str) -> int:
        with self._connection() as conn:
            cur = conn.execute(
                "SELECT COALESCE(SUM(points), 0) FROM points_log WHERE member_id = ?",
                (member_id,),
            )
            return cur.fetchone()[0] or 0

    def get_points_by_member(self) -> dict[str, int]:
        """Return points balance for every family member in two queries."""
        with self._connection() as conn:
            members = conn.execute("SELECT id FROM family_members").fetchall()
            totals = {
                row[0]: int(row[1] or 0)
                for row in conn.execute(
                    "SELECT member_id, COALESCE(SUM(points), 0) FROM points_log GROUP BY member_id"
                )
            }
            return {m[0]: totals.get(m[0], 0) for m in members}

    def add_points(self, member_id: str, points: int, reason: str, task_id: str | None = None) -> str:
        id_ = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        with self._connection() as conn:
            conn.execute("BEGIN IMMEDIATE")
            points = self._room_for_stars(conn, member_id, points)
            conn.execute(
                "INSERT INTO points_log (id, member_id, points, reason, task_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                (id_, member_id, points, reason, task_id, now),
            )
        return id_

    def get_rewards(self) -> list[dict]:
        with self._connection() as conn:
            rewards = [dict(r) for r in conn.execute("SELECT * FROM rewards ORDER BY points_required, name")]
            counts = conn.execute(
                "SELECT reward_id, member_id, COUNT(*) FROM reward_progress WHERE used = 0 "
                "GROUP BY reward_id, member_id"
            ).fetchall()
        for reward in rewards:
            reward["member_ids"] = json.loads(reward.get("member_ids") or "[]")
            reward["redeemed_by"] = json.loads(reward.get("redeemed_by") or "[]")
            reward["repeatable"] = bool(reward.get("repeatable", 1))
            reward["progress"] = {c[1]: c[2] for c in counts if c[0] == reward["id"]}
        return rewards

    def add_reward(
        self,
        name: str,
        points_required: int,
        description: str | None = None,
        icon: str | None = None,
        member_ids: list[str] | None = None,
        task_id: str | None = None,
        repeatable: bool = True,
    ) -> str:
        id_ = str(uuid.uuid4())
        with self._connection() as conn:
            conn.execute(
                "INSERT INTO rewards (id, name, points_required, description, icon, member_ids, task_id, repeatable) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (id_, name, points_required, description or "", icon,
                 json.dumps(member_ids or []), task_id or None, int(repeatable)),
            )
        return id_

    def update_reward(
        self,
        reward_id: str,
        name: str,
        points_required: int,
        icon: str | None = None,
        member_ids: list[str] | None = None,
        task_id: str | None = None,
        repeatable: bool = True,
    ) -> None:
        with self._connection() as conn:
            old = conn.execute("SELECT task_id FROM rewards WHERE id = ?", (reward_id,)).fetchone()
            if not old:
                return
            if old[0] != (task_id or None):
                # Progress belongs to the old chore.
                conn.execute("DELETE FROM reward_progress WHERE reward_id = ?", (reward_id,))
            conn.execute(
                "UPDATE rewards SET name = ?, points_required = ?, icon = ?, member_ids = ?, "
                "task_id = ?, repeatable = ? WHERE id = ?",
                (name, points_required, icon, json.dumps(member_ids or []),
                 task_id or None, int(repeatable), reward_id),
            )

    def delete_reward(self, reward_id: str) -> None:
        with self._connection() as conn:
            conn.execute("DELETE FROM reward_progress WHERE reward_id = ?", (reward_id,))
            conn.execute("DELETE FROM rewards WHERE id = ?", (reward_id,))

    def get_reward(self, reward_id: str) -> dict | None:
        with self._connection() as conn:
            cur = conn.execute("SELECT * FROM rewards WHERE id = ?", (reward_id,))
            row = cur.fetchone()
            return dict(row) if row else None

    def redeem_reward(self, member_id: str, reward_id: str) -> bool:
        """Redeem atomically; returns False if this member cannot redeem it yet."""
        with self._connection() as conn:
            conn.execute("BEGIN EXCLUSIVE")
            reward = conn.execute(
                "SELECT name, points_required, member_ids, task_id, repeatable, redeemed_by "
                "FROM rewards WHERE id = ?",
                (reward_id,),
            ).fetchone()
            if not reward:
                return False
            name, cost, members_json, task_id, repeatable, redeemed_json = tuple(reward)
            redeemed = json.loads(redeemed_json or "[]")
            if task_id:
                # Only whoever the chore belongs to can earn it.
                task = conn.execute("SELECT assignee_id FROM tasks WHERE id = ?", (task_id,)).fetchone()
                eligible = [task[0]] if task else []
            else:
                eligible = json.loads(members_json or "[]") or [
                    r[0] for r in conn.execute("SELECT id FROM family_members")
                ]
            if member_id not in eligible or (not repeatable and member_id in redeemed):
                return False

            if task_id:
                have = conn.execute(
                    "SELECT COUNT(*) FROM reward_progress WHERE reward_id = ? AND member_id = ? AND used = 0",
                    (reward_id, member_id),
                ).fetchone()[0]
            else:
                have = conn.execute(
                    "SELECT COALESCE(SUM(points), 0) FROM points_log WHERE member_id = ?", (member_id,)
                ).fetchone()[0]
            if have < cost:
                return False

            if task_id:
                conn.execute(
                    "UPDATE reward_progress SET used = 1 WHERE reward_id = ? AND member_id = ?",
                    (reward_id, member_id),
                )
            else:
                conn.execute(
                    "INSERT INTO points_log (id, member_id, points, reason, task_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                    (str(uuid.uuid4()), member_id, -cost, "Redeemed: " + name, None,
                     datetime.now(timezone.utc).isoformat()),
                )
            if not repeatable:
                redeemed.append(member_id)
                if set(eligible) <= set(redeemed):
                    # Everyone who could claim this one-off has done so.
                    conn.execute("DELETE FROM reward_progress WHERE reward_id = ?", (reward_id,))
                    conn.execute("DELETE FROM rewards WHERE id = ?", (reward_id,))
                else:
                    conn.execute(
                        "UPDATE rewards SET redeemed_by = ? WHERE id = ?", (json.dumps(redeemed), reward_id)
                    )
            return True
