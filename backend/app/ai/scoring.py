from typing import Dict, List, Tuple

from app.ai.rules import Finding

CATEGORIES = ("hospital", "duplicate", "billing", "clinical", "pattern")


def aggregate_risk_score(findings: List[Finding]) -> Tuple[int, str, Dict[str, int], str]:
    """
    Category-max aggregation, capped at 100:
      CategoryMax(c) = max(weight for f in findings if f.category == c)
      RiskScore = min(100, sum(CategoryMax))
    Returns (risk_score, risk_level, category_breakdown, recommended_action).
    """
    breakdown: Dict[str, int] = {}
    for cat in CATEGORIES:
        weights = [f.weight for f in findings if f.category == cat]
        breakdown[cat] = max(weights) if weights else 0

    risk_score = min(100, sum(breakdown.values()))

    if risk_score <= 29:
        risk_level = "LOW"
        action = "APPROVE_RECOMMENDED"
    elif risk_score <= 59:
        risk_level = "MEDIUM"
        action = "STANDARD_REVIEW"
    elif risk_score <= 79:
        risk_level = "HIGH"
        action = "PRIORITY_AUDIT"
    else:
        risk_level = "CRITICAL"
        action = "ESCALATE_FOR_AUDIT"

    return risk_score, risk_level, breakdown, action
