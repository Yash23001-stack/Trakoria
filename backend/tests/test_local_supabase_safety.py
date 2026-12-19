"""T-012 compatibility candidate, prepared here without editing its main copy.

Explicit conflict: main has the three original skip/hosted-rejection cases at
this path. Preserve those intentions, isolate configuration, and extend them.
Run with --noconftest: this module needs neither the app nor a database.
"""

import pytest

from backend.tests import test_supabase_rls_integration as integration


@pytest.fixture(autouse=True)
def isolated_local_environment(monkeypatch):
    # Replace the mapping, rather than reading/copying inherited credentials.
    synthetic = {}
    monkeypatch.setattr(integration.os, "environ", synthetic)
    return synthetic


def test_live_integration_requires_explicit_opt_in():
    with pytest.raises(pytest.skip.Exception):
        integration.supabase_settings.__wrapped__()


@pytest.mark.parametrize("url", ["https://synthetic.supabase.co", "https://localhost.evil.invalid"])
def test_live_integration_rejects_hosted_urls_even_with_opt_in(isolated_local_environment, url):
    isolated_local_environment.update(TRAKORIA_RUN_LOCAL_SUPABASE_TESTS="1", SUPABASE_URL=url)
    # Retain T-012's assertion as well as the stable rejection code.
    with pytest.raises(pytest.fail.Exception, match="hosted targets are forbidden"):
        integration.supabase_settings.__wrapped__()


@pytest.mark.parametrize("name", ["SUPABASE_URL", "LOCAL_SUPABASE_URL"])
def test_unsafe_destination_fails_before_opt_in_check(isolated_local_environment, name):
    isolated_local_environment[name] = "https://synthetic.supabase.co"
    with pytest.raises(pytest.fail.Exception, match="LOCAL_TARGET_REJECTED"):
        integration.supabase_settings.__wrapped__()


def local_values():
    return dict(
        TRAKORIA_RUN_LOCAL_SUPABASE_TESTS="1", LOCAL_SUPABASE_URL="http://127.0.0.1:56000",
        LOCAL_SUPABASE_ANON_KEY="synthetic-local-anon", LOCAL_SUPABASE_SERVICE_ROLE_KEY="synthetic-local-service",
    )


def test_only_dedicated_credentials_are_selected(isolated_local_environment):
    isolated_local_environment.update(local_values())
    isolated_local_environment.update(SUPABASE_ANON_KEY="synthetic-generic-anon", SUPABASE_SERVICE_ROLE_KEY="synthetic-generic-service")
    settings = integration.supabase_settings.__wrapped__()
    assert settings.anon_key == "synthetic-local-anon"
    assert settings.service_role_key == "synthetic-local-service"


@pytest.mark.parametrize("missing", ["LOCAL_SUPABASE_URL", "LOCAL_SUPABASE_ANON_KEY", "LOCAL_SUPABASE_SERVICE_ROLE_KEY"])
def test_incomplete_local_configuration_cannot_fall_back(isolated_local_environment, missing):
    isolated_local_environment.update(local_values())
    isolated_local_environment.update(SUPABASE_URL="http://127.0.0.1:56000", SUPABASE_ANON_KEY="synthetic-generic-anon", SUPABASE_SERVICE_ROLE_KEY="synthetic-generic-service")
    del isolated_local_environment[missing]
    with pytest.raises(pytest.fail.Exception, match="all three LOCAL_SUPABASE"):
        integration.supabase_settings.__wrapped__()


def test_hosted_generic_configuration_cannot_hide_behind_local_values(isolated_local_environment):
    isolated_local_environment.update(local_values())
    isolated_local_environment["SUPABASE_URL"] = "https://synthetic.supabase.co"
    with pytest.raises(pytest.fail.Exception, match="LOCAL_TARGET_REJECTED"):
        integration.supabase_settings.__wrapped__()
