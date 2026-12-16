"""Real process restart verification; never print credentials or cookies."""
import secrets
import subprocess
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
PWSH = r"C:\Program Files\PowerShell\7\pwsh.exe"
ORIGIN = "http://127.0.0.1:3000"
BASE = "http://127.0.0.1:8000"


def command(script: str, *args: str):
    subprocess.run(
        [PWSH, "-NoLogo", "-NoProfile", "-NonInteractive", "-File", str(ROOT / "scripts" / script), *args],
        cwd=ROOT, check=True, timeout=180,
    )


with httpx.Client(base_url=BASE, headers={"Origin": ORIGIN}, timeout=15, trust_env=False) as client:
    response = client.post("/api/v1/auth/register", json={
        "email": f"restart-{secrets.token_hex(8)}@example.com",
        "name": "持久化验收账户", "password": secrets.token_urlsafe(24),
    })
    assert response.status_code == 200, "Account creation failed"
    user_id = response.json()["id"]
    cookie = client.cookies.get("bcp_session")
    response = client.post("/api/v1/workspaces", json={"name": "持久化验收工作区", "kind": "client"})
    assert response.status_code == 200, "Workspace creation failed"
    workspace_id = response.json()["id"]
    command("stop.ps1")
    command("start.ps1", "-VerificationDatabase")
    me = client.get("/api/v1/auth/me")
    assert me.status_code == 200 and me.json()["id"] == user_id, "Session did not survive process restart"
    workspace = client.get(f"/api/v1/workspaces/{workspace_id}")
    assert workspace.status_code == 200 and workspace.json()["name"] == "持久化验收工作区", "Workspace data did not persist"
    assert client.post("/api/v1/auth/logout").status_code == 200
    client.cookies.set("bcp_session", cookie)
    assert client.get("/api/v1/auth/me").status_code == 401, "Revoked session replay was accepted"
    print("PASS: real API/web restart preserves workspace and session; logout revokes replay.")
