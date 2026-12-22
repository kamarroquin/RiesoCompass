"""Live regression checks. Run with a temporary lovable auth-session test user.

python3 src/test/bankFeedback.cloud.py baseline
Then age only that test user's password and set its fixture organization's
validity with the Cloud data tool; run again with `expired`.
Fixture IDs are written under /tmp for explicit cleanup, never credentials.
"""
import base64
import json
import sys
import unittest
import urllib.request
from pathlib import Path

SESSION = json.loads((Path.home() / ".cache/lovable-auth/session.json").read_text())
if not SESSION.get("email", "").startswith("agent-test+"):
    raise RuntimeError("These checks require a disposable test account")
TOKEN = SESSION["access_token"]
CLAIMS = json.loads(base64.urlsafe_b64decode(TOKEN.split(".")[1] + "=="))
BASE = CLAIMS["iss"].removesuffix("/auth/v1")
FIXTURE = Path("/tmp/bank-feedback-regression.json")
KEY = "sb_publishable_ToI6xLwW2ZNXXnO-JzhqJw_dBYI7f-_"


def api(path, body=None, method=None):
    request = urllib.request.Request(
        BASE + "/rest/v1/" + path,
        data=None if body is None else json.dumps(body).encode(),
        method=method or ("GET" if body is None else "POST"),
        headers={"apikey": KEY, "Authorization": "Bearer " + TOKEN,
                 "Content-Type": "application/json", "Prefer": "return=representation"},
    )
    with urllib.request.urlopen(request) as response:
        data = response.read()
        return json.loads(data) if data else None


class Baseline(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.org = api("rpc/create_organization", {"_name": "Feedback regression fixture", "_template": "blank"})
        FIXTURE.write_text(json.dumps({"org": cls.org, "user": SESSION["user_id"]}))
        cls.area = api("areas", {"organization_id": cls.org, "name": "Department without unit"})[0]["id"]

    def test_code_less_department_reimport_is_unchanged(self):
        rows = [{"name": "Code-less procedure", "department": "Department without unit"}]
        first = api("rpc/import_procedures", {"p_rows": rows})
        self.assertEqual(first["inserted"], 1)
        second = api("rpc/import_procedures", {"p_rows": rows})
        self.assertEqual((second["inserted"], second["unchanged"]), (0, 1))

    def test_source_only_matching_and_distinct_units(self):
        rows = [{"name": "Source-only procedure", "management_unit": "Unknown unit A"},
                {"name": "Source-only procedure", "management_unit": "Unknown unit B"}]
        self.assertEqual(api("rpc/import_procedures", {"p_rows": rows})["inserted"], 2)
        second = api("rpc/import_procedures", {"p_rows": rows})
        self.assertEqual((second["inserted"], second["unchanged"]), (0, 2))


class Alerts(unittest.TestCase):
    def test_expired_user_cannot_read_or_modify_alerts(self):
        fixture = json.loads(FIXTURE.read_text())
        self.assertEqual(fixture["user"], SESSION["user_id"])
        self.assertTrue(api("rpc/password_status", {})["expired"])
        self.assertEqual(api("notifications?select=id,message"), [])
        self.assertEqual(api("notifications?id=eq." + fixture["alert"], {"read": True}, "PATCH"), [])


class ActiveAlerts(unittest.TestCase):
    def test_active_user_can_read_archive_and_restore_alert(self):
        fixture = json.loads(FIXTURE.read_text())
        path = "notifications?id=eq." + fixture["alert"]
        self.assertFalse(api("rpc/password_status", {})["expired"])
        self.assertEqual(len(api(path + "&select=id,message")), 1)
        archived = api(path, {"read": True, "archived_at": "2026-12-19T00:00:00Z"}, "PATCH")
        self.assertTrue(archived[0]["read"])
        self.assertIsNotNone(archived[0]["archived_at"])
        self.assertIsNone(api(path, {"read": False, "archived_at": None}, "PATCH")[0]["archived_at"])


if __name__ == "__main__":
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(
        {"baseline": Baseline, "active": ActiveAlerts, "expired": Alerts}[sys.argv[1]]
    )
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    sys.exit(not result.wasSuccessful())