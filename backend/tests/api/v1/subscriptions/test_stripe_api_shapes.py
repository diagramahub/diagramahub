"""Stripe payloads as stripe-python 17 delivers them (API 2025-03-31.basil and later).

Since stripe-python 13 a StripeObject is not a dict, the billing period moved
from the subscription to its items, and an invoice names its subscription under
parent.subscription_details. The objects here are built with the SDK itself
(construct_from), not with MagicMock, so these tests break if the shapes change
again.
"""

from datetime import datetime
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
import stripe

from app.api.v1.subscriptions.billing_service import invoice_description
from app.api.v1.subscriptions.payment_providers.stripe_provider import StripePaymentProvider
from app.api.v1.subscriptions.webhook_handler import (
    WebhookHandler,
    invoice_subscription_id,
    subscription_period,
)

pytestmark = pytest.mark.unit

START, END = 1_765_000_000, 1_767_600_000


def _subscription(**extra) -> dict:
    """Subscription as API 2025-03-31.basil and later return it."""
    return {
        "id": "sub_1",
        "object": "subscription",
        "status": "active",
        "items": {
            "object": "list",
            "data": [
                {
                    "id": "si_1",
                    "object": "subscription_item",
                    "current_period_start": START,
                    "current_period_end": END,
                }
            ],
        },
        **extra,
    }


def _invoice() -> dict:
    """Invoice as API 2025-03-31.basil and later return it."""
    return {
        "id": "in_1",
        "object": "invoice",
        "parent": {
            "type": "subscription_details",
            "subscription_details": {"subscription": "sub_1", "metadata": {}},
        },
    }


def _handler(provider: MagicMock | None = None) -> tuple[WebhookHandler, MagicMock]:
    service = MagicMock()
    service.get_by_stripe_id = AsyncMock(return_value=MagicMock(id="local_sub"))
    service.update_from_webhook = AsyncMock()
    service.update_subscription_status = AsyncMock()
    service.activate_subscription = AsyncMock()
    handler = WebhookHandler(
        subscription_service=service,
        payment_provider=provider or MagicMock(),
        event_repository=MagicMock(),
    )
    return handler, service


def _provider() -> StripePaymentProvider:
    return StripePaymentProvider(secret_key="sk_test_x", webhook_secret="whsec_x")


class TestSubscriptionPeriod:
    def test_reads_the_period_from_the_first_item(self) -> None:
        assert subscription_period(_subscription()) == (START, END)

    def test_falls_back_to_the_legacy_top_level_fields(self) -> None:
        legacy = {"id": "sub_1", "current_period_start": START, "current_period_end": END}
        assert subscription_period(legacy) == (START, END)

    def test_missing_period_is_none(self) -> None:
        assert subscription_period({"id": "sub_1"}) == (None, None)


class TestInvoiceSubscriptionId:
    def test_reads_parent_subscription_details(self) -> None:
        assert invoice_subscription_id(_invoice()) == "sub_1"

    def test_falls_back_to_the_legacy_field(self) -> None:
        assert invoice_subscription_id({"id": "in_1", "subscription": "sub_old"}) == "sub_old"

    def test_expanded_subscription_gives_its_id(self) -> None:
        invoice = _invoice()
        invoice["parent"]["subscription_details"]["subscription"] = {"id": "sub_2"}
        assert invoice_subscription_id(invoice) == "sub_2"

    def test_invoice_without_subscription_is_none(self) -> None:
        assert invoice_subscription_id({"id": "in_1", "parent": None}) is None


class TestStripeProvider:
    async def test_webhook_data_is_a_plain_dict(self) -> None:
        """The handler calls .get() on the data: a StripeObject no longer has it."""
        event = stripe.Event.construct_from(
            {
                "id": "evt_1",
                "object": "event",
                "type": "customer.subscription.updated",
                "data": {"object": _subscription()},
            },
            "sk_test_x",
        )
        with patch("stripe.Webhook.construct_event", return_value=event):
            result = await _provider().validate_webhook(b"{}", "sig")

        assert type(result["data"]) is dict
        assert type(result["data"]["items"]["data"][0]) is dict
        assert result["event_id"] == "evt_1"
        assert result["event_type"] == "customer.subscription.updated"

    async def test_retrieve_subscription_returns_a_plain_dict(self) -> None:
        sub = stripe.Subscription.construct_from(_subscription(), "sk_test_x")
        with patch("stripe.Subscription.retrieve", return_value=sub):
            result = await _provider().retrieve_subscription("sub_1")

        assert type(result) is dict
        assert subscription_period(result) == (START, END)

    async def test_setup_session_limits_methods_to_cards(self) -> None:
        """payment_method_types left checkout.SessionCreateParams in stripe-python 17."""
        session = stripe.checkout.Session.construct_from(
            {"id": "cs_1", "object": "checkout.session", "url": "https://checkout"}, "sk_test_x"
        )
        with patch("stripe.checkout.Session.create", return_value=session) as create:
            result = await _provider().create_setup_session("cus_1", "https://ok", "https://no")

        kwargs = create.call_args.kwargs
        assert kwargs["allowed_payment_method_types"] == ["card"]
        assert "payment_method_types" not in kwargs
        assert result == {"session_id": "cs_1", "session_url": "https://checkout"}

    async def test_immediate_cancel_uses_subscription_cancel(self) -> None:
        with patch("stripe.Subscription.cancel") as cancel:
            result = await _provider().cancel_subscription("sub_1", immediate=True)

        cancel.assert_called_once_with("sub_1")
        assert result == {"status": "cancelled", "cancel_at": None}


class TestWebhookHandler:
    async def test_subscription_updated_stores_the_item_period(self) -> None:
        handler, service = _handler()

        await handler._handle_subscription_updated(_subscription())

        service.update_from_webhook.assert_awaited_once_with(
            "local_sub",
            status="active",
            current_period_start=datetime.fromtimestamp(START),
            current_period_end=datetime.fromtimestamp(END),
        )

    async def test_payment_failed_finds_the_subscription_through_parent(self) -> None:
        handler, service = _handler()

        await handler._handle_payment_failed(_invoice())

        service.get_by_stripe_id.assert_awaited_once_with("sub_1")
        service.update_subscription_status.assert_awaited_once_with("local_sub", "payment_failed")

    async def test_checkout_completed_activates_with_the_item_period(self) -> None:
        provider = MagicMock()
        provider.retrieve_subscription = AsyncMock(return_value=_subscription())
        handler, service = _handler(provider)

        await handler._handle_checkout_completed(
            {
                "mode": "subscription",
                "customer": "cus_1",
                "subscription": "sub_1",
                "metadata": {"user_id": "u1", "plan_id": "p1"},
            }
        )

        service.activate_subscription.assert_awaited_once_with(
            user_id="u1",
            plan_id="p1",
            stripe_customer_id="cus_1",
            stripe_subscription_id="sub_1",
            current_period_end=datetime.fromtimestamp(END),
        )


class TestInvoiceDescription:
    @staticmethod
    def _invoice_with_line(description: str | None) -> stripe.Invoice:
        line = {
            "id": "il_1",
            "object": "line_item",
            "description": description,
            "pricing": {"price_details": {"price": "price_1"}},
        }
        return stripe.Invoice.construct_from(
            {"id": "in_1", "object": "invoice", "lines": {"object": "list", "data": [line]}},
            "sk_test_x",
        )

    def test_uses_the_line_description(self) -> None:
        invoice = self._invoice_with_line("1 × Pro (at $9.00 / month)")
        assert invoice_description(invoice) == "1 × Pro (at $9.00 / month)"

    def test_line_without_description_or_plan_has_a_generic_one(self) -> None:
        assert invoice_description(self._invoice_with_line(None)) == "Subscription payment"
