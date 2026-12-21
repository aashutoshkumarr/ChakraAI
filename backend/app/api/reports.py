from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from ..database.db import get_db
from ..database.models import User
from ..database.repositories import InterviewRepository
from .deps import get_current_user

router = APIRouter(prefix="/api/v1/reports", tags=["reports"])


@router.get("")
async def list_reports(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    repo = InterviewRepository(db)
    rows = await repo.list_reports_for_user(user.id)
    return [
        {
            "interview_id": interview.id,
            "title": interview.title,
            "role": interview.role,
            "company": interview.company,
            "mode": interview.mode,
            "created_at": report.created_at.isoformat(),
            "overall_score": report.overall_score,
            "technical_accuracy": report.technical_accuracy,
            "communication": report.communication,
            "problem_solving": report.problem_solving,
            "answer_relevance": report.answer_relevance,
            "completeness": report.completeness,
            "confidence_notes": report.confidence_notes,
            "strengths": report.strengths,
            "improvements": report.improvements,
            "summary": report.summary,
            "criteria_breakdown": getattr(report, "criteria_breakdown", None) or {},
        }
        for interview, report in rows
    ]
