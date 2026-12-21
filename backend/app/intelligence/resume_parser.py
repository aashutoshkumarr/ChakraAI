import io
import re
import xml.etree.ElementTree as ET
import zipfile

from ..core.security import sanitize_untrusted_document

KNOWN_SKILLS = [
    "Python", "FastAPI", "Django", "Flask", "JavaScript", "TypeScript", "React", "React.js",
    "Next.js", "Node.js", "Express", "SQL", "PostgreSQL", "MySQL", "MongoDB", "Redis",
    "Docker", "Kubernetes", "AWS", "GCP", "Azure", "REST APIs", "GraphQL", "WebSockets",
    "WebRTC", "Git", "CI/CD", "Microservices", "System Design", "Data Structures",
    "Algorithms", "Machine Learning", "AI/ML", "PyTorch", "TensorFlow", "LLM", "Tailwind CSS",
    "Java", "Spring Boot", "C++", "Go", "Rust", "Kafka", "RabbitMQ", "Nginx", "Linux",
]

QUALIFICATION_PATTERN = re.compile(
    r"\b(b\.?tech|m\.?tech|b\.?e\.?|m\.?e\.?|b\.?sc|m\.?sc|bca|mca|mba|bba|ph\.?d|"
    r"bachelor(?:'s)?|master(?:'s)?|diploma|university|institute of technology|college|"
    r"cgpa|gpa|computer science|engineering graduate)\b",
    re.IGNORECASE,
)

CERTIFICATION_PATTERN = re.compile(
    r"\b(certified|certification|certificate|aws certified|azure|gcp|cka|ckad|pmp|"
    r"scrum master|oracle certified|ccna|cisco|coursera|udemy|nptel|deeplearning\.ai|"
    r"hackerrank certified|databricks|snowflake)\b",
    re.IGNORECASE,
)

EXPERIENCE_PATTERN = re.compile(
    r"\b(engineer|developer|architect|intern|internship|consultant|analyst|manager|lead|"
    r"associate|worked at|experience|months?|yrs?|years?|20\d{2}\s*[-–]\s*(?:20\d{2}|present|current))\b",
    re.IGNORECASE,
)

PROJECT_PATTERN = re.compile(
    r"\b(project|built|developed|architected|designed|implemented|created|launched|shipped)\b",
    re.IGNORECASE,
)


def extract_text_from_bytes(filename: str, content: bytes) -> str:
    lower = filename.lower()
    if lower.endswith(".docx"):
        try:
            with zipfile.ZipFile(io.BytesIO(content)) as zf:
                xml_bytes = zf.read("word/document.xml")
            root = ET.fromstring(xml_bytes)
            paragraphs = []
            for elem in root.iter():
                if elem.text and elem.text.strip():
                    paragraphs.append(elem.text.strip())
            return sanitize_untrusted_document(" ".join(paragraphs))
        except Exception:
            pass

    if lower.endswith(".pdf"):
        raw = content.decode("latin-1", errors="ignore")
        chunks = re.findall(r"\(([^()]{2,200})\)", raw)
        printable = [c for c in chunks if re.search(r"[A-Za-z]{2,}", c)]
        if printable:
            return sanitize_untrusted_document(" ".join(printable))

    return sanitize_untrusted_document(content.decode("utf-8", errors="ignore"))


def extract_skills(text: str) -> list[str]:
    found = []
    lower = text.lower()
    for skill in KNOWN_SKILLS:
        pattern = r"(?<![A-Za-z0-9])" + re.escape(skill.lower()) + r"(?![A-Za-z0-9])"
        if re.search(pattern, lower):
            found.append(skill)
    return found


def _extract_matching_lines(
    lines: list[str],
    pattern: re.Pattern[str],
    limit: int = 6,
    exclude_pattern: re.Pattern[str] | None = None,
) -> list[str]:
    seen: set[str] = set()
    matches: list[str] = []
    for raw_ln in lines:
        # Split long single-line resumes by sentence/semicolon when line count is small
        sub_parts = [p.strip("•-* \t") for p in re.split(r"(?<=[.;])\s+", raw_ln)] if len(lines) <= 4 else [raw_ln.strip("•-* \t")]
        for part in sub_parts:
            if len(part) < 4 or part.lower() in seen:
                continue
            if exclude_pattern and exclude_pattern.search(part):
                continue
            if pattern.search(part):
                seen.add(part.lower())
                matches.append(part[:180])
                if len(matches) >= limit:
                    return matches
    return matches


def parse_resume_text(raw_text: str) -> dict:
    clean = sanitize_untrusted_document(raw_text)
    skills = extract_skills(clean)

    exp_match = re.search(r"(\d+)\+?\s*(?:years?|yrs?)\s*(?:of\s+)?experience", clean, re.IGNORECASE)
    years_experience = int(exp_match.group(1)) if exp_match else None

    lines = [ln.strip() for ln in clean.splitlines() if ln.strip()]
    projects = _extract_matching_lines(lines, PROJECT_PATTERN, limit=6)
    qualifications = _extract_matching_lines(lines, QUALIFICATION_PATTERN, limit=5)
    certifications = _extract_matching_lines(lines, CERTIFICATION_PATTERN, limit=5)
    experience = _extract_matching_lines(
        lines,
        EXPERIENCE_PATTERN,
        limit=6,
        exclude_pattern=CERTIFICATION_PATTERN,
    )

    return {
        "skills": skills,
        "years_experience": years_experience,
        "projects": projects,
        "experience": experience,
        "qualifications": qualifications,
        "certifications": certifications,
        "summary": " ".join(lines[:4])[:500],
    }
