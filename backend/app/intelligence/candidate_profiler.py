def build_candidate_profile(
    *,
    resume_data: dict | None,
    jd_data: dict | None,
    role: str = "Software Engineer",
) -> dict:
    """
    Correlate candidate resume against job description to identify:
    - Matching skills (to verify deeply, never assume mastery)
    - Missing / unverified skills (to probe gently or test conceptual understanding)
    - Relevant projects
    - Personalized focus topics
    """
    resume_skills = list(dict.fromkeys((resume_data or {}).get("skills", [])))
    jd_skills = list(dict.fromkeys((jd_data or {}).get("required_skills", [])))

    resume_lower = {s.lower(): s for s in resume_skills}
    jd_lower = {s.lower(): s for s in jd_skills}

    matching = [jd_lower[k] for k in jd_lower if k in resume_lower]
    missing = [jd_lower[k] for k in jd_lower if k not in resume_lower]
    extra_resume = [s for s in resume_skills if s.lower() not in jd_lower]

    projects = (resume_data or {}).get("projects", [])
    relevant_projects = [
        p for p in projects
        if any(skill.lower() in p.lower() for skill in (matching or resume_skills))
    ] or projects[:3]

    focus_topics = []
    if matching:
        focus_topics.append(f"Deep verification of matching skills: {', '.join(matching[:4])}")
    if missing:
        focus_topics.append(f"Gap assessment on JD requirements: {', '.join(missing[:4])}")
    if relevant_projects:
        focus_topics.append("Architecture & trade-offs in candidate's listed projects")
    if not focus_topics:
        focus_topics.append(f"Core engineering fundamentals for {role}")

    return {
        "role": (jd_data or {}).get("title") or role,
        "company": (jd_data or {}).get("company", ""),
        "matching_skills": matching,
        "missing_or_unverified_skills": missing,
        "additional_resume_skills": extra_resume[:8],
        "relevant_projects": relevant_projects[:4],
        "experience": (resume_data or {}).get("experience", [])[:5],
        "qualifications": (resume_data or {}).get("qualifications", [])[:4],
        "certifications": (resume_data or {}).get("certifications", [])[:4],
        "focus_topics": focus_topics,
        "years_experience": (resume_data or {}).get("years_experience"),
    }
