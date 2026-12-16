import importlib.util
import unittest
import json
import tempfile
from unittest.mock import patch
from pathlib import Path

spec = importlib.util.spec_from_file_location('c_demo', Path(__file__).with_name('c-demo-api.py'))
demo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(demo)

class SafetyTests(unittest.TestCase):
    def test_public_refused_before_database(self):
        for schema in ('public', '', 'test_public', 'test_' + 'a'*32 + ';DROP SCHEMA public'):
            with self.assertRaises(ValueError):
                demo.assert_schema(schema)

    def test_only_random_test_schema(self):
        demo.assert_schema('test_' + 'a'*32)

    def test_initialize_refuses_public_before_engine_creation(self):
        # Load the DB module before mocking the factory, avoiding a cached mock import.
        from app.db import Database
        with tempfile.TemporaryDirectory() as directory:
            target=Path(directory)/'fixture'
            target.touch()
            with patch.object(demo,'CONFIG',target),patch.object(demo,'safe_directory'),patch.object(demo,'load_config',return_value={'schema':'public'}),patch('sqlalchemy.create_engine') as engine:
                with self.assertRaises(ValueError):
                    demo.initialize('not-even-a-valid-dsn')
                engine.assert_not_called()

    def test_malicious_config_rejected(self):
        for c in ({}, {'schema':'public'}, {'version':1,'instance':'a'*32,'schema':'public','apiBase':'http://127.0.0.1:9052','webOrigin':'http://localhost:9051','accounts':{}}):
            with self.assertRaises(ValueError):
                demo.validate_config(c)

    def test_hardlinked_secret_is_not_read(self):
        with tempfile.TemporaryDirectory() as directory:
            source=Path(directory)/'source'
            target=Path(directory)/'fixture'
            source.write_text('{}')
            target.hardlink_to(source)
            with patch.object(demo,'CONFIG',target),patch.object(demo,'safe_directory'),patch.object(demo,'private_acl') as acl:
                with self.assertRaises(ValueError):
                    demo.load_config()
                acl.assert_not_called()

    def test_resume_checks_isolation_and_hashes(self):
        if not demo.CONFIG.exists():
            self.skipTest('Live fixture has not been initialized')
        from sqlalchemy import text
        from app.db import Database
        from app.models import User
        from app.security import verify_password
        import os
        if 'DATABASE_URL' not in os.environ:
            self.skipTest('DATABASE_URL environment required for real PG check')
        c=demo.load_config()
        database=Database(os.environ['DATABASE_URL'],schema=c['schema'])
        try:
            with database.sessions() as session:
                self.assertEqual(session.execute(text('SELECT current_schema()')).scalar_one(),c['schema'])
                self.assertEqual(session.execute(text('SELECT fingerprint FROM c_demo_fixture')).scalar_one(),demo.fingerprint(c))
                for a in c['accounts'].values():
                    user=session.get(User,demo.UUID(a['userId']))
                    self.assertTrue(user.password_hash != a['password'])
                    self.assertTrue(verify_password(user.password_hash,a['password']))
        finally:
            database.engine.dispose()

if __name__ == '__main__':
    unittest.main()
