"""Offline tests for the private WeChat setup tool."""
import json
import secrets
import tempfile
import unittest
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from unittest.mock import Mock, patch

import setup


class SetupTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.env = Path(directory.name) / 'runtime.env'
        self.original = 'OTHER=keep\nWECHAT_MINIPROGRAM_APPID=\nWECHAT_MINIPROGRAM_SECRET=\n'
        self.env.write_text(self.original)
        self.appid = 'wx' + secrets.token_hex(8)
        self.secret = secrets.token_hex(16)
        self.token = secrets.token_hex(24)
        self.run = Mock()
        transport = patch.object(setup.http.client, 'HTTPSConnection')
        self.conn = transport.start().return_value
        self.addCleanup(transport.stop)
        self.response = self.conn.getresponse.return_value
        self.response.status = 200
        self.response.read.return_value = json.dumps({'access_token': self.token}).encode()

    def apply(self, value, rotate=False):
        with patch('builtins.input', return_value='YES'), patch.object(setup, 'hidden', return_value=value):
            output = StringIO()
            with redirect_stdout(output):
                setup.configure_wechat(self.env, self.appid, self.run, rotate)
            self.assertNotIn(value, output.getvalue() + str(self.run.mock_calls))
            self.assertNotIn(self.token, output.getvalue() + self.env.read_text())

    def test_repeated_paste_blocked_locally(self):
        for n in (2, 3, 4):
            with self.assertRaisesRegex(SystemExit, '重复粘贴'):
                self.apply(self.secret * n)
        self.assertEqual(self.original, self.env.read_text())
        self.conn.request.assert_not_called()
        self.run.assert_not_called()

    def test_only_validated_changes_for_same_appid(self):
        self.apply(self.secret)
        self.assertEqual(self.env.stat().st_mode & 0o777, 0o600)
        self.assertFalse(json.loads(self.conn.request.call_args.kwargs['body'])['force_refresh'])
        with self.assertRaises(SystemExit):
            self.apply(secrets.token_hex(16))
        new = secrets.token_hex(16)
        self.apply(new, True)
        self.assertIn(new, self.env.read_text())
        self.assertNotIn(self.secret, self.env.read_text())
        self.assertIn('OTHER=keep', self.env.read_text())
        self.appid = 'wx' + secrets.token_hex(8)
        with self.assertRaises(SystemExit):
            self.apply(self.secret, True)

    def test_failure_does_not_overwrite_or_restart(self):
        self.response.read.return_value = json.dumps({'errcode': 40125, 'errmsg': self.secret}).encode()
        with self.assertRaisesRegex(SystemExit, '40125') as error:
            self.apply(self.secret)
        self.assertNotIn(self.secret, str(error.exception))
        self.conn.request.side_effect = TimeoutError()
        with self.assertRaises(SystemExit):
            self.apply(self.secret)
        self.assertEqual(self.original, self.env.read_text())
        self.run.assert_not_called()

    def test_failed_restart_restores_file(self):
        self.run.side_effect = [RuntimeError(), None]
        with self.assertRaisesRegex(SystemExit, '已恢复'):
            self.apply(self.secret)
        self.assertEqual(self.original, self.env.read_text())
        self.assertEqual(self.run.call_count, 2)


if __name__ == '__main__':
    unittest.main()
