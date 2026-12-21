from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..realtime.meeting_hub import DEFAULT_MAX_PARTICIPANTS, meeting_hub

router = APIRouter(prefix="/api/v1/meetings", tags=["meetings"])


class CreateMeetingBody(BaseModel):
    title: str = "Chakra Team Meeting"
    max_participants: int = DEFAULT_MAX_PARTICIPANTS
    host_id: str | None = None
    code: str | None = None


@router.get("")
async def list_meetings():
    return meeting_hub.list_rooms()


@router.post("")
async def create_meeting(body: CreateMeetingBody):
    room = await meeting_hub.create_room(
        title=body.title,
        max_participants=body.max_participants,
        host_id=body.host_id,
        code=body.code,
    )
    return room.summary()


@router.get("/{room_code}")
async def get_meeting(room_code: str):
    room = meeting_hub.get_room(room_code)
    if not room:
        raise HTTPException(status_code=404, detail="Meeting room not found")
    return room.summary()
