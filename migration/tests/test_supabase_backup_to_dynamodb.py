import gzip
import importlib.util
import json
import sys
import tempfile
import unittest
from argparse import Namespace
from pathlib import Path

MODULE = Path(__file__).parents[1] / "supabase_backup_to_dynamodb.py"
SPEC = importlib.util.spec_from_file_location("importer", MODULE)
importer = importlib.util.module_from_spec(SPEC)
assert SPEC and SPEC.loader
sys.modules[SPEC.name] = importer
SPEC.loader.exec_module(importer)


class FakeDynamo:
    def __init__(self): self.calls = []
    def batch_write_item(self, **kwargs): self.calls.append(kwargs); return {"UnprocessedItems": {}}


class FakeS3:
    def __init__(self): self.objects = []
    def put_object(self, **kwargs): self.objects.append(kwargs)


FIXTURE = '''COPY auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at, id) FROM stdin;
google-sub\tu1\t{}\tgoogle\t\\N\t\\N\t\\N\ti1
email-user\tu2\t{}\temail\t\\N\t\\N\t\\N\ti2
\\.
COPY public.songs (id, title, artist, raw_content, parsed_content, ug_tab_id, source_url, created_at) FROM stdin;
s1\tA\\tSong\tThe\\nBand\t[C] hello\\n\t[{"type":"section"}]\t42\thttps://x/song\t2026-01-01
\\.
COPY public.playlists (id, user_id, name, kind, created_at, updated_at) FROM stdin;
p1\tu1\tLiked\tliked\t2026-01-01\t2026-01-01
\\.
COPY public.playlist_items (playlist_id, song_id, added_at) FROM stdin;
p1\ts1\t2026-01-01
\\.
COPY auth.users (id, encrypted_password) FROM stdin;
u1\tsecret
\\.
COPY public.vault_secrets (id, secret) FROM stdin;
bad\tbad
\\.
'''


class CopyDecoderTests(unittest.TestCase):
    def test_duplicate_chord_shape_writes_merge_observations(self):
        first = importer.Write("ChordShapes", {"shapeId": "same", "seen_count": 2, "first_seen_at": "2026-01-03", "last_seen_at": "2026-01-05", "source_url": "first"}, "chord_shape_catalog", 4)
        later = importer.Write("ChordShapes", {"shapeId": "same", "seen_count": 7, "first_seen_at": "2026-01-01", "last_seen_at": "2026-01-07", "source_url": "later"}, "chord_shape_catalog", 9)

        merged = importer.merge_chord_shape_writes(first, later)

        self.assertEqual(merged.item["seen_count"], 9)
        self.assertEqual(merged.item["first_seen_at"], "2026-01-01")
        self.assertEqual(merged.item["last_seen_at"], "2026-01-07")
        self.assertEqual(merged.item["source_url"], "first")
        self.assertEqual(merged.row_number, 9)

    def test_escapes_and_allowlist(self):
        rows = list(importer.iter_copy_rows(FIXTURE.splitlines(keepends=True)))
        self.assertEqual([row[1] for row in rows], ["identities", "identities", "songs", "playlists", "playlist_items"])
        self.assertEqual(rows[2][3]["title"], "A\tSong")
        self.assertEqual(rows[2][3]["artist"], "The\nBand")
        self.assertIsNone(importer.unescape_copy_field(r"\N"))

    def test_apply_writes_idempotent_keys_and_s3(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory); backup = root / "tiny.sql.gz"
            with gzip.open(backup, "wt", encoding="utf-8") as handle: handle.write(FIXTURE)
            args = Namespace(backup=backup, migration_id="test", checkpoint=root / "check.json", report=root / "report.json", s3_bucket="bucket", region=None, profile=None, content_version=2, apply=True, fail_fast=True)
            ddb, s3 = FakeDynamo(), FakeS3()
            report = importer.import_backup(args, dynamo_client=ddb, s3_client=s3)
            self.assertFalse(report["failures"])
            self.assertGreaterEqual(report["dynamodb_writes"]["Songs"], 1)
            self.assertEqual(s3.objects[0]["Key"], "songs/s1/v2.json.gz")
            writes = [item for call in ddb.calls for values in call["RequestItems"].values() for item in values]
            records = [write["PutRequest"]["Item"] for write in writes]
            if importer.TypeSerializer:
                from boto3.dynamodb.types import TypeDeserializer
                deserializer = TypeDeserializer()
                records = [
                    {key: deserializer.deserialize(value) for key, value in record.items()}
                    for record in records
                ]
            self.assertTrue(any(record.get("songId") == "s1" and record.get("contentKey") == "songs/s1/v2.json.gz" for record in records))
            self.assertTrue(any(record.get("userId") == "google-sub" and record.get("songId") == "s1" for record in records))
            # A second run starts at the checkpoint and produces no duplicate writes.
            second = importer.import_backup(args, dynamo_client=FakeDynamo(), s3_client=FakeS3())
            self.assertEqual(second["dynamodb_writes"], {})
            self.assertEqual(json.loads((root / "check.json").read_text())["cursors"]["songs"], 1)

    def test_dry_run_does_not_consume_apply_checkpoint(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory); backup = root / "tiny.sql.gz"
            with gzip.open(backup, "wt", encoding="utf-8") as handle: handle.write(FIXTURE)
            base = dict(backup=backup, migration_id="test", checkpoint=root / "check.json", report=root / "report.json", s3_bucket="bucket", region=None, profile=None, content_version=2, fail_fast=True)
            dry = importer.import_backup(Namespace(**base, apply=False))
            self.assertGreater(dry["dynamodb_writes"]["Songs"], 0)
            self.assertFalse((root / "check.json").exists())
            applied = importer.import_backup(Namespace(**base, apply=True), dynamo_client=FakeDynamo(), s3_client=FakeS3())
            self.assertGreater(applied["dynamodb_writes"]["Songs"], 0)


if __name__ == "__main__":
    unittest.main()
