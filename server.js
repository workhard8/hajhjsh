import dotenv from "dotenv";
dotenv.config();
import express from "express";
import mysql from "mysql2/promise";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use("/images", express.static(path.join(__dirname, "public/images")));

const PORT = process.env.PORT || 4000;

const dbConfig = {
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
};

const JWT_SECRET = process.env.JWT_SECRET;

// Helper function to get a database connection
const getConnection = async () => {
  return mysql.createConnection(dbConfig);
};

// Helper function to fix image URLs
const fixImages = (results) =>
  results.map((p) => ({
    ...p,
    image: `http://localhost:${PORT}/images/${p.image}`,
  }));

// Authentication middleware
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1]; // Bearer TOKEN

  if (!token) {
    return res.status(401).json({ error: "Access token required" });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: "Invalid or expired token" });
    }
    req.user = user;
    next();
  });
};

// Admin authentication middleware
const authenticateAdmin = (req, res, next) => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    return res.status(401).json({ error: "Access token required" });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: "Invalid or expired token" });
    }

    // Check if user is admin
    if (user.role !== "admin") {
      return res.status(403).json({ error: "Admin access required" });
    }

    req.user = user;
    next();
  });
};

// Admin login endpoint
app.post("/api/admin/login", async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: "Username and password required" });
  }

  try {
    const connection = await getConnection();

    // Check if user exists and is admin
    const [users] = await connection.execute(
      "SELECT * FROM users WHERE username = ? AND role = 'admin'",
      [username]
    );

    if (users.length === 0) {
      await connection.end();
      return res.status(401).json({ error: "Invalid credentials" });
    }

    const user = users[0];

    // Compare password (in production, use hashed passwords)
    // For demo purposes, we're using plain text comparison
    // In production, use: bcrypt.compare(password, user.password)
    if (password !== user.password) {
      await connection.end();
      return res.status(401).json({ error: "Invalid credentials" });
    }

    // Generate JWT token
    const token = jwt.sign(
      { id: user.id, username: user.username, role: user.role },
      JWT_SECRET,
      { expiresIn: "24h" }
    );

    await connection.end();

    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
      },
    });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ error: "Server error during login" });
  }
});

// Get all products
app.get("/products", async (req, res) => {
  const { category } = req.query;
  let sql = "SELECT * FROM products";
  const params = [];
  if (category) {
    sql += " WHERE category = ?";
    params.push(category);
  }

  try {
    const connection = await getConnection();
    const [results] = await connection.execute(sql, params);
    await connection.end();
    res.json(fixImages(results));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get product by ID
app.get("/api/products/:id", async (req, res) => {
  const productId = parseInt(req.params.id);
  if (isNaN(productId)) return res.status(400).json({ message: "Invalid ID" });

  try {
    const connection = await getConnection();
    const [products] = await connection.execute(
      "SELECT * FROM products WHERE id = ?",
      [productId]
    );
    if (!products.length)
      return res.status(404).json({ message: "Product not found" });
    const product = products[0];

    const [images] = await connection.execute(
      "SELECT image FROM product_images WHERE product_id = ?",
      [productId]
    );
    await connection.end();

    res.json({
      ...product,
      images: images.map(
        (img) => `http://localhost:${PORT}/images/${img.image}`
      ),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get product stock
app.get("/api/products/:id/stock", async (req, res) => {
  const productId = parseInt(req.params.id);
  if (isNaN(productId)) return res.status(400).json({ message: "Invalid ID" });

  try {
    const connection = await getConnection();
    const [products] = await connection.execute(
      "SELECT stock FROM products WHERE id = ?",
      [productId]
    );
    if (!products.length)
      return res.status(404).json({ message: "Product not found" });

    await connection.end();
    res.json({ stock: products[0].stock });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get product by Name
app.get("/api/products/by-name/:name", async (req, res) => {
  const productName = req.params.name;

  try {
    const connection = await getConnection();
    const [products] = await connection.execute(
      "SELECT * FROM products WHERE name = ?",
      [productName]
    );

    if (!products.length) {
      await connection.end();
      return res.status(404).json({ message: "Product not found by name" });
    }

    const product = products[0];

    const [images] = await connection.execute(
      "SELECT image FROM product_images WHERE product_id = ?",
      [product.id]
    );

    await connection.end();

    res.json({
      ...product,
      images: images.map(
        (img) => `http://localhost:${PORT}/images/${img.image}`
      ),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get product stock by Name
app.get("/api/products/:name/stock", async (req, res) => {
  const productname = parseInt(req.params.name);
  if (isNaN(productname))
    return res.status(400).json({ message: "Invalid ID" });

  try {
    const connection = await getConnection();
    const [products] = await connection.execute(
      "SELECT stock FROM products WHERE name = ?",
      [productname]
    );
    if (!products.length)
      return res.status(404).json({ message: "Product not found hh" });

    await connection.end();
    res.json({ stock: products[0].stock });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get order by ID with all details
app.get("/api/orders/:id", async (req, res) => {
  const orderId = parseInt(req.params.id);
  if (isNaN(orderId)) {
    return res.status(400).json({ message: "Invalid order ID" });
  }

  let connection;
  try {
    connection = await getConnection();

    const [orderRows] = await connection.execute(
      `SELECT
        id, name, email, phone, address, status, created_at,
        payment_method, manual_payment_option, submitted_tx_id
       FROM orders WHERE id = ?`,
      [orderId]
    );

    if (orderRows.length === 0) {
      await connection.end();
      return res.status(404).json({ message: "Order not found" });
    }

    const order = orderRows[0];

    const [itemRows] = await connection.execute(
      `SELECT oi.qty, oi.price, p.name AS product_name, p.image AS product_image
       FROM order_items oi
       JOIN products p ON oi.product_id = p.id
       WHERE oi.order_id = ?`,
      [orderId]
    );

    await connection.end();

    const orderWithItems = {
      ...order,
      items: itemRows.map((item) => ({
        ...item,
        product_image: `http://localhost:${PORT}/images/${item.product_image}`,
      })),
    };

    res.json(orderWithItems);
  } catch (err) {
    if (connection) {
      await connection.end();
    }
    console.error("Error fetching order:", err);
    res.status(500).json({ error: "Failed to retrieve order details" });
  }
});

// Get all pending orders for admin dashboard
app.get("/api/admin/orders/pending", authenticateAdmin, async (req, res) => {
  let connection;
  try {
    connection = await getConnection();
    const [orders] = await connection.execute(
      `SELECT
        o.id,
        o.name AS customer_name,
        o.status,
        o.created_at,
        o.payment_method,
        o.manual_payment_option,
        o.submitted_tx_id,
        COALESCE(SUM(oi.qty * oi.price), 0) AS total_amount
      FROM orders o
      LEFT JOIN order_items oi ON o.id = oi.order_id
      WHERE o.status = 'pending'
      GROUP BY o.id
      ORDER BY o.created_at DESC`
    );
    await connection.end();
    res.json(orders);
  } catch (err) {
    if (connection) {
      await connection.end();
    }
    console.error("Error fetching pending orders for admin:", err);
    res.status(500).json({ error: "Failed to fetch pending orders" });
  }
});

// Admin rejects transaction
app.post(
  "/api/orders/reject-transaction",
  authenticateAdmin,
  async (req, res) => {
    const { orderId } = req.body;

    if (!orderId) {
      return res
        .status(400)
        .json({ success: false, message: "Order ID is required" });
    }

    let connection;
    try {
      connection = await getConnection();
      const [orders] = await connection.execute(
        "SELECT id FROM orders WHERE id = ?",
        [orderId]
      );

      if (orders.length === 0) {
        await connection.end();
        return res
          .status(404)
          .json({ success: false, message: "Order not found" });
      }

      await connection.execute(
        "UPDATE orders SET status = 'failed' WHERE id = ?",
        [orderId]
      );

      await connection.end();
      res.json({
        success: true,
        message: `Order ${orderId} payment marked as rejected.`,
      });
    } catch (error) {
      if (connection) {
        try {
          await connection.end();
        } catch {}
      }
      console.error("Reject transaction error:", error);
      res.status(500).json({ success: false, message: "Server error" });
    }
  }
);

// Create order (manual payment or COD)
app.post("/api/orders", async (req, res) => {
  const {
    name,
    phone,
    address,
    email,
    paymentMethod,
    notes,
    items,
    selectedPaymentMethod,
  } = req.body;

  if (!items || items.length === 0) {
    return res.status(400).json({ error: "No items in order" });
  }

  let connection;
  try {
    connection = await getConnection();
    await connection.beginTransaction();

    // Check stock
    for (const item of items) {
      const [product] = await connection.execute(
        "SELECT stock, name FROM products WHERE id = ?",
        [item.id]
      );

      if (!product.length) {
        throw new Error(`Product not found: ${item.id}`);
      }

      if (item.qty > product[0].stock) {
        throw new Error(
          `Insufficient stock for ${product[0].name}. Available: ${product[0].stock}, Requested: ${item.qty}`
        );
      }
    }

    const [orderResult] = await connection.execute(
      "INSERT INTO orders (name, phone, address, email, payment_method, manual_payment_option, notes, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [
        name,
        phone,
        address,
        email,
        paymentMethod,
        paymentMethod === "manual" ? selectedPaymentMethod : null,
        notes,
        "pending",
      ]
    );
    const orderId = orderResult.insertId;

    // Insert order items
    for (const item of items) {
      await connection.execute(
        "INSERT INTO order_items (order_id, product_id, qty, price) VALUES (?, ?, ?, ?)",
        [orderId, item.id, item.qty, item.price]
      );
    }

    await connection.commit();
    await connection.end();

    return res.json({
      success: true,
      orderId,
      message:
        paymentMethod === "manual"
          ? "Order placed. Please submit your transaction ID for verification."
          : "Order placed successfully. You will pay when you receive your order.",
    });
  } catch (err) {
    if (connection) {
      try {
        await connection.rollback();
        await connection.end();
      } catch {}
    }
    console.error("Order creation error:", err);
    res.status(500).json({ error: err.message || "Failed to create order" });
  }
});

// User submits transaction ID
app.post("/api/orders/submit-transaction-id", async (req, res) => {
  const { orderId, submittedTxId } = req.body;

  if (!orderId || !submittedTxId) {
    return res.status(400).json({
      success: false,
      message: "Order ID and transaction ID are required",
    });
  }

  try {
    const connection = await getConnection();

    const [orders] = await connection.execute(
      "SELECT id FROM orders WHERE id = ?",
      [orderId]
    );
    if (orders.length === 0) {
      await connection.end();
      return res
        .status(404)
        .json({ success: false, message: "Order not found" });
    }

    await connection.execute(
      "UPDATE orders SET submitted_tx_id = ?, status = 'pending' WHERE id = ?",
      [submittedTxId, orderId]
    );
    await connection.end();

    res.json({
      success: true,
      message: "Transaction ID submitted. Waiting for admin verification.",
    });
  } catch (error) {
    console.error("Submit transaction error:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// Admin approves transaction
app.post(
  "/api/orders/approve-transaction",
  authenticateAdmin,
  async (req, res) => {
    const { orderId } = req.body;

    if (!orderId) {
      return res
        .status(400)
        .json({ success: false, message: "Order ID is required" });
    }

    try {
      const connection = await getConnection();

      const [orders] = await connection.execute(
        "SELECT id, submitted_tx_id FROM orders WHERE id = ?",
        [orderId]
      );
      if (orders.length === 0) {
        await connection.end();
        return res
          .status(404)
          .json({ success: false, message: "Order not found" });
      }

      const order = orders[0];
      if (!order.submitted_tx_id) {
        await connection.end();
        return res
          .status(400)
          .json({ success: false, message: "No transaction ID submitted" });
      }

      await connection.execute(
        "UPDATE orders SET status = 'paid' WHERE id = ?",
        [orderId]
      );

      // Deduct stock
      const [items] = await connection.execute(
        "SELECT product_id, qty FROM order_items WHERE order_id = ?",
        [orderId]
      );

      for (const item of items) {
        await connection.execute(
          "UPDATE products SET stock = stock - ? WHERE id = ?",
          [item.qty, item.product_id]
        );
      }

      await connection.end();

      res.json({
        success: true,
        message: `Order ${orderId} verified and stock updated`,
      });
    } catch (error) {
      console.error("Approve transaction error:", error);
      res.status(500).json({ success: false, message: "Server error" });
    }
  }
);

// Health check endpoint
app.get("/health", (req, res) => {
  res.json({ status: "OK", timestamp: new Date().toISOString() });
});

// Error handling middleware
app.use((error, req, res, next) => {
  console.error("Unhandled error:", error);
  res.status(500).json({ error: "Internal server error" });
});

app.listen(PORT, () =>
  console.log(`Server running on http://localhost:${PORT}`)
);
