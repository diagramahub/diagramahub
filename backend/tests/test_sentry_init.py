"""
Tests for the Sentry SDK configuration (sentry_init_options).

They run the real SDK with an in-memory transport, so they check what would
actually leave the process: ERROR logs still become events (SDK 3 no longer
enables the logging integration on its own) and sensitive data stays out.
"""

import logging

import pytest
import sentry_sdk
from sentry_sdk.integrations.logging import LoggingIntegration
from sentry_sdk.transport import Transport

from app.core.config import settings
from app.main import sentry_init_options
from tests.utils import generate_test_password

_FAKE_DSN = "https://public@sentry.invalid/1"


class _CaptureTransport(Transport):
    """Keeps the events in memory instead of sending them."""

    def __init__(self, options=None):
        super().__init__(options)
        self.events: list[dict] = []

    def capture_envelope(self, envelope):
        for item in envelope.items:
            if item.type == "event":
                self.events.append(item.payload.json)


@pytest.fixture
def capture(monkeypatch):
    """Initialise Sentry with the app's options and a capturing transport."""
    monkeypatch.setattr(settings, "SENTRY_DSN", _FAKE_DSN)
    transport = _CaptureTransport()
    sentry_sdk.init(**sentry_init_options(), transport=transport)
    yield transport
    sentry_sdk.get_client().close()
    sentry_sdk.init()


def _logging_integration(options: dict) -> LoggingIntegration:
    return next(i for i in options["integrations"] if isinstance(i, LoggingIntegration))


@pytest.mark.unit
class TestSentryInitOptions:
    def test_logging_integration_sends_error_logs_as_events(self):
        integration = _logging_integration(sentry_init_options())
        assert integration._event_handler.level == logging.ERROR

    def test_sentry_logs_follow_setting(self, monkeypatch):
        monkeypatch.setattr(settings, "SENTRY_ENABLE_LOGS", False)
        integration = _logging_integration(sentry_init_options())
        assert integration._logs_handler is None

        monkeypatch.setattr(settings, "SENTRY_ENABLE_LOGS", True)
        integration = _logging_integration(sentry_init_options())
        assert integration._logs_handler.level == logging.INFO

    def test_user_identity_and_bodies_are_not_collected(self):
        data_collection = sentry_init_options()["data_collection"]
        assert data_collection["user_info"] is False
        assert data_collection["http_bodies"] == []


@pytest.mark.unit
class TestSentryEvents:
    def test_error_log_becomes_an_event(self, capture):
        logging.getLogger("app.test").error("boom from a log")
        sentry_sdk.flush()

        messages = [e.get("logentry", {}).get("message") for e in capture.events]
        assert "boom from a log" in messages

    def test_sensitive_local_variables_are_masked(self, capture):
        secret_value = generate_test_password()

        def failing():
            password = secret_value  # noqa: F841 - read by Sentry
            harmless = "visible"  # noqa: F841 - read by Sentry
            raise RuntimeError("boom")

        try:
            failing()
        except RuntimeError:
            sentry_sdk.capture_exception()
        sentry_sdk.flush()

        frames = capture.events[-1]["exception"]["values"][-1]["stacktrace"]["frames"]
        variables = frames[-1]["vars"]
        assert variables["password"] == "'[Filtered]'"
        assert variables["harmless"] == "'visible'"
        assert secret_value not in str(capture.events[-1])
