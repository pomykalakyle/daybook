"""Exercise the same headless interface used by the task collector."""

import json
import os
import subprocess
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path


def day(offset):
    return (date.today() + timedelta(days=offset)).isoformat()


def task(key, **overrides):
    return dict(
        id=key,
        title="Refresh the exhibit",
        next="Review the lighting plan",
        reason="Visitors would miss the new exhibit.",
        urgencyReason="The gallery has no opening date yet.",
        effortReason="Move the lights to the marked spots.",
        source="Gallery team",
        impact=3,
        urgency=1,
        effort=2,
    ) | overrides


class StoreTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.directory = Path(folder.name) / "private"

    def invoke(self, *changes, succeeds=True):
        result = subprocess.run(
            [binary, "apply" if changes else "list", "--json"],
            input=json.dumps(changes),
            text=True,
            capture_output=True,
            env=dict(os.environ, DAYBOOK_DIR=str(self.directory)),
            timeout=5,
        )
        if succeeds:
            self.assertEqual(result.returncode, 0, result.stderr)
            return json.loads(result.stdout)
        self.assertEqual(result.returncode, 1)
        self.assertTrue(result.stderr)
        self.assertEqual(result.stdout, "")

    def test_deadlines_and_effort(self):
        output = self.invoke(
            task("alarm", impact=1, effort=5, urgency=5),
            task("labels", impact=1, effort=1, due=day(1)),
            task("inspection", impact=5, effort=5, due=day(3)),
            task("permit", impact=4, urgency=4, effort=5),
            task("contract", impact=5, urgency=3, effort=4),
            task("email", impact=3, urgency=3, effort=2),
            task("booking", impact=3, urgency=4, effort=3),
            task("schedule", impact=3, urgency=4, effort=4, due=day(1)),
            task("display", impact=2, urgency=2, effort=2, due=day(12)),
            task("guide", impact=2, urgency=2, effort=1),
            task("placards", impact=1, effort=1, due=day(0)),
            task("report", effort=3, available=day(4), due=day(16)),
        )
        self.assertEqual(
            [(r["id"], r["urgency"], r["score"]) for r in output],
            [("alarm", 5, 5), ("inspection", 4, 20), ("permit", 4, 16),
             ("contract", 3, 15), ("email", 3, 13.5), ("booking", 4, 12),
             ("schedule", 4, 12), ("placards", 4, 8), ("labels", 4, 8),
             ("guide", 2, 8), ("display", 2, 6), ("report", 1, 3)],
        )
        self.assertEqual(output[-1]["status"], "later")
        self.assertEqual(self.invoke(), output)
        self.assertEqual(self.directory.stat().st_mode & 0o077, 0)
        self.assertEqual((self.directory / "tasks.json").stat().st_mode & 0o077, 0)

    def test_ratings_need_distinct_explanations(self):
        draft = task("signs")
        for key in ("reason", "urgencyReason", "effortReason"):
            self.invoke({k: v for k, v in draft.items() if k != key}, succeeds=False)
            self.invoke(draft | {key: " "}, succeeds=False)
        self.invoke(draft | {"urgencyReason": " " + draft["reason"].upper()}, succeeds=False)
        original = self.invoke(draft)
        for rating in ("impact", "urgency", "effort"):
            self.invoke({"id": "signs", "revision": 1, rating: 4}, succeeds=False)
        self.assertEqual(self.invoke(), original)
        (updated,) = self.invoke({"id": "signs", "revision": 1, "urgency": 5,
                                  "urgencyReason": "Guests are entering the wrong room now."})
        self.assertEqual(updated["urgency"], 5)
        self.assertEqual(updated["reason"], draft["reason"])

    def test_goal_survives_completion_until_explicit_resolution(self):
        goal = "Open the gallery"
        self.invoke(task("venue", goal="  Open   the\tgallery "), task("lighting"))
        self.invoke({"id": "venue", "revision": 1, "status": "done"})
        saved = {row["id"]: row for row in self.invoke()}
        self.assertEqual(saved["venue"]["goal"], goal)
        self.assertNotIn("goal", saved["lighting"])
        steps = self.invoke({"id": "lighting", "revision": 1, "goal": goal})
        self.assertEqual({row["id"]: row["goal"] for row in steps}, {"venue": goal, "lighting": goal})
        event = "The gallery opened to visitors"
        resolved = self.invoke(
            {"id": "venue", "revision": 2, "goal": None, "event": event},
            {"id": "lighting", "revision": 2, "status": "done", "goal": None, "event": event},
        )
        self.assertEqual(len(resolved), 2)
        for row in resolved:
            self.assertNotIn("goal", row)
            self.assertEqual(row["status"], "done")
            self.assertEqual(row["history"][0]["text"], event)
            self.assertEqual(row["history"][-1]["text"], "Added")

    def test_goal_requires_a_short_name(self):
        original = self.invoke(task("venue", goal="x" * 200))
        for goal in ("", " \t ", "First\nSecond", "First\rSecond", "x" * 201, 1):
            with self.subTest(goal=goal):
                self.invoke({"id": "venue", "revision": 1, "goal": goal}, succeeds=False)
        self.assertEqual(self.invoke(), original)

    def test_scheduled_tasks_need_a_start_date(self):
        self.invoke(task("lights", status="later", due=day(3)), succeeds=False)
        self.invoke(task("lights", status="later", available="invalid"), succeeds=False)
        self.invoke(task("lights", status="waiting"))
        (scheduled,) = self.invoke({"id": "lights", "revision": 1, "status": "later", "available": day(2)})
        self.assertEqual(scheduled["status"], "later")
        self.assertEqual(scheduled["history"][0]["text"], "Scheduled")
        self.invoke({"id": "lights", "revision": 2, "available": None}, succeeds=False)
        self.assertEqual(self.invoke(), [scheduled])
        (active,) = self.invoke({"id": "lights", "revision": 2, "available": day(0)})
        self.assertEqual(active["status"], "open")
        (past,) = self.invoke({"id": "lights", "revision": 3, "available": day(-1)})
        self.assertEqual(past["status"], "open")

    def test_reject_undated_schedule_on_read(self):
        self.invoke(task("lights", status="later", available=day(1)))
        path = self.directory / "tasks.json"
        records = json.loads(path.read_text())
        del records["lights"]["available"]
        path.write_text(json.dumps(records))
        self.invoke(succeeds=False)
        self.invoke(task("frames"), succeeds=False)
        self.assertEqual(json.loads(path.read_text()), records)

    def test_recurring_completion_and_correction(self):
        self.invoke(task("filters", available=day(-2), due=day(1), repeatDays=14))
        done = {"id": "filters", "revision": 1, "status": "done", "event": "Replaced filter"}
        (future,) = self.invoke(done)
        self.assertEqual(future["status"], "later")
        self.assertEqual((future["available"], future["due"]), (day(12), day(15)))
        self.assertTrue(future["canUndo"])
        self.invoke(done | {"revision": 2}, succeeds=False)
        (opened,) = self.invoke({"id": "filters", "revision": 2, "status": "open"})
        self.assertEqual((opened["available"], opened["due"]), (day(-2), day(1)))
        self.assertEqual(opened["status"], "open")
        self.assertFalse(opened["canUndo"])
        self.assertEqual([e["text"] for e in opened["history"]], ["Reopened", "Replaced filter", "Added"])
        self.invoke({"id": "filters", "revision": 3, "status": "done"})
        (active,) = self.invoke({"id": "filters", "revision": 4, "available": day(0)})
        self.assertEqual(active["status"], "open")

    def test_same_task_two_writers_and_stale_batch(self):
        self.invoke(task("lighting"))
        edits = [
            {"id": "lighting", "revision": 1, "status": status}
            for status in ("done", "dismissed")
        ]

        def write(edit):
            result = subprocess.run(
                [binary, "apply"], input=json.dumps([edit]), text=True, capture_output=True,
                env=dict(os.environ, DAYBOOK_DIR=str(self.directory)), timeout=5,
            )
            return result.returncode

        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sorted(pool.map(write, edits)), [0, 1])
        (saved,) = self.invoke()
        self.assertEqual(saved["revision"], 2)
        self.invoke(task("frames"), edits[0], succeeds=False)
        self.invoke({"id": "lighting", "status": "open"}, succeeds=False)
        self.invoke(task("extra", link="file:///tmp/gallery"), succeeds=False)
        self.assertEqual(self.invoke({"id": "lighting", "revision": 2, "status": saved["status"]}), [saved])

    def test_do_not_overwrite_damaged_store(self):
        self.invoke(task("storage"))
        path = self.directory / "tasks.json"
        path.write_text('{"storage":')
        self.invoke(task("frames"), succeeds=False)
        self.assertEqual(path.read_text(), '{"storage":')


if __name__ == "__main__":
    binary = sys.argv.pop(1)
    unittest.main()
