import {getDatabase} from '@/lib/server/db';
import {adminError, adminResponse, requireAdmin} from '@/lib/server/admin-access';
export async function GET() {
  try {
    await requireAdmin();
    const db = getDatabase();
    const [orders, customers, totals, revenue, receipts] = await Promise.all([
      db.query(`SELECT o.id,o.status,o.total_cents,o.created_at,o.items,JSON_OBJECT('phone',o.shipping_address->>'$.phone','notes',o.shipping_address->>'$.notes','delivery',o.shipping_address->>'$.delivery') AS contact,u.name AS customer_name,u.email AS customer_email,
        CAST(COALESCE((SELECT SUM(r.amount_cents) FROM zangraf_receipts r WHERE r.order_id=o.id),0) AS CHAR) AS received_cents
        FROM zangraf_orders o JOIN \`user\` u ON u.id=o.user_id ORDER BY o.created_at DESC LIMIT 100`),
      db.query('SELECT id,name,email FROM `user` ORDER BY createdAt DESC LIMIT 100'),
      db.query(`SELECT
        (SELECT COUNT(*) FROM zangraf_products) AS products,
        (SELECT COUNT(*) FROM zangraf_products WHERE active) AS active_products,
        (SELECT COUNT(*) FROM \`user\`) AS customers,
        (SELECT COUNT(*) FROM zangraf_orders) AS orders,
        (SELECT COUNT(*) FROM zangraf_orders WHERE status='paid') AS awaiting_approval,
        CAST((SELECT COALESCE(SUM(amount_cents),0) FROM zangraf_receipts) AS CHAR) AS received_cents`),
      // Últimos 6 meses (inclui o atual), mesmo os sem recebimento.
      db.query(`WITH RECURSIVE m(month) AS (
          SELECT CAST(DATE_FORMAT(now() - INTERVAL 3 HOUR - INTERVAL 5 MONTH,'%Y-%m-01') AS DATETIME)
          UNION ALL SELECT month + INTERVAL 1 MONTH FROM m WHERE month < CAST(DATE_FORMAT(now() - INTERVAL 3 HOUR,'%Y-%m-01') AS DATETIME))
        SELECT DATE_FORMAT(m.month,'%Y-%m') AS month, CAST(COALESCE(SUM(r.amount_cents),0) AS CHAR) AS amount_cents
        FROM m LEFT JOIN zangraf_receipts r ON r.paid_at>=m.month AND r.paid_at<m.month+INTERVAL 1 MONTH
        GROUP BY m.month ORDER BY m.month`),
      db.query('SELECT id,order_id,amount_cents,method,reference,paid_at FROM zangraf_receipts ORDER BY paid_at DESC LIMIT 50'),
    ]);
    return adminResponse({orders: orders.rows, customers: customers.rows, totals: totals.rows[0], revenue: revenue.rows, receipts: receipts.rows});
  } catch (error) { return adminError(error); }
}
