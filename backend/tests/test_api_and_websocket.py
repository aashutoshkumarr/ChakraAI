from fastapi.testclient import TestClient

from backend.app.main import create_app


def test_full_interview_lifecycle_and_evaluation_report(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{(tmp_path / 'test.db').as_posix()}")
    # Reset cached settings & engine for isolated temp DB
    from backend.app.core.config import get_settings
    from backend.app.database import db as db_mod

    get_settings.cache_clear()
    db_mod._engine = None
    db_mod._session_factory = None

    app = create_app()
    with TestClient(app) as client:
        health = client.get("/api/v1/health")
        assert health.status_code == 200
        assert health.json()["ok"] is True

        # Upload resume & JD
        res_doc = client.post(
            "/api/v1/documents/resumes/text",
            json={"filename": "candidate.txt", "text": "3 years experience. Skills: React, Python, MongoDB. Built real-time API."},
        )
        assert res_doc.status_code == 200
        resume_id = res_doc.json()["id"]

        jd_doc = client.post(
            "/api/v1/documents/jds",
            json={"title": "Senior Backend Engineer", "company": "Chakra", "text": "Requires Python, PostgreSQL, Docker, Redis."},
        )
        assert jd_doc.status_code == 200
        jd_id = jd_doc.json()["id"]

        # Create personalized interview
        iv = client.post(
            "/api/v1/interviews",
            json={
                "mode": "mock",
                "interview_type": "technical",
                "role": "Backend Engineer",
                "company": "Chakra",
                "resume_id": resume_id,
                "jd_id": jd_id,
            },
        )
        assert iv.status_code == 200
        interview_id = iv.json()["id"]
        assert "Python" in iv.json()["candidate_profile"]["matching_skills"]
        assert "Docker" in iv.json()["candidate_profile"]["missing_or_unverified_skills"]

        # Real-time WebSocket session: start -> candidate answer -> barge-in -> finish
        with client.websocket_connect(f"/ws/interview/{interview_id}") as ws:
            init_ev = ws.receive_json()
            assert init_ev["type"] == "session.state"

            ws.send_json({"type": "session.start", "payload": {}})
            opening = ws.receive_json()
            assert opening["type"] == "response.completed"
            assert len(opening["payload"]["reply"]) > 20

            ws.send_json({"type": "audio.barge_in", "payload": {}})
            cancelled = ws.receive_json()
            assert cancelled["type"] == "response.cancelled"

            ws.send_json(
                {
                    "type": "transcript.final",
                    "payload": {
                        "text": "First I would use Redis sliding window counters with O(1) hash map lookups to keep latency under 10ms.",
                        "provider": "built-in",
                    },
                }
            )
            processing_ev = ws.receive_json()
            assert processing_ev["type"] == "session.state"
            reply_ev = ws.receive_json()
            assert reply_ev["type"] == "response.completed"
            assert reply_ev["payload"]["turn_id"] == 1

        # Finish & compile rubric report
        fin = client.post(f"/api/v1/interviews/{interview_id}/finish")
        assert fin.status_code == 200
        report = fin.json()["report"]
        assert report["overall_score"] >= 50
        assert report["technical_accuracy"] >= 50
        assert len(report["strengths"]) >= 1
        assert len(report["improvements"]) >= 1

        reports_list = client.get("/api/v1/reports")
        assert reports_list.status_code == 200
        assert len(reports_list.json()) >= 1
        assert len(report["criteria_breakdown"]["turn_evidence"]) == 1
        assert "Redis" in report["criteria_breakdown"]["turn_evidence"][0]["candidate_answer"]

        # Live criteria customization recalculates report cleanly from actual transcript
        recalc = client.post(
            f"/api/v1/interviews/{interview_id}/evaluate",
            json={
                "evaluation_criteria": [
                    {"id": "technical_accuracy", "label": "Technical Accuracy", "weight": 40, "enabled": True},
                    {"id": "architecture_scalability", "label": "System Design & Scalability", "weight": 35, "enabled": True},
                    {"id": "redis_depth", "label": "Redis & Latency Depth", "weight": 25, "enabled": True, "keywords": ["redis", "latency", "10ms"]},
                ]
            },
        )
        assert recalc.status_code == 200
        updated_rep = recalc.json()["report"]
        criteria_ids = [c["id"] for c in updated_rep["criteria_breakdown"]["criteria"]]
        assert criteria_ids == ["technical_accuracy", "architecture_scalability", "redis_depth"]

        # Weak/non-substantive interview ("idk") must score honestly low (never fake)
        weak_iv = client.post(
            "/api/v1/interviews",
            json={"mode": "live", "interview_type": "technical", "role": "Backend Engineer", "company": "Chakra"},
        )
        weak_id = weak_iv.json()["id"]
        with client.websocket_connect(f"/ws/interview/{weak_id}") as ws2:
            ws2.receive_json()
            ws2.send_json({"type": "session.start", "payload": {}})
            ws2.receive_json()
            ws2.send_json({"type": "transcript.final", "payload": {"text": "idk", "provider": "built-in"}})
            ws2.receive_json()
            ws2.receive_json()
        weak_fin = client.post(f"/api/v1/interviews/{weak_id}/finish")
        assert weak_fin.status_code == 200
        weak_rep = weak_fin.json()["report"]
        assert weak_rep["overall_score"] <= 30
        assert weak_rep["criteria_breakdown"]["turn_evidence"][0]["verdict"] == "Insufficient Response"


def test_auth_register_login_and_me_flow(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{(tmp_path / 'auth_test.db').as_posix()}")
    from backend.app.core.config import get_settings
    from backend.app.database import db as db_mod

    get_settings.cache_clear()
    db_mod._engine = None
    db_mod._session_factory = None

    app = create_app()
    with TestClient(app) as client:
        reg = client.post(
            "/api/v1/auth/register",
            json={"name": "Ashu Sharma", "email": "ashu@chakra.dev", "password": "StrongPass123"},
        )
        assert reg.status_code == 200
        token = reg.json()["access_token"]
        assert reg.json()["user"]["name"] == "Ashu Sharma"

        dup = client.post(
            "/api/v1/auth/register",
            json={"name": "Ashu Sharma", "email": "ashu@chakra.dev", "password": "StrongPass123"},
        )
        assert dup.status_code == 409

        bad = client.post(
            "/api/v1/auth/login",
            json={"email": "ashu@chakra.dev", "password": "wrongpassword"},
        )
        assert bad.status_code == 401

        ok = client.post(
            "/api/v1/auth/login",
            json={"email": "ashu@chakra.dev", "password": "StrongPass123"},
        )
        assert ok.status_code == 200
        me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
        assert me.status_code == 200
        assert me.json()["user"]["email"] == "ashu@chakra.dev"
