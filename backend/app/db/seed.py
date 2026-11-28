from typing import Dict, List

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import get_password_hash
from app.models.entities import Hospital, Package, User

PACKAGES_DATA: List[Dict] = [
    {
        "code": 101,
        "name": "Appendectomy",
        "icd_code": "K35",
        "allowed_icd_codes": ["K35", "K35.2", "K35.3", "K35.8", "K35.80"],
        "rate_pkr": 60000,
        "expected_stay_days": 2,
        "description": "Surgical removal of the appendix",
    },
    {
        "code": 102,
        "name": "Cholecystectomy",
        "icd_code": "K80",
        "allowed_icd_codes": ["K80", "K80.0", "K80.1", "K80.2", "K81"],
        "rate_pkr": 80000,
        "expected_stay_days": 2,
        "description": "Laparoscopic or open gallbladder removal",
    },
    {
        "code": 103,
        "name": "C-section",
        "icd_code": "O82",
        "allowed_icd_codes": ["O82", "O82.0", "O82.1", "O82.9"],
        "rate_pkr": 55000,
        "expected_stay_days": 3,
        "description": "Cesarean section surgical delivery",
    },
    {
        "code": 104,
        "name": "Normal delivery",
        "icd_code": "O80",
        "allowed_icd_codes": ["O80", "O80.0", "O80.9"],
        "rate_pkr": 30000,
        "expected_stay_days": 1,
        "description": "Uncomplicated spontaneous vaginal delivery",
    },
    {
        "code": 105,
        "name": "Cataract",
        "icd_code": "H25",
        "allowed_icd_codes": ["H25", "H25.0", "H25.1", "H25.9", "H26"],
        "rate_pkr": 35000,
        "expected_stay_days": 1,
        "description": "Cataract extraction with intraocular lens",
    },
    {
        "code": 106,
        "name": "Angioplasty",
        "icd_code": "I21",
        "allowed_icd_codes": ["I21", "I21.0", "I21.9", "I25.1"],
        "rate_pkr": 350000,
        "expected_stay_days": 3,
        "description": "Percutaneous coronary intervention with stent",
    },
    {
        "code": 107,
        "name": "Hernia repair",
        "icd_code": "K40",
        "allowed_icd_codes": ["K40", "K40.2", "K40.9", "K42"],
        "rate_pkr": 50000,
        "expected_stay_days": 2,
        "description": "Inguinal or umbilical hernia repair",
    },
    {
        "code": 108,
        "name": "Tonsillectomy",
        "icd_code": "J35",
        "allowed_icd_codes": ["J35", "J35.0", "J35.1", "J35.2"],
        "rate_pkr": 35000,
        "expected_stay_days": 1,
        "description": "Surgical excision of palatine tonsils",
    },
    {
        "code": 109,
        "name": "Knee replacement",
        "icd_code": "M17",
        "allowed_icd_codes": ["M17", "M17.0", "M17.1", "M17.9"],
        "rate_pkr": 250000,
        "expected_stay_days": 5,
        "description": "Total knee arthroplasty",
    },
    {
        "code": 110,
        "name": "Dialysis",
        "icd_code": "N18",
        "allowed_icd_codes": ["N18", "N18.5", "N18.6", "N18.9"],
        "rate_pkr": 15000,
        "expected_stay_days": 1,
        "description": "Hemodialysis session for chronic kidney disease",
    },
    {
        "code": 111,
        "name": "Fracture fixation",
        "icd_code": "S72",
        "allowed_icd_codes": ["S72", "S72.0", "S72.3", "S82"],
        "rate_pkr": 75000,
        "expected_stay_days": 3,
        "description": "Internal fixation of long bone fracture",
    },
    {
        "code": 112,
        "name": "Hysterectomy",
        "icd_code": "N85",
        "allowed_icd_codes": ["N85", "N85.0", "D25", "N80"],
        "rate_pkr": 70000,
        "expected_stay_days": 3,
        "description": "Abdominal or laparoscopic hysterectomy",
    },
    {
        "code": 113,
        "name": "Kidney stone PCNL",
        "icd_code": "N20",
        "allowed_icd_codes": ["N20", "N20.0", "N20.1", "N20.9"],
        "rate_pkr": 85000,
        "expected_stay_days": 2,
        "description": "Percutaneous nephrolithotomy",
    },
    {
        "code": 114,
        "name": "Pneumonia",
        "icd_code": "J18",
        "allowed_icd_codes": ["J18", "J18.0", "J18.1", "J18.9"],
        "rate_pkr": 40000,
        "expected_stay_days": 3,
        "description": "Inpatient management of severe pneumonia",
    },
    {
        "code": 115,
        "name": "Dengue",
        "icd_code": "A90",
        "allowed_icd_codes": ["A90", "A91"],
        "rate_pkr": 35000,
        "expected_stay_days": 3,
        "description": "Inpatient dengue fever / DHF management",
    },
]

DEMO_HOSPITALS: List[Dict] = [
    {
        "id": "11111111-1111-1111-1111-111111111111",
        "name": "Khyber Teaching Hospital (KTH)",
        "district": "Peshawar",
        "wallet_address": "0x70997970c51812dc3a010c7d01b50e0d17dc79c8",
        "registration_status": "ACTIVE",
    },
    {
        "id": "22222222-2222-2222-2222-222222222222",
        "name": "Lady Reading Hospital (LRH)",
        "district": "Peshawar",
        "wallet_address": "0x3c44cdddb6a900fa2b585dd299e03d12fa4293bc",
        "registration_status": "ACTIVE",
    },
    {
        "id": "33333333-3333-3333-3333-333333333333",
        "name": "Hayatabad Medical Complex (HMC)",
        "district": "Peshawar",
        "wallet_address": "0x90f79bf6eb2c4f870365e785982e1f101e93b906",
        "registration_status": "ACTIVE",
    },
    {
        "id": "44444444-4444-4444-4444-444444444444",
        "name": "Peshawar Institute of Cardiology (PIC)",
        "district": "Peshawar",
        "wallet_address": "0x15d34aaf54267db7d7c367839aaf71a00a2c6a65",
        "registration_status": "ACTIVE",
    },
]


def seed_database(db: Session) -> None:
    """Idempotently seed packages 101-115, 4 demo hospitals, and demo users."""
    for pkg in PACKAGES_DATA:
        existing = db.query(Package).filter(Package.code == pkg["code"]).first()
        if not existing:
            db.add(Package(**pkg))
    db.flush()

    for hosp in DEMO_HOSPITALS:
        existing = db.query(Hospital).filter(Hospital.id == hosp["id"]).first()
        if not existing:
            db.add(Hospital(**hosp))
    db.flush()

    demo_users = [
        {
            "email": "admin@sehatchain.gov.pk",
            "password": settings.DEMO_ADMIN_PASSWORD,
            "role": "ADMIN",
            "hospital_id": None,
        },
        {
            "email": "auditor@sehatchain.gov.pk",
            "password": settings.DEMO_AUDITOR_PASSWORD,
            "role": "AUDITOR",
            "hospital_id": None,
        },
        {
            "email": "kth@sehatchain.gov.pk",
            "password": settings.DEMO_HOSPITAL_PASSWORD,
            "role": "HOSPITAL",
            "hospital_id": "11111111-1111-1111-1111-111111111111",
        },
        {
            "email": "lrh@sehatchain.gov.pk",
            "password": settings.DEMO_HOSPITAL_PASSWORD,
            "role": "HOSPITAL",
            "hospital_id": "22222222-2222-2222-2222-222222222222",
        },
        {
            "email": "hmc@sehatchain.gov.pk",
            "password": settings.DEMO_HOSPITAL_PASSWORD,
            "role": "HOSPITAL",
            "hospital_id": "33333333-3333-3333-3333-333333333333",
        },
        {
            "email": "pic@sehatchain.gov.pk",
            "password": settings.DEMO_HOSPITAL_PASSWORD,
            "role": "HOSPITAL",
            "hospital_id": "44444444-4444-4444-4444-444444444444",
        },
    ]

    for u in demo_users:
        existing = db.query(User).filter(User.email == u["email"]).first()
        if not existing:
            db.add(
                User(
                    email=u["email"],
                    password_hash=get_password_hash(u["password"]),
                    role=u["role"],
                    hospital_id=u["hospital_id"],
                    is_active=True,
                )
            )
    db.commit()
