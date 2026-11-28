from app.db.session import engine
from app.models.entities import Base


def init_db() -> None:
    """Create all database tables if they do not exist."""
    Base.metadata.create_all(bind=engine)
