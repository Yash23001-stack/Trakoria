import pytest
from backend.tests.test_supabase_rls_integration import supabase_settings


def test_live_integration_requires_explicit_opt_in(monkeypatch):
    monkeypatch.delenv("TRAKORIA_RUN_LOCAL_SUPABASE_TESTS", raising=False)
    with pytest.raises(pytest.skip.Exception):
        supabase_settings.__wrapped__()


@pytest.mark.parametrize("url", ["https://synthetic.supabase.co", "https://localhost.evil.invalid"])
def test_live_integration_rejects_hosted_urls_even_with_opt_in(monkeypatch, url):
    monkeypatch.setenv("TRAKORIA_RUN_LOCAL_SUPABASE_TESTS", "1")
    monkeypatch.setenv("SUPABASE_URL", url)
    with pytest.raises(pytest.fail.Exception, match="hosted targets are forbidden"):
        supabase_settings.__wrapped__()
