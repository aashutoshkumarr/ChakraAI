from .knowledge_base import ROLE_QUESTION_BANKS, resolve_role_track


class QuestionEngine:
    """Generates personalized opening and topic questions grounded in Role, Resume, JD, and Domain Knowledge."""

    def build_opening(self, interview: dict) -> tuple[str, str]:
        role = interview.get("role", "Software Engineer")
        company = interview.get("company", "Chakra Tech")
        interview_type = interview.get("interview_type", "technical")
        profile = interview.get("candidate_profile") or {}
        matching = profile.get("matching_skills", [])
        projects = profile.get("relevant_projects", [])

        if projects:
            msg = (
                f"Welcome to your {role} interview for {company}. "
                f"I noticed on your resume you worked on: {projects[0][:110]}. "
                "Walk me through the architecture you designed there and the toughest bottleneck you solved."
            )
            return "Project Architecture", msg

        if matching:
            skill = matching[0]
            msg = (
                f"Hi, I'm Chakra, your interviewer for the {role} role at {company}. "
                f"Since {skill} is a core requirement here, let's start with a practical scenario: "
                f"how do you structure {skill} in production for reliability and low latency?"
            )
            return skill, msg

        track = resolve_role_track(role, interview_type)
        bank = ROLE_QUESTION_BANKS.get(track, ROLE_QUESTION_BANKS["fullstack_backend"])
        topic, q = bank[0]
        return (
            topic,
            f"Hi, I'm Chakra, your interviewer for the {role} role at {company}. {q}",
        )

    def next_personalized_question(self, interview: dict, covered_topics: list[str]) -> tuple[str, str]:
        role = interview.get("role", "Software Engineer")
        interview_type = interview.get("interview_type", "technical")
        profile = interview.get("candidate_profile") or {}
        covered_set = {t.lower() for t in covered_topics}

        matching = [s for s in profile.get("matching_skills", []) if s.lower() not in covered_set]
        missing = [s for s in profile.get("missing_or_unverified_skills", []) if s.lower() not in covered_set]

        if matching:
            skill = matching[0]
            return (
                skill,
                f"Let's switch gears to {skill}. Can you explain a subtle production pitfall or performance trade-off you've encountered when using {skill}?",
            )

        if missing:
            skill = missing[0]
            return (
                skill,
                f"The job description also emphasizes {skill}, which wasn't highlighted directly on your resume. How would you approach learning or applying {skill} in a real service?",
            )

        track = resolve_role_track(role, interview_type)
        bank = ROLE_QUESTION_BANKS.get(track, ROLE_QUESTION_BANKS["fullstack_backend"])
        for topic, q in bank:
            if topic.lower() not in covered_set:
                return topic, q

        # Cross-pollinate with system design & behavioral pools so interviews can go many turns without repeating
        for fallback_track in ("system_design", "behavioral", "fullstack_backend", "ai_engineer"):
            for topic, q in ROLE_QUESTION_BANKS[fallback_track]:
                if topic.lower() not in covered_set:
                    return topic, q

        return (
            "Engineering Trade-offs",
            "What is one architectural or product decision from a recent project that you would redesign today knowing what you know now, and why?",
        )
