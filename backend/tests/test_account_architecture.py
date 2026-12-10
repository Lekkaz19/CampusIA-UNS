import ast
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

import pytest

from backend.core.application_errors import ApplicationError, Failure
from backend.modules.auth.policies import require
from backend.modules.auth.service import resolve_session
from backend.modules.avisos.policies import require_owner, validate_publication


def test_role_and_notice_ownership_without_http():
    employee = {"id": uuid4(), "rol": "empleado"}
    require(employee, "empleado", "administrador")
    require_owner(employee, employee["id"])
    require_owner({"rol": "administrador"}, uuid4())
    with pytest.raises(ApplicationError) as denied:
        require(employee, "administrador")
    assert denied.value.reason is Failure.FORBIDDEN
    with pytest.raises(ApplicationError) as other_owner:
        require_owner(employee, uuid4())
    assert other_owner.value.reason is Failure.FORBIDDEN


def test_notice_expiration_boundary():
    now = datetime(2026, 12, 10, tzinfo=timezone.utc)
    start = now - timedelta(hours=1)
    validate_publication(start, None, now)
    validate_publication(start, now + timedelta(seconds=1), now)
    for begin, end in ((start, now), (now + timedelta(hours=1), now + timedelta(minutes=1))):
        with pytest.raises(ApplicationError) as expired:
            validate_publication(begin, end, now)
        assert expired.value.reason is Failure.INVALID


def test_session_resolution_rejects_invalid_header_before_query():
    with pytest.raises(ApplicationError) as malformed:
        resolve_session(None, "Bearer invalid")
    assert malformed.value.reason is Failure.UNAUTHENTICATED


def test_application_boundaries_only_import_application_collaborators():
    modules = Path(__file__).resolve().parents[1] / "modules"
    for relative in (
        "auth/credentials.py", "auth/policies.py", "auth/service.py", "auth/repository.py",
        "usuarios/activity.py", "usuarios/administration.py", "avisos/policies.py", "avisos/service.py",
        "mimi/hosted.py",
    ):
        for node in ast.walk(ast.parse((modules / relative).read_text(encoding="utf-8"))):
            if isinstance(node, ast.ImportFrom):
                name = node.module or ""
                assert not {"router", "dependencies"} & set(name.split(".")), relative
                assert all(alias.name not in {"router", "dependencies"} for alias in node.names), relative
                if relative != "mimi/hosted.py":
                    assert name.split(".")[0] != "fastapi", relative
            elif isinstance(node, ast.Import):
                for imported in node.names:
                    assert not {"router", "dependencies"} & set(imported.name.split(".")), relative
                    if relative != "mimi/hosted.py":
                        assert imported.name.split(".")[0] != "fastapi", relative
