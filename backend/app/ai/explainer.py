import json
from typing import Any, Dict, List

from app.core.config import settings
from app.core.logging import logger


def template_fallback(
    package_name: str, claimed_pkr: int, risk_level: str, flags: List[Dict[str, Any]]
) -> Dict[str, str]:
    flag_codes = ", ".join(f["code"] for f in flags) if flags else "None"
    summary_en = (
        f"Claim for {package_name} (PKR {claimed_pkr:,}). "
        f"Risk Level: {risk_level}. Triggered findings: {flag_codes}."
    )
    summary_ur = (
        f"صحت کارڈ دعویٰ برائے {package_name} (رقم: {claimed_pkr:,} روپے)۔ "
        f"خطرے کی سطح: {risk_level}۔"
    )
    return {"summary_en": summary_en, "summary_ur": summary_ur}


def generate_bilingual_summary(
    package_name: str,
    claimed_pkr: int,
    risk_score: int,
    risk_level: str,
    flags: List[Dict[str, Any]],
) -> Dict[str, str]:
    """
    Generates {summary_en, summary_ur} using Groq strictly from findings (NO PII, NO new facts).
    Falls back to deterministic templates on missing key, error, or 5s timeout.
    """
    if not settings.GROQ_API_KEY:
        return template_fallback(package_name, claimed_pkr, risk_level, flags)

    try:
        from groq import Groq

        client = Groq(api_key=settings.GROQ_API_KEY, timeout=5.0)
        safe_payload = {
            "package_name": package_name,
            "claimed_pkr": claimed_pkr,
            "risk_score": risk_score,
            "risk_level": risk_level,
            "flags": [
                {"code": f.get("code"), "title": f.get("title"), "weight": f.get("weight")}
                for f in flags
            ],
        }
        prompt = (
            "You are the SehatChain forensic claim explainer for KP Sehat Card. "
            "Given ONLY the structured JSON findings below, output a strict JSON object with "
            'exactly two keys: "summary_en" (plain English, 1-2 sentences) and "summary_ur" '
            "(plain Urdu in Arabic/Nastaliq script, 1-2 sentences). "
            "Do NOT invent any facts, diagnoses, or names.\n\n"
            f"Input:\n{json.dumps(safe_payload)}"
        )
        completion = client.chat.completions.create(
            model="llama-3.1-8b-instant",
            messages=[{"role": "user", "content": prompt}],
            response_format={"type": "json_object"},
            temperature=0.1,
            max_tokens=300,
        )
        raw = completion.choices[0].message.content or "{}"
        parsed = json.loads(raw)
        if isinstance(parsed.get("summary_en"), str) and isinstance(parsed.get("summary_ur"), str):
            return {"summary_en": parsed["summary_en"], "summary_ur": parsed["summary_ur"]}
    except Exception as exc:
        logger.warning("groq_explainer_fallback err=%s", type(exc).__name__)

    return template_fallback(package_name, claimed_pkr, risk_level, flags)
