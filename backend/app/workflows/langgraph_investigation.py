import time
from typing import Any, Callable, Dict, List, Optional, TypedDict

from langgraph.graph import END, StateGraph
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.ai.explainer import generate_bilingual_summary
from app.ai.ml_model import evaluate_ml_pattern
from app.ai.rules import (
    Finding,
    rule_disproportionate_short_stay,
    rule_exact_duplicate_claim,
    rule_family_annual_limit,
    rule_hospital_unregistered,
    rule_hospital_volume_spike,
    rule_icd10_package_mismatch,
    rule_overlapping_admission,
    rule_stay_duration_anomaly,
)
from app.ai.scoring import aggregate_risk_score
from app.blockchain.client import chain_client
from app.core.logging import logger
from app.models.entities import (
    Claim,
    ClaimAiAnalysis,
    ClaimAuditLog,
    Hospital,
    Package,
)
from app.services.fingerprint import compute_analysis_hash, compute_claim_fingerprint


class InvestigationState(TypedDict):
    claim_id: str
    sync_chain: bool
    actor_role: str
    claim: Optional[Claim]
    hospital: Optional[Hospital]
    package: Optional[Package]
    is_valid: bool
    rule_findings: Dict[str, List[Finding]]
    ml_score: float
    risk_score: int
    risk_level: str
    breakdown: Dict[str, int]
    recommended_action: str
    summaries: Dict[str, str]
    analysis_id: Optional[str]
    analysis_hash: Optional[str]
    tx_id: Optional[str]
    errors: List[str]
    node_trace: List[Dict[str, Any]]
    analysis_obj: Optional[ClaimAiAnalysis]


def _run_node(
    node_name: str,
    state: InvestigationState,
    fn: Callable[[InvestigationState], Dict[str, Any]],
) -> Dict[str, Any]:
    start = time.perf_counter()
    try:
        updates = fn(state)
        dur = round((time.perf_counter() - start) * 1000, 2)
        logger.info("langgraph_node node=%s status=OK duration_ms=%s", node_name, dur)
        trace = list(state.get("node_trace", []))
        trace.append({"node": node_name, "status": "OK", "duration_ms": dur})
        updates["node_trace"] = trace
        return updates
    except Exception as exc:
        dur = round((time.perf_counter() - start) * 1000, 2)
        logger.warning(
            "langgraph_node node=%s status=ERROR duration_ms=%s err=%s",
            node_name,
            dur,
            type(exc).__name__,
        )
        findings_by_node = {k: list(v) for k, v in state.get("rule_findings", {}).items()}
        sys_list = findings_by_node.get("system", [])
        sys_list.append(
            Finding(
                code="ANALYSIS_INCOMPLETE",
                title=f"Analysis node '{node_name}' encountered an error",
                category="system",
                weight=0,
                severity="LOW",
                evidence={"node": node_name, "error": type(exc).__name__},
            )
        )
        findings_by_node["system"] = sys_list
        errors = list(state.get("errors", []))
        errors.append(f"{node_name}: {type(exc).__name__}")
        trace = list(state.get("node_trace", []))
        trace.append({"node": node_name, "status": "ERROR", "duration_ms": dur})
        return {
            "rule_findings": findings_by_node,
            "errors": errors,
            "node_trace": trace,
        }


def build_investigation_graph(db: Session):
    def node_load(state: InvestigationState) -> Dict[str, Any]:
        def _inner(s: InvestigationState) -> Dict[str, Any]:
            claim = db.query(Claim).filter(Claim.claim_id == s["claim_id"]).first()
            if not claim:
                return {"claim": None, "is_valid": False, "errors": [*s["errors"], "CLAIM_NOT_FOUND"]}
            pkg = db.query(Package).filter(Package.code == claim.package_code).first()
            hosp = db.query(Hospital).filter(Hospital.id == claim.hospital_id).first()
            return {"claim": claim, "package": pkg, "hospital": hosp}

        return _run_node("load", state, _inner)

    def node_validate(state: InvestigationState) -> Dict[str, Any]:
        def _inner(s: InvestigationState) -> Dict[str, Any]:
            claim, pkg, hosp = s["claim"], s["package"], s["hospital"]
            if not claim or not pkg or not hosp:
                return {"is_valid": False}
            recomputed = compute_claim_fingerprint(
                claim_id=claim.claim_id,
                hospital_id=claim.hospital_id,
                patient_ref=claim.patient_ref,
                family_ref=claim.family_ref,
                package_code=claim.package_code,
                diagnosis_code=claim.diagnosis_code,
                admit_date=claim.admit_date,
                discharge_date=claim.discharge_date,
                claim_amount_pkr=claim.claim_amount_pkr,
                document_hash=claim.document_hash,
            )
            if recomputed != claim.fingerprint:
                findings = dict(s["rule_findings"])
                findings["validate"] = [
                    Finding(
                        code="TAMPER_SUSPECTED",
                        title="Claim Fingerprint Mismatch During Investigation",
                        category="billing",
                        weight=50,
                        severity="CRITICAL",
                        evidence={"stored": claim.fingerprint, "recomputed": recomputed},
                    )
                ]
                return {"is_valid": False, "rule_findings": findings}
            return {"is_valid": True}

        return _run_node("validate", state, _inner)

    def node_duplicate(state: InvestigationState) -> Dict[str, Any]:
        def _inner(s: InvestigationState) -> Dict[str, Any]:
            claim = s["claim"]
            found = [
                f
                for f in (
                    rule_overlapping_admission(claim, db),
                    rule_exact_duplicate_claim(claim, db),
                )
                if f is not None
            ]
            findings = dict(s["rule_findings"])
            findings["duplicate"] = found
            return {"rule_findings": findings}

        return _run_node("duplicate", state, _inner)

    def node_billing(state: InvestigationState) -> Dict[str, Any]:
        def _inner(s: InvestigationState) -> Dict[str, Any]:
            claim, pkg = s["claim"], s["package"]
            found = [
                f
                for f in (
                    rule_family_annual_limit(claim, db),
                    rule_disproportionate_short_stay(claim, pkg),
                )
                if f is not None
            ]
            findings = dict(s["rule_findings"])
            findings["billing"] = found
            return {"rule_findings": findings}

        return _run_node("billing", state, _inner)

    def node_clinical(state: InvestigationState) -> Dict[str, Any]:
        def _inner(s: InvestigationState) -> Dict[str, Any]:
            claim, pkg = s["claim"], s["package"]
            found = [
                f
                for f in (
                    rule_icd10_package_mismatch(claim, pkg),
                    rule_stay_duration_anomaly(claim, pkg),
                )
                if f is not None
            ]
            findings = dict(s["rule_findings"])
            findings["clinical"] = found
            return {"rule_findings": findings}

        return _run_node("clinical", state, _inner)

    def node_hospital(state: InvestigationState) -> Dict[str, Any]:
        def _inner(s: InvestigationState) -> Dict[str, Any]:
            hosp = s["hospital"]
            found = [f for f in (rule_hospital_unregistered(hosp),) if f is not None]
            findings = dict(s["rule_findings"])
            findings["hospital"] = found
            return {"rule_findings": findings}

        return _run_node("hospital", state, _inner)

    def node_pattern(state: InvestigationState) -> Dict[str, Any]:
        def _inner(s: InvestigationState) -> Dict[str, Any]:
            claim, hosp = s["claim"], s["hospital"]
            found: List[Finding] = []
            spike = rule_hospital_volume_spike(claim, db)
            if spike:
                found.append(spike)
            ml_finding = evaluate_ml_pattern(hosp.id, db)
            ml_prob = 0.0
            if ml_finding:
                found.append(ml_finding)
                ml_prob = float(ml_finding.evidence.get("ml_probability", 0.0))
            findings = dict(s["rule_findings"])
            findings["pattern"] = found
            return {"rule_findings": findings, "ml_score": ml_prob}

        return _run_node("pattern", state, _inner)

    def node_score(state: InvestigationState) -> Dict[str, Any]:
        def _inner(s: InvestigationState) -> Dict[str, Any]:
            all_findings = [f for flist in s["rule_findings"].values() for f in flist]
            risk_score, risk_level, breakdown, action = aggregate_risk_score(all_findings)
            return {
                "risk_score": risk_score,
                "risk_level": risk_level,
                "breakdown": breakdown,
                "recommended_action": action,
            }

        return _run_node("score", state, _inner)

    def node_explain(state: InvestigationState) -> Dict[str, Any]:
        def _inner(s: InvestigationState) -> Dict[str, Any]:
            pkg, claim = s["package"], s["claim"]
            all_findings = [f.to_dict() for flist in s["rule_findings"].values() for f in flist]
            pkg_name = pkg.name if pkg else f"Package {claim.package_code if claim else ''}"
            amt = claim.claim_amount_pkr if claim else 0
            summaries = generate_bilingual_summary(
                package_name=pkg_name,
                claimed_pkr=amt,
                risk_score=s["risk_score"],
                risk_level=s["risk_level"],
                flags=all_findings,
            )
            return {"summaries": summaries}

        return _run_node("explain", state, _inner)

    def node_persist(state: InvestigationState) -> Dict[str, Any]:
        def _inner(s: InvestigationState) -> Dict[str, Any]:
            claim = s["claim"]
            if not claim:
                return {}
            all_findings = [f.to_dict() for flist in s["rule_findings"].values() for f in flist]
            risk_score = s["risk_score"]
            risk_level = s["risk_level"]
            breakdown = s["breakdown"]
            action = s["recommended_action"]
            if not breakdown:
                risk_score, risk_level, breakdown, action = aggregate_risk_score(
                    [f for flist in s["rule_findings"].values() for f in flist]
                )
            summaries = s["summaries"] or {
                "summary_en": f"Analysis completed ({risk_level}).",
                "summary_ur": f"تجزیہ مکمل ({risk_level})۔",
            }
            prev_max = (
                db.query(func.max(ClaimAiAnalysis.version))
                .filter(ClaimAiAnalysis.claim_id == claim.claim_id)
                .scalar()
                or 0
            )
            next_version = prev_max + 1
            canonical_payload = {
                "claim_id": claim.claim_id,
                "version": next_version,
                "risk_score": risk_score,
                "risk_level": risk_level,
                "flags": all_findings,
                "breakdown": breakdown,
                "recommended_action": action,
            }
            analysis_hash = compute_analysis_hash(canonical_payload)

            trace_snapshot = list(s.get("node_trace", []))
            analysis = ClaimAiAnalysis(
                claim_id=claim.claim_id,
                version=next_version,
                risk_score=risk_score,
                risk_level=risk_level,
                flags=all_findings,
                breakdown=breakdown,
                recommended_action=action,
                node_trace=trace_snapshot,
                patient_summary=summaries["summary_en"],
                patient_summary_ur=summaries["summary_ur"],
                auditor_summary=(
                    f"Claim {claim.claim_ref} scored {risk_score}/100 ({risk_level}). "
                    f"Recommended: {action}. "
                    f"Flags: {', '.join(f['code'] for f in all_findings) or 'None'}."
                ),
                analysis_hash=analysis_hash,
            )
            db.add(analysis)

            old_status = claim.status
            new_status = old_status
            if old_status == 1:
                new_status = 5 if risk_score >= 80 else 2
            claim.risk_score = risk_score
            claim.risk_level = risk_level
            claim.status = new_status

            db.add(
                ClaimAuditLog(
                    claim_id=claim.claim_id,
                    action="AI_ANALYSIS_COMPLETED",
                    actor_role=s["actor_role"],
                    actor_id="langgraph-v1",
                    from_status=old_status,
                    to_status=new_status,
                    reason=f"Risk score {risk_score}/100 ({risk_level}); {len(all_findings)} flags.",
                    reason_hash=analysis_hash,
                )
            )
            db.commit()
            db.refresh(analysis)
            return {
                "analysis_id": analysis.id,
                "analysis_hash": analysis_hash,
                "analysis_obj": analysis,
            }

        return _run_node("persist", state, _inner)

    def node_chain_record(state: InvestigationState) -> Dict[str, Any]:
        def _inner(s: InvestigationState) -> Dict[str, Any]:
            if not s["sync_chain"] or not s["claim"] or not s["analysis_hash"]:
                return {}
            tx_res = chain_client.record_analysis(
                claim_id=s["claim"].claim_id,
                risk_score=s["risk_score"],
                analysis_hash=s["analysis_hash"],
                db=db,
            )
            return {"tx_id": tx_res.get("tx_id")}

        return _run_node("chain_record", state, _inner)

    graph = StateGraph(InvestigationState)
    graph.add_node("load", node_load)
    graph.add_node("validate", node_validate)
    graph.add_node("duplicate", node_duplicate)
    graph.add_node("billing", node_billing)
    graph.add_node("clinical", node_clinical)
    graph.add_node("hospital", node_hospital)
    graph.add_node("pattern", node_pattern)
    graph.add_node("score", node_score)
    graph.add_node("explain", node_explain)
    graph.add_node("persist", node_persist)
    graph.add_node("chain_record", node_chain_record)

    graph.set_entry_point("load")
    graph.add_edge("load", "validate")
    graph.add_conditional_edges(
        "validate",
        lambda s: "duplicate" if s.get("is_valid") else "persist",
        {"duplicate": "duplicate", "persist": "persist"},
    )
    graph.add_edge("duplicate", "billing")
    graph.add_edge("billing", "clinical")
    graph.add_edge("clinical", "hospital")
    graph.add_edge("hospital", "pattern")
    graph.add_edge("pattern", "score")
    graph.add_edge("score", "explain")
    graph.add_edge("explain", "persist")
    graph.add_conditional_edges(
        "persist",
        lambda s: "chain_record" if s.get("is_valid") else END,
        {"chain_record": "chain_record", END: END},
    )
    graph.add_edge("chain_record", END)

    return graph.compile()


def run_langgraph_investigation(
    db: Session, claim_id: str, actor_role: str = "AI_AGENT", sync_chain: bool = True
) -> ClaimAiAnalysis:
    app = build_investigation_graph(db)
    initial_state: InvestigationState = {
        "claim_id": claim_id,
        "sync_chain": sync_chain,
        "actor_role": actor_role,
        "claim": None,
        "hospital": None,
        "package": None,
        "is_valid": False,
        "rule_findings": {},
        "ml_score": 0.0,
        "risk_score": 0,
        "risk_level": "LOW",
        "breakdown": {},
        "recommended_action": "APPROVE_RECOMMENDED",
        "summaries": {},
        "analysis_id": None,
        "analysis_hash": None,
        "tx_id": None,
        "errors": [],
        "node_trace": [],
        "analysis_obj": None,
    }
    final_state = app.invoke(initial_state)
    analysis = final_state.get("analysis_obj")
    if analysis is not None:
        # Update node_trace to include persist & chain_record timings
        analysis.node_trace = final_state.get("node_trace", [])
        db.commit()
        db.refresh(analysis)
        return analysis
    raise RuntimeError(f"LangGraph investigation failed for claim {claim_id}: {final_state.get('errors')}")
