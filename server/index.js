import express from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import menu from './menu.js';

dotenv.config();

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET.startsWith('replace_')) {
  throw new Error('Set a private JWT_SECRET (at least 32 characters) in the environment.');
}

const app = express();
app.use(express.json({ limit: '32kb' }));

// Allow the deployed Vite site and the local Vite development server.
const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',').map((origin) => origin.trim()).filter(Boolean);
app.use((req, res, next) => {
  const origin = req.headers.origin;
  res.vary('Origin');
  if (origin && !allowedOrigins.includes(origin)) {
    return res.status(403).json({ message: 'This website is not allowed to access the API.' });
  }
  if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// Reuse the Mongoose connection across warm Vercel Function invocations.
let connectionPromise;
export async function connectDB() {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing from environment variables.');
  if (!connectionPromise) {
    connectionPromise = mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 })
      .catch((error) => { connectionPromise = undefined; throw error; });
  }
  await connectionPromise;
  return mongoose.connection;
}

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, unique: true, required: true },
  password: { type: String, required: true }
});
const orderSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, required: true },
  items: [{ name: String, price: Number, quantity: Number }],
  total: Number,
  address: String,
  status: { type: String, default: 'Received' }
}, { timestamps: true });
const feedbackSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, trim: true, maxlength: 254 },
  rating: { type: Number, required: true, min: 1, max: 5 },
  comment: { type: String, required: true, trim: true, maxlength: 1000 }
}, { timestamps: true });
const User = mongoose.models.User || mongoose.model('User', userSchema);
const Order = mongoose.models.Order || mongoose.model('Order', orderSchema);
const Feedback = mongoose.models.Feedback || mongoose.model('Feedback', feedbackSchema);

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const token = (user) => jwt.sign({ sub: String(user._id) }, process.env.JWT_SECRET, { expiresIn: '1d' });
function auth(req, res, next) {
  try {
    req.user = jwt.verify((req.headers.authorization || '').replace(/^Bearer /, ''), process.env.JWT_SECRET).sub;
    next();
  } catch {
    res.status(401).json({ message: 'Please sign in again.' });
  }
}

// Every data route waits for MongoDB. This works for local Node and Vercel Functions.
app.use('/api', wrap(async (req, res, next) => { await connectDB(); next(); }));
app.get('/', (req, res) => res.json({ message: 'Zaiqa API ready' }));
app.get('/api/menu', (req, res) => res.json(menu));
app.post('/api/register', wrap(async (req, res) => {
  const { name, email, password } = req.body || {};
  if (typeof name !== 'string' || !name.trim() || name.length > 80 || typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email) || typeof password !== 'string' || password.length < 8 || password.length > 72) {
    return res.status(400).json({ message: 'Enter a valid name, email and password (8–72 characters).' });
  }
  const user = await User.create({ name: name.trim(), email: email.trim().toLowerCase(), password: await bcrypt.hash(password, 12) });
  res.status(201).json({ token: token(user), name: user.name });
}));
app.post('/api/login', wrap(async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string') return res.status(400).json({ message: 'Enter email and password.' });
  const user = await User.findOne({ email: email.trim().toLowerCase() });
  if (!user || !await bcrypt.compare(password, user.password)) return res.status(401).json({ message: 'Incorrect email or password.' });
  res.json({ token: token(user), name: user.name });
}));
app.get('/api/orders', auth, wrap(async (req, res) => res.json(await Order.find({ user: req.user }).sort({ createdAt: -1 }))));
app.post('/api/orders', auth, wrap(async (req, res) => {
  const { items, address } = req.body || {};
  if (!Array.isArray(items) || !items.length || items.length > menu.length || typeof address !== 'string' || address.trim().length < 8 || address.length > 300) {
    return res.status(400).json({ message: 'Enter a delivery address and add food.' });
  }
  const lines = [];
  for (const item of items) {
    const dish = menu.find((entry) => entry.id === item.id);
    if (!dish || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20) return res.status(400).json({ message: 'Invalid order quantity.' });
    lines.push({ name: dish.name, price: dish.price, quantity: item.quantity });
  }
  const order = await Order.create({ user: req.user, items: lines, address: address.trim(), total: lines.reduce((sum, item) => sum + item.price * item.quantity, 0) });
  res.status(201).json(order);
}));
app.post('/api/feedback', wrap(async (req, res) => {
  const { name, email, rating, comment } = req.body || {};
  if (typeof name !== 'string' || !name.trim() || name.length > 80 || typeof email !== 'string' || email.length > 254 || !/^\S+@\S+\.\S+$/.test(email.trim()) || !Number.isInteger(rating) || rating < 1 || rating > 5 || typeof comment !== 'string' || !comment.trim() || comment.length > 1000) {
    return res.status(400).json({ message: 'Please enter a valid name, email, rating and comment.' });
  }
  await Feedback.create({ name: name.trim(), email: email.trim().toLowerCase(), rating, comment: comment.trim() });
  res.status(201).json({ message: 'Thank you for sharing your feedback!' });
}));
app.use((err, req, res, next) => {
  if (err.code === 11000) return res.status(409).json({ message: 'Email already registered.' });
  console.error(err);
  res.status(500).json({ message: 'Something went wrong.' });
});

export default app;
