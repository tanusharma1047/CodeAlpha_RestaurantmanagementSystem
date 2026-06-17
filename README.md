# Restaurant Management Backend

A Node.js + Express backend for restaurant operations: menu, orders, tables, reservations, inventory, and reporting.

## Setup

1. Open a terminal in this folder.
2. Install dependencies:

```bash
npm install
```

3. Start the server:

```bash
npm start
```

4. For development with auto-reload:

```bash
npm run dev
```

## API Endpoints

- `GET /api/menu` — View the menu
- `GET /api/menu/:id` — Get menu item details and ingredients
- `GET /api/inventory` — View inventory levels
- `PUT /api/inventory/:id` — Update inventory item quantity or threshold
- `GET /api/tables` — View tables
- `GET /api/tables/available?guests=4` — Find available tables for a party size
- `POST /api/tables/reserve` — Reserve a table
- `GET /api/reservations` — View reservations
- `POST /api/orders` — Place an order
- `GET /api/orders` — List orders
- `GET /api/orders/:id` — Get order details
- `GET /api/reports/daily-sales?date=YYYY-MM-DD` — Daily sales report
- `GET /api/reports/stock-alerts` — Low stock alerts
- `GET /api/admin/dashboard` — Admin summary metrics
- `GET /` — Restaurant manager frontend UI

## Frontend

A simple built-in frontend is available at the root path after starting the server. It can be used to view the menu, submit orders, reserve tables, and see quick reports.

## Data Model

- `menu_items`
- `inventory_items`
- `menu_item_ingredients`
- `tables`
- `reservations`
- `orders`
- `order_items`

The system supports stock decrement on orders and reservation-based table availability checks.
