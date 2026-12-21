from __future__ import annotations

import asyncio
import random
import re
import string
import time
import uuid
from collections import deque
from dataclasses import dataclass, field
from typing import Any

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from ..ai.knowledge_base import analyze_candidate_answer, lookup_knowledge_entry
from ..ai.llm import LlmEngine, clean_plain_text
from ..core.logging import get_logger

router = APIRouter()
logger = get_logger("realtime.meeting")
meeting_llm = LlmEngine()

DEFAULT_MAX_PARTICIPANTS = 250
HARD_MAX_PARTICIPANTS = 300


def generate_meeting_code() -> str:
    """Generate a Google Meet-style readable room code like chk-482-915."""
    part1 = "".join(random.choices(string.digits, k=3))
    part2 = "".join(random.choices(string.digits, k=3))
    return f"chk-{part1}-{part2}"


def normalize_meeting_code(code: str) -> str:
    return code.strip().lower().replace(" ", "-")


@dataclass
class MeetingParticipant:
    id: str
    name: str
    role: str = "participant"  # host | participant
    muted: bool = True
    camera_on: bool = False
    screen_sharing: bool = False
    hand_raised: bool = False
    speaking: bool = False
    audio_level: float = 0.0
    joined_at: float = field(default_factory=time.time)
    websocket: WebSocket | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "role": self.role,
            "muted": self.muted,
            "camera_on": self.camera_on,
            "screen_sharing": self.screen_sharing,
            "hand_raised": self.hand_raised,
            "speaking": self.speaking,
            "audio_level": round(self.audio_level, 3),
            "joined_at": self.joined_at,
        }


@dataclass
class MeetingPoll:
    id: str
    question: str
    options: list[dict[str, Any]]
    created_by: str
    closed: bool = False
    voters: dict[str, str] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        counts: dict[str, int] = {opt["id"]: 0 for opt in self.options}
        for opt_id in self.voters.values():
            if opt_id in counts:
                counts[opt_id] += 1
        return {
            "id": self.id,
            "question": self.question,
            "created_by": self.created_by,
            "closed": self.closed,
            "total_votes": len(self.voters),
            "options": [
                {"id": opt["id"], "text": opt["text"], "votes": counts[opt["id"]]}
                for opt in self.options
            ],
        }


@dataclass
class MeetingRoom:
    code: str
    title: str
    host_id: str
    max_participants: int = DEFAULT_MAX_PARTICIPANTS
    locked: bool = False
    spotlight_id: str | None = None
    shared_notes: str = ""
    ai_notes_enabled: bool = False
    ai_notes_language: str = "English"
    ai_notes_content: str = ""
    created_at: float = field(default_factory=time.time)
    participants: dict[str, MeetingParticipant] = field(default_factory=dict)
    chat_messages: deque[dict[str, Any]] = field(default_factory=lambda: deque(maxlen=300))
    transcript_lines: deque[dict[str, Any]] = field(default_factory=lambda: deque(maxlen=250))
    polls: list[MeetingPoll] = field(default_factory=list)
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    def real_connections(self) -> list[MeetingParticipant]:
        return [p for p in self.participants.values() if p.websocket is not None]

    def summary(self) -> dict[str, Any]:
        return {
            "code": self.code,
            "title": self.title,
            "host_id": self.host_id,
            "max_participants": self.max_participants,
            "participant_count": len(self.participants),
            "real_participant_count": len(self.real_connections()),
            "locked": self.locked,
            "spotlight_id": self.spotlight_id,
            "created_at": self.created_at,
        }

    def full_state(self) -> dict[str, Any]:
        return {
            **self.summary(),
            "participants": [p.to_dict() for p in self.participants.values()],
            "chat_messages": list(self.chat_messages),
            "transcript_lines": list(self.transcript_lines),
            "polls": [poll.to_dict() for poll in self.polls],
            "shared_notes": self.shared_notes,
            "ai_notes_enabled": self.ai_notes_enabled,
            "ai_notes_language": self.ai_notes_language,
            "ai_notes_content": self.ai_notes_content,
        }


class MeetingHub:
    """In-memory multi-room hub supporting 250+ concurrent participants per room."""

    def __init__(self) -> None:
        self._rooms: dict[str, MeetingRoom] = {}
        self._lock = asyncio.Lock()

    async def create_room(
        self,
        title: str = "Chakra Team Meeting",
        max_participants: int = DEFAULT_MAX_PARTICIPANTS,
        host_id: str | None = None,
        code: str | None = None,
    ) -> MeetingRoom:
        clamped_cap = max(2, min(HARD_MAX_PARTICIPANTS, int(max_participants)))
        async with self._lock:
            room_code = normalize_meeting_code(code) if code else generate_meeting_code()
            while not code and room_code in self._rooms:
                room_code = generate_meeting_code()
            if room_code in self._rooms:
                return self._rooms[room_code]
            room = MeetingRoom(
                code=room_code,
                title=(title or "Chakra Team Meeting").strip() or "Chakra Team Meeting",
                host_id=host_id or str(uuid.uuid4()),
                max_participants=clamped_cap,
            )
            self._rooms[room_code] = room
            return room

    async def get_or_create_room(self, code: str) -> MeetingRoom:
        norm = normalize_meeting_code(code)
        async with self._lock:
            if norm in self._rooms:
                return self._rooms[norm]
            room = MeetingRoom(
                code=norm,
                title=f"Meeting {norm.upper()}",
                host_id="",
                max_participants=DEFAULT_MAX_PARTICIPANTS,
            )
            self._rooms[norm] = room
            return room

    def get_room(self, code: str) -> MeetingRoom | None:
        return self._rooms.get(normalize_meeting_code(code))

    def list_rooms(self) -> list[dict[str, Any]]:
        rooms = sorted(self._rooms.values(), key=lambda r: r.created_at, reverse=True)
        return [r.summary() for r in rooms]

    async def broadcast(self, room: MeetingRoom, event: dict[str, Any], exclude_id: str | None = None) -> None:
        stale_ids: list[str] = []
        for pid, peer in list(room.participants.items()):
            if pid == exclude_id or peer.websocket is None:
                continue
            try:
                await peer.websocket.send_json(event)
            except Exception:
                stale_ids.append(pid)
        for pid in stale_ids:
            room.participants.pop(pid, None)

    async def send_to(self, room: MeetingRoom, target_id: str, event: dict[str, Any]) -> None:
        peer = room.participants.get(target_id)
        if not peer or peer.websocket is None:
            return
        try:
            await peer.websocket.send_json(event)
        except Exception:
            room.participants.pop(target_id, None)


meeting_hub = MeetingHub()


def _build_grounded_meeting_answer(room: MeetingRoom, prompt: str) -> str:
    """Question-aware grounded response using spoken captions, chat messages, notes, polls, and live roster."""
    q_lower = prompt.lower().strip()
    speech = list(room.transcript_lines)
    chats = [m for m in list(room.chat_messages) if not m.get("is_ai")]

    if re.search(r"\b(who|participant|attendee|joined|present|hand|hands)\b", q_lower):
        names = [p.name + (" (Host)" if p.role == "host" else "") for p in room.participants.values()]
        hands = [p.name for p in room.participants.values() if p.hand_raised]
        lines = [
            f"{len(room.participants)}/{room.max_participants} participant(s) currently in {room.title}:",
            f"Joined: {', '.join(names[:12])}" + (f" (+{len(names) - 12} more)" if len(names) > 12 else ""),
        ]
        if hands:
            lines.append(f"Raised Hands: {', '.join(hands)}")
        return "\n".join(lines)

    if re.search(r"\b(action|todo|task|next step|follow[- ]?up|owner)\b", q_lower):
        candidates = [
            f"{item['sender_name']}: {item['text']}"
            for item in [*speech, *chats]
            if any(k in item["text"].lower() for k in ("deploy", "todo", "will", "action", "next", "decide", "ship", "fix", "prepare", "send"))
        ]
        if candidates:
            return "Extracted Action Items & Commitments:\n" + "\n".join(candidates[-6:])
        return "No explicit action items detected in speech or chat yet. Turn on Captions (CC) or post tasks in Chat so I can track them."

    # Keyword-match relevant transcript / chat / note lines to answer specific questions
    stop = {"when", "what", "where", "which", "who", "how", "why", "are", "the", "is", "was", "did", "we", "our", "for", "and", "this", "that", "about", "status"}
    keywords = [w for w in re.findall(r"[a-z0-9]{3,}", q_lower) if w not in stop]
    matched_evidence: list[str] = []
    for item in [*speech[-30:], *chats[-30:]]:
        body_lower = f"{item['sender_name']} {item['text']}".lower()
        if keywords and any(k in body_lower for k in keywords):
            matched_evidence.append(f"{item['sender_name']}: {item['text']}")

    if matched_evidence:
        reply_body = f"Regarding \"{prompt}\", here is what was shared in {room.title}:\n" + "\n".join(matched_evidence[-5:])
        tech_analysis = analyze_candidate_answer(prompt + " " + " ".join(matched_evidence[-3:]))
        if tech_analysis["concepts"]:
            top_label, top_probe = tech_analysis["concepts"][0]
            reply_body += f"\n\nChakra AI Technical Angle ({top_label}): {top_probe}"
        return reply_body

    # If the user asked a direct technical/conceptual question in Ask Chakra or @chakra
    kb_hit = lookup_knowledge_entry(prompt)
    if kb_hit:
        return f"Chakra AI Answer ({kb_hit['title']}):\n{kb_hit['explanation']}\n\nFollow-up thought: {kb_hit['probe']}"

    prompt_analysis = analyze_candidate_answer(prompt)
    if prompt_analysis["misconception_probe"]:
        return f"Chakra AI Analysis:\n{prompt_analysis['misconception_probe']}"
    if prompt_analysis["concepts"]:
        lines = [f"Chakra AI Co-Host ({lbl}): {prb}" for lbl, prb in prompt_analysis["concepts"][:2]]
        return "\n\n".join(lines)

    speech_lines = [f"{c['sender_name']}: {c['text']}" for c in speech[-5:]]
    chat_lines = [f"{m['sender_name']}: {m['text']}" for m in chats[-5:]]
    sections: list[str] = [f"Based on {room.title} ({len(room.participants)} participants):"]
    if speech_lines:
        sections.append("Spoken Context:\n" + "\n".join(speech_lines))
    if chat_lines:
        sections.append("Recent Chat:\n" + "\n".join(chat_lines))
    if room.shared_notes.strip():
        sections.append(f"Shared Notes:\n{clean_plain_text(room.shared_notes.strip()[:400])}")
    if not speech_lines and not chat_lines and not room.shared_notes.strip():
        sections.append(
            f"No spoken transcript or chat messages have been captured yet for '{prompt}'. "
            "Turn on Captions (CC) or post in Chat so Chakra can analyze and continue."
        )
    return "\n\n".join(sections)


def _build_grounded_meeting_notes(room: MeetingRoom, language: str, include_action_items: bool) -> str:
    speech_lines = list(room.transcript_lines)[-20:]
    chat_lines = [m for m in list(room.chat_messages)[-20:] if not m.get("is_ai")]
    parts = [
        f"Meeting Notes: {room.title}",
        f"Language: {language}",
        f"Attendance: {len(room.participants)} / {room.max_participants} participants",
        "",
        "Key Discussion Points:",
    ]
    if speech_lines:
        parts.extend(f"{c['sender_name']}: {c['text']}" for c in speech_lines[-8:])
    elif chat_lines:
        parts.extend(f"{m['sender_name']}: {m['text']}" for m in chat_lines[-8:])
    else:
        parts.append("Live AI Note-Taking active. Speak with Captions (CC) or send chat messages to capture notes.")

    if include_action_items:
        parts.extend(["", "Action Items & Next Steps:"])
        action_candidates = [
            f"{item['sender_name']}: {item['text']}"
            for item in [*speech_lines, *chat_lines]
            if any(k in item["text"].lower() for k in ("deploy", "todo", "will", "action", "next", "decide", "ship", "fix"))
        ]
        if action_candidates:
            parts.extend(a for a in action_candidates[-5:])
        else:
            parts.append("Review discussion summary and assign owners before wrap-up.")
    return "\n".join(parts)


@router.websocket("/ws/meeting/{room_code}")
async def meeting_websocket(websocket: WebSocket, room_code: str) -> None:
    await websocket.accept()
    params = websocket.query_params
    participant_id = (params.get("participant_id") or str(uuid.uuid4())).strip()
    display_name = (params.get("name") or "Guest").strip()[:60] or "Guest"
    requested_role = (params.get("role") or "participant").strip()

    room = await meeting_hub.get_or_create_room(room_code)

    async with room.lock:
        if room.locked and participant_id != room.host_id and participant_id not in room.participants:
            await websocket.send_json(
                {"type": "meeting.error", "payload": {"message": "Meeting is locked by the host."}}
            )
            await websocket.close(code=4403)
            return

        if participant_id not in room.participants and len(room.participants) >= room.max_participants:
            await websocket.send_json(
                {
                    "type": "meeting.error",
                    "payload": {
                        "message": f"Meeting room is full ({room.max_participants} participants max)."
                    },
                }
            )
            await websocket.close(code=4429)
            return

        if not room.host_id:
            room.host_id = participant_id

        role = "host" if participant_id == room.host_id or requested_role == "host" else "participant"
        if role == "host" and not room.host_id:
            room.host_id = participant_id

        participant = MeetingParticipant(
            id=participant_id,
            name=display_name,
            role=role,
            muted=params.get("muted", "true").lower() == "true",
            camera_on=params.get("camera_on", "false").lower() == "true",
            websocket=websocket,
        )
        room.participants[participant_id] = participant
        initial_state = room.full_state()

    await websocket.send_json(
        {
            "type": "meeting.state",
            "payload": {"self_id": participant_id, "room": initial_state},
        }
    )
    await meeting_hub.broadcast(
        room,
        {"type": "participant.joined", "payload": {"participant": participant.to_dict()}},
        exclude_id=participant_id,
    )

    try:
        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type")
            payload = data.get("payload") or {}

            if msg_type == "participant.media":
                peer = room.participants.get(participant_id)
                if not peer:
                    continue
                for key in ("muted", "camera_on", "screen_sharing", "hand_raised", "speaking"):
                    if key in payload:
                        setattr(peer, key, bool(payload[key]))
                if "audio_level" in payload:
                    peer.audio_level = float(payload["audio_level"])
                if "name" in payload and str(payload["name"]).strip():
                    peer.name = str(payload["name"]).strip()[:60]
                await meeting_hub.broadcast(
                    room,
                    {"type": "participant.updated", "payload": {"participant": peer.to_dict()}},
                )

            elif msg_type == "chat.send":
                text = str(payload.get("text") or "").strip()
                if not text:
                    continue
                sender = room.participants.get(participant_id)
                entry = {
                    "id": str(uuid.uuid4()),
                    "sender_id": participant_id,
                    "sender_name": sender.name if sender else display_name,
                    "role": sender.role if sender else "participant",
                    "text": text[:2000],
                    "timestamp": time.time(),
                    "is_ai": False,
                }
                room.chat_messages.append(entry)
                await meeting_hub.broadcast(room, {"type": "chat.message", "payload": {"message": entry}})

            elif msg_type == "chat.ask_ai":
                prompt = str(payload.get("prompt") or "Summarize the meeting discussion and action items.").strip()
                recent_chat = "\n".join(
                    f"{m['sender_name']}: {m['text']}" for m in list(room.chat_messages)[-20:]
                )
                context = (
                    f"Meeting title: {room.title}\n"
                    f"Participants: {len(room.participants)}\n"
                    f"Notes:\n{room.shared_notes[:1200]}\n\n"
                    f"Recent chat:\n{recent_chat}"
                )
                reply_text, _provider = await meeting_llm.generate(
                    system_prompt=(
                        "You are Chakra AI Co-Host in a Google Meet / Microsoft Teams style video meeting. "
                        "Provide crisp, helpful answers or meeting summaries under 120 words in clean natural plain text. "
                        "Never use markdown symbols or special formatting characters such as *, #, backticks, or [ ]."
                    ),
                    messages=[{"role": "user", "content": f"{context}\n\nRequest: {prompt}"}],
                    provider="auto",
                )
                if not reply_text:
                    reply_text = _build_grounded_meeting_answer(room, prompt)
                reply_text = clean_plain_text(reply_text)
                ai_entry = {
                    "id": str(uuid.uuid4()),
                    "sender_id": "chakra-ai",
                    "sender_name": "Chakra AI Co-Host",
                    "role": "ai",
                    "text": reply_text,
                    "timestamp": time.time(),
                    "is_ai": True,
                }
                room.chat_messages.append(ai_entry)
                await meeting_hub.broadcast(room, {"type": "chat.message", "payload": {"message": ai_entry}})

            elif msg_type == "caption.send":
                text = str(payload.get("text") or "").strip()
                if not text:
                    continue
                is_final = bool(payload.get("is_final", True))
                sender = room.participants.get(participant_id)
                caption_entry = {
                    "id": str(uuid.uuid4()),
                    "sender_id": participant_id,
                    "sender_name": sender.name if sender else display_name,
                    "text": text[:600],
                    "is_final": is_final,
                    "timestamp": time.time(),
                }
                if is_final:
                    room.transcript_lines.append(caption_entry)
                await meeting_hub.broadcast(room, {"type": "caption.live", "payload": {"caption": caption_entry}})

            elif msg_type == "ai.private_ask":
                prompt = str(payload.get("prompt") or "").strip()
                if not prompt:
                    continue
                recent_chat = "\n".join(
                    f"{m['sender_name']}: {m['text']}" for m in list(room.chat_messages)[-20:]
                )
                recent_speech = "\n".join(
                    f"{c['sender_name']}: {c['text']}" for c in list(room.transcript_lines)[-25:]
                )
                context = (
                    f"Meeting title: {room.title}\n"
                    f"Participants joined: {len(room.participants)}\n"
                    f"AI Notes:\n{room.ai_notes_content[:1200]}\n"
                    f"Shared Notes:\n{room.shared_notes[:800]}\n\n"
                    f"Live Spoken Transcript:\n{recent_speech}\n\n"
                    f"Recent Chat:\n{recent_chat}"
                )
                reply_text, _provider = await meeting_llm.generate(
                    system_prompt=(
                        "You are Chakra AI, a private Google Meet-style meeting assistant visible only to this user. "
                        "Answer concisely in 2-4 crisp plain sentences based on the live transcript, chat, and notes. "
                        "Do not use markdown characters like *, #, backticks, or [ ]."
                    ),
                    messages=[{"role": "user", "content": f"{context}\n\nPrivate Question: {prompt}"}],
                    provider="auto",
                )
                if not reply_text:
                    reply_text = _build_grounded_meeting_answer(room, prompt)
                reply_text = clean_plain_text(reply_text)
                await meeting_hub.send_to(
                    room,
                    participant_id,
                    {
                        "type": "ai.private_reply",
                        "payload": {
                            "id": str(uuid.uuid4()),
                            "prompt": prompt,
                            "answer": reply_text,
                            "timestamp": time.time(),
                        },
                    },
                )

            elif msg_type == "ai.take_notes":
                action = str(payload.get("action") or "start")
                language = str(payload.get("language") or room.ai_notes_language or "English")[:40]
                include_action_items = bool(payload.get("include_action_items", True))
                room.ai_notes_language = language
                if action == "stop":
                    room.ai_notes_enabled = False
                    await meeting_hub.broadcast(
                        room,
                        {
                            "type": "notes.ai_updated",
                            "payload": {
                                "enabled": False,
                                "language": room.ai_notes_language,
                                "content": room.ai_notes_content,
                            },
                        },
                    )
                    continue

                room.ai_notes_enabled = True
                recent_chat = "\n".join(
                    f"{m['sender_name']}: {m['text']}" for m in list(room.chat_messages)[-30:]
                )
                recent_speech = "\n".join(
                    f"{c['sender_name']}: {c['text']}" for c in list(room.transcript_lines)[-40:]
                )
                if not recent_chat and not recent_speech and not room.shared_notes.strip():
                    notes_md = (
                        f"Meeting Overview: {room.title}\n"
                        f"Language: {language}\n"
                        f"Participants Connected: {len(room.participants)} / {room.max_participants}\n"
                        f"Status: Live AI Note-Taking is active. Speak with Captions (CC) or chat to auto-capture key points.\n\n"
                        f"Discussion Summary:\nWaiting for spoken transcript or chat discussion.\n"
                    )
                else:
                    prompt = (
                        f"Generate clean plain-text meeting notes in {language} for '{room.title}'. "
                        f"Include: 1) Summary, 2) Key Decisions, "
                        f"{'3) Action Items' if include_action_items else ''}. "
                        f"Write natural plain text only without markdown characters like *, #, backticks, or [ ].\n\n"
                        f"Spoken Transcript:\n{recent_speech or '(none)'}\n\n"
                        f"Chat:\n{recent_chat or '(none)'}\n\n"
                        f"Existing Notes:\n{room.shared_notes[:1000]}"
                    )
                    notes_md, _provider = await meeting_llm.generate(
                        system_prompt=(
                            "You are Chakra AI Meeting Note-Taker inside Google Meet. "
                            "Write clean, concise plain-text meeting notes with natural headings and never use *, #, backticks, or [ ]."
                        ),
                        messages=[{"role": "user", "content": prompt}],
                        provider="auto",
                    )
                    if not notes_md:
                        notes_md = _build_grounded_meeting_notes(room, language, include_action_items)
                room.ai_notes_content = clean_plain_text(notes_md)
                await meeting_hub.broadcast(
                    room,
                    {
                        "type": "notes.ai_updated",
                        "payload": {
                            "enabled": True,
                            "language": room.ai_notes_language,
                            "content": room.ai_notes_content,
                        },
                    },
                )

            elif msg_type == "reaction.send":
                emoji = str(payload.get("emoji") or "👍")[:8]
                sender = room.participants.get(participant_id)
                await meeting_hub.broadcast(
                    room,
                    {
                        "type": "reaction",
                        "payload": {
                            "id": str(uuid.uuid4()),
                            "sender_id": participant_id,
                            "sender_name": sender.name if sender else display_name,
                            "emoji": emoji,
                        },
                    },
                )

            elif msg_type == "poll.create":
                question = str(payload.get("question") or "").strip()
                raw_options = [str(o).strip() for o in (payload.get("options") or []) if str(o).strip()]
                if not question or len(raw_options) < 2:
                    continue
                sender = room.participants.get(participant_id)
                poll = MeetingPoll(
                    id=str(uuid.uuid4()),
                    question=question[:200],
                    options=[{"id": f"opt-{i}", "text": opt[:100]} for i, opt in enumerate(raw_options[:6])],
                    created_by=sender.name if sender else display_name,
                )
                room.polls.insert(0, poll)
                await meeting_hub.broadcast(room, {"type": "poll.updated", "payload": {"poll": poll.to_dict()}})

            elif msg_type == "poll.vote":
                poll_id = str(payload.get("poll_id") or "")
                option_id = str(payload.get("option_id") or "")
                for poll in room.polls:
                    if poll.id == poll_id and not poll.closed:
                        poll.voters[participant_id] = option_id
                        await meeting_hub.broadcast(
                            room, {"type": "poll.updated", "payload": {"poll": poll.to_dict()}}
                        )
                        break

            elif msg_type == "notes.update":
                room.shared_notes = str(payload.get("notes") or "")[:20000]
                await meeting_hub.broadcast(
                    room,
                    {
                        "type": "notes.updated",
                        "payload": {"notes": room.shared_notes, "updated_by": participant_id},
                    },
                    exclude_id=participant_id,
                )

            elif msg_type in ("webrtc.offer", "webrtc.answer", "webrtc.ice"):
                target_id = str(payload.get("to_id") or "")
                if target_id:
                    await meeting_hub.send_to(
                        room,
                        target_id,
                        {
                            "type": msg_type,
                            "payload": {**payload, "from_id": participant_id},
                        },
                    )

            elif msg_type.startswith("host."):
                actor = room.participants.get(participant_id)
                if not actor or actor.role != "host":
                    continue
                if msg_type == "host.mute_all":
                    for pid, peer in room.participants.items():
                        if pid != participant_id:
                            peer.muted = True
                            peer.speaking = False
                    await meeting_hub.broadcast(
                        room,
                        {
                            "type": "meeting.host_action",
                            "payload": {
                                "action": "mute_all",
                                "actor_id": participant_id,
                                "participants": [p.to_dict() for p in room.participants.values()],
                            },
                        },
                    )
                elif msg_type == "host.mute_participant":
                    target_id = str(payload.get("target_id") or "")
                    target = room.participants.get(target_id)
                    if target:
                        target.muted = True
                        target.speaking = False
                        await meeting_hub.broadcast(
                            room,
                            {"type": "participant.updated", "payload": {"participant": target.to_dict()}},
                        )
                        await meeting_hub.send_to(
                            room,
                            target_id,
                            {"type": "meeting.force_mute", "payload": {"by": actor.name}},
                        )
                elif msg_type == "host.lower_all_hands":
                    for peer in room.participants.values():
                        peer.hand_raised = False
                    await meeting_hub.broadcast(
                        room,
                        {
                            "type": "meeting.host_action",
                            "payload": {
                                "action": "lower_all_hands",
                                "participants": [p.to_dict() for p in room.participants.values()],
                            },
                        },
                    )
                elif msg_type == "host.toggle_lock":
                    room.locked = not room.locked
                    await meeting_hub.broadcast(
                        room, {"type": "meeting.locked", "payload": {"locked": room.locked}}
                    )
                elif msg_type == "host.spotlight":
                    spotlight_id = payload.get("participant_id")
                    room.spotlight_id = str(spotlight_id) if spotlight_id else None
                    await meeting_hub.broadcast(
                        room,
                        {"type": "meeting.spotlight", "payload": {"spotlight_id": room.spotlight_id}},
                    )

    except WebSocketDisconnect:
        pass
    finally:
        async with room.lock:
            room.participants.pop(participant_id, None)
            if room.spotlight_id == participant_id:
                room.spotlight_id = None
            if room.host_id == participant_id:
                next_host = next(iter(room.participants.values()), None)
                if next_host:
                    next_host.role = "host"
                    room.host_id = next_host.id
                else:
                    room.host_id = ""
        await meeting_hub.broadcast(
            room,
            {
                "type": "participant.left",
                "payload": {"participant_id": participant_id, "host_id": room.host_id},
            },
        )
