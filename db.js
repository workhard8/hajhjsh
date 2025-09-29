import mysql from "mysql2/promise";

const pool = mysql.createPool({
  host: "localhost",
  user: "mikom8",
  password: "840077",
  database: "moi_techno",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

export default pool;
