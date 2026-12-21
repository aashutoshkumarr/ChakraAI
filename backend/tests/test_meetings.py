from fastapi.testclient import TestClient

from backend.app.main import app


def test_meeting_room_supports_250_capacity_real_peers_chat_polls_and_ai_notes():
    client = TestClient(app)

    res = client.post(
        "/api/v1/meetings",
        json={"title": "All Hands Town Hall", "max_participants": 250, "host_id": "host-1"},
    )
    assert res.status_code == 200
    room = res.json()
    code = room["code"]
    assert room["max_participants"] == 250

    with client.websocket_connect(
        f"/ws/meeting/{code}?participant_id=host-1&name=Ashu&role=host"
    ) as host_ws:
        init_msg = host_ws.receive_json()
        assert init_msg["type"] == "meeting.state"
        assert init_msg["payload"]["room"]["max_participants"] == 250

        with client.websocket_connect(
            f"/ws/meeting/{code}?participant_id=guest-2&name=Priya&role=participant&muted=false"
        ) as guest_ws:
            guest_init = guest_ws.receive_json()
            assert guest_init["type"] == "meeting.state"
            assert len(guest_init["payload"]["room"]["participants"]) == 2

            joined_event = host_ws.receive_json()
            assert joined_event["type"] == "participant.joined"

            # Host Mute All
            host_ws.send_json({"type": "host.mute_all", "payload": {}})
            mute_event = host_ws.receive_json()
            assert mute_event["type"] == "meeting.host_action"
            guest_after_mute = next(
                p for p in mute_event["payload"]["participants"] if p["id"] == "guest-2"
            )
            assert guest_after_mute["muted"] is True

            # Live poll + vote
            host_ws.send_json(
                {
                    "type": "poll.create",
                    "payload": {"question": "Ready to ship?", "options": ["Yes", "Need tests"]},
                }
            )
            poll_created = host_ws.receive_json()
            assert poll_created["type"] == "poll.updated"
            poll_id = poll_created["payload"]["poll"]["id"]

            guest_ws.send_json(
                {"type": "poll.vote", "payload": {"poll_id": poll_id, "option_id": "opt-0"}}
            )
            poll_voted = host_ws.receive_json()
            assert poll_voted["payload"]["poll"]["total_votes"] == 1

            # Chat message broadcast
            guest_ws.send_json({"type": "chat.send", "payload": {"text": "Loud and clear!"}})
            chat_evt = host_ws.receive_json()
            assert chat_evt["type"] == "chat.message"
            assert chat_evt["payload"]["message"]["text"] == "Loud and clear!"

            # Live caption + Private Ask AI + AI Note-taking
            guest_ws.send_json(
                {"type": "caption.send", "payload": {"text": "We decided to deploy v2 on Friday.", "is_final": True}}
            )
            cap_evt = host_ws.receive_json()
            assert cap_evt["type"] == "caption.live"

            host_ws.send_json(
                {"type": "ai.private_ask", "payload": {"prompt": "When are we deploying?"}}
            )
            private_evt = host_ws.receive_json()
            assert private_evt["type"] == "ai.private_reply"
            assert "friday" in private_evt["payload"]["answer"].lower() or "deploy" in private_evt["payload"]["answer"].lower()
            for noise in ("**", "##", "[ ]", "`"):
                assert noise not in private_evt["payload"]["answer"]

            host_ws.send_json(
                {"type": "ai.take_notes", "payload": {"action": "start", "language": "English"}}
            )
            notes_evt = host_ws.receive_json()
            assert notes_evt["type"] == "notes.ai_updated"
            assert notes_evt["payload"]["enabled"] is True
            assert len(notes_evt["payload"]["content"]) > 10
            for noise in ("**", "##", "[ ]", "`"):
                assert noise not in notes_evt["payload"]["content"]
