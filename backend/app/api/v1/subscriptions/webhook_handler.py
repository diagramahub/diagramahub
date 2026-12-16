"""
Webhook handler for payment provider events.
"""

import logging
from datetime import datetime
from typing import Any, Optional

from fastapi import HTTPException

from .subscription_service import SubscriptionService
from .payment_providers.interfaces import IPaymentProvider
from .interfaces import IWebhookEventRepository
from .logger import SubscriptionLogger

logger = logging.getLogger(__name__)


def subscription_period(subscription: dict[str, Any]) -> tuple[Optional[int], Optional[int]]:
    """
    Billing period of a Stripe subscription as (start, end) Unix timestamps.

    Since API version 2025-03-31.basil the period lives on each subscription
    item, not on the subscription. A Diagramahub subscription has one item (one
    plan). Payloads from a webhook endpoint pinned to an older API version
    still carry it on the subscription, so that shape is read as a fallback.
    """
    items = (subscription.get("items") or {}).get("data") or []
    if items:
        return items[0].get("current_period_start"), items[0].get("current_period_end")
    return subscription.get("current_period_start"), subscription.get("current_period_end")


def invoice_subscription_id(invoice: dict[str, Any]) -> Optional[str]:
    """
    Subscription ID of a Stripe invoice.

    Since API version 2025-03-31.basil it is under
    parent.subscription_details.subscription; older payloads have it at the top.
    """
    details = (invoice.get("parent") or {}).get("subscription_details") or {}
    subscription = details.get("subscription") or invoice.get("subscription")
    if isinstance(subscription, dict):  # expanded object
        return subscription.get("id")
    return subscription


class WebhookHandler:
    """Manejador de webhooks de proveedores de pago."""

    def __init__(
        self,
        subscription_service: SubscriptionService,
        payment_provider: IPaymentProvider,
        event_repository: IWebhookEventRepository,
    ):
        self.subscription_service = subscription_service
        self.payment_provider = payment_provider
        self.event_repository = event_repository

    async def handle_webhook(self, payload: bytes, signature: str) -> dict:
        """
        Procesa webhook entrante una sola vez por evento.

        Proceso:
        1. Validar firma usando payment_provider.validate_webhook()
        2. Reclamar el event_id en el registro de eventos; si ya se procesó (o se
           está procesando), responder {"status": "duplicate"} sin reaplicarlo
        3. Delegar a método específico según event_type
        4. Marcar el evento como procesado y retornar {"status": "processed"}

        Si el procesamiento falla se libera el reclamo y se responde 500, para que
        el proveedor reintente la entrega y el reintento sí se procese.
        """
        # Validar webhook
        try:
            event = await self.payment_provider.validate_webhook(payload, signature)
        except ValueError as e:
            logger.warning(f"Invalid webhook signature: {str(e)}")
            raise HTTPException(status_code=401, detail=str(e))

        event_type = event["event_type"]
        data = event["data"]
        event_id = event["event_id"]

        # Log webhook received
        SubscriptionLogger.webhook_received(event_type, event_id)

        lease = await self.event_repository.claim(event_id, event_type)
        if lease is None:
            logger.info(f"Duplicate webhook event ignored: {event_id} ({event_type})")
            return {"status": "duplicate"}

        logger.info(f"Processing webhook event: {event_type}")

        try:
            if event_type == "checkout.session.completed":
                await self._handle_checkout_completed(data)
            elif event_type == "customer.subscription.updated":
                await self._handle_subscription_updated(data)
            elif event_type == "customer.subscription.deleted":
                await self._handle_subscription_deleted(data)
            elif event_type == "invoice.payment_failed":
                await self._handle_payment_failed(data)
            else:
                logger.info(f"Unhandled webhook event type: {event_type}")
        except Exception as e:
            # Log failed processing; releasing the claim lets the retry run it again
            SubscriptionLogger.webhook_processed(event_type, event_id, success=False)
            logger.error(f"Error processing webhook {event_type}: {str(e)}")
            await self.event_repository.release(event_id, lease)
            raise HTTPException(status_code=500, detail="Webhook processing failed")

        if not await self.event_repository.mark_processed(event_id, lease):
            # A later delivery took over this claim (it looked abandoned); it owns the record now.
            logger.warning(f"Webhook claim lost before completion: {event_id} ({event_type})")

        # Log successful processing
        SubscriptionLogger.webhook_processed(event_type, event_id, success=True)
        logger.info(f"Webhook processed successfully: {event_type}")
        return {"status": "processed"}

    async def _handle_checkout_completed(self, data: dict):
        """
        Maneja evento checkout.session.completed.

        Distingue entre:
        - mode='subscription': Activar nueva suscripción
        - mode='setup': Actualizar método de pago por defecto
        """
        mode = data.get("mode")

        if mode == "setup":
            # Actualizar método de pago
            await self._handle_setup_completed(data)
            return

        # mode='subscription' — flujo original
        metadata = data.get("metadata", {})
        user_id = metadata.get("user_id")
        plan_id = metadata.get("plan_id")
        customer_id = data.get("customer")
        subscription_id = data.get("subscription")

        if not user_id or not plan_id:
            logger.error("Missing user_id or plan_id in checkout.session.completed metadata")
            return

        logger.info(
            f"Activating subscription for user {user_id}, "
            f"plan {plan_id}, stripe_sub {subscription_id}"
        )

        # Obtener detalles de la suscripción de Stripe para current_period_end
        current_period_end = None
        if subscription_id:
            try:
                stripe_subscription = await self.payment_provider.retrieve_subscription(
                    subscription_id
                )
                if stripe_subscription:
                    _, period_end = subscription_period(stripe_subscription)
                    if period_end:
                        current_period_end = datetime.fromtimestamp(period_end)
            except Exception as e:
                logger.warning(f"Could not retrieve subscription details from Stripe: {str(e)}")

        await self.subscription_service.activate_subscription(
            user_id=user_id,
            plan_id=plan_id,
            stripe_customer_id=customer_id,
            stripe_subscription_id=subscription_id,
            current_period_end=current_period_end,
        )

    async def _handle_setup_completed(self, data: dict):
        """
        Maneja checkout.session.completed en modo setup.

        Establece el nuevo método de pago como default en el customer
        y en la suscripción activa.
        """
        customer_id = data.get("customer")
        setup_intent_id = data.get("setup_intent")

        if not customer_id or not setup_intent_id:
            logger.error("Missing customer or setup_intent in setup checkout")
            return

        try:
            # Obtener el setup intent para extraer el payment method
            setup_intent = await self.payment_provider.retrieve_setup_intent(setup_intent_id)
            payment_method_id = setup_intent.payment_method

            # Establecer como default en el customer
            await self.payment_provider.set_default_payment_method(customer_id, payment_method_id)

            # También actualizar la suscripción activa si existe
            active_subscriptions = await self.payment_provider.get_active_subscriptions(customer_id)
            if active_subscriptions:
                await self.payment_provider.update_subscription(
                    active_subscriptions[0].id, default_payment_method=payment_method_id
                )

            logger.info(f"Payment method updated for customer {customer_id}")
        except Exception as e:
            logger.error(f"Error updating payment method: {str(e)}")

    async def _handle_subscription_updated(self, data: dict):
        """
        Maneja evento customer.subscription.updated.

        Proceso:
        1. Buscar suscripción por stripe_subscription_id
        2. Actualizar estado y períodos según data
        """
        subscription_id = data.get("id")
        status = data.get("status")
        current_period_start, current_period_end = subscription_period(data)

        logger.info(f"Updating subscription {subscription_id} to status {status}")

        # Buscar suscripción local
        subscription = await self.subscription_service.get_by_stripe_id(subscription_id)

        if subscription:
            # Preparar datos de actualización
            update_data = {"status": status}

            if current_period_start:
                update_data["current_period_start"] = datetime.fromtimestamp(current_period_start)

            if current_period_end:
                update_data["current_period_end"] = datetime.fromtimestamp(current_period_end)

            # Actualizar suscripción
            await self.subscription_service.update_from_webhook(str(subscription.id), **update_data)
        else:
            logger.warning(f"Subscription not found for stripe_id {subscription_id}")

    async def _handle_subscription_deleted(self, data: dict):
        """
        Maneja evento customer.subscription.deleted.

        Proceso:
        1. Buscar suscripción por stripe_subscription_id
        2. Cambiar estado a "cancelled"
        3. Cambiar usuario a plan FREE
        """
        subscription_id = data.get("id")

        logger.info(f"Handling subscription deletion for {subscription_id}")

        # Delegar flujo de negocio al servicio de suscripciones
        await self.subscription_service.handle_subscription_deleted(subscription_id)

    async def _handle_payment_failed(self, data: dict):
        """
        Maneja evento invoice.payment_failed.

        Proceso:
        1. Extraer subscription_id
        2. Actualizar estado a "payment_failed"
        """
        subscription_id = invoice_subscription_id(data)

        logger.warning(f"Payment failed for subscription {subscription_id}")

        # Buscar suscripción local
        subscription = await self.subscription_service.get_by_stripe_id(subscription_id)

        if subscription:
            await self.subscription_service.update_subscription_status(
                str(subscription.id), "payment_failed"
            )
        else:
            logger.warning(f"Subscription not found for stripe_id {subscription_id}")
