const express = require('express');
const cors = require('cors');
const path = require('path');
const { run, get, all, initializeDatabase, db } = require('./db');

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

function formatDate(date = new Date()) {
  return date.toISOString();
}

async function findTableForReservation(guests, reservedAt) {
  const availableTables = await all(
    'SELECT * FROM tables WHERE capacity >= ? AND status = ? ORDER BY capacity ASC',
    [guests, 'available']
  );

  for (const table of availableTables) {
    const overlap = await get(
      `SELECT 1 FROM reservations
       WHERE table_id = ?
       AND status IN ('booked', 'confirmed')
       AND ABS(strftime('%s', reserved_at) - strftime('%s', ?)) < 7200`,
      [table.id, reservedAt]
    );
    if (!overlap) {
      return table;
    }
  }
  return null;
}

app.get('/api/menu', async (req, res) => {
  try {
    const items = await all('SELECT * FROM menu_items WHERE active = 1');
    res.json(items);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/menu/:id', async (req, res) => {
  try {
    const menuItem = await get('SELECT * FROM menu_items WHERE id = ?', [req.params.id]);
    if (!menuItem) return res.status(404).json({ error: 'Menu item not found' });
    const ingredients = await all(
      `SELECT i.id, i.name, i.unit, m.quantity_required
       FROM menu_item_ingredients m
       JOIN inventory_items i ON i.id = m.inventory_item_id
       WHERE m.menu_item_id = ?`,
      [req.params.id]
    );
    res.json({ ...menuItem, ingredients });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/inventory', async (req, res) => {
  try {
    const inventory = await all('SELECT * FROM inventory_items ORDER BY name');
    res.json(inventory);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/inventory/:id', async (req, res) => {
  try {
    const { quantity, threshold, unit } = req.body;
    const existing = await get('SELECT * FROM inventory_items WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Inventory item not found' });

    const newQuantity = typeof quantity === 'number' ? quantity : existing.quantity;
    const newThreshold = typeof threshold === 'number' ? threshold : existing.threshold;
    const newUnit = unit || existing.unit;

    await run(
      'UPDATE inventory_items SET quantity = ?, threshold = ?, unit = ? WHERE id = ?',
      [newQuantity, newThreshold, newUnit, req.params.id]
    );
    const updated = await get('SELECT * FROM inventory_items WHERE id = ?', [req.params.id]);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/tables', async (req, res) => {
  try {
    const tables = await all('SELECT * FROM tables ORDER BY table_number');
    res.json(tables);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/tables/available', async (req, res) => {
  try {
    const guests = parseInt(req.query.guests, 10) || 1;
    const tables = await all('SELECT * FROM tables WHERE capacity >= ? AND status = ? ORDER BY capacity ASC', [guests, 'available']);
    res.json(tables);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tables/reserve', async (req, res) => {
  try {
    const { customer_name, guests, reserved_at, notes } = req.body;
    if (!customer_name || !guests || !reserved_at) {
      return res.status(400).json({ error: 'customer_name, guests, and reserved_at are required' });
    }

    const table = await findTableForReservation(guests, reserved_at);
    if (!table) {
      return res.status(400).json({ error: 'No available table matches the reservation request' });
    }

    const result = await run(
      'INSERT INTO reservations (customer_name, guests, table_id, reserved_at, notes) VALUES (?, ?, ?, ?, ?)',
      [customer_name, guests, table.id, reserved_at, notes || null]
    );

    await run('UPDATE tables SET status = ? WHERE id = ?', ['reserved', table.id]);
    const reservation = await get('SELECT * FROM reservations WHERE id = ?', [result.id]);
    res.status(201).json(reservation);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/reservations', async (req, res) => {
  try {
    const reservations = await all('SELECT * FROM reservations ORDER BY reserved_at DESC');
    res.json(reservations);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/orders', async (req, res) => {
  const { table_id, reservation_id, items } = req.body;
  if (!table_id || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'table_id and items are required' });
  }

  try {
    const table = await get('SELECT * FROM tables WHERE id = ?', [table_id]);
    if (!table) return res.status(404).json({ error: 'Table not found' });

    const lineItemIds = items.map((item) => item.menu_item_id);
    const menuItems = await all(
      `SELECT id, name, price, stock_qty FROM menu_items WHERE id IN (${lineItemIds.map(() => '?').join(',')})`,
      lineItemIds
    );

    if (menuItems.length !== items.length) {
      return res.status(400).json({ error: 'One or more menu items are invalid' });
    }

    const orderItems = items.map((item) => {
      const menuItem = menuItems.find((row) => row.id === item.menu_item_id);
      return {
        menu_item_id: menuItem.id,
        name: menuItem.name,
        quantity: item.quantity || 1,
        price: menuItem.price,
        stockQty: menuItem.stock_qty
      };
    });

    for (const item of orderItems) {
      if (item.quantity < 1) return res.status(400).json({ error: 'Order item quantity must be at least 1' });
      if (item.stockQty < item.quantity) {
        return res.status(400).json({ error: `Not enough stock for ${item.name}` });
      }
    }

    const totalPrice = orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0);

    await run('BEGIN TRANSACTION');
    const orderResult = await run(
      'INSERT INTO orders (table_id, reservation_id, total_price, created_at, status) VALUES (?, ?, ?, ?, ?)',
      [table_id, reservation_id || null, totalPrice, formatDate(), 'completed']
    );

    for (const item of orderItems) {
      await run(
        'INSERT INTO order_items (order_id, menu_item_id, quantity, price) VALUES (?, ?, ?, ?)',
        [orderResult.id, item.menu_item_id, item.quantity, item.price]
      );
      await run(
        'UPDATE menu_items SET stock_qty = stock_qty - ? WHERE id = ?',
        [item.quantity, item.menu_item_id]
      );

      const recipe = await all(
        'SELECT inventory_item_id, quantity_required FROM menu_item_ingredients WHERE menu_item_id = ?',
        [item.menu_item_id]
      );
      for (const ingredient of recipe) {
        await run(
          'UPDATE inventory_items SET quantity = quantity - ? WHERE id = ?',
          [ingredient.quantity_required * item.quantity, ingredient.inventory_item_id]
        );
      }
    }

    if (table.status !== 'occupied') {
      await run('UPDATE tables SET status = ? WHERE id = ?', ['occupied', table_id]);
    }

    await run('COMMIT');

    const newOrder = await get('SELECT * FROM orders WHERE id = ?', [orderResult.id]);
    const orderDetails = await all(
      `SELECT oi.*, mi.name FROM order_items oi
       JOIN menu_items mi ON mi.id = oi.menu_item_id
       WHERE oi.order_id = ?`,
      [orderResult.id]
    );

    res.status(201).json({ ...newOrder, items: orderDetails });
  } catch (err) {
    await run('ROLLBACK').catch(() => {});
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/orders', async (req, res) => {
  try {
    const orders = await all('SELECT * FROM orders ORDER BY created_at DESC');
    res.json(orders);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/orders/:id', async (req, res) => {
  try {
    const order = await get('SELECT * FROM orders WHERE id = ?', [req.params.id]);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    const items = await all(
      `SELECT oi.*, mi.name FROM order_items oi
       JOIN menu_items mi ON mi.id = oi.menu_item_id
       WHERE oi.order_id = ?`,
      [order.id]
    );
    res.json({ ...order, items });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/reports/daily-sales', async (req, res) => {
  try {
    const date = req.query.date || new Date().toISOString().slice(0, 10);
    const result = await get(
      `SELECT COUNT(*) AS order_count, SUM(total_price) AS total_sales
       FROM orders
       WHERE DATE(created_at) = ?`,
      [date]
    );
    res.json({ date, order_count: result.order_count || 0, total_sales: result.total_sales || 0 });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/reports/stock-alerts', async (req, res) => {
  try {
    const lowInventory = await all(
      'SELECT * FROM inventory_items WHERE quantity <= threshold ORDER BY quantity ASC'
    );
    const lowMenuItems = await all(
      'SELECT * FROM menu_items WHERE stock_qty <= 5 ORDER BY stock_qty ASC'
    );
    res.json({ lowInventory, lowMenuItems });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/admin/dashboard', async (req, res) => {
  try {
    const [orders, reservations, availableTables, stockAlerts] = await Promise.all([
      get('SELECT COUNT(*) AS count FROM orders'),
      get('SELECT COUNT(*) AS count FROM reservations WHERE status = ?', ['booked']),
      get('SELECT COUNT(*) AS count FROM tables WHERE status = ?', ['available']),
      get('SELECT COUNT(*) AS count FROM inventory_items WHERE quantity <= threshold')
    ]);
    res.json({
      totalOrders: orders.count,
      activeReservations: reservations.count,
      availableTables: availableTables.count,
      lowStockAlerts: stockAlerts.count
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.use((req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

initializeDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Restaurant Management API started on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize the database', err);
    process.exit(1);
  });
