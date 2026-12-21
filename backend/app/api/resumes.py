from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from ..database.db import get_db
from ..database.models import User
from ..database.repositories import InterviewRepository
from ..intelligence.candidate_profiler import build_candidate_profile
from ..intelligence.jd_analyzer import analyze_job_description
from ..intelligence.resume_advisor import (
    advise_resume_updates,
    generate_resume_jd_interview,
    respond_resume_jd_interview_turn,
    search_relevant_jobs,
)
from ..intelligence.resume_parser import extract_text_from_bytes, parse_resume_text
from .deps import get_current_user

router = APIRouter(prefix="/api/v1/documents", tags=["documents"])


class TextResumeBody(BaseModel):
    filename: str = "resume.txt"
    text: str


class JdBody(BaseModel):
    title: str
    company: str = ""
    text: str


class ProfileMatchBody(BaseModel):
    resume_id: str | None = None
    jd_id: str | None = None
    role: str = "Software Engineer"


class ResumeAdviceBody(BaseModel):
    resume_id: str | None = None
    jd_id: str | None = None
    resume_text: str = ""
    jd_text: str = ""
    role: str = "Software Engineer"
    company: str = ""


class JobSearchBody(BaseModel):
    resume_id: str | None = None
    resume_text: str = ""
    role_query: str = ""
    location: str = ""


class ResumeInterviewerStartBody(BaseModel):
    resume_id: str | None = None
    jd_id: str | None = None
    resume_text: str = ""
    jd_text: str = ""
    role: str = "Software Engineer"
    company: str = ""


class ResumeInterviewerTurnBody(BaseModel):
    resume_id: str | None = None
    jd_id: str | None = None
    resume_text: str = ""
    jd_text: str = ""
    role: str = "Software Engineer"
    questions: list[dict] = []
    current_question_id: str | None = None
    history: list[dict[str, str]] = []
    candidate_answer: str


@router.post("/resumes/upload")
async def upload_resume_file(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Empty file uploaded")
    raw_text = extract_text_from_bytes(file.filename or "resume.txt", content)
    extracted = parse_resume_text(raw_text)
    repo = InterviewRepository(db)
    rec = await repo.create_resume(
        user_id=user.id,
        filename=file.filename or "resume.txt",
        raw_text=raw_text,
        extracted_data=extracted,
    )
    return {
        "id": rec.id,
        "filename": rec.filename,
        "extracted_data": rec.extracted_data,
        "created_at": rec.created_at.isoformat(),
    }


@router.post("/resumes/text")
async def create_resume_from_text(
    body: TextResumeBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    extracted = parse_resume_text(body.text)
    repo = InterviewRepository(db)
    rec = await repo.create_resume(
        user_id=user.id,
        filename=body.filename,
        raw_text=body.text,
        extracted_data=extracted,
    )
    return {
        "id": rec.id,
        "filename": rec.filename,
        "extracted_data": rec.extracted_data,
        "created_at": rec.created_at.isoformat(),
    }


@router.get("/resumes")
async def list_resumes(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    repo = InterviewRepository(db)
    items = await repo.list_resumes(user.id)
    return [
        {
            "id": r.id,
            "filename": r.filename,
            "extracted_data": r.extracted_data,
            "created_at": r.created_at.isoformat(),
        }
        for r in items
    ]


@router.post("/jds")
async def create_jd(
    body: JdBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    extracted = analyze_job_description(body.text, title=body.title, company=body.company)
    repo = InterviewRepository(db)
    rec = await repo.create_jd(
        user_id=user.id,
        title=body.title,
        company=body.company,
        raw_text=body.text,
        extracted_data=extracted,
    )
    return {
        "id": rec.id,
        "title": rec.title,
        "company": rec.company,
        "extracted_data": rec.extracted_data,
        "created_at": rec.created_at.isoformat(),
    }


@router.get("/jds")
async def list_jds(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    repo = InterviewRepository(db)
    items = await repo.list_jds(user.id)
    return [
        {
            "id": j.id,
            "title": j.title,
            "company": j.company,
            "extracted_data": j.extracted_data,
            "created_at": j.created_at.isoformat(),
        }
        for j in items
    ]


@router.post("/match-profile")
async def preview_candidate_profile(
    body: ProfileMatchBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    repo = InterviewRepository(db)
    resume = await repo.get_resume(body.resume_id) if body.resume_id else None
    jd = await repo.get_jd(body.jd_id) if body.jd_id else None
    return build_candidate_profile(
        resume_data=resume.extracted_data if resume else None,
        jd_data=jd.extracted_data if jd else None,
        role=body.role,
    )


@router.post("/resume-updates")
async def suggest_resume_updates(
    body: ResumeAdviceBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    repo = InterviewRepository(db)
    resume = await repo.get_resume(body.resume_id) if body.resume_id else None
    jd = await repo.get_jd(body.jd_id) if body.jd_id else None

    resume_raw = body.resume_text.strip() or (resume.raw_text if resume else "")
    resume_data = parse_resume_text(body.resume_text) if body.resume_text.strip() else (resume.extracted_data if resume else None)

    jd_raw = body.jd_text.strip() or (jd.raw_text if jd else "")
    jd_data = (
        analyze_job_description(body.jd_text, title=body.role, company=body.company)
        if body.jd_text.strip()
        else (jd.extracted_data if jd else None)
    )

    if not resume_data and not jd_data:
        raise HTTPException(status_code=400, detail="Select or paste a Resume or Job Description first.")

    return await advise_resume_updates(
        resume_raw_text=resume_raw,
        resume_data=resume_data,
        jd_raw_text=jd_raw,
        jd_data=jd_data,
        role=(jd_data or {}).get("title") or body.role,
        company=(jd_data or {}).get("company") or body.company,
    )


@router.post("/search-jobs")
async def search_jobs_for_resume(
    body: JobSearchBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    repo = InterviewRepository(db)
    resume = await repo.get_resume(body.resume_id) if body.resume_id else None
    resume_data = (
        parse_resume_text(body.resume_text)
        if body.resume_text.strip()
        else (resume.extracted_data if resume else None)
    )
    return await search_relevant_jobs(
        resume_data=resume_data,
        role_query=body.role_query,
        location=body.location,
    )


@router.post("/resume-interviewer/start")
async def start_resume_jd_interviewer(
    body: ResumeInterviewerStartBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    repo = InterviewRepository(db)
    resume = await repo.get_resume(body.resume_id) if body.resume_id else None
    jd = await repo.get_jd(body.jd_id) if body.jd_id else None

    resume_raw = body.resume_text.strip() or (resume.raw_text if resume else "")
    resume_data = (
        parse_resume_text(body.resume_text)
        if body.resume_text.strip()
        else (parse_resume_text(resume.raw_text) if resume and resume.raw_text else (resume.extracted_data if resume else None))
    )

    jd_raw = body.jd_text.strip() or (jd.raw_text if jd else "")
    jd_data = (
        analyze_job_description(body.jd_text, title=body.role, company=body.company)
        if body.jd_text.strip()
        else (jd.extracted_data if jd else None)
    )

    if not resume_data and not jd_data:
        raise HTTPException(status_code=400, detail="Select or paste a Resume or Job Description first.")

    return await generate_resume_jd_interview(
        resume_raw_text=resume_raw,
        resume_data=resume_data,
        jd_raw_text=jd_raw,
        jd_data=jd_data,
        role=(jd_data or {}).get("title") or body.role,
        company=(jd_data or {}).get("company") or body.company,
    )


@router.post("/resume-interviewer/turn")
async def turn_resume_jd_interviewer(
    body: ResumeInterviewerTurnBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if not body.candidate_answer.strip():
        raise HTTPException(status_code=400, detail="candidate_answer is required")
    repo = InterviewRepository(db)
    resume = await repo.get_resume(body.resume_id) if body.resume_id else None
    jd = await repo.get_jd(body.jd_id) if body.jd_id else None
    resume_raw = body.resume_text.strip() or (resume.raw_text if resume else "")
    jd_raw = body.jd_text.strip() or (jd.raw_text if jd else "")

    return await respond_resume_jd_interview_turn(
        resume_raw_text=resume_raw,
        jd_raw_text=jd_raw,
        role=body.role,
        questions=body.questions,
        current_question_id=body.current_question_id,
        history=body.history,
        candidate_answer=body.candidate_answer,
    )
