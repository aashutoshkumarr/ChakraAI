from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from ..ai.evaluation_engine import EvaluationEngine, normalize_evaluation_criteria
from ..database.db import get_db
from ..database.models import User
from ..database.repositories import InterviewRepository
from ..intelligence.candidate_profiler import build_candidate_profile
from ..realtime.session_gateway import gateway
from ..realtime.state_machine import InterviewState
from .deps import get_current_user

router = APIRouter(prefix="/api/v1/interviews", tags=["interviews"])
evaluator = EvaluationEngine()


class CreateInterviewBody(BaseModel):
    title: str | None = None
    mode: str = "mock"  # mock | live
    interview_type: str = "technical"  # technical | system_design | behavioral | mixed
    role: str = "Full Stack Engineer"
    company: str = "Chakra Tech"
    difficulty: str = "medium"
    experience_level: str = "mid"
    resume_id: str | None = None
    jd_id: str | None = None
    recording_consent: bool = True
    evaluation_criteria: list[dict] | None = None


class RecalculateReportBody(BaseModel):
    evaluation_criteria: list[dict]


def _serialize_report(report, interview=None) -> dict:
    payload = {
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
    if interview is not None:
        payload.update(
            {
                "interview_id": interview.id,
                "title": interview.title,
                "role": interview.role,
                "company": interview.company,
                "mode": interview.mode,
                "created_at": report.created_at.isoformat(),
            }
        )
    return payload


def _serialize_interview(i) -> dict:
    return {
        "id": i.id,
        "title": i.title,
        "mode": i.mode,
        "interview_type": i.interview_type,
        "role": i.role,
        "company": i.company,
        "difficulty": i.difficulty,
        "experience_level": i.experience_level,
        "resume_id": i.resume_id,
        "jd_id": i.jd_id,
        "candidate_profile": i.candidate_profile or {},
        "state": i.state,
        "recording_consent": i.recording_consent,
        "created_at": i.created_at.isoformat(),
        "completed_at": i.completed_at.isoformat() if i.completed_at else None,
    }


@router.post("")
async def create_interview(
    body: CreateInterviewBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    repo = InterviewRepository(db)
    resume = await repo.get_resume(body.resume_id) if body.resume_id else None
    jd = await repo.get_jd(body.jd_id) if body.jd_id else None
    profile = build_candidate_profile(
        resume_data=resume.extracted_data if resume else None,
        jd_data=jd.extracted_data if jd else None,
        role=body.role,
    )
    profile["evaluation_criteria"] = normalize_evaluation_criteria(body.evaluation_criteria)
    title = body.title or f"{body.role} — {body.company} ({body.mode.title()})"
    interview = await repo.create_interview(
        user_id=user.id,
        title=title,
        mode=body.mode,
        interview_type=body.interview_type,
        role=body.role,
        company=body.company,
        difficulty=body.difficulty,
        experience_level=body.experience_level,
        resume_id=body.resume_id,
        jd_id=body.jd_id,
        candidate_profile=profile,
        recording_consent=body.recording_consent,
    )
    return _serialize_interview(interview)


@router.get("")
async def list_interviews(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    repo = InterviewRepository(db)
    rows = await repo.list_interviews(user.id)
    return [_serialize_interview(i) for i in rows]


@router.get("/{interview_id}")
async def get_interview(interview_id: str, db: AsyncSession = Depends(get_db)):
    repo = InterviewRepository(db)
    interview = await repo.get_interview(interview_id)
    if not interview:
        raise HTTPException(status_code=404, detail="Interview not found")
    msgs = await repo.list_messages(interview_id)
    report = await repo.get_report(interview_id)
    return {
        "interview": _serialize_interview(interview),
        "messages": [
            {
                "id": m.id,
                "turn_id": m.turn_id,
                "role": m.role,
                "content": m.content,
                "intent": m.intent,
                "latency_ms": m.latency_ms,
                "created_at": m.created_at.isoformat(),
            }
            for m in msgs
        ],
        "report": _serialize_report(report, interview) if report else None,
    }


@router.post("/{interview_id}/finish")
async def finish_and_evaluate_interview(interview_id: str, db: AsyncSession = Depends(get_db)):
    repo = InterviewRepository(db)
    interview = await repo.get_interview(interview_id)
    if not interview:
        raise HTTPException(status_code=404, detail="Interview not found")

    ctx = gateway.get_or_create(interview_id)
    ctx.interruption.cancel_active()
    ctx.state_machine.transition(InterviewState.COMPLETED, force=True)
    ctx.state_machine.transition(InterviewState.EVALUATING, force=True)

    msgs = await repo.list_messages(interview_id)
    turn_evals = await repo.list_answer_evaluations(interview_id)

    compiled = evaluator.compile_final_report(
        interview=_serialize_interview(interview),
        turn_evals=[
            {
                "question_topic": e.question_topic,
                "technical_accuracy": e.technical_accuracy,
                "communication": e.communication,
                "problem_solving": e.problem_solving,
                "relevance": e.relevance,
                "completeness": e.completeness,
            }
            for e in turn_evals
        ],
        messages=[{"role": m.role, "content": m.content} for m in msgs],
    )

    report = await repo.save_report(interview_id=interview_id, **compiled)
    ctx.state_machine.transition(InterviewState.REPORT_GENERATED, force=True)
    await repo.update_interview_state(interview_id, InterviewState.REPORT_GENERATED.value, completed=True)

    await gateway.send_json(
        interview_id,
        {"type": "session.ended", "payload": {"state": InterviewState.REPORT_GENERATED.value}},
    )

    return {
        "interview_id": interview_id,
        "state": InterviewState.REPORT_GENERATED.value,
        "report": _serialize_report(report, interview),
    }


@router.post("/{interview_id}/evaluate")
async def recalculate_interview_report(
    interview_id: str,
    body: RecalculateReportBody,
    db: AsyncSession = Depends(get_db),
):
    repo = InterviewRepository(db)
    interview = await repo.get_interview(interview_id)
    if not interview:
        raise HTTPException(status_code=404, detail="Interview not found")

    criteria = normalize_evaluation_criteria(body.evaluation_criteria)
    profile = dict(interview.candidate_profile or {})
    profile["evaluation_criteria"] = criteria
    interview.candidate_profile = profile
    await db.commit()

    msgs = await repo.list_messages(interview_id)
    turn_evals = await repo.list_answer_evaluations(interview_id)
    compiled = evaluator.compile_final_report(
        interview=_serialize_interview(interview),
        turn_evals=[
            {
                "question_topic": e.question_topic,
                "technical_accuracy": e.technical_accuracy,
                "communication": e.communication,
                "problem_solving": e.problem_solving,
                "relevance": e.relevance,
                "completeness": e.completeness,
            }
            for e in turn_evals
        ],
        messages=[{"role": m.role, "content": m.content} for m in msgs],
        criteria_override=criteria,
    )
    report = await repo.save_report(interview_id=interview_id, **compiled)
    return {
        "interview_id": interview_id,
        "report": _serialize_report(report, interview),
    }
