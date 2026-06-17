const state = {
  menu: [],
  cart: []
};

function createMenuItemCard(item) {
  const card = document.createElement('div');
  card.className = 'menu-item';

  card.innerHTML = `
    <strong>${item.name}</strong>
    <p>${item.description}</p>
    <div><strong>$${item.price.toFixed(2)}</strong></div>
    <div class="form-row">
      <label>Qty:</label>
      <input type="number" min="1" value="1" class="qty-input" />
    </div>
    <button>Add to cart</button>
  `;

  const qtyInput = card.querySelector('.qty-input');
  const button = card.querySelector('button');

  button.addEventListener('click', () => {
    const quantity = parseInt(qtyInput.value, 10) || 1;
    const existing = state.cart.find((itemInCart) => itemInCart.menu_item_id === item.id);
    if (existing) {
      existing.quantity += quantity;
    } else {
      state.cart.push({ menu_item_id: item.id, name: item.name, quantity, price: item.price });
    }
    renderCart();
  });

  return card;
}

function renderMenu() {
  const container = document.getElementById('menu-list');
  container.innerHTML = '';
  state.menu.forEach((item) => container.appendChild(createMenuItemCard(item)));
}

function renderCart() {
  const container = document.getElementById('cart-items');
  container.innerHTML = '';
  if (state.cart.length === 0) {
    container.textContent = 'Cart is empty. Add items from the menu.';
    return;
  }

  state.cart.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'cart-item';
    row.innerHTML = `
      <span>${item.name} x ${item.quantity}</span>
      <span>$${(item.price * item.quantity).toFixed(2)}</span>
    `;
    container.appendChild(row);
  });
}

async function fetchMenu() {
  try {
    const response = await fetch('/api/menu');
    state.menu = await response.json();
    renderMenu();
  } catch (err) {
    console.error(err);
  }
}

async function fetchDashboard() {
  try {
    const [dashboard, stockAlerts] = await Promise.all([
      fetch('/api/admin/dashboard').then((r) => r.json()),
      fetch('/api/reports/stock-alerts').then((r) => r.json())
    ]);

    const cards = document.getElementById('dashboard-cards');
    cards.innerHTML = '';
    const metrics = [
      { label: 'Total Orders', value: dashboard.totalOrders },
      { label: 'Active Reservations', value: dashboard.activeReservations },
      { label: 'Available Tables', value: dashboard.availableTables },
      { label: 'Low Stock Alerts', value: dashboard.lowStockAlerts }
    ];

    metrics.forEach((metric) => {
      const card = document.createElement('div');
      card.className = 'card';
      card.innerHTML = `<h3>${metric.value}</h3><p>${metric.label}</p>`;
      cards.appendChild(card);
    });

    const alertContainer = document.getElementById('stock-alerts');
    alertContainer.innerHTML = '<h3>Stock Alerts</h3>';
    if (stockAlerts.lowInventory.length === 0 && stockAlerts.lowMenuItems.length === 0) {
      alertContainer.innerHTML += '<p>All inventory levels look good.</p>';
      return;
    }

    if (stockAlerts.lowInventory.length > 0) {
      alertContainer.innerHTML += '<strong>Inventory Items Needing Restock:</strong>';
      const list = document.createElement('ul');
      stockAlerts.lowInventory.forEach((item) => {
        const li = document.createElement('li');
        li.textContent = `${item.name} — ${item.quantity} ${item.unit} (threshold ${item.threshold})`;
        list.appendChild(li);
      });
      alertContainer.appendChild(list);
    }

    if (stockAlerts.lowMenuItems.length > 0) {
      alertContainer.innerHTML += '<strong>Menu Items Low On Stock:</strong>';
      const list = document.createElement('ul');
      stockAlerts.lowMenuItems.forEach((item) => {
        const li = document.createElement('li');
        li.textContent = `${item.name} — ${item.stock_qty} remaining`;
        list.appendChild(li);
      });
      alertContainer.appendChild(list);
    }
  } catch (err) {
    console.error(err);
  }
}

async function submitOrder() {
  const tableId = parseInt(document.getElementById('order-table').value, 10);
  const result = document.getElementById('order-result');
  result.className = 'result';

  if (!tableId || state.cart.length === 0) {
    result.textContent = 'Please enter a table ID and add items to the cart.';
    result.classList.add('error');
    return;
  }

  try {
    const response = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ table_id: tableId, items: state.cart })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Order failed');

    result.textContent = `Order submitted successfully. Order #${data.id} total: $${data.total_price.toFixed(2)}`;
    result.classList.add('success');
    state.cart = [];
    renderCart();
    fetchDashboard();
  } catch (err) {
    result.textContent = err.message;
    result.classList.add('error');
  }
}

async function reserveTable() {
  const name = document.getElementById('reservation-name').value.trim();
  const guests = parseInt(document.getElementById('reservation-guests').value, 10);
  const datetime = document.getElementById('reservation-datetime').value;
  const result = document.getElementById('reservation-result');
  result.className = 'result';

  if (!name || !guests || !datetime) {
    result.textContent = 'Please fill all reservation fields.';
    result.classList.add('error');
    return;
  }

  try {
    const response = await fetch('/api/tables/reserve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customer_name: name, guests, reserved_at: new Date(datetime).toISOString() })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Reservation failed');

    result.textContent = `Reservation confirmed for ${data.customer_name} at table ${data.table_id}.`;
    result.classList.add('success');
    fetchDashboard();
  } catch (err) {
    result.textContent = err.message;
    result.classList.add('error');
  }
}

function connectListeners() {
  document.getElementById('refresh-menu').addEventListener('click', fetchMenu);
  document.getElementById('submit-order').addEventListener('click', submitOrder);
  document.getElementById('reserve-table').addEventListener('click', reserveTable);
  document.getElementById('refresh-reports').addEventListener('click', fetchDashboard);
}

window.addEventListener('DOMContentLoaded', () => {
  connectListeners();
  fetchMenu();
  fetchDashboard();
  renderCart();
});
