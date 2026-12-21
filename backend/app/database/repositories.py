from datetime import datetime, timezone
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from .models import (
    AnswerEvaluation,
    Interview,
    InterviewQuestion,
    InterviewReport,
    InterviewSession,
    JobDescriptionRecord,
    Message,
    ResumeRecord,
    UsageLog,
    User,
    UserPreference,
    UserProfile,
)


class InterviewRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_user_by_email(self, email: str) -> User | None:
        res = await self.db.execute(select(User).where(User.email == email))
        return res.scalar_one_or_none()

    async def get_user_by_id(self, user_id: str) -> User | None:
        res = await self.db.execute(select(User).where(User.id == user_id))
        return res.scalar_one_or_none()

    async def create_user(self, *, email: str, name: str, password_hash: str) -> User:
        user = User(email=email, name=name, password_hash=password_hash)
        self.db.add(user)
        await self.db.flush()
        self.db.add(UserProfile(user_id=user.id))
        self.db.add(UserPreference(user_id=user.id))
        await self.db.commit()
        await self.db.refresh(user)
        return user

    async def get_preferences(self, user_id: str) -> UserPreference | None:
        res = await self.db.execute(select(UserPreference).where(UserPreference.user_id == user_id))
        return res.scalar_one_or_none()

    async def update_preferences(self, user_id: str, updates: dict) -> UserPreference:
        pref = await self.get_preferences(user_id)
        if pref is None:
            pref = UserPreference(user_id=user_id)
            self.db.add(pref)
        for k, v in updates.items():
            if hasattr(pref, k) and v is not None:
                setattr(pref, k, v)
        await self.db.commit()
        await self.db.refresh(pref)
        return pref

    async def create_resume(self, *, user_id: str, filename: str, raw_text: str, extracted_data: dict) -> ResumeRecord:
        rec = ResumeRecord(user_id=user_id, filename=filename, raw_text=raw_text, extracted_data=extracted_data)
        self.db.add(rec)
        await self.db.commit()
        await self.db.refresh(rec)
        return rec

    async def list_resumes(self, user_id: str) -> list[ResumeRecord]:
        res = await self.db.execute(
            select(ResumeRecord).where(ResumeRecord.user_id == user_id).order_by(desc(ResumeRecord.created_at))
        )
        return list(res.scalars().all())

    async def get_resume(self, resume_id: str) -> ResumeRecord | None:
        res = await self.db.execute(select(ResumeRecord).where(ResumeRecord.id == resume_id))
        return res.scalar_one_or_none()

    async def create_jd(self, *, user_id: str, title: str, company: str, raw_text: str, extracted_data: dict) -> JobDescriptionRecord:
        rec = JobDescriptionRecord(
            user_id=user_id, title=title, company=company, raw_text=raw_text, extracted_data=extracted_data
        )
        self.db.add(rec)
        await self.db.commit()
        await self.db.refresh(rec)
        return rec

    async def list_jds(self, user_id: str) -> list[JobDescriptionRecord]:
        res = await self.db.execute(
            select(JobDescriptionRecord)
            .where(JobDescriptionRecord.user_id == user_id)
            .order_by(desc(JobDescriptionRecord.created_at))
        )
        return list(res.scalars().all())

    async def get_jd(self, jd_id: str) -> JobDescriptionRecord | None:
        res = await self.db.execute(select(JobDescriptionRecord).where(JobDescriptionRecord.id == jd_id))
        return res.scalar_one_or_none()

    async def create_interview(self, **kwargs) -> Interview:
        interview = Interview(**kwargs)
        self.db.add(interview)
        await self.db.flush()
        session = InterviewSession(interview_id=interview.id, state="READY")
        self.db.add(session)
        interview.state = "READY"
        await self.db.commit()
        await self.db.refresh(interview)
        return interview

    async def get_interview(self, interview_id: str) -> Interview | None:
        res = await self.db.execute(select(Interview).where(Interview.id == interview_id))
        return res.scalar_one_or_none()

    async def list_interviews(self, user_id: str) -> list[Interview]:
        res = await self.db.execute(
            select(Interview).where(Interview.user_id == user_id).order_by(desc(Interview.created_at))
        )
        return list(res.scalars().all())

    async def update_interview_state(self, interview_id: str, state: str, completed: bool = False) -> Interview | None:
        interview = await self.get_interview(interview_id)
        if not interview:
            return None
        interview.state = state
        if completed:
            interview.completed_at = datetime.now(timezone.utc)
        await self.db.commit()
        await self.db.refresh(interview)
        return interview

    async def add_message(
        self,
        *,
        interview_id: str,
        turn_id: int,
        role: str,
        content: str,
        intent: str | None = None,
        latency_ms: float | None = None,
        interrupted: bool = False,
    ) -> Message:
        msg = Message(
            interview_id=interview_id,
            turn_id=turn_id,
            role=role,
            content=content,
            intent=intent,
            latency_ms=latency_ms,
            interrupted=interrupted,
        )
        self.db.add(msg)
        await self.db.commit()
        await self.db.refresh(msg)
        return msg

    async def list_messages(self, interview_id: str) -> list[Message]:
        res = await self.db.execute(
            select(Message).where(Message.interview_id == interview_id).order_by(Message.created_at)
        )
        return list(res.scalars().all())

    async def add_question(self, *, interview_id: str, topic: str, question_text: str, is_followup: bool = False) -> InterviewQuestion:
        q = InterviewQuestion(
            interview_id=interview_id, topic=topic, question_text=question_text, is_followup=is_followup
        )
        self.db.add(q)
        await self.db.commit()
        return q

    async def list_questions(self, interview_id: str) -> list[InterviewQuestion]:
        res = await self.db.execute(
            select(InterviewQuestion)
            .where(InterviewQuestion.interview_id == interview_id)
            .order_by(InterviewQuestion.created_at)
        )
        return list(res.scalars().all())

    async def add_answer_evaluation(self, **kwargs) -> AnswerEvaluation:
        ev = AnswerEvaluation(**kwargs)
        self.db.add(ev)
        await self.db.commit()
        return ev

    async def list_answer_evaluations(self, interview_id: str) -> list[AnswerEvaluation]:
        res = await self.db.execute(
            select(AnswerEvaluation).where(AnswerEvaluation.interview_id == interview_id).order_by(AnswerEvaluation.turn_id)
        )
        return list(res.scalars().all())

    async def save_report(self, **kwargs) -> InterviewReport:
        existing = await self.get_report(kwargs["interview_id"])
        if existing:
            for k, v in kwargs.items():
                setattr(existing, k, v)
            await self.db.commit()
            await self.db.refresh(existing)
            return existing
        report = InterviewReport(**kwargs)
        self.db.add(report)
        await self.db.commit()
        await self.db.refresh(report)
        return report

    async def get_report(self, interview_id: str) -> InterviewReport | None:
        res = await self.db.execute(select(InterviewReport).where(InterviewReport.interview_id == interview_id))
        return res.scalar_one_or_none()

    async def list_reports_for_user(self, user_id: str) -> list[tuple[Interview, InterviewReport]]:
        stmt = (
            select(Interview, InterviewReport)
            .join(InterviewReport, Interview.id == InterviewReport.interview_id)
            .where(Interview.user_id == user_id)
            .order_by(desc(InterviewReport.created_at))
        )
        res = await self.db.execute(stmt)
        return list(res.all())

    async def log_usage(self, *, user_id: str, interview_id: str | None, provider: str, operation: str, latency_ms: float):
        log = UsageLog(
            user_id=user_id,
            interview_id=interview_id,
            provider=provider,
            operation=operation,
            latency_ms=latency_ms,
        )
        self.db.add(log)
        await self.db.commit()
