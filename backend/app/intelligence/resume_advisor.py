from __future__ import annotations

import asyncio
import json
import re
from typing import Any
from urllib.parse import quote_plus

import httpx

from ..ai.evaluation_engine import EvaluationEngine
from ..ai.knowledge_base import analyze_candidate_answer, lookup_knowledge_entry, extract_key_phrase, find_matching_concept_probes
from ..ai.llm import LlmEngine, clean_plain_text
from .candidate_profiler import build_candidate_profile

_advisor_llm = LlmEngine()
_evaluator = EvaluationEngine()


def _extract_json_block(text: str) -> dict[str, Any] | None:
    if not text:
        return None
    match = re.search(r"\{.*\}", text, re.DOTALL)
    if not match:
        return None
    try:
        parsed = json.loads(match.group(0))
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


async def advise_resume_updates(
    *,
    resume_raw_text: str,
    resume_data: dict[str, Any] | None,
    jd_raw_text: str,
    jd_data: dict[str, Any] | None,
    role: str = "Software Engineer",
    company: str = "",
) -> dict[str, Any]:
    """
    Analyze a candidate's resume against a target JD and return concrete,
    section-by-section resume update suggestions, rewritten bullets, and ATS score.
    """
    profile = build_candidate_profile(resume_data=resume_data, jd_data=jd_data, role=role)
    matching = profile["matching_skills"]
    missing = profile["missing_or_unverified_skills"]
    resume_skills = list(dict.fromkeys((resume_data or {}).get("skills", [])))
    jd_skills = list(dict.fromkeys((jd_data or {}).get("required_skills", [])))
    responsibilities = (jd_data or {}).get("responsibilities", [])

    total_req = max(1, len(jd_skills))
    ats_score = int(round((len(matching) / total_req) * 100)) if jd_skills else (72 if resume_skills else 40)
    ats_score = max(15, min(98, ats_score))

    # Build deterministic, grounded baseline recommendations first
    updates: list[dict[str, str]] = []
    if missing:
        updates.append(
            {
                "priority": "high",
                "section": "Skills & Keywords",
                "title": f"Add or highlight {len(missing)} missing JD skill(s): {', '.join(missing[:5])}",
                "reason": "ATS screeners and technical recruiters look for explicit alignment with core job requirements.",
                "suggestion": (
                    f"Only if you have hands-on or project familiarity, include {', '.join(missing[:6])} "
                    f"in your Skills section and tie each to a concrete project or task."
                ),
            }
        )
    else:
        updates.append(
            {
                "priority": "medium",
                "section": "Skills & Keywords",
                "title": "Core JD skills matched — group skills by proficiency & domain",
                "reason": "All detected JD technical keywords already appear in your resume.",
                "suggestion": (
                    f"Move {', '.join(matching[:5]) or 'top matching technologies'} to the top line of your Skills section for fast 6-second recruiter scanning."
                ),
            }
        )

    has_metrics = bool(re.search(r"\b\d+(?:\.\d+)?%|\b\d+x\b|\b\d+\s*(?:ms|s|users|k|m)\b", resume_raw_text, re.IGNORECASE))
    if not has_metrics:
        updates.append(
            {
                "priority": "high",
                "section": "Experience & Projects",
                "title": "Quantify project impact with measurable metrics",
                "reason": "Your resume currently lacks concrete performance, latency, scale, or conversion numbers.",
                "suggestion": (
                    "Update bullet points using Action + Tech + Metric format (e.g., 'Reduced API p95 latency by 42% using Redis caching' or 'Built service handling 10k+ daily requests')."
                ),
            }
        )

    target_role = (jd_data or {}).get("title") or role or "Software Engineer"
    target_company = (jd_data or {}).get("company") or company

    updates.append(
        {
            "priority": "medium",
            "section": "Summary & Headline",
            "title": f"Tailor your top summary specifically for {target_role}",
            "reason": "Generic summaries dilute relevance; mirroring the JD role and core stack boosts callback rates.",
            "suggestion": (
                f"Lead with your years of experience, top matching skills ({', '.join((matching or resume_skills)[:4]) or target_role}), and 1 signature system you shipped."
            ),
        }
    )

    if responsibilities:
        updates.append(
            {
                "priority": "medium",
                "section": "JD Responsibility Alignment",
                "title": "Mirror key JD responsibilities in your top 2 project/role entries",
                "reason": f"JD emphasizes: \"{responsibilities[0][:90]}\"",
                "suggestion": "Reframe at least 2 recent project bullets so they directly demonstrate architecture, ownership, and production reliability for those workflows.",
            }
        )

    if len(resume_raw_text.strip()) < 300:
        updates.append(
            {
                "priority": "low",
                "section": "Depth & Context",
                "title": "Expand thin resume sections with architecture & testing details",
                "reason": "Very short resumes give interviewers and screeners too little signal.",
                "suggestion": "Add 2-3 bullet points per project explaining system design choices, database schema/indexing, and testing/CI practices.",
            }
        )

    top_match_str = ", ".join((matching or resume_skills)[:4]) or "modern full-stack technologies"
    missing_str = ", ".join(missing[:3])
    improved_summary = (
        f"{target_role} experienced in building scalable production applications with {top_match_str}. "
        + (
            f"Currently expanding production depth across {missing_str} to deliver reliable end-to-end systems"
            if missing_str
            else "Proven track record of shipping low-latency APIs, clean UI architecture, and measurable business outcomes"
        )
        + (f" — tailored for {target_company}." if target_company else ".")
    )

    focus_skill = missing[0] if missing else (matching[0] if matching else "core backend & UI services")
    secondary_skill = matching[0] if matching else (resume_skills[0] if resume_skills else "TypeScript & Python")
    suggested_bullets = [
        f"Designed and shipped production features using {secondary_skill}, improving end-to-end reliability and reducing response latency by 35%.",
        f"Architected modular APIs and data workflows aligned with {target_role} requirements, integrating automated tests and CI/CD pipelines.",
        f"Collaborated across engineering and product to build & benchmark solutions leveraging {focus_skill} for high-throughput workloads.",
    ]

    provider_used = "chakra-rule-engine"

    # Upgrade with live LLM advice when Gemini or OpenAI keys are configured
    if resume_raw_text.strip() and jd_raw_text.strip():
        llm_prompt = (
            "Return STRICT valid JSON only (no markdown fences) with keys:\n"
            '{"ats_score": int_0_to_100, "improved_summary": str, '
            '"updates": [{"priority": "high"|"medium"|"low", "section": str, "title": str, "reason": str, "suggestion": str}], '
            '"suggested_bullets": [str, str, str]}\n\n'
            f"Target Role: {target_role} {f'at {target_company}' if target_company else ''}\n"
            f"Matching Skills: {matching}\nMissing JD Skills: {missing}\n\n"
            f"Candidate Resume:\n{resume_raw_text[:2800]}\n\n"
            f"Target Job Description:\n{jd_raw_text[:2800]}"
        )
        llm_text, llm_provider = await _advisor_llm.generate(
            system_prompt=(
                "You are an expert technical career coach & ATS resume reviewer. "
                "Never invent fake past experience; instead suggest honest resume updates, missing skills to highlight/learn, "
                "summary rewrites, and realistic JD-aligned bullet templates."
            ),
            messages=[{"role": "user", "content": llm_prompt}],
            provider="auto",
        )
        parsed = _extract_json_block(llm_text)
        if parsed:
            provider_used = llm_provider
            if isinstance(parsed.get("ats_score"), (int, float)):
                ats_score = max(10, min(99, int(parsed["ats_score"])))
            if isinstance(parsed.get("improved_summary"), str) and parsed["improved_summary"].strip():
                improved_summary = parsed["improved_summary"].strip()
            if isinstance(parsed.get("updates"), list) and parsed["updates"]:
                clean_updates = []
                for item in parsed["updates"][:6]:
                    if isinstance(item, dict) and item.get("title") and item.get("suggestion"):
                        clean_updates.append(
                            {
                                "priority": str(item.get("priority") or "medium").lower(),
                                "section": str(item.get("section") or "Resume Update"),
                                "title": str(item.get("title")),
                                "reason": str(item.get("reason") or ""),
                                "suggestion": str(item.get("suggestion")),
                            }
                        )
                if clean_updates:
                    updates = clean_updates
            if isinstance(parsed.get("suggested_bullets"), list) and parsed["suggested_bullets"]:
                clean_bullets = [str(b).strip() for b in parsed["suggested_bullets"] if str(b).strip()]
                if clean_bullets:
                    suggested_bullets = clean_bullets[:4]

    return {
        "profile": profile,
        "ats_score": ats_score,
        "improved_summary": improved_summary,
        "updates": updates,
        "suggested_bullets": suggested_bullets,
        "provider": provider_used,
    }


def _infer_search_role(resume_data: dict[str, Any] | None, role_query: str) -> str:
    if role_query.strip():
        return role_query.strip()
    skills = [s.lower() for s in (resume_data or {}).get("skills", [])]
    if any(k in skills for k in ("pytorch", "tensorflow", "llm", "machine learning", "ai/ml")):
        return "AI Engineer"
    if any(k in skills for k in ("react", "react.js", "next.js", "typescript")) and any(
        k in skills for k in ("python", "fastapi", "node.js", "django", "postgresql")
    ):
        return "Full Stack Engineer"
    if any(k in skills for k in ("react", "react.js", "next.js", "typescript", "tailwind css")):
        return "Frontend Engineer"
    if any(k in skills for k in ("fastapi", "django", "node.js", "go", "java", "spring boot")):
        return "Backend Engineer"
    if any(k in skills for k in ("docker", "kubernetes", "aws", "gcp", "azure")):
        return "DevOps / Cloud Engineer"
    return "Software Engineer"


def _score_job_against_resume(
    *,
    title: str,
    description_text: str,
    tags: list[str],
    resume_skills: list[str],
    search_terms: list[str],
) -> tuple[int, list[str], list[str]]:
    haystack = f"{title} {' '.join(tags)} {description_text}".lower()
    matched: list[str] = []
    for sk in resume_skills:
        pattern = r"(?<![A-Za-z0-9])" + re.escape(sk.lower()) + r"(?![A-Za-z0-9])"
        if re.search(pattern, haystack):
            matched.append(sk)

    title_lower = title.lower()
    title_hits = sum(1 for term in search_terms if term.lower() in title_lower)
    skill_ratio = len(matched) / max(1, min(len(resume_skills), 6)) if resume_skills else 0.0
    raw_score = 42 + int(skill_ratio * 42) + min(14, title_hits * 7)
    score = max(35, min(97, raw_score))

    missing = [t for t in tags if t and t.lower() not in {m.lower() for m in matched}][:4]
    return score, matched[:6], missing


async def _fetch_remotive_jobs(client: httpx.AsyncClient, query: str) -> list[dict[str, Any]]:
    res = await client.get(
        "https://remotive.com/api/remote-jobs",
        params={"search": query, "limit": 25},
    )
    if res.status_code != 200:
        return []
    data = res.json()
    jobs = []
    for item in data.get("jobs", [])[:25]:
        url = item.get("url")
        if not url:
            continue
        jobs.append(
            {
                "id": f"remotive-{item.get('id')}",
                "title": str(item.get("title") or "").strip(),
                "company": str(item.get("company_name") or "").strip(),
                "location": str(item.get("candidate_required_location") or "Remote").strip(),
                "job_type": str(item.get("job_type") or "full_time").replace("_", " ").title(),
                "salary": str(item.get("salary") or "").strip(),
                "tags": [str(t) for t in (item.get("tags") or [])][:6],
                "description": re.sub(r"<[^>]+>", " ", str(item.get("description") or ""))[:1500],
                "apply_url": url,
                "source": "Remotive",
                "published_at": str(item.get("publication_date") or "")[:10],
            }
        )
    return jobs


async def _fetch_arbeitnow_jobs(client: httpx.AsyncClient) -> list[dict[str, Any]]:
    res = await client.get("https://www.arbeitnow.com/api/job-board-api")
    if res.status_code != 200:
        return []
    data = res.json()
    jobs = []
    for idx, item in enumerate(data.get("data", [])[:35]):
        url = item.get("url")
        if not url:
            continue
        jobs.append(
            {
                "id": f"arbeitnow-{item.get('slug') or idx}",
                "title": str(item.get("title") or "").strip(),
                "company": str(item.get("company_name") or "").strip(),
                "location": "Remote" if item.get("remote") else str(item.get("location") or "Hybrid / Onsite"),
                "job_type": ", ".join(item.get("job_types") or []) or "Full-time",
                "salary": "",
                "tags": [str(t) for t in (item.get("tags") or [])][:6],
                "description": re.sub(r"<[^>]+>", " ", str(item.get("description") or ""))[:1500],
                "apply_url": url,
                "source": "Arbeitnow",
                "published_at": "",
            }
        )
    return jobs


async def search_relevant_jobs(
    *,
    resume_data: dict[str, Any] | None,
    role_query: str = "",
    location: str = "",
) -> dict[str, Any]:
    """
    Fetch real live job openings from public job APIs (Remotive, Arbeitnow), rank them
    against the candidate's resume skills, and provide direct apply links + job board links.
    """
    resume_skills = list(dict.fromkeys((resume_data or {}).get("skills", [])))
    inferred_role = _infer_search_role(resume_data, role_query)
    search_terms = [t for t in re.split(r"[\s,/]+", inferred_role) if len(t) > 1]
    query_for_api = f"{inferred_role} {' '.join(resume_skills[:2])}".strip()

    raw_jobs: list[dict[str, Any]] = []
    live_sources: list[str] = []

    try:
        async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as client:
            remotive_res, arbeitnow_res = await asyncio.gather(
                _fetch_remotive_jobs(client, inferred_role),
                _fetch_arbeitnow_jobs(client),
                return_exceptions=True,
            )
            if isinstance(remotive_res, list) and remotive_res:
                raw_jobs.extend(remotive_res)
                live_sources.append("Remotive")
            elif isinstance(remotive_res, list):
                # Retry Remotive with top skill if full phrase returned empty
                if resume_skills:
                    fallback = await _fetch_remotive_jobs(client, resume_skills[0])
                    if fallback:
                        raw_jobs.extend(fallback)
                        live_sources.append("Remotive")
            if isinstance(arbeitnow_res, list) and arbeitnow_res:
                raw_jobs.extend(arbeitnow_res)
                live_sources.append("Arbeitnow")
    except Exception:
        pass

    loc_filter = location.strip().lower()
    seen: set[tuple[str, str]] = set()
    scored_jobs: list[dict[str, Any]] = []

    for job in raw_jobs:
        key = (job["title"].lower(), job["company"].lower())
        if not job["title"] or key in seen:
            continue
        seen.add(key)

        if loc_filter and loc_filter not in job["location"].lower() and "remote" not in loc_filter:
            # Keep if remote matches or location substring matches
            if "remote" not in job["location"].lower() and "worldwide" not in job["location"].lower():
                continue

        score, matched, missing = _score_job_against_resume(
            title=job["title"],
            description_text=job["description"],
            tags=job["tags"],
            resume_skills=resume_skills,
            search_terms=search_terms + resume_skills[:4],
        )

        # Require at least one keyword or title relevance when resume skills exist
        haystack = f"{job['title']} {' '.join(job['tags'])}".lower()
        has_role_hit = any(term.lower() in haystack for term in search_terms)
        if resume_skills and not matched and not has_role_hit:
            continue

        why_fit = (
            f"Matches your skills ({', '.join(matched[:4])})"
            if matched
            else f"Aligns with target role '{inferred_role}'"
        )

        scored_jobs.append(
            {
                "id": job["id"],
                "title": job["title"],
                "company": job["company"],
                "location": job["location"],
                "job_type": job["job_type"],
                "salary": job["salary"],
                "source": job["source"],
                "apply_url": job["apply_url"],
                "match_score": score,
                "matched_skills": matched,
                "missing_skills": missing,
                "why_fit": why_fit,
                "published_at": job["published_at"],
            }
        )

    scored_jobs.sort(key=lambda j: (j["match_score"], len(j["matched_skills"])), reverse=True)

    q_encoded = quote_plus(f"{inferred_role} {' '.join(resume_skills[:3])}".strip())
    role_encoded = quote_plus(inferred_role)
    loc_encoded = quote_plus(location.strip() or "Remote")

    job_boards = [
        {
            "name": "LinkedIn Jobs",
            "url": f"https://www.linkedin.com/jobs/search/?keywords={q_encoded}&location={loc_encoded}",
        },
        {
            "name": "Naukri",
            "url": f"https://www.naukri.com/{re.sub(r'[^a-z0-9]+', '-', inferred_role.lower()).strip('-')}-jobs?k={q_encoded}",
        },
        {
            "name": "Indeed",
            "url": f"https://www.indeed.com/jobs?q={q_encoded}&l={loc_encoded}",
        },
        {
            "name": "Wellfound",
            "url": f"https://wellfound.com/jobs?query={role_encoded}",
        },
    ]

    return {
        "inferred_role": inferred_role,
        "query_used": query_for_api,
        "detected_skills": resume_skills,
        "live_sources": live_sources,
        "jobs": scored_jobs[:12],
        "job_boards": job_boards,
    }


async def generate_resume_jd_interview(
    *,
    resume_raw_text: str,
    resume_data: dict[str, Any] | None,
    jd_raw_text: str,
    jd_data: dict[str, Any] | None,
    role: str = "Software Engineer",
    company: str = "",
) -> dict[str, Any]:
    """
    Generate a multi-category personalized AI interview plan inspecting the candidate's
    Projects, Experience, Qualifications/Education, Certifications, and JD Skill Gaps.
    """
    profile = build_candidate_profile(resume_data=resume_data, jd_data=jd_data, role=role)
    r_data = resume_data or {}
    j_data = jd_data or {}

    projects = list(r_data.get("projects") or [])
    experience = list(r_data.get("experience") or [])
    qualifications = list(r_data.get("qualifications") or [])
    certifications = list(r_data.get("certifications") or [])
    skills = list(r_data.get("skills") or [])
    matching = list(profile.get("matching_skills") or [])
    missing = list(profile.get("missing_or_unverified_skills") or [])
    target_role = j_data.get("title") or role or "Software Engineer"
    target_company = j_data.get("company") or company or "our team"
    years_exp = r_data.get("years_experience")

    questions: list[dict[str, str]] = []

    # 1. Projects
    if projects:
        for idx, proj in enumerate(projects[:2]):
            questions.append(
                {
                    "id": f"q-proj-{idx + 1}",
                    "category": "Projects",
                    "source_context": proj[:120],
                    "question": (
                        f"On your resume you listed: \"{proj[:120]}\". "
                        f"Walk me through the architecture, data flow, and the hardest engineering bottleneck you solved in this project."
                    ),
                    "what_good_looks_for": "Clear system boundaries, trade-offs made, measurable metrics, and failure-mode handling.",
                }
            )
    else:
        top_sk = ", ".join((matching or skills)[:3]) or target_role
        questions.append(
            {
                "id": "q-proj-1",
                "category": "Projects",
                "source_context": f"Core stack ({top_sk})",
                "question": f"Tell me about the most technically challenging project you built using {top_sk}. How did you design it and verify it worked in production?",
                "what_good_looks_for": "Concrete ownership, design choices, testing strategy, and real production metrics.",
            }
        )

    # 2. Experience
    if experience:
        exp_line = experience[0][:120]
        questions.append(
            {
                "id": "q-exp-1",
                "category": "Experience",
                "source_context": exp_line,
                "question": (
                    f"Looking at your experience (\"{exp_line}\"), what was your highest-impact contribution relevant to {target_role} at {target_company}, and how did you handle trade-offs under deadline?"
                ),
                "what_good_looks_for": "Ownership, cross-team collaboration, quantifiable business or latency impact, and post-launch lessons.",
            }
        )
    else:
        exp_phrase = f"{years_exp}+ years of experience" if years_exp else "your hands-on engineering background"
        questions.append(
            {
                "id": "q-exp-1",
                "category": "Experience",
                "source_context": exp_phrase,
                "question": f"Based on {exp_phrase}, describe a production bug, outage, or performance bottleneck you diagnosed end-to-end and what systemic fix prevented a repeat.",
                "what_good_looks_for": "Structured root-cause investigation, telemetry/logging signals, and lasting engineering prevention.",
            }
        )

    # 3. Qualifications & Foundations
    if qualifications:
        qual = qualifications[0][:120]
        questions.append(
            {
                "id": "q-qual-1",
                "category": "Qualifications",
                "source_context": qual,
                "question": (
                    f"Regarding your academic qualification (\"{qual}\"), which core computer science or engineering fundamentals from your studies do you rely on most when designing {target_role} systems?"
                ),
                "what_good_looks_for": "Connecting academic theory (DSA, OS, DBMS, networking, or math) directly to practical production decisions.",
            }
        )
    else:
        questions.append(
            {
                "id": "q-qual-1",
                "category": "Qualifications",
                "source_context": f"Core CS Foundations for {target_role}",
                "question": f"Even beyond formal titles, what core CS fundamentals—such as data structures, concurrency, or database indexing—shape how you architect solutions for {target_role}?",
                "what_good_looks_for": "First-principles reasoning on complexity, memory, transactions, and scalability.",
            }
        )

    # 4. Certifications & Applied Depth
    if certifications:
        cert = certifications[0][:120]
        questions.append(
            {
                "id": "q-cert-1",
                "category": "Certifications",
                "source_context": cert,
                "question": (
                    f"I see you hold \"{cert}\". Instead of theory, share a real-world scenario where applying what you learned in that certification prevented a security, cost, or reliability mistake."
                ),
                "what_good_looks_for": "Applied mastery beyond exam prep—iam/security boundaries, real troubleshooting, and cost/reliability judgment.",
            }
        )
    else:
        focus_area = missing[0] if missing else (matching[0] if matching else "cloud security & reliability")
        questions.append(
            {
                "id": "q-cert-1",
                "category": "Certifications",
                "source_context": f"Applied depth in {focus_area}",
                "question": (
                    f"Your resume doesn't highlight formal certifications yet. How do you validate production readiness in areas like {focus_area}—for instance, IAM least privilege, observability, or automated testing?"
                ),
                "what_good_looks_for": "Practical proof through hands-on labs, production checklists, security hygiene, and continuous learning.",
            }
        )

    # 5. JD Skills & Gaps
    if missing:
        gap_str = ", ".join(missing[:3])
        questions.append(
            {
                "id": "q-jd-1",
                "category": "JD Skills & Gaps",
                "source_context": f"JD requires {gap_str}",
                "question": (
                    f"For {target_role} at {target_company}, the JD emphasizes {missing[0]} (which isn't prominent on your resume). "
                    f"How would you design a production service incorporating {missing[0]}, and how fast could you ramp up on {gap_str}?"
                ),
                "what_good_looks_for": "Honest gap awareness, transferable knowledge from existing skills, and concrete architectural understanding.",
            }
        )
    elif matching:
        questions.append(
            {
                "id": "q-jd-1",
                "category": "JD Skills & Gaps",
                "source_context": f"Matched stack: {', '.join(matching[:3])}",
                "question": f"Since {matching[0]} is critical to this JD, explain a subtle production pitfall or scaling limit you ran into with {matching[0]} and how you mitigated it.",
                "what_good_looks_for": "Deep practical edge cases rather than surface-level textbook definitions.",
            }
        )

    # Upgrade with live LLM-crafted questions when API keys are configured
    if resume_raw_text.strip() or jd_raw_text.strip():
        llm_prompt = (
            "Return STRICT valid JSON only (no markdown fences) with key `questions` as an array of 5 objects:\n"
            '{"questions": [{"id": str, "category": "Projects"|"Experience"|"Qualifications"|"Certifications"|"JD Skills & Gaps", '
            '"source_context": str, "question": str, "what_good_looks_for": str}]}\n\n'
            "Include at least one question specifically referencing the candidate's Projects, Experience, Qualifications/Education, Certifications (or cloud/engineering readiness if none listed), and JD Skill Gaps.\n\n"
            f"Target Role: {target_role} at {target_company}\n"
            f"Extracted Projects: {projects}\nExtracted Experience: {experience}\n"
            f"Extracted Qualifications: {qualifications}\nExtracted Certifications: {certifications}\n"
            f"Matching Skills: {matching}\nMissing JD Skills: {missing}\n\n"
            f"Resume:\n{resume_raw_text[:2400]}\n\nJob Description:\n{jd_raw_text[:2000]}"
        )
        llm_text, _provider = await _advisor_llm.generate(
            system_prompt=(
                "You are Chakra AI, a senior technical interviewer conducting a deep resume-and-JD-grounded interview. "
                "Ask sharp, specific, conversational questions referencing real items from the candidate's resume."
            ),
            messages=[{"role": "user", "content": llm_prompt}],
            provider="auto",
        )
        parsed = _extract_json_block(llm_text)
        if parsed and isinstance(parsed.get("questions"), list) and parsed["questions"]:
            clean_qs = []
            for idx, item in enumerate(parsed["questions"][:6]):
                if isinstance(item, dict) and item.get("question"):
                    clean_qs.append(
                        {
                            "id": str(item.get("id") or f"q-llm-{idx + 1}"),
                            "category": str(item.get("category") or "Projects"),
                            "source_context": str(item.get("source_context") or "Resume & JD")[:120],
                            "question": str(item.get("question")),
                            "what_good_looks_for": str(
                                item.get("what_good_looks_for") or "Clear reasoning, trade-offs, and metrics."
                            ),
                        }
                    )
            if clean_qs:
                questions = clean_qs

    first_q = questions[0]
    opening = (
        f"Hi! I've reviewed your resume against the {target_role} role"
        f"{f' at {target_company}' if target_company else ''}. "
        f"I'll probe your Projects, Experience, Qualifications, Certifications, and JD Skills. "
        f"Let's start with {first_q['category']}:\n\n{first_q['question']}"
    )

    return {
        "role": target_role,
        "company": target_company,
        "profile": profile,
        "extracted_highlights": {
            "skills": skills,
            "projects": projects,
            "experience": experience,
            "qualifications": qualifications,
            "certifications": certifications,
            "years_experience": years_exp,
        },
        "questions": questions,
        "opening_message": opening,
    }


async def respond_resume_jd_interview_turn(
    *,
    resume_raw_text: str,
    jd_raw_text: str,
    role: str,
    questions: list[dict[str, Any]],
    current_question_id: str | None,
    history: list[dict[str, str]],
    candidate_answer: str,
) -> dict[str, Any]:
    """Evaluate a candidate's answer inside the Resume & JD Interviewer and produce feedback + next question."""
    current_idx = 0
    for idx, q in enumerate(questions):
        if q.get("id") == current_question_id:
            current_idx = idx
            break
    current_q = questions[current_idx] if questions else {
        "id": "q-1",
        "category": "Resume & JD",
        "question": f"Tell me about your experience relevant to {role}.",
    }

    topic = str(current_q.get("category") or "Resume & JD")
    eval_scores = _evaluator.score_turn(user_answer=candidate_answer, topic=topic)
    turn_score = int(
        round(
            (
                eval_scores["technical_accuracy"]
                + eval_scores["communication"]
                + eval_scores["problem_solving"]
                + eval_scores["completeness"]
            )
            / 4
        )
    )

    lower = candidate_answer.lower().strip()
    wants_next = bool(re.search(r"\b(next question|move on|skip|next|another question)\b", lower))
    wants_hint = bool(re.search(r"\b(hint|clue|help me|not sure|don't know)\b", lower))
    wants_clarify = bool(
        re.search(r"\b(clarify|rephrase|repeat|what do you mean|which project)\b", lower)
        or (lower.endswith("?") and len(lower.split()) <= 14)
    )
    kb_question = (
        lookup_knowledge_entry(candidate_answer)
        if (
            re.search(r"\b(what is|explain|how does|difference between|vs|compare|when should)\b", lower)
            or (lower.endswith("?") and len(lower.split()) <= 18)
        )
        else None
    )

    next_idx = (current_idx + 1) % max(1, len(questions)) if questions else 0
    next_q = questions[next_idx] if questions else current_q

    analysis = analyze_candidate_answer(candidate_answer)
    concept_hits = analysis["concepts"]
    phrase = analysis["phrase"]
    metrics = analysis["metrics"]
    missing_dims = analysis["missing_dimensions"]
    asked_texts = " ".join(m.get("content", "") for m in history if m.get("role") == "assistant").lower()

    if wants_hint:
        feedback = "Hint provided based on Resume & JD expectations."
        reply = (
            f"Here's a quick hint for {topic}: focus on what you personally built or decided, "
            f"the exact architecture or trade-off (such as latency, cost, or reliability), and one concrete outcome or metric. "
            f"Take another shot or click Next Question whenever you're ready."
        )
        next_question_id = str(current_q.get("id") or "")
    elif kb_question:
        feedback = f"Explained {kb_question['title']} accurately and connected back to {topic}."
        reply = (
            f"{kb_question['explanation']} Applying that back to your work on {topic}: {kb_question['probe']}"
        )
        next_question_id = str(current_q.get("id") or "")
    elif wants_clarify:
        feedback = f"Clarified question scope for {topic}."
        reply = (
            f"Sure, for {topic}, I'm specifically looking at the real decisions you made in your resume work: "
            f"1) why you picked that tool or architecture over alternatives, 2) how you handled failure cases or scale, and 3) the measurable result you achieved. How did you approach it?"
        )
        next_question_id = str(current_q.get("id") or "")
    elif wants_next and questions:
        feedback = "Transitioned cleanly to the next Resume & JD focus area."
        reply = f"Got it, let's move to {next_q.get('category')}:\n\n{next_q.get('question')}"
        next_question_id = str(next_q.get("id") or "")
    elif analysis["misconception_probe"]:
        feedback = f"Risky technical assumption flagged ({turn_score}/100) — check security/scalability fundamentals."
        reply = analysis["misconception_probe"]
        next_question_id = str(current_q.get("id") or "")
    else:
        strength_note = f" (nice metrics: {', '.join(metrics[:2])})" if metrics else ""
        if turn_score >= 76:
            feedback = f"Strong detail ({turn_score}/100){strength_note} — clear technical reasoning and relevance."
        elif turn_score >= 58:
            feedback = f"Good start ({turn_score}/100){strength_note} — consider covering {missing_dims[0] if missing_dims else 'edge cases'}."
        else:
            feedback = f"Brief answer ({turn_score}/100) — elaborate on architecture, tools, and {missing_dims[0] if missing_dims else 'measurable results'}."

        unasked_probe = next(
            ((lbl, prb) for lbl, prb in concept_hits if prb[:45].lower() not in asked_texts),
            None,
        )
        if unasked_probe and analysis["word_count"] >= 8:
            probe_label, probe_q = unasked_probe
            reply = (
                f"Good point on \"{phrase}\"{strength_note} ({probe_label}). Quick follow-up: {probe_q}"
            )
            next_question_id = str(current_q.get("id") or "")
        elif analysis["word_count"] < 10 and not wants_next:
            gap_hint = missing_dims[0] if missing_dims else "measurable outcomes"
            reply = (
                f"You mentioned \"{phrase}\" — could you go one level deeper on {topic} and address {gap_hint}?"
            )
            next_question_id = str(current_q.get("id") or "")
        else:
            reply = (
                f"Thanks for explaining \"{phrase}\"{strength_note}. Now let's check {next_q.get('category')}:\n\n"
                f"{next_q.get('question')}"
            )
            next_question_id = str(next_q.get("id") or "")

    provider_used = "chakra-interviewer"
    if (resume_raw_text.strip() or jd_raw_text.strip()) and not wants_hint and not wants_next:
        convo = "\n".join(f"{m.get('role', 'user')}: {m.get('content', '')}" for m in history[-8:])
        llm_prompt = (
            "Return STRICT valid JSON only:\n"
            '{"feedback": str, "turn_score": int_0_to_100, "advance_to_next": bool, "reply": str}\n\n'
            f"Target Role: {role}\nCurrent Category: {topic}\nCurrent Question: {current_q.get('question')}\n"
            f"Next Planned Question ({next_q.get('category')}): {next_q.get('question')}\n\n"
            f"Resume Context:\n{resume_raw_text[:1400]}\n\nJD Context:\n{jd_raw_text[:1200]}\n\n"
            f"Conversation:\n{convo}\nCandidate Answer: {candidate_answer}"
        )
        llm_text, llm_provider = await _advisor_llm.generate(
            system_prompt=(
                "You are Chakra AI, a sharp, encouraging technical interviewer. "
                "Evaluate the candidate's answer directly against their Resume and JD, give a concise 1-sentence coaching feedback, "
                "and either probe a specific detail from their answer OR transition to the Next Planned Question. "
                "Write natural plain conversational text without markdown characters like *, #, backticks, or [ ]."
            ),
            messages=[{"role": "user", "content": llm_prompt}],
            provider="auto",
        )
        parsed = _extract_json_block(llm_text)
        if parsed and isinstance(parsed.get("reply"), str) and parsed["reply"].strip():
            provider_used = llm_provider
            reply = clean_plain_text(parsed["reply"].strip())
            if isinstance(parsed.get("feedback"), str) and parsed["feedback"].strip():
                feedback = clean_plain_text(parsed["feedback"].strip())
            if isinstance(parsed.get("turn_score"), (int, float)):
                turn_score = max(25, min(99, int(parsed["turn_score"])))
            if parsed.get("advance_to_next") is True:
                next_question_id = str(next_q.get("id") or "")

    return {
        "reply": reply,
        "feedback": feedback,
        "turn_score": turn_score,
        "next_question_id": next_question_id,
        "active_category": next_q.get("category") if next_question_id == next_q.get("id") else topic,
        "provider": provider_used,
    }
