"""Minimal Ultron runtime integration. Replace do_step with application work."""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

from ultron_runtime import UltronRun


def do_step(step: int, state: dict) -> dict:
    return {**state, "step": step, "completed_items": state.get("completed_items", 0) + 1}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--steps", type=int, default=10)
    parser.add_argument("--resume", action="store_true")
    args = parser.parse_args()
    run = UltronRun(work_dir=os.environ.get("ULTRON_WORK_DIR", "."))
    state = run.load_latest_checkpoint() if args.resume else None
    state = state or {"step": 0, "completed_items": 0}
    initial_step = int(state["step"])
    status = "completed"
    try:
        for step in range(initial_step + 1, args.steps + 1):
            if run.should_stop_immediate():
                status = "stopped"
                break
            state = do_step(step, state)
            run.heartbeat(step=step)
            run.log_metric({"step": step, "completed_items": state["completed_items"]})
            if run.checkpoint_due(step) or run.should_checkpoint() or run.should_stop():
                run.save_checkpoint(step, state)
            if run.should_stop():
                status = "stopped"
                break
        run.save_checkpoint(int(state["step"]), state)
        destination = Path(os.environ.get("ULTRON_WORK_DIR", ".")) / "result.json"
        temporary = destination.with_suffix(".json.tmp")
        temporary.write_text(json.dumps({"status": status, **state}) + "\n", encoding="utf-8")
        temporary.replace(destination)
    finally:
        run.wait_for_offloads()


if __name__ == "__main__":
    main()
