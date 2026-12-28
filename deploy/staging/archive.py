"""Consistent SQLite snapshots (files are rows), encrypted before off-host storage."""
import contextlib
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tarfile
import tempfile
import time
import uuid

NAMES = ("xorus.sqlite", "runtime.sqlite")


def require(ok):
    if not ok:
        raise ValueError("archive invariant failed")


@contextlib.contextmanager
def database(path, mode="ro"):
    with contextlib.closing(sqlite3.connect(path.as_uri() + "?mode=" + mode, uri=True, timeout=10)) as db:
        yield db


def verify(folder):
    for name in NAMES:
        with database(folder / name) as db:
            require(db.execute("PRAGMA integrity_check").fetchall() == [("ok",)])
            tables = ("private_stage_v1", "users", "ledger", "files", "file_chunks") if name == NAMES[0] else ("_rf_do_meta",)
            for table in tables:
                db.execute("SELECT 1 FROM " + table + " LIMIT 1")


def backup(source, vault, cert):
    require(vault.is_dir() and vault != source and source not in vault.parents and vault not in source.parents)
    require(not (vault.stat().st_mode & 0o077))
    name = time.strftime("stage-%Y%m%dT%H%M%SZ-", time.gmtime()) + uuid.uuid4().hex + ".cms"
    partial = vault / (name + ".partial")
    with tempfile.TemporaryDirectory() as work:
        folder = Path(work)
        # Pin both read snapshots under a short writer lock. Copy through separate
        # connections so SQLite backup never waits on its own write transaction.
        with database(source / NAMES[0], "rw") as lock, contextlib.ExitStack() as stack:
            lock.execute("ATTACH DATABASE ? AS runtime", ((source / NAMES[1]).as_uri()+"?mode=rw",))
            lock.execute("BEGIN IMMEDIATE")
            readers = [stack.enter_context(database(source / n)) for n in NAMES]
            for reader in readers:
                reader.execute("BEGIN")
                reader.execute("SELECT count(*) FROM sqlite_master").fetchone()
            lock.rollback()
            for reader, n in zip(readers, NAMES):
                with database(folder / n, "rwc") as dst:
                    reader.backup(dst)
        verify(folder)
        archive = folder / "stage.tar"
        with tarfile.open(archive, "w") as tar:
            for n in NAMES:
                tar.add(folder / n, arcname=n)
        try:
            subprocess.run(["openssl", "cms", "-encrypt", "-binary", "-aes-256-gcm", "-outform", "DER",
                            "-in", archive, "-out", partial, cert], check=True, stderr=subprocess.DEVNULL)
            with partial.open("rb") as f:
                os.fsync(f.fileno())
            partial.rename(vault / name)
        finally:
            partial.unlink(missing_ok=True)
    print(name)


def restore(archive, dest, key):
    # No in-place extraction or overwrite. Keep unrelated paths and links out.
    require(not dest.exists() and not dest.is_symlink())
    with tempfile.TemporaryDirectory(dir=dest.parent) as work:
        folder = Path(work)
        tarpath = folder / "stage.tar"
        subprocess.run(["openssl", "cms", "-decrypt", "-binary", "-inform", "DER",
                        "-inkey", key, "-in", archive, "-out", tarpath], check=True, stderr=subprocess.DEVNULL)
        with tarfile.open(tarpath, "r:") as tar:
            require(tar.getnames() == list(NAMES))
            for member in tar:
                require(member.isfile())
                with tar.extractfile(member) as src, (folder / member.name).open("xb") as dst:
                    shutil.copyfileobj(src, dst)
        tarpath.unlink()
        verify(folder)
        with database(folder / NAMES[0], "rw") as db:
            with db:
                for table in ("sessions", "mfa_codes", "email_challenges", "pw_resets", "tg_auth"):
                    db.execute("DELETE FROM " + table)
        verify(folder)
        require(not dest.exists())
        folder.rename(dest)
    print("restored and checked")


if __name__ == "__main__":
    os.umask(0o077)
    try:
        action, src, dst, credential = sys.argv[1:]
        require(not Path(dst).is_symlink())
        {"backup":backup, "restore":restore}[action](Path(src).resolve(strict=True), Path(dst).resolve(),
                                                  Path(credential).resolve(strict=True))
    except Exception:
        sys.exit("archive operation failed")
