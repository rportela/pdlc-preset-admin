from fastapi.testclient import TestClient

from app import main
from app.storage import ItemStore


def test_reference_contract_flow_and_errors(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "store", ItemStore(str(tmp_path)))
    web_dist = tmp_path / "web"
    web_dist.mkdir()
    (web_dist / "index.html").write_text('<div id="root"></div>', encoding="utf-8")
    monkeypatch.setenv("WEB_DIST", str(web_dist))
    client = TestClient(main.app, raise_server_exceptions=False)

    created = client.post("/api/items", json={"name": "  A item  "})
    assert created.status_code == 201
    assert created.json()["name"] == "A item"
    assert created.json()["description"] is None
    assert created.headers["location"] == f"/api/items/{created.json()['id']}"

    assert client.get("/api/items?q=a%20ITEM").json()["total"] == 1
    assert client.get(f"/api/items/{created.json()['id']}").json()["name"] == "A item"
    assert client.get("/api/items/missing").json()["error"] == "not_found"
    assert client.get("/api/not-found").json()["error"] == "not_found"
    assert client.get("/api/items?pageSize=101").json()["fields"]["pageSize"]
    assert client.get("/api/items?fail=1&pageSize=101").status_code == 500

    unsupported = client.post("/api/items", content="name", headers={"content-type": "text/plain"})
    assert unsupported.status_code == 415
    assert unsupported.json()["error"] == "unsupported_media_type"

    whitespace = client.post("/api/items", json={"name": "   "})
    assert whitespace.status_code == 422
    assert whitespace.json()["fields"]["name"] == "Informe o nome"

    assert client.get("/unknown/deep/link").status_code == 200
    assert "<div id=\"root\"></div>" in client.get("/unknown/deep/link").text
