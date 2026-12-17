"""Aislamiento del contexto de auditoría entre requests."""

import pytest

from audittrail.context import get_audit_context, set_audit_context
from config.middlewares.threadlocals import ThreadLocalMiddleware


@pytest.mark.parametrize("falla", [False, True])
def test_limpia_contexto_antes_y_despues_del_request(rf, falla):
    def responder(_request):
        assert get_audit_context() == {}
        set_audit_context(source="request_actual")
        if falla:
            raise RuntimeError("vista fallida")
        return "ok"

    middleware = ThreadLocalMiddleware(responder)
    set_audit_context(source="request_anterior")
    if falla:
        with pytest.raises(RuntimeError, match="vista fallida"):
            middleware(rf.get("/"))
    else:
        assert middleware(rf.get("/")) == "ok"
    assert get_audit_context() == {}
