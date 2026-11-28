from collections import defaultdict
from typing import Any, Dict, List, Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.entities import Claim, Hospital

STATUS_NAMES = {
    0: "NONE",
    1: "SUBMITTED",
    2: "UNDER_REVIEW",
    3: "APPROVED",
    4: "REJECTED",
    5: "ESCALATED",
}


def get_dashboard_summary(db: Session, hospital_id: Optional[str] = None) -> Dict[str, Any]:
    query = db.query(Claim)
    if hospital_id:
        query = query.filter(Claim.hospital_id == hospital_id)

    claims = query.all()
    total_claims = len(claims)
    total_pkr = sum(c.claim_amount_pkr for c in claims)

    counts_by_status: Dict[str, int] = {name: 0 for name in STATUS_NAMES.values() if name != "NONE"}
    pkr_by_status: Dict[str, int] = {name: 0 for name in STATUS_NAMES.values() if name != "NONE"}
    risk_mix: Dict[str, int] = {"LOW": 0, "MEDIUM": 0, "HIGH": 0, "CRITICAL": 0}
    daily_map: Dict[str, Dict[str, Any]] = defaultdict(lambda: {"date": "", "count": 0, "pkr": 0})

    for c in claims:
        st_name = STATUS_NAMES.get(c.status, "SUBMITTED")
        counts_by_status[st_name] = counts_by_status.get(st_name, 0) + 1
        pkr_by_status[st_name] = pkr_by_status.get(st_name, 0) + c.claim_amount_pkr
        risk_mix[c.risk_level] = risk_mix.get(c.risk_level, 0) + 1
        d = c.admit_date
        daily_map[d]["date"] = d
        daily_map[d]["count"] += 1
        daily_map[d]["pkr"] += c.claim_amount_pkr

    # Top hospitals by average risk score
    hosp_rows = (
        db.query(
            Hospital.id,
            Hospital.name,
            func.count(Claim.claim_id).label("claim_count"),
            func.avg(Claim.risk_score).label("avg_risk"),
            func.sum(Claim.claim_amount_pkr).label("total_pkr"),
        )
        .join(Claim, Claim.hospital_id == Hospital.id)
        .group_by(Hospital.id, Hospital.name)
        .order_by(func.avg(Claim.risk_score).desc())
        .limit(10)
        .all()
    )

    top_hospitals: List[Dict[str, Any]] = [
        {
            "hospital_id": row.id,
            "name": row.name,
            "claim_count": int(row.claim_count),
            "avg_risk_score": round(float(row.avg_risk or 0.0), 2),
            "total_pkr": int(row.total_pkr or 0),
        }
        for row in hosp_rows
    ]

    daily_series = sorted(daily_map.values(), key=lambda x: x["date"])[-30:]

    return {
        "total_claims": total_claims,
        "total_pkr": total_pkr,
        "fraud_prevented_pkr": pkr_by_status.get("REJECTED", 0) + pkr_by_status.get("ESCALATED", 0),
        "pkr_under_review": pkr_by_status.get("UNDER_REVIEW", 0),
        "pkr_escalated": pkr_by_status.get("ESCALATED", 0),
        "pkr_approved": pkr_by_status.get("APPROVED", 0),
        "pkr_rejected": pkr_by_status.get("REJECTED", 0),
        "counts_by_status": counts_by_status,
        "pkr_by_status": pkr_by_status,
        "risk_mix": risk_mix,
        "top_hospitals_by_risk": top_hospitals,
        "top_5_risky_hospitals": top_hospitals[:5],
        "daily_series": daily_series,
    }
