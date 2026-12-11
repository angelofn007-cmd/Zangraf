/** Pedido salvo e não pago: cancelado (e some de Meus pedidos) depois deste prazo. */
export const UNPAID_DAYS = 7;

/** Até quando o pedido pode ser pago. */
export function payUntil(createdAt: string | Date) {
  return new Date(new Date(createdAt).getTime() + UNPAID_DAYS * 86_400_000);
}
