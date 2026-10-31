from __future__ import annotations

import json
import os
import tempfile
import threading
from datetime import timezone
from pathlib import Path
from urllib.parse import urlparse
from uuid import uuid4

import duckdb


_local_lock = threading.RLock()


def _item(row: tuple) -> dict:
    created_at = row[3]
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    return {"id": row[0], "name": row[1], "description": row[2], "createdAt": created_at}


class ItemStore:
    """DuckDB for local storage and immutable Parquet snapshots with a GCS CAS manifest."""

    def __init__(self, storage_url: str | None = None):
        self.storage_url = storage_url or os.environ.get("STORAGE_URL", ".storage")
        self.is_gcs = self.storage_url.startswith("gs://")
        if self.is_gcs:
            parsed = urlparse(self.storage_url)
            self.bucket_name = parsed.netloc
            self.prefix = parsed.path.strip("/")
            from google.cloud import storage

            self.bucket = storage.Client().bucket(self.bucket_name)
            self.manifest_name = "/".join(part for part in (self.prefix, "manifest.json") if part)
        else:
            self.root = Path(self.storage_url.removeprefix("file://")).resolve()
            self.root.mkdir(parents=True, exist_ok=True)
            self.db_path = self.root / "items.duckdb"
            with duckdb.connect(str(self.db_path)) as connection:
                connection.execute("""CREATE TABLE IF NOT EXISTS items (
                    id VARCHAR PRIMARY KEY,
                    name VARCHAR NOT NULL,
                    description VARCHAR,
                    created_at TIMESTAMP NOT NULL
                )""")

    def list_items(self, q: str | None, page: int, page_size: int) -> dict:
        if not self.is_gcs:
            with _local_lock, duckdb.connect(str(self.db_path), read_only=True) as connection:
                where = "WHERE contains(lower(name), lower(?))" if q else ""
                params = [q] if q else []
                total = connection.execute(f"SELECT count(*) FROM items {where}", params).fetchone()[0]
                rows = connection.execute(
                    f"SELECT id, name, description, created_at FROM items {where} ORDER BY created_at DESC, id ASC LIMIT ? OFFSET ?",
                    [*params, page_size, (page - 1) * page_size],
                ).fetchall()
            return {"items": [_item(row) for row in rows], "total": total, "page": page, "pageSize": page_size}

        rows = self._gcs_rows()
        if q:
            needle = q.casefold()
            rows = [row for row in rows if needle in row["name"].casefold()]
        rows.sort(key=lambda row: (-row["createdAt"].timestamp(), row["id"]))
        start = (page - 1) * page_size
        return {"items": rows[start : start + page_size], "total": len(rows), "page": page, "pageSize": page_size}

    def get_item(self, item_id: str) -> dict | None:
        if not self.is_gcs:
            with _local_lock, duckdb.connect(str(self.db_path), read_only=True) as connection:
                row = connection.execute(
                    "SELECT id, name, description, created_at FROM items WHERE id = ?", [item_id]
                ).fetchone()
            return _item(row) if row else None
        return next((row for row in self._gcs_rows() if row["id"] == item_id), None)

    def create_item(self, name: str, description: str | None) -> dict:
        from datetime import datetime, timezone

        item = {"id": uuid4().hex, "name": name, "description": description, "createdAt": datetime.now(timezone.utc)}
        if not self.is_gcs:
            with _local_lock, duckdb.connect(str(self.db_path)) as connection:
                connection.execute(
                    "INSERT INTO items VALUES (?, ?, ?, ?)",
                    [item["id"], item["name"], item["description"], item["createdAt"].replace(tzinfo=None)],
                )
            return item

        object_name = "/".join(part for part in (self.prefix, "objects", f"{item['id']}.parquet") if part)
        with tempfile.TemporaryDirectory() as temp_dir:
            parquet_path = Path(temp_dir) / "item.parquet"
            with duckdb.connect() as connection:
                connection.execute("CREATE TABLE item (id VARCHAR, name VARCHAR, description VARCHAR, created_at TIMESTAMP)")
                connection.execute("INSERT INTO item VALUES (?, ?, ?, ?)", [item["id"], name, description, item["createdAt"].replace(tzinfo=None)])
                connection.execute(f"COPY item TO '{parquet_path.as_posix()}' (FORMAT PARQUET)")
            self.bucket.blob(object_name).upload_from_filename(str(parquet_path), if_generation_match=0)

        from google.api_core.exceptions import PreconditionFailed

        for _ in range(5):
            manifest, generation = self._read_manifest()
            manifest["objects"].append(object_name)
            blob = self.bucket.blob(self.manifest_name)
            try:
                blob.upload_from_string(json.dumps(manifest), content_type="application/json", if_generation_match=generation)
                return item
            except PreconditionFailed:
                continue
        raise RuntimeError("manifest update conflicted five times")

    def _read_manifest(self) -> tuple[dict, int]:
        from google.api_core.exceptions import NotFound, PreconditionFailed

        blob = self.bucket.blob(self.manifest_name)
        for _ in range(5):
            try:
                blob.reload()
            except NotFound:
                return {"version": 1, "objects": []}, 0
            generation = int(blob.generation)
            try:
                payload = blob.download_as_bytes(if_generation_match=generation)
                return json.loads(payload), generation
            except PreconditionFailed:
                continue
        raise RuntimeError("manifest changed five times while being read")

    def _gcs_rows(self) -> list[dict]:
        manifest, _ = self._read_manifest()
        if not manifest["objects"]:
            return []
        with tempfile.TemporaryDirectory() as temp_dir:
            paths = []
            for index, object_name in enumerate(manifest["objects"]):
                path = Path(temp_dir) / f"{index}.parquet"
                self.bucket.blob(object_name).download_to_filename(str(path))
                paths.append(path.as_posix().replace("'", "''"))
            files = ", ".join(f"'{path}'" for path in paths)
            with duckdb.connect() as connection:
                rows = connection.execute(
                    f"SELECT id, name, description, created_at FROM read_parquet([{files}])"
                ).fetchall()
        return [_item(row) for row in rows]
