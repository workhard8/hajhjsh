import express from "express";
import mysql from "mysql2/promise";

const router = express.Router();

const pool = mysql.createPool({
  host: "localhost",
  user: "root",
  password: "",
  database: "moi_techno",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

router.post("/api/orders", async (req, res) => {
  const { name, phone, address, email, paymentMethod, notes, items } = req.body;

  if (!items || items.length === 0) {
    return res.status(400).json({ success: false, message: "Cart is empty" });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [orderResult] = await connection.execute(
      "INSERT INTO orders (name, phone, address, email, payment_method, notes) VALUES (?, ?, ?, ?, ?, ?)",
      [name, phone, address, email, paymentMethod, notes]
    );

    const orderId = orderResult.insertId;

    for (const item of items) {
      // Lock product row for update
      const [productRows] = await connection.execute(
        "SELECT stock FROM products WHERE id = ? FOR UPDATE",
        [item.id]
      );

      if (!productRows.length) {
        throw new Error(`Product not found: ${item.name}`);
      }

      const stock = productRows[0].stock;
      if (item.qty > stock) {
        throw new Error(`"${item.name}" exceeds available stock. Max: ${stock}`);
      }

      await connection.execute(
        "INSERT INTO order_items (order_id, product_id, quantity, price) VALUES (?, ?, ?, ?)",
        [orderId, item.id, item.qty, item.price]
      );

      await connection.execute(
        "UPDATE products SET stock = stock - ? WHERE id = ?",
        [item.qty, item.id]
      );
    }

    await connection.commit();
    res.json({ success: true, orderId });
  } catch (err) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackErr) {
        console.error("Rollback error:", rollbackErr);
      }
    }
    console.error("Order creation error:", err);
    res.status(500).json({ success: false, message: err.message });
  } finally {
    if (connection) connection.release();
  }
});

export default router;
