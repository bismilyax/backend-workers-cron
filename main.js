const express = require('express');
const { CronJob } = require('cron');
const app = express();
app.use(express.json());

// сущности через классы
class Product {
  constructor(id, title, price) {
    this.id = id;
    this.title = title;
    this.price = price;
    this.isDeleted = false; // флаг софт-удаления
  }
}

class User {
  constructor(id, fullName, groupCode) {
    this.id = id;
    this.fullName = fullName;
    this.groupCode = groupCode;
    this.isDeleted = false;
  }
}

class Order {
  constructor(id, userId, items) {
    this.id = id;
    this.userId = userId;
    this.items = items; // [{productId, qty}]
  }
}

// БД это массив данных (пока)
const products = [];
const users = [];
const orders = [];
let productSeq = 1;
let userSeq = 1;
let orderSeq = 1;

// CRUD: товар (DELETE теперь софт-удаление)
function createProduct({ title, price }) {
  const product = new Product(productSeq++, title, price);
  products.push(product);
  return product;
}
function getProducts() {
  return products.filter((p) => !p.isDeleted);
}
function getProduct(id) {
  return products.find((p) => p.id === id && !p.isDeleted);
}
function updateProduct(id, data) {
  const product = getProduct(id);
  if (!product) return null;
  Object.assign(product, { title: data.title ?? product.title, price: data.price ?? product.price });
  return product;
}
// софт-удаление: строка остаётся в БД с флагом isDeleted: true
function deleteProduct(id) {
  const product = products.find((p) => p.id === id);
  if (!product || product.isDeleted) return false;
  product.isDeleted = true;
  return true;
}

// CRUD: пользователь
function createUser({ fullName, groupCode }) {
  const user = new User(userSeq++, fullName, groupCode);
  users.push(user);
  return user;
}
function getUsers() {
  return users.filter((u) => !u.isDeleted);
}
function getUser(id) {
  return users.find((u) => u.id === id && !u.isDeleted);
}
function updateUser(id, data) {
  const user = getUser(id);
  if (!user) return null;
  Object.assign(user, {
    fullName: data.fullName ?? user.fullName,
    groupCode: data.groupCode ?? user.groupCode,
  });
  return user;
}
function deleteUser(id) {
  const user = users.find((u) => u.id === id);
  if (!user || user.isDeleted) return false;
  user.isDeleted = true;
  return true;
}

// CRUD: заказ (обычное удаление)
function createOrder({ userId, items }) {
  if (!getUser(userId)) return null;
  const order = new Order(orderSeq++, userId, items);
  orders.push(order);
  return order;
}
function getOrders() {
  return orders;
}
function getOrder(id) {
  return orders.find((o) => o.id === id);
}
function updateOrder(id, data) {
  const order = getOrder(id);
  if (!order) return null;
  Object.assign(order, {
    userId: data.userId ?? order.userId,
    items: data.items ?? order.items,
  });
  return order;
}
function deleteOrder(id) {
  const i = orders.findIndex((o) => o.id === id);
  if (i === -1) return false;
  orders.splice(i, 1);
  return true;
}

// воркер по расписанию cron: раз в 10 секунд удаляет элементы
// с флагом isDeleted: true из массивов
const cleanupJob = new CronJob(
  '*/10 * * * * *',
  () => {
    const beforeP = products.length;
    const beforeU = users.length;
    for (let i = products.length - 1; i >= 0; i--)
      if (products[i].isDeleted) products.splice(i, 1);
    for (let i = users.length - 1; i >= 0; i--)
      if (users[i].isDeleted) users.splice(i, 1);
    if (products.length !== beforeP || users.length !== beforeU)
      console.log(
        `Воркер удалил окончательно: товаров ${beforeP - products.length},` +
        ` пользователей ${beforeU - users.length}`,
      );
  },
  null,
  true,
);

// эндпоинты: товары
app.get('/products', (req, res) => res.json(getProducts()));
app.get('/products/:id', (req, res) => {
  const p = getProduct(Number(req.params.id));
  if (!p) return res.status(404).json({ error: 'Товар не найден' });
  res.json(p);
});
app.post('/products', (req, res) => {
  const { title, price } = req.body;
  if (!title || price == null)
    return res.status(400).json({ error: 'Нужны поля title и price' });
  res.status(201).json(createProduct({ title, price }));
});
app.put('/products/:id', (req, res) => {
  const p = updateProduct(Number(req.params.id), req.body);
  if (!p) return res.status(404).json({ error: 'Товар не найден' });
  res.json(p);
});
// софт-удаление: DELETE ставит флаг isDeleted, воркер убирает строку позже
app.delete('/products/:id', (req, res) => {
  if (!deleteProduct(Number(req.params.id)))
    return res.status(404).json({ error: 'Товар не найден' });
  res.json({ ok: true, softDeleted: true });
});

// эндпоинты: пользователи
app.get('/users', (req, res) => res.json(getUsers()));
app.get('/users/:id', (req, res) => {
  const u = getUser(Number(req.params.id));
  if (!u) return res.status(404).json({ error: 'Пользователь не найден' });
  res.json(u);
});
app.post('/users', (req, res) => {
  const { fullName, groupCode } = req.body;
  if (!fullName || !groupCode)
    return res.status(400).json({ error: 'Нужны поля fullName и groupCode' });
  res.status(201).json(createUser({ fullName, groupCode }));
});
app.put('/users/:id', (req, res) => {
  const u = updateUser(Number(req.params.id), req.body);
  if (!u) return res.status(404).json({ error: 'Пользователь не найден' });
  res.json(u);
});
app.delete('/users/:id', (req, res) => {
  if (!deleteUser(Number(req.params.id)))
    return res.status(404).json({ error: 'Пользователь не найден' });
  res.json({ ok: true, softDeleted: true });
});

// эндпоинты: заказы
app.get('/orders', (req, res) => res.json(getOrders()));
app.get('/orders/:id', (req, res) => {
  const o = getOrder(Number(req.params.id));
  if (!o) return res.status(404).json({ error: 'Заказ не найден' });
  res.json(o);
});
app.post('/orders', (req, res) => {
  const { userId, items } = req.body;
  if (!Array.isArray(items) || items.length === 0)
    return res.status(400).json({ error: 'Нужны поля userId и items' });
  const order = createOrder({ userId, items });
  if (!order) return res.status(404).json({ error: 'Пользователь не найден' });
  res.status(201).json(order);
});
app.put('/orders/:id', (req, res) => {
  const o = updateOrder(Number(req.params.id), req.body);
  if (!o) return res.status(404).json({ error: 'Заказ не найден' });
  res.json(o);
});
app.delete('/orders/:id', (req, res) => {
  if (!deleteOrder(Number(req.params.id)))
    return res.status(404).json({ error: 'Заказ не найден' });
  res.json({ ok: true });
});

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`Сервер запущен: http://localhost:${PORT}`);
  console.log('Воркер очистки isDeleted запускается cron-расписанием каждые 10 секунд');
});
