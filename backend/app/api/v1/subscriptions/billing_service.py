"""
Billing service for payment history and invoices.
"""

from datetime import datetime

from .interfaces import ISubscriptionRepository
from .payment_providers.interfaces import IPaymentProvider
from .schemas import InvoiceResponse, BillingHistoryResponse
from .exceptions import NotFoundError, PaymentProviderError


def invoice_description(invoice) -> str:
    """
    Genera descripción legible de la factura.

    Args:
        invoice: Objeto Invoice de Stripe

    Returns:
        Descripción de la factura
    """
    # Line items lost `plan` in API version 2025-03-31.basil; Stripe fills the
    # description of subscription lines ("1 × Pro (at $9.00 / month)").
    if invoice.lines and invoice.lines.data:
        line = invoice.lines.data[0]
        if line.description:
            return line.description

    return "Subscription payment"


def invoice_to_response(invoice) -> InvoiceResponse:
    """Map a Stripe invoice to the API model (amounts converted from cents)."""
    return InvoiceResponse(
        id=invoice.id,
        amount=invoice.amount_paid / 100,  # Convertir de centavos a dólares
        currency=invoice.currency.upper(),
        status=invoice.status,
        description=invoice_description(invoice),
        invoice_pdf=invoice.invoice_pdf,
        hosted_invoice_url=invoice.hosted_invoice_url,
        created_at=datetime.fromtimestamp(invoice.created),
        paid_at=(
            datetime.fromtimestamp(invoice.status_transitions.paid_at)
            if invoice.status_transitions.paid_at
            else None
        ),
    )


class BillingService:
    """Servicio para gestión de historial de pagos."""

    def __init__(
        self, subscription_repository: ISubscriptionRepository, payment_provider: IPaymentProvider
    ):
        self.subscription_repository = subscription_repository
        self.payment_provider = payment_provider

    async def get_billing_history(self, user_id: str, limit: int = 10) -> BillingHistoryResponse:
        """
        Obtiene historial de pagos del usuario desde Stripe.

        Args:
            user_id: ID del usuario
            limit: Número máximo de facturas a retornar

        Returns:
            BillingHistoryResponse con lista de facturas
        """
        # Obtener suscripción activa del usuario
        subscription = await self.subscription_repository.get_active_by_user(user_id)
        if not subscription:
            raise NotFoundError("Subscription", user_id)

        # Si no tiene stripe_customer_id, no hay historial
        if not subscription.stripe_customer_id:
            return BillingHistoryResponse(invoices=[], total_count=0)

        # Obtener facturas de Stripe
        invoices = await self.payment_provider.get_billing_history(
            customer_id=subscription.stripe_customer_id, limit=limit
        )

        invoice_responses = [invoice_to_response(invoice) for invoice in invoices]

        return BillingHistoryResponse(
            invoices=invoice_responses, total_count=len(invoice_responses)
        )

    async def get_invoice_pdf_url(self, user_id: str, invoice_id: str) -> str:
        """
        Obtiene URL del PDF de una factura específica.

        Args:
            user_id: ID del usuario
            invoice_id: ID de la factura en Stripe

        Returns:
            URL del PDF

        Raises:
            NotFoundError: Si la factura no existe o no pertenece al usuario
        """
        # Obtener suscripción activa del usuario
        subscription = await self.subscription_repository.get_active_by_user(user_id)
        if not subscription or not subscription.stripe_customer_id:
            raise NotFoundError("Subscription", user_id)

        try:
            # Obtener factura de Stripe
            invoice_data = await self.payment_provider.get_invoice_pdf(invoice_id)

            # Verificar que la factura pertenece al usuario
            if invoice_data.get("customer") != subscription.stripe_customer_id:
                raise NotFoundError("Invoice", invoice_id)

            # Retornar URL del PDF
            if invoice_data.get("invoice_pdf"):
                return invoice_data["invoice_pdf"]
            else:
                raise NotFoundError("Invoice PDF", invoice_id)

        except PaymentProviderError:
            raise NotFoundError("Invoice", invoice_id)
