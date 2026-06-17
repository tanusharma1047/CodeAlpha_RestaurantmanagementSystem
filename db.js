const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const dbPath = path.join(__dirname, 'restaurant.db');
const db = new sqlite3.Database(dbPath);

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve({ id: this.lastID, changes: this.changes });
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

async function initializeDatabase() {
  await run('PRAGMA foreign_keys = ON');

  await run(`CREATE TABLE IF NOT EXISTS menu_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT,
    price REAL NOT NULL,
    category TEXT,
    stock_qty INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1
  )`);

  await run(`CREATE TABLE IF NOT EXISTS inventory_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 0,
    threshold INTEGER NOT NULL DEFAULT 5,
    unit TEXT NOT NULL DEFAULT 'pcs'
  )`);

  await run(`CREATE TABLE IF NOT EXISTS menu_item_ingredients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    menu_item_id INTEGER NOT NULL,
    inventory_item_id INTEGER NOT NULL,
    quantity_required INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE,
    FOREIGN KEY (inventory_item_id) REFERENCES inventory_items(id) ON DELETE CASCADE
  )`);

  await run(`CREATE TABLE IF NOT EXISTS tables (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    table_number INTEGER NOT NULL UNIQUE,
    capacity INTEGER NOT NULL DEFAULT 4,
    status TEXT NOT NULL DEFAULT 'available'
  )`);

  await run(`CREATE TABLE IF NOT EXISTS reservations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_name TEXT NOT NULL,
    guests INTEGER NOT NULL,
    table_id INTEGER NOT NULL,
    reserved_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'booked',
    notes TEXT,
    FOREIGN KEY (table_id) REFERENCES tables(id) ON DELETE RESTRICT
  )`);

  await run(`CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    table_id INTEGER NOT NULL,
    reservation_id INTEGER,
    status TEXT NOT NULL DEFAULT 'pending',
    total_price REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (table_id) REFERENCES tables(id) ON DELETE RESTRICT,
    FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE SET NULL
  )`);

  await run(`CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    menu_item_id INTEGER NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    price REAL NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE RESTRICT
  )`);

  const row = await get('SELECT count(1) as count FROM menu_items');
  if (row.count === 0) {
    await run(`INSERT INTO menu_items (name, description, price, category, stock_qty) VALUES
      ('Classic Burger', 'Beef patty with lettuce, tomato and cheese', 12.5, 'Burger', 20),
      ('Margherita Pizza', 'Tomato, mozzarella, basil', 11.0, 'Pizza', 15),
      ('Caesar Salad', 'Romaine, parmesan, croutons, caesar dressing', 9.5, 'Salad', 18),
      ('Spaghetti Bolognese', 'Pasta with rich meat sauce', 13.5, 'Pasta', 12),
      ('Chicken Wings', 'Crispy wings with choice of sauce', 10.0, 'Starter', 25)`);

    await run(`INSERT INTO inventory_items (name, quantity, threshold, unit) VALUES
      ('Beef Patty', 30, 5, 'pcs'),
      ('Burger Bun', 30, 5, 'pcs'),
      ('Pizza Dough', 20, 5, 'pcs'),
      ('Tomato Sauce', 40, 10, 'oz'),
      ('Cheese', 50, 10, 'oz'),
      ('Lettuce', 25, 5, 'pcs'),
      ('Pasta', 40, 10, 'oz'),
      ('Chicken Wings', 35, 8, 'pcs')`);

    await run(`INSERT INTO menu_item_ingredients (menu_item_id, inventory_item_id, quantity_required) VALUES
      (1, 1, 1),
      (1, 2, 1),
      (1, 5, 2),
      (2, 3, 1),
      (2, 4, 3),
      (2, 5, 3),
      (3, 6, 1),
      (3, 5, 1),
      (4, 7, 4),
      (4, 4, 2),
      (5, 8, 1)`);

    await run(`INSERT INTO tables (table_number, capacity, status) VALUES
      (1, 2, 'available'),
      (2, 4, 'available'),
      (3, 4, 'available'),
      (4, 6, 'available'),
      (5, 8, 'available')`);
  }
}

module.exports = {
  db,
  run,
  get,
  all,
  initializeDatabase
};
