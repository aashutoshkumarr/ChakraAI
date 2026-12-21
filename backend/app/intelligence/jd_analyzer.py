import re

from ..core.security import sanitize_untrusted_document
from .resume_parser import extract_skills


def analyze_job_description(raw_text: str, title: str = "", company: str = "") -> dict:
    clean = sanitize_untrusted_document(raw_text)
    required_skills = extract_skills(clean)

    exp_match = re.search(r"(\d+)\+?\s*(?:years?|yrs?)", clean, re.IGNORECASE)
    min_years = int(exp_match.group(1)) if exp_match else None

    lines = [ln.strip("•-* \t") for ln in clean.splitlines() if ln.strip()]
    responsibilities = [
        ln for ln in lines
        if len(ln) > 25 and re.search(r"\b(design|build|scale|own|optimize|collaborate|develop|manage|api|service)\b", ln, re.IGNORECASE)
    ][:6]

    return {
        "title": title.strip() or "Software Engineer",
        "company": company.strip(),
        "required_skills": required_skills,
        "min_years": min_years,
        "responsibilities": responsibilities,
    }
