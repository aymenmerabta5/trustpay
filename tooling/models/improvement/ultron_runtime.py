import hashlib
import json
import logging
import os
import pickle
import re
import shutil
import tempfile
import time
import uuid
from concurrent.futures import Future, ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
from typing import Any

logger = logging.getLogger(__name__)
_CHECKPOINT_ID_RE = re.compile(r"^checkpoint_(\d+)$")
_MANIFEST_CHECKPOINT_ID_RE = re.compile(r"^(?:checkpoint|ckpt)_(\d+)$")
_SHA256_RE = re.compile(r"^[0-9a-f]{64}$")


def _run_checkpoint_root(ultron_dir: Path, run_id: str) -> Path:
    root = ultron_dir / "checkpoints"
    if root.is_symlink() or not root.resolve().is_relative_to(ultron_dir.resolve()):
        raise ValueError("checkpoint directory escapes runtime state")
    if not run_id:
        return root
    reserved = {"CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$"} | {
        f"{prefix}{suffix}" for prefix in ("COM", "LPT") for suffix in "123456789¹²³"
    }
    if (
        run_id != run_id.strip()
        or run_id in {".", ".."}
        or run_id.endswith(".")
        or any(ord(char) < 32 or char in '<>:"/\\|?*' for char in run_id)
        or run_id.partition(".")[0].rstrip(" ").upper() in reserved
    ):
        raise ValueError("run_id must be a safe directory name")
    scoped = root / run_id
    if scoped.is_symlink() or not scoped.resolve().is_relative_to(root.resolve()):
        raise ValueError("run checkpoint directory escapes runtime state")
    return scoped


# Checkpoint retention: /kaggle/working is capped at ~20GB. Keeping every
# checkpoint would OOM the kernel on long GPT-2 runs. We keep the last N
# locally; older copies remain on HuggingFace if offloaded.
CHECKPOINT_KEEP_LAST = 3
MAX_PENDING_OFFLOADS = 2
CHECKPOINT_DISK_THRESHOLD_BYTES = 15 * 1024 * 1024 * 1024  # 15GB triggers pruning


def _ckpt_numeric_key(name: str) -> int:
    try:
        return int(name.split("_")[-1])
    except (ValueError, IndexError):
        return 0


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _atomic_write_bytes(path: Path, data: bytes) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=f".{path.name}.", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _atomic_write_text(path: Path, text: str) -> None:
    _atomic_write_bytes(path, text.encode("utf-8"))


def _create_manifest(ckpt_dir: Path, checkpoint_id: str, global_step: int, extra: dict | None = None) -> None:
    files = {}
    for f in sorted(ckpt_dir.iterdir()):
        if f.name in ("manifest.json", "_SUCCESS") or f.name.endswith(".tmp"):
            continue
        if f.is_file():
            files[f.name] = {"sha256": _sha256_file(f), "size": f.stat().st_size}
    manifest = {
        "checkpoint_id": checkpoint_id,
        "global_step": global_step,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "files": files,
    }
    if extra:
        manifest.update(extra)
    # Atomic: the manifest is rewritten several times per save (HF flags), and
    # a torn rewrite would make _verify_checkpoint_dir reject a good checkpoint.
    _atomic_write_text(ckpt_dir / "manifest.json", json.dumps(manifest, indent=2))
    (ckpt_dir / "_SUCCESS").touch()


def _resolve_checkpoint_path(ckpt_dir: Path, filename: str) -> Path:
    if not isinstance(filename, str) or not filename:
        raise ValueError(f"invalid checkpoint file name {filename!r}")
    rel = PurePosixPath(filename.replace("\\", "/"))
    if rel.is_absolute() or ".." in rel.parts or not rel.parts or ":" in filename:
        raise ValueError(f"unsafe checkpoint file name {filename!r}")
    root = ckpt_dir.resolve()
    target = root.joinpath(*rel.parts).resolve()
    if not target.is_relative_to(root):
        raise ValueError(f"checkpoint file escapes root: {filename!r}")
    return target


def _verify_checkpoint_dir(ckpt_dir: Path, expected_checkpoint_id: str | None = None) -> bool:
    if not (ckpt_dir / "_SUCCESS").exists():
        return False
    if not (ckpt_dir / "manifest.json").exists():
        return False
    try:
        manifest = json.loads((ckpt_dir / "manifest.json").read_text())
    except Exception:
        return False
    if not isinstance(manifest, dict):
        return False
    expected = expected_checkpoint_id or ckpt_dir.name
    expected_match = _CHECKPOINT_ID_RE.fullmatch(expected)
    if expected_match:
        manifest_match = _MANIFEST_CHECKPOINT_ID_RE.fullmatch(str(manifest.get("checkpoint_id", "")))
        expected_step = int(expected_match.group(1))
        global_step = manifest.get("global_step")
        if (
            manifest_match is None
            or int(manifest_match.group(1)) != expected_step
            or not isinstance(global_step, int)
            or isinstance(global_step, bool)
            or global_step != expected_step
        ):
            return False
    files = manifest.get("files")
    if not isinstance(files, dict) or "checkpoint.pt" not in files:
        return False
    generation = manifest.get("generation", 0)
    if type(generation) is not int or generation < 0:
        return False
    seen = set()
    for filename, info in files.items():
        try:
            f = _resolve_checkpoint_path(ckpt_dir, filename)
            normalized = f.relative_to(ckpt_dir.resolve()).as_posix()
            if normalized in seen:
                return False
            seen.add(normalized)
            if not isinstance(info, dict):
                return False
            expected_hash = info.get("sha256")
            expected_size = info.get("size")
            if not isinstance(expected_hash, str) or not _SHA256_RE.fullmatch(expected_hash):
                return False
            if not isinstance(expected_size, int) or isinstance(expected_size, bool) or expected_size < 0:
                return False
            if not f.is_file() or f.stat().st_size != expected_size:
                return False
            if _sha256_file(f) != expected_hash:
                return False
        except (OSError, TypeError, ValueError):
            return False
    return True


def _checkpoint_belongs_to_run(ckpt_dir: Path, run_id: str) -> bool:
    try:
        manifest = json.loads((ckpt_dir / "manifest.json").read_text())
    except Exception:
        return False
    if not isinstance(manifest, dict):
        return False
    expected_run_id = run_id or "default"
    owner = manifest.get("run_id")
    if owner in (None, ""):
        return expected_run_id == "default"
    return isinstance(owner, str) and owner == expected_run_id


def _checkpoint_generation(ckpt_dir: Path) -> int:
    manifest = json.loads((ckpt_dir / "manifest.json").read_text())
    generation = manifest.get("generation", 0)
    if type(generation) is not int or generation < 0:
        raise ValueError("invalid checkpoint generation")
    return generation


def _retire_checkpoint_backup(backup: Path, checkpoint_id: str, run_id: str) -> None:
    if not _verify_checkpoint_dir(backup, checkpoint_id) or not _checkpoint_belongs_to_run(backup, run_id):
        return
    try:
        shutil.rmtree(backup)
    except OSError as error:
        logger.warning("Could not remove retired checkpoint backup %s: %s", backup, error)


class UltronRun:
    def _is_master(self) -> bool:
        try:
            import torch.distributed as dist  # type: ignore

            if dist.is_available() and dist.is_initialized():
                return int(dist.get_rank()) == 0
        except Exception:
            pass
        try:
            import torch_xla.core.xla_model as xm  # type: ignore

            if hasattr(xm, "is_master_ordinal"):
                try:
                    return bool(xm.is_master_ordinal())  # type: ignore
                except Exception:
                    pass
            if hasattr(xm, "get_ordinal"):
                try:
                    return int(xm.get_ordinal()) == 0  # type: ignore
                except Exception:
                    pass
        except Exception:
            pass
        try:
            import os

            rank = os.environ.get("RANK") or os.environ.get("XRT_SHARD_ORDINAL")
            if rank is not None:
                return str(rank) == "0"
        except Exception:
            pass
        return True

    @property
    def is_master(self) -> bool:
        return self._is_master()

    def __init__(self, work_dir: str | Path = "/kaggle/working", *, run_id: str | None = None):
        self._explicit_run_id = run_id
        self.work_dir = Path(work_dir)
        self.ultron_dir = self.work_dir / ".ultron"
        self.metrics_dir = self.ultron_dir / "metrics"
        self.commands_dir = self.ultron_dir / "commands"
        self.metrics_dir.mkdir(parents=True, exist_ok=True)
        self.commands_dir.mkdir(parents=True, exist_ok=True)
        self._metrics_file = self.metrics_dir / "metrics.jsonl"
        self._events_file = self.ultron_dir / "events.jsonl"
        self._heartbeat_file = self.ultron_dir / "heartbeat.json"
        self.checkpoints_dir.mkdir(parents=True, exist_ok=True)
        self._offload_executor: ThreadPoolExecutor | None = None
        self._offload_futures: list[Future] = []
        self._pending_offloads: set[str] = set()

    @property
    def checkpoints_dir(self) -> Path:
        return _run_checkpoint_root(self.ultron_dir, self._read_runtime_config().get("run_id", ""))

    def _run_identity(self) -> dict:
        run_id = self._read_runtime_config().get("run_id", "") or "default"
        identity = {"run_id": run_id}
        launch_id = os.environ.get("ULTRON_LAUNCH_ID")
        if not launch_id:
            try:
                metadata = json.loads((self.ultron_dir / "run.json").read_text())
                if metadata.get("run_id") == run_id:
                    launch_id = metadata.get("launch_id")
            except (OSError, ValueError, TypeError):
                pass
        if launch_id:
            identity["launch_id"] = launch_id
        return identity

    def checkpoint_path(self, checkpoint_id: str) -> Path:
        if not _CHECKPOINT_ID_RE.fullmatch(checkpoint_id):
            raise ValueError("invalid checkpoint_id")
        run_id = self._read_runtime_config().get("run_id", "") or "default"
        scoped = self.checkpoints_dir / checkpoint_id
        legacy = self.ultron_dir / "checkpoints" / checkpoint_id
        candidates = [
            candidate
            for candidate in (scoped, legacy)
            if _verify_checkpoint_dir(candidate, checkpoint_id) and _checkpoint_belongs_to_run(candidate, run_id)
        ]
        return max(candidates, key=_checkpoint_generation) if candidates else scoped

    def log_metric(self, data: dict) -> None:
        if not self._is_master():
            return
        entry = {**data, "ts": datetime.now(timezone.utc).isoformat(), **self._run_identity()}
        with open(self._metrics_file, "a") as f:
            f.write(json.dumps(entry) + "\n")

    def heartbeat(self, **kwargs) -> None:
        if not self._is_master():
            return
        entry = {**kwargs, "ts": datetime.now(timezone.utc).isoformat(), **self._run_identity()}
        tmp = self._heartbeat_file.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(entry))
        tmp.replace(self._heartbeat_file)

    def should_checkpoint(self) -> bool:
        return (self.commands_dir / "checkpoint_now").exists()

    def should_stop(self) -> bool:
        triggered = (self.commands_dir / "stop_after_checkpoint").exists()
        prev = getattr(self, "_last_should_stop", None)
        self._last_should_stop = triggered
        if triggered and prev is not True:
            logger.info("Stop signal detected (stop_after_checkpoint)")
        return triggered

    def stop_reason(self) -> str | None:
        try:
            reason = (self.commands_dir / "stop_after_checkpoint").read_text().strip()
        except FileNotFoundError:
            return None
        except OSError:
            return "requested"
        return "budget_exceeded" if reason == "budget_exceeded" else "requested"

    def should_stop_immediate(self) -> bool:
        return (self.commands_dir / "stop_immediate").exists()

    def clear_stop_immediate(self) -> None:
        cmd = self.commands_dir / "stop_immediate"
        if cmd.exists():
            cmd.unlink()

    def _read_runtime_config(self) -> dict:
        cfg = {}
        for key in ("run_id", "hf_token", "hf_repo"):
            p = self.ultron_dir / key
            try:
                cfg[key] = p.read_text().strip()
            except Exception:
                cfg[key] = ""
        if self._explicit_run_id is not None:
            cfg["run_id"] = self._explicit_run_id
        elif os.environ.get("ULTRON_RUN_ID"):
            cfg["run_id"] = os.environ["ULTRON_RUN_ID"]
        return cfg

    def _prepare_hf_metadata(self, ckpt_dir: Path, checkpoint_id: str, global_step: int) -> None:
        """Write .gitattributes and README.md so the Hub repo is usable as model storage."""
        gitattributes = ckpt_dir / ".gitattributes"
        if not gitattributes.exists():
            gitattributes.write_text(
                "*.pt filter=lfs diff=lfs merge=lfs -text\n"
                "*.pth filter=lfs diff=lfs merge=lfs -text\n"
                "*.bin filter=lfs diff=lfs merge=lfs -text\n"
                "*.safetensors filter=lfs diff=lfs merge=lfs -text\n"
            )

        readme = ckpt_dir / "README.md"
        if not readme.exists():
            manifest_path = ckpt_dir / "manifest.json"
            manifest = {}
            if manifest_path.exists():
                try:
                    manifest = json.loads(manifest_path.read_text())
                except Exception as e:
                    logger.debug("Could not parse manifest for README: %s", e)
            metrics = manifest.get("metrics") or {}
            lines = [
                f"# Ultron checkpoint `{checkpoint_id}`",
                "",
                "This checkpoint was uploaded automatically by [Ultron](https://github.com/ultron-ai/ultron).",
                "",
                "## Metadata",
                "",
                f"- **checkpoint_id**: `{checkpoint_id}`",
                f"- **global_step**: `{global_step}`",
                f"- **created_at**: `{manifest.get('created_at', '')}`",
                "",
            ]
            if metrics:
                lines.extend(["## Metrics", ""])
                for k, v in metrics.items():
                    lines.append(f"- **{k}**: `{v}`")
                lines.append("")
            lines.extend(
                [
                    "## Loading",
                    "",
                    "```python",
                    "from ultron.runtime.ultron_runtime import UltronRun",
                    "run = UltronRun()",
                    f"state = run.load_checkpoint({global_step})",
                    "```",
                    "",
                ]
            )
            readme.write_text("\n".join(lines))

    def _offload_to_hf(
        self,
        checkpoint_id: str,
        ckpt_dir: Path,
        max_retries: int = 3,
        extra: dict | None = None,
    ) -> bool:
        """Upload a checkpoint directory to HuggingFace Hub (best-effort, never raises).

        Returns True if the upload succeeded, False otherwise. The caller
        persists hf_offloaded/hf_error into the manifest.
        """
        if extra is None:
            extra = {}
        owner = None
        try:
            saved_manifest = json.loads((ckpt_dir / "manifest.json").read_text())
            owner = saved_manifest.get("run_id")
            if saved_manifest.get("generation", 0):
                extra.setdefault("generation", saved_manifest["generation"])
            if isinstance(owner, str) and owner:
                extra.setdefault("run_id", owner)
        except Exception:
            pass
        last_error: Exception | None = None
        try:
            # Extract global_step early so we can rewrite manifest even when HF not configured
            try:
                global_step = int(checkpoint_id.split("_")[-1])
            except ValueError:
                global_step = 0

            cfg = self._read_runtime_config()
            token = cfg.get("hf_token", "")
            repo = cfg.get("hf_repo", "")
            run_id = cfg.get("run_id", "") or "default"
            if isinstance(owner, str) and owner and owner != run_id:
                logger.error(
                    "Refusing to offload checkpoint %s owned by run %s under configured run %s",
                    checkpoint_id,
                    owner,
                    run_id,
                )
                return False
            if not token or not repo:
                if extra is not None:
                    extra["hf_offloaded"] = False
                    extra.pop("hf_error", None)
                    try:
                        _create_manifest(ckpt_dir, checkpoint_id, global_step, extra=extra)
                    except Exception as e:
                        logger.debug("Failed to persist hf_offloaded=False for %s: %s", checkpoint_id, e)
                return False

            self._prepare_hf_metadata(ckpt_dir, checkpoint_id, global_step)
            # Re-compute manifest after adding metadata files so they are
            # integrity-checked on restore (and included in the upload). `extra`
            # must be carried through or the rewrite drops the run's metrics.
            _create_manifest(ckpt_dir, checkpoint_id, global_step, extra=extra)

            from huggingface_hub import HfApi, create_repo

            api = HfApi(token=token)
            username = api.whoami().get("name") or ""
            full_repo = repo if "/" in repo else f"{username}/{repo}"
            # Visibility: default private, allow publish via .ultron/hf_private or hf_public or hf_visibility
            private = True
            try:
                priv_file = self.ultron_dir / "hf_private"
                pub_file = self.ultron_dir / "hf_public"
                vis_file = self.ultron_dir / "hf_visibility"
                if pub_file.exists():
                    private = False
                elif priv_file.exists():
                    txt = priv_file.read_text().strip().lower()
                    private = txt not in ("0", "false", "public", "no")
                elif vis_file.exists():
                    txt = vis_file.read_text().strip().lower()
                    private = txt != "public"
            except Exception:
                private = True
            create_repo(full_repo, private=private, exist_ok=True, token=token)
            path_in_repo = f"{run_id}/{checkpoint_id}"

            for attempt in range(1, max_retries + 1):
                try:
                    api.upload_folder(
                        folder_path=str(ckpt_dir),
                        path_in_repo=path_in_repo,
                        repo_id=full_repo,
                        repo_type="model",
                        commit_message=f"checkpoint {checkpoint_id} (run {run_id})",
                    )
                    break
                except Exception as e:
                    last_error = e
                    logger.warning("HF offload attempt %d/%d failed for %s: %s", attempt, max_retries, checkpoint_id, e)
                    if attempt < max_retries:
                        time.sleep(0.5 * (2 ** (attempt - 1)))
            else:
                logger.error("HF offload failed after %d attempts for %s: %s", max_retries, checkpoint_id, last_error)
                if extra is not None:
                    extra["hf_offloaded"] = False
                    extra["hf_error"] = str(last_error)[:500] if last_error else "unknown error"
                    try:
                        _create_manifest(ckpt_dir, checkpoint_id, global_step, extra=extra)
                    except Exception as e2:
                        logger.debug("Failed to persist hf_error for %s: %s", checkpoint_id, e2)
                return False

            # Success: persist hf_offloaded=True
            if extra is not None:
                extra["hf_offloaded"] = True
                extra.pop("hf_error", None)
                try:
                    _create_manifest(ckpt_dir, checkpoint_id, global_step, extra=extra)
                except Exception as e2:
                    logger.debug("Failed to persist hf_offloaded=True for %s: %s", checkpoint_id, e2)

            entry = {
                "ts": datetime.now(timezone.utc).isoformat(),
                "event": "checkpoint_offloaded",
                "checkpoint_id": checkpoint_id,
                "repo": full_repo,
                "path_in_repo": path_in_repo,
            }
            with open(self._events_file, "a") as f:
                f.write(json.dumps(entry) + "\n")
            logger.info("Offloaded checkpoint %s to %s/%s", checkpoint_id, full_repo, path_in_repo)
            # Keep only last 3 on HF (like local) — prevents 100GB bloat on long FineWeb runs
            try:
                self._prune_old_hf_checkpoints(api, full_repo, run_id, keep=3)
            except Exception as e:
                logger.debug("HF prune after offload failed for %s: %s", checkpoint_id, e)
            return True
        except Exception as e:
            last_error = e
            logger.warning("HF offload failed for %s: %s", checkpoint_id, e)
            if extra is not None:
                extra["hf_offloaded"] = False
                extra["hf_error"] = str(e)[:500]
                try:
                    # global_step may not be defined if exception before it; compute fallback
                    try:
                        gs = int(checkpoint_id.split("_")[-1])
                    except ValueError:
                        gs = 0
                    _create_manifest(ckpt_dir, checkpoint_id, gs, extra=extra)
                except Exception as e2:
                    logger.debug("Failed to persist hf_error in exception path for %s: %s", checkpoint_id, e2)
            return False

    def _prune_old_hf_checkpoints(self, api, repo_id: str, run_id: str, keep: int = 3) -> None:
        """Keep last `keep` HF checkpoints for this run_id, delete older."""
        try:
            files = api.list_repo_files(repo_id)  # type: ignore
            ckpts = sorted(
                {f.split("/")[1] for f in files if f.startswith(f"{run_id}/checkpoint_") and len(f.split("/")) > 1},
                key=_ckpt_numeric_key,
            )
            if len(ckpts) <= keep:
                return
            to_delete = ckpts[:-keep]
            for ckpt in to_delete:
                prefix = f"{run_id}/{ckpt}"
                # Try folder delete first (newer hub), fallback to file deletes
                try:
                    # Newer huggingface_hub supports delete_folder
                    if hasattr(api, "delete_folder"):
                        api.delete_folder(path_in_repo=prefix, repo_id=repo_id, repo_type="model")  # type: ignore
                        logger.info("Pruned old HF checkpoint folder %s/%s", repo_id, prefix)
                        continue
                except Exception:
                    pass
                # Fallback: delete each file under prefix
                for f in [x for x in files if x.startswith(prefix + "/")]:
                    try:
                        api.delete_file(path_in_repo=f, repo_id=repo_id, repo_type="model")  # type: ignore
                    except Exception:
                        pass
                logger.info("Pruned old HF checkpoint %s/%s (files)", repo_id, prefix)
        except Exception as e:
            logger.debug("HF prune failed for %s: %s", repo_id, e)

    @staticmethod
    def restore_from_hf(
        checkpoint_id: str,
        run_id: str = "",
        work_dir: str | Path = "/kaggle/working",
        *,
        revision: str | None = None,
        expected_generation: int | None = None,
    ) -> Path | None:
        """Download a checkpoint from HuggingFace into the local checkpoints dir and verify it."""
        if not _CHECKPOINT_ID_RE.fullmatch(str(checkpoint_id)):
            logger.warning("HF restore rejected invalid checkpoint id %r", checkpoint_id)
            return None
        work_dir = Path(work_dir)
        ultron_dir = work_dir / ".ultron"
        rid = run_id or "default"
        dest = _run_checkpoint_root(ultron_dir, run_id) / checkpoint_id
        for candidate in (dest, ultron_dir / "checkpoints" / checkpoint_id):
            if (
                _verify_checkpoint_dir(candidate)
                and _checkpoint_belongs_to_run(candidate, rid)
                and (expected_generation is None or _checkpoint_generation(candidate) >= expected_generation)
            ):
                return candidate
        token = ""
        repo = ""
        for key, p in (("hf_token", ultron_dir / "hf_token"), ("hf_repo", ultron_dir / "hf_repo")):
            try:
                val = p.read_text().strip()
            except Exception:
                val = ""
            if key == "hf_token":
                token = val
            else:
                repo = val
        if not token or not repo:
            return None
        try:
            from huggingface_hub import HfApi, snapshot_download

            api = HfApi(token=token)
            username = api.whoami().get("name") or ""
            full_repo = repo if "/" in repo else f"{username}/{repo}"
            if not revision or not re.fullmatch(r"[0-9a-f]{40,64}", revision):
                revision = api.model_info(full_repo, revision=revision or "main").sha
            if not isinstance(revision, str) or not re.fullmatch(r"[0-9a-f]{40,64}", revision):
                raise ValueError("HF checkpoint revision could not be pinned")

            local_dir = Path(tempfile.mkdtemp(prefix="_hf_download_", dir=ultron_dir))
            try:
                local = snapshot_download(
                    repo_id=full_repo,
                    revision=revision,
                    token=token,
                    local_dir=str(local_dir),
                    allow_patterns=[f"{rid}/{checkpoint_id}/*"],
                )
                src = Path(local) / rid / checkpoint_id
                if not src.exists():
                    logger.warning("HF restore: checkpoint %s/%s not found in repo %s", rid, checkpoint_id, full_repo)
                    return None

                if not _verify_checkpoint_dir(src) or not _checkpoint_belongs_to_run(src, rid):
                    logger.warning("HF restore: checkpoint %s verification failed", checkpoint_id)
                    return None
                if expected_generation is not None and _checkpoint_generation(src) != expected_generation:
                    raise ValueError("HF checkpoint generation differs from the pinned candidate")
                dest.parent.mkdir(parents=True, exist_ok=True)
                nonce = uuid.uuid4().hex
                staging = dest.with_name(f".{dest.name}.{nonce}.restore")
                backup = dest.with_name(f".{dest.name}.{nonce}.backup")
                try:
                    shutil.copytree(src, staging)
                    if not _verify_checkpoint_dir(staging, checkpoint_id) or not _checkpoint_belongs_to_run(
                        staging, rid
                    ):
                        logger.warning("HF restore: checkpoint %s verification failed", checkpoint_id)
                        return None
                    had_existing = dest.exists()
                    if had_existing:
                        dest.replace(backup)
                    try:
                        staging.replace(dest)
                    except BaseException:
                        if had_existing and backup.exists() and not dest.exists():
                            backup.replace(dest)
                        raise
                    _retire_checkpoint_backup(backup, checkpoint_id, rid)
                finally:
                    shutil.rmtree(staging, ignore_errors=True)
                logger.info("Restored checkpoint %s from %s/%s/%s", checkpoint_id, full_repo, rid, checkpoint_id)
                return dest
            finally:
                shutil.rmtree(local_dir, ignore_errors=True)
        except Exception as e:
            logger.warning("HF restore failed for %s: %s", checkpoint_id, e)
            return None

    def mark_checkpoint(self, checkpoint_id: str) -> None:
        if not self._is_master():
            return
        entry = {
            "ts": datetime.now(timezone.utc).isoformat(),
            "event": "checkpoint",
            "checkpoint_id": checkpoint_id,
            **self._run_identity(),
        }
        with open(self._events_file, "a") as f:
            f.write(json.dumps(entry) + "\n")
        cmd = self.commands_dir / "checkpoint_now"
        if cmd.exists():
            cmd.unlink()

    def clear_stop(self) -> None:
        cmd = self.commands_dir / "stop_after_checkpoint"
        if cmd.exists():
            cmd.unlink()

    def checkpoint_interval(self) -> int:
        """Steps between automatic checkpoints. Set via ``.ultron/checkpoint_interval``
        (pushed by start_run from config ``checkpoint_interval_steps``); default 200."""
        try:
            return max(1, int((self.ultron_dir / "checkpoint_interval").read_text().strip()))
        except Exception:
            return 200

    def checkpoint_due(self, step: int) -> bool:
        """True when `step` lands on the periodic checkpoint cadence."""
        interval = self.checkpoint_interval()
        return step > 0 and step % interval == 0

    def _finish_checkpoint_offload(self, checkpoint_id: str, ckpt_dir: Path, step: int, extra: dict) -> bool:
        hf_offloaded = False
        try:
            hf_offloaded = self._offload_to_hf(checkpoint_id, ckpt_dir, extra=extra)
        except Exception as e:
            extra["hf_error"] = str(e)[:500]
            logger.warning("HF offload wrapper failed for %s: %s", checkpoint_id, e)
        extra["hf_offloaded"] = bool(hf_offloaded)
        if not hf_offloaded and extra.get("hf_error"):
            extra["hf_error"] = str(extra["hf_error"])[:500]
        else:
            extra.pop("hf_error", None)
        try:
            _create_manifest(ckpt_dir, checkpoint_id, step, extra=extra)
        except Exception as e:
            logger.warning("Failed to rewrite manifest with hf_offloaded flag for %s: %s", checkpoint_id, e)
        logger.info("Saved checkpoint %s at step %d (hf_offloaded=%s)", checkpoint_id, step, hf_offloaded)
        self._pending_offloads.discard(checkpoint_id)
        try:
            self.prune_old_checkpoints(keep=CHECKPOINT_KEEP_LAST, require_offloaded=True)
        except Exception as e:
            logger.debug("Checkpoint pruning failed for %s: %s", checkpoint_id, e)
        try:
            self.prune_if_disk_pressure()
        except Exception as e:
            logger.debug("Disk-pressure pruning failed: %s", e)
        return hf_offloaded

    def wait_for_offloads(self) -> None:
        """Wait for background Hub uploads before a final process exit."""
        futures, self._offload_futures = self._offload_futures, []
        for future in futures:
            try:
                future.result()
            except Exception as e:
                logger.warning("Background checkpoint offload failed: %s", e)
        if self._offload_executor is not None:
            self._offload_executor.shutdown(wait=True)
            self._offload_executor = None

    def _wait_for_offload_capacity(self) -> None:
        self._offload_futures = [future for future in self._offload_futures if not future.done()]
        while len(self._offload_futures) >= MAX_PENDING_OFFLOADS:
            future = self._offload_futures.pop(0)
            try:
                future.result()
            except Exception as e:
                logger.warning("Background checkpoint offload failed: %s", e)
            self._offload_futures = [future for future in self._offload_futures if not future.done()]

    def save_checkpoint(
        self, step: int, state: dict, metrics: dict | None = None, *, replace_existing: bool = False
    ) -> str:
        if not self._is_master():
            return f"checkpoint_{step:06d}"
        checkpoint_id = f"checkpoint_{step:06d}"
        ckpt_dir = self.checkpoints_dir / checkpoint_id
        runtime_config = self._read_runtime_config()
        run_id = runtime_config.get("run_id", "") or "default"
        if (
            not replace_existing
            and _verify_checkpoint_dir(ckpt_dir, checkpoint_id)
            and _checkpoint_belongs_to_run(ckpt_dir, run_id)
        ):
            logger.info("Checkpoint %s already saved for run %s; reusing it", checkpoint_id, run_id)
            self.mark_checkpoint(checkpoint_id)
            return checkpoint_id

        if replace_existing:
            self.wait_for_offloads()
        else:
            self._wait_for_offload_capacity()
        previous = self.checkpoint_path(checkpoint_id)
        generation = (
            _checkpoint_generation(previous) + 1 if replace_existing and _verify_checkpoint_dir(previous) else 0
        )
        payload = pickle.dumps(state)
        if self._checkpoints_disk_usage_bytes() + len(payload) > CHECKPOINT_DISK_THRESHOLD_BYTES:
            self.wait_for_offloads()
            self.prune_old_checkpoints(keep=1, protected={checkpoint_id} if replace_existing else None)
        if shutil.disk_usage(self.work_dir).free < len(payload):
            raise RuntimeError("Insufficient checkpoint space; the previous verified checkpoint was retained")

        extra: dict[str, Any] = {}
        if generation:
            extra["generation"] = generation
        if run_id != "default":
            extra["run_id"] = run_id
        if metrics:
            extra["metrics"] = metrics

        if replace_existing:
            staging = ckpt_dir.with_name(f".{checkpoint_id}.{uuid.uuid4().hex}.staging")
            backup = ckpt_dir.with_name(f".{checkpoint_id}.{uuid.uuid4().hex}.backup")
            staging.mkdir(parents=True)
            try:
                _atomic_write_bytes(staging / "checkpoint.pt", payload)
                _create_manifest(staging, checkpoint_id, step, extra=extra)
                if not _verify_checkpoint_dir(staging, checkpoint_id) or not _checkpoint_belongs_to_run(
                    staging, run_id
                ):
                    raise RuntimeError("Final checkpoint generation failed verification")
                had_existing = ckpt_dir.exists()
                if had_existing:
                    ckpt_dir.replace(backup)
                try:
                    staging.replace(ckpt_dir)
                except BaseException:
                    if had_existing and backup.exists() and not ckpt_dir.exists():
                        backup.replace(ckpt_dir)
                    raise
                _retire_checkpoint_backup(backup, checkpoint_id, run_id)
            finally:
                shutil.rmtree(staging, ignore_errors=True)
        else:
            if ckpt_dir.exists():
                ckpt_dir.replace(ckpt_dir.with_name(f".{checkpoint_id}.{uuid.uuid4().hex}.backup"))
            ckpt_dir.mkdir(parents=True, exist_ok=True)
            _atomic_write_bytes(ckpt_dir / "checkpoint.pt", payload)
            _create_manifest(ckpt_dir, checkpoint_id, step, extra=extra)

        self.mark_checkpoint(checkpoint_id)
        async_enabled = os.environ.get("ULTRON_ASYNC_OFFLOAD", "1").strip().lower() not in {
            "0",
            "false",
            "no",
            "off",
        }
        can_offload = bool(runtime_config.get("hf_token") and runtime_config.get("hf_repo"))
        if async_enabled and can_offload:
            extra["hf_offloaded"] = False
            _create_manifest(ckpt_dir, checkpoint_id, step, extra=extra)
            if self._offload_executor is None:
                self._offload_executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="ultron-hf")
            self._pending_offloads.add(checkpoint_id)
            self._offload_futures = [future for future in self._offload_futures if not future.done()]
            self._offload_futures.append(
                self._offload_executor.submit(
                    self._finish_checkpoint_offload,
                    checkpoint_id,
                    ckpt_dir,
                    step,
                    dict(extra),
                )
            )
        else:
            self._finish_checkpoint_offload(checkpoint_id, ckpt_dir, step, extra)
        return checkpoint_id

    def load_checkpoint(self, step: int) -> dict:
        checkpoint_id = f"checkpoint_{step:06d}"
        ckpt_dir = self.checkpoint_path(checkpoint_id)
        if not ckpt_dir.exists():
            legacy = self.ultron_dir / "checkpoints" / checkpoint_id
            if legacy.exists() and not _checkpoint_belongs_to_run(
                legacy, self._read_runtime_config().get("run_id", "") or "default"
            ):
                run_id = self._read_runtime_config().get("run_id", "") or "default"
                raise RuntimeError(f"checkpoint {checkpoint_id} does not belong to run {run_id}")
            raise FileNotFoundError(f"checkpoint {checkpoint_id} not found")
        if not _verify_checkpoint_dir(ckpt_dir):
            logger.warning("Checkpoint %s verification failed", checkpoint_id)
            raise RuntimeError(f"checkpoint {checkpoint_id} verification failed")
        run_id = self._read_runtime_config().get("run_id", "") or "default"
        if not _checkpoint_belongs_to_run(ckpt_dir, run_id):
            logger.warning("Checkpoint %s does not belong to run %s", checkpoint_id, run_id)
            raise RuntimeError(f"checkpoint {checkpoint_id} does not belong to run {run_id}")

        logger.info("Loading checkpoint %s at step %d", checkpoint_id, step)
        logger.warning(
            "Deserializing checkpoint %s via pickle.loads; integrity verified via SHA-256 in _verify_checkpoint_dir. "
            "Only load checkpoints from trusted sources (your own HF repo / local disk).",
            checkpoint_id,
        )
        return pickle.loads((ckpt_dir / "checkpoint.pt").read_bytes())

    def _hf_checkpoint_versions(self) -> list[dict]:
        cfg = self._read_runtime_config()
        token, repo, run_id = cfg.get("hf_token", ""), cfg.get("hf_repo", ""), cfg.get("run_id", "") or "default"
        if not token or not repo:
            return []
        from huggingface_hub import HfApi, snapshot_download

        api = HfApi(token=token)
        full_repo = repo if "/" in repo else f"{api.whoami()['name']}/{repo}"
        revision = api.model_info(full_repo, revision="main").sha
        if not isinstance(revision, str) or not re.fullmatch(r"[0-9a-f]{40,64}", revision):
            raise ValueError("HF checkpoint revision could not be pinned")
        directory = Path(tempfile.mkdtemp(prefix="_hf_manifests_", dir=self.ultron_dir))
        try:
            downloaded = Path(
                snapshot_download(
                    repo_id=full_repo,
                    revision=revision,
                    token=token,
                    local_dir=str(directory),
                    allow_patterns=[f"{run_id}/checkpoint_*/manifest.json", f"{run_id}/checkpoint_*/_SUCCESS"],
                )
            )
            versions = []
            for candidate in (downloaded / run_id).glob("checkpoint_*"):
                if not _CHECKPOINT_ID_RE.fullmatch(candidate.name) or not (candidate / "_SUCCESS").exists():
                    continue
                try:
                    manifest = json.loads((candidate / "manifest.json").read_text())
                    match = _MANIFEST_CHECKPOINT_ID_RE.fullmatch(str(manifest.get("checkpoint_id", "")))
                    step = _ckpt_numeric_key(candidate.name)
                    if (
                        not match
                        or int(match.group(1)) != step
                        or type(manifest.get("global_step")) is not int
                        or manifest["global_step"] != step
                        or not _checkpoint_belongs_to_run(candidate, run_id)
                    ):
                        continue
                    versions.append(
                        {
                            "checkpoint_id": candidate.name,
                            "generation": _checkpoint_generation(candidate),
                            "revision": revision,
                        }
                    )
                except (OSError, ValueError, TypeError, AttributeError):
                    continue
            return sorted(
                versions, key=lambda item: (_ckpt_numeric_key(item["checkpoint_id"]), item["generation"]), reverse=True
            )
        finally:
            shutil.rmtree(directory, ignore_errors=True)

    def _try_restore_latest_from_hf(self, minimum_step: int = -1, minimum_generation: int = 0) -> str | None:
        try:
            run_id = self._read_runtime_config().get("run_id", "") or "default"
            for candidate in self._hf_checkpoint_versions():
                latest = candidate["checkpoint_id"]
                if (_ckpt_numeric_key(latest), candidate["generation"]) <= (minimum_step, minimum_generation):
                    break
                try:
                    dest = UltronRun.restore_from_hf(
                        latest,
                        run_id=run_id,
                        work_dir=str(self.work_dir),
                        revision=candidate["revision"],
                        expected_generation=candidate["generation"],
                    )
                    if dest and dest.exists():
                        return latest
                except Exception as e:
                    logger.warning("Skipping unusable HF checkpoint %s: %s", latest, e)
        except Exception:
            return None
        return None

    def load_latest_checkpoint(self) -> dict | None:
        run_id = self._read_runtime_config().get("run_id", "") or "default"
        roots = {self.checkpoints_dir, self.ultron_dir / "checkpoints"}
        checkpoints = {
            path.name
            for root in roots
            if root.exists()
            for path in root.iterdir()
            if _CHECKPOINT_ID_RE.fullmatch(path.name)
            and _verify_checkpoint_dir(path)
            and _checkpoint_belongs_to_run(path, run_id)
        }
        restored = None
        if not checkpoints:
            restored = self._try_restore_latest_from_hf()
        elif self._is_master():
            latest = max(checkpoints, key=_ckpt_numeric_key)
            restored = self._try_restore_latest_from_hf(
                minimum_step=_ckpt_numeric_key(latest),
                minimum_generation=_checkpoint_generation(self.checkpoint_path(latest)),
            )
        if restored:
            try:
                ckpt_dir = self.checkpoint_path(restored)
                if _verify_checkpoint_dir(ckpt_dir) and _checkpoint_belongs_to_run(ckpt_dir, run_id):
                    checkpoints.add(restored)
            except Exception:
                pass
        if checkpoints:
            return self.load_checkpoint(_ckpt_numeric_key(max(checkpoints, key=_ckpt_numeric_key)))
        if os.environ.get("ULTRON_REQUIRE_CHECKPOINT") == "1":
            raise RuntimeError("Recovery requires a verified checkpoint; refusing a silent fresh start")
        return None

    @staticmethod
    def _is_offloaded(ckpt_dir: Path) -> bool:
        """True if the checkpoint's manifest records a successful HF upload."""
        try:
            manifest = json.loads((ckpt_dir / "manifest.json").read_text())
            return bool(manifest.get("hf_offloaded"))
        except Exception:
            return False

    def prune_old_checkpoints(
        self, keep: int = CHECKPOINT_KEEP_LAST, require_offloaded: bool = False, protected: set[str] | None = None
    ) -> list[str]:
        """Keep only the newest `keep` local checkpoints, deleting oldest.

        With ``require_offloaded=True`` a checkpoint is deleted only when its
        HF copy exists — otherwise it is the last copy and is preserved.
        Disk-pressure pruning calls this with ``require_offloaded=False``.
        Returns list of deleted checkpoint IDs.
        """
        try:
            if not self.checkpoints_dir.exists():
                return []
            dirs = sorted(
                (
                    d.name
                    for d in self.checkpoints_dir.iterdir()
                    if d.is_dir()
                    and _CHECKPOINT_ID_RE.fullmatch(d.name)
                    and _checkpoint_belongs_to_run(d, self._read_runtime_config().get("run_id", "") or "default")
                ),
                key=_ckpt_numeric_key,
            )
            if len(dirs) <= keep:
                return []
            to_delete = dirs[:-keep]
            newest_verified = next(
                (name for name in reversed(dirs) if _verify_checkpoint_dir(self.checkpoints_dir / name)), None
            )
            deleted: list[str] = []
            for name in to_delete:
                if name == newest_verified or name in (protected or set()):
                    continue
                p = self.checkpoints_dir / name
                if name in self._pending_offloads:
                    logger.info("Keeping checkpoint %s while its HF upload is pending", name)
                    continue
                if require_offloaded and not self._is_offloaded(p):
                    logger.info(
                        "Keeping non-offloaded checkpoint %s locally (HF copy missing); "
                        "disk-pressure pruning will reclaim it if space runs out",
                        name,
                    )
                    continue
                try:
                    shutil.rmtree(p)
                    deleted.append(name)
                except Exception as e:
                    logger.debug("Failed to prune checkpoint %s: %s", name, e)
            if deleted:
                logger.info("Pruned old local checkpoints, kept last %d: %s", keep, deleted)
            return deleted
        except Exception as e:
            logger.debug("prune_old_checkpoints failed: %s", e)
            return []

    def _checkpoints_disk_usage_bytes(self) -> int:
        total = 0
        try:
            if not self.checkpoints_dir.exists():
                return 0
            for ckpt in self.checkpoints_dir.iterdir():
                if ckpt.is_dir():
                    for f in ckpt.rglob("*"):
                        if f.is_file():
                            try:
                                total += f.stat().st_size
                            except Exception:
                                pass
        except Exception:
            pass
        return total

    def get_disk_usage_via_du(self) -> int | None:
        """Return du -sb size of ultron_dir via subprocess (best-effort)."""
        try:
            import subprocess

            result = subprocess.run(
                ["du", "-sb", str(self.ultron_dir)],
                capture_output=True,
                text=True,
                timeout=5,
            )
            if result.returncode == 0 and result.stdout:
                return int(result.stdout.split()[0])
        except Exception as e:
            logger.debug("du check failed: %s", e)
        return None

    def prune_if_disk_pressure(self, threshold_bytes: int = CHECKPOINT_DISK_THRESHOLD_BYTES) -> list[str]:
        """Prune old local checkpoints if disk usage exceeds threshold (15GB).

        Checks both computed file sizes and `du -sb` for accuracy, then prunes
        oldest checkpoints to stay within limit. HF copies are never deleted.
        """
        try:
            usage = self._checkpoints_disk_usage_bytes()
            du_usage = self.get_disk_usage_via_du()
            if du_usage is not None:
                usage = max(usage, du_usage)
            if usage <= threshold_bytes:
                return []
            logger.warning(
                "Disk usage %d bytes exceeds threshold %d, pruning old checkpoints",
                usage,
                threshold_bytes,
            )
            # Prune to keep only CHECKPOINT_KEEP_LAST; if still over, prune more aggressively
            deleted = self.prune_old_checkpoints(keep=CHECKPOINT_KEEP_LAST, require_offloaded=False)
            # Recheck after first prune; if still over threshold and more than 1 remains, keep 1
            new_usage = self._checkpoints_disk_usage_bytes()
            du2 = self.get_disk_usage_via_du()
            if du2 is not None:
                new_usage = max(new_usage, du2)
            if new_usage > threshold_bytes:
                extra = self.prune_old_checkpoints(keep=1, require_offloaded=False)
                for name in extra:
                    if name not in deleted:
                        deleted.append(name)
            return deleted
        except Exception as e:
            logger.debug("prune_if_disk_pressure failed: %s", e)
            return []
