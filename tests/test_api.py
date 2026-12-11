"""FastAPI uçları: sözleşme, girdi doğrulama ve güvenlik (TestClient).

Model ve rasterlar (data/, outputs/models/) yoksa testler atlanır.
"""
import pytest

from config import MODELS_DIR, DATA_PROCESSED

pytestmark = pytest.mark.skipif(
    not (MODELS_DIR / "best_model.pt").exists()
    or not (DATA_PROCESSED / "susceptibility_pinn.tif").exists(),
    reason="eğitilmiş model / işlenmiş rasterlar yok",
)


@pytest.fixture(scope="module")
def client():
    from fastapi.testclient import TestClient
    from backend.main import app
    with TestClient(app) as c:
        yield c


def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok"}


def test_predict_point_contract_and_pga_monotone(client):
    body = {"slope": 35, "elevation": 1200, "aspect": 180, "litho_id": 11}
    ps = [client.post("/api/predict/point", json={**body, "pga": g}).json()["p"]
          for g in (0.1, 0.4, 0.8)]
    assert all(0.0 <= p <= 1.0 for p in ps)
    assert ps[0] <= ps[1] + 0.01 <= ps[2] + 0.02      # fizik-yolu kısıtı: PGA ↑ ⇒ P ↓ olmaz


def test_saturation_does_not_lower_risk(client):
    body = {"slope": 30, "elevation": 1200, "aspect": 180, "litho_id": 11, "pga": 0.4}
    dry = client.post("/api/predict/point", json={**body, "saturation": 0.0}).json()
    wet = client.post("/api/predict/point", json={**body, "saturation": 1.0}).json()
    assert wet["ky"] < dry["ky"]
    assert wet["p"] >= dry["p"] - 0.01


def test_flat_ground_no_displacement(client):
    r = client.post("/api/predict/point",
                    json={"slope": 0, "elevation": 800, "aspect": 180, "litho_id": 11, "pga": 0.5}).json()
    assert r["ky"] > 0.1 and r["dn_cm"] == 0.0


@pytest.mark.parametrize("payload", [
    {"slope": 30, "litho_id": 11, "pga": 0.4, "saturation": 1.5},
    {"slope": 95, "litho_id": 11, "pga": 0.4},
    {"slope": 30, "litho_id": 99, "pga": 0.4},
    {"slope": 30, "litho_id": 11, "pga": -1},
])
def test_predict_point_rejects_invalid_input(client, payload):
    assert client.post("/api/predict/point", json=payload).status_code == 422


def test_critical_pga_sweep(client):
    r = client.post("/api/predict/critical-pga",
                    json={"slope": 40, "litho_id": 11, "pga_min": 0.05, "pga_max": 1.5}).json()
    assert len(r["pga"]) == len(r["prob"]) == 30
    if r["critical_pga"] is not None:
        assert 0.05 <= r["critical_pga"] <= 1.5


@pytest.mark.parametrize("url", ["/api/predict/critical-pga", "/api/predict/newmark-curves"])
def test_sweep_rejects_inverted_range(client, url):
    r = client.post(url, json={"slope": 30, "litho_id": 11, "pga_min": 1.0, "pga_max": 0.5})
    assert r.status_code == 422


def test_newmark_curves_threshold_crossing(client):
    r = client.post("/api/predict/newmark-curves", json={"slope": 40, "litho_id": 11}).json()
    for k, dn_key in (("critical_pga_jibson", "dn_jibson_cm"),
                      ("critical_pga_ambraseys", "dn_ambraseys_cm")):
        c = r[k]
        if c is not None:
            assert r[dn_key][r["pga"].index(c)] >= r["dn_threshold_cm"]


def test_map_point_in_study_area(client):
    r = client.get("/api/map/point", params={"lat": 37.5, "lon": 37.2}).json()
    assert r["in_bounds"] and r["slope"] > 0 and 1 <= r["litho_id"] <= 27


def test_map_point_validation_and_out_of_area(client):
    assert client.get("/api/map/point", params={"lat": 999, "lon": 37}).status_code == 422
    r = client.get("/api/map/point", params={"lat": 0.0, "lon": 0.0}).json()
    assert r["in_bounds"] is False


def test_figure_whitelist_blocks_traversal(client):
    assert client.get("/api/figures/shap_summary").status_code == 200
    for name in ("..%2Fconfig", "config"):
        assert client.get(f"/api/figures/{name}").status_code == 404
    # normalize edilen yol (/etc/passwd) proje dışı dosya döndürmemeli
    r = client.get("/api/figures/..%2F..%2Fetc%2Fpasswd")
    assert "root:" not in r.text and "PROJECT_ROOT" not in r.text


def test_unknown_layer_404(client):
    assert client.get("/api/map/layer/notalayer.png").status_code == 404


def test_results_endpoints(client):
    for url in ("/api/results/summary", "/api/results/benchmark", "/api/results/critical-pga"):
        assert client.get(url).status_code == 200


def test_polygon_classes(client):
    d = client.get("/api/results/polygon-classes").json()
    assert len(d["rows"]) == 2596
    assert {r["trigger_class"] for r in d["rows"]} <= {1, 2, 3, 4}
    assert sum(c["n"] for c in d["summary"]["classes"].values()) == 2596


def test_inventory_unknown_id_404(client):
    assert client.get("/api/inventory/__yok__").status_code == 404


def test_spa_deep_link_serves_index_when_built(client):
    from config import PROJECT_ROOT
    if not (PROJECT_ROOT / "frontend" / "dist" / "index.html").exists():
        pytest.skip("frontend build yok")
    r = client.get("/results")
    assert r.status_code == 200 and "<div id=\"root\"" in r.text
    assert client.get("/assets/yok.js").status_code == 404
    assert client.get("/api/yok").status_code == 404
