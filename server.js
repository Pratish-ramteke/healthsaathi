require('dotenv').config();
const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const fs = require('fs');

const PORT = process.env.PORT || 5000;
const MODEL = process.env.GEMMA_MODEL || 'gemma-4-26b-a4b-it';
const DATA_FILE = 'data.json';                    // temporary storage until MongoDB
const db = fs.existsSync(DATA_FILE)
  ? JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))
  : { users: {}, tokens: {}, members: [] };
const save = () => fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));

const app = express();
app.use(express.json());
app.use(express.static('public'));
const upload = multer({
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, done) => done(null, ['application/pdf', 'image/jpeg', 'image/png'].includes(file.mimetype))
});

// ---------- Login ----------
const hash = (password, salt) => crypto.scryptSync(password, salt, 32).toString('hex');
function startSession(res, email) {
  const token = crypto.randomUUID();
  db.tokens[token] = email;
  save();
  res.json({ token });
}
app.post('/api/auth/register', (req, res) => {
  const email = String(req.body.email || '').toLowerCase();
  const password = String(req.body.password || '');
  if (!email || password.length < 6 || Object.hasOwn(db.users, email)) return res.status(400).json({ error: 'Cannot create account' });
  const salt = crypto.randomUUID();
  db.users[email] = { salt, hash: hash(password, salt) };
  startSession(res, email);
});
app.post('/api/auth/login', (req, res) => {
  const email = String(req.body.email || '').toLowerCase();
  const user = Object.hasOwn(db.users, email) ? db.users[email] : null;
  if (!user || user.hash !== hash(String(req.body.password || ''), user.salt)) return res.status(401).json({ error: 'Wrong email or password' });
  startSession(res, email);
});

// Every route below needs a valid token
app.use('/api', (req, res, next) => {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!Object.hasOwn(db.tokens, token)) return res.status(401).json({ error: 'Please log in' });
  req.email = db.tokens[token];
  next();
});

// ---------- Family members ----------
const findMember = (req, id) => db.members.find((m) => m.id === id && m.owner === req.email);

app.get('/api/members', (req, res) => res.json(db.members.filter((m) => m.owner === req.email)));
app.post('/api/members', (req, res) => {
  const { name, age, relation } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });
  const member = { id: crypto.randomUUID(), owner: req.email, name, age, relation, chats: [] };
  db.members.push(member);
  save();
  res.json(member);
});
app.delete('/api/members/:id', (req, res) => {
  const member = findMember(req, req.params.id);
  if (!member) return res.sendStatus(404);
  db.members.splice(db.members.indexOf(member), 1);
  save();
  res.sendStatus(204);
});

// ---------- Chat ----------
const SELF_HARM = /suicid|kill myself|end my life|self.?harm|hurt myself|want to die|आत्महत्या|मरना चाहत|मरावंसं/i;
const EMERGENCY = /chest pain|can'?t breathe|difficulty breathing|unconscious|severe bleeding|stroke|seizure|सीने में दर्द|छातीत दुखत|सांस लेने में|श्वास घेण्यास|बेहोश|बेशुद्ध/i;
const LANGUAGES = { en: 'English', hi: 'Hindi', mr: 'Marathi' };

async function askGemma(parts, language, city, member) {
  const prompt = `You are HealthSaathi, a health guidance assistant. Reply in ${LANGUAGES[language] || 'English'}, in short simple sentences.
The question is about a ${member.age || 'unknown'} year old in ${city}. Give general guidance only: no diagnosis, medicine names or doses.
Say when to see a doctor. In an emergency, tell them to call 108.`;
  // Try both Gemma models, twice each, because Google is sometimes busy
  const models = [MODEL, 'gemma-4-31b-it', 'gemma-4-26b-a4b-it'];
  let response;
  for (const model of [...models, ...models]) {
    response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: prompt }] }, contents: [{ role: 'user', parts }] })
    });
    if (response.ok || ![500, 503].includes(response.status)) break;
    console.log(`${model} is busy, trying again...`);
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  if ([500, 503].includes(response.status)) return 'The AI service is busy right now. Please send your question again in a few minutes.';
  if (!response.ok) throw new Error(`Gemma error ${response.status}: ${await response.text()}`);
  const data = await response.json();
  const reply = (data.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
  if (!reply) throw new Error('Empty reply from Gemma');
  return reply;
}

app.post('/api/chat', upload.single('file'), async (req, res) => {
  const { memberId, chatId, message = '', language, city } = req.body;
  const member = findMember(req, memberId);
  const file = req.file;
  if (!member || (!message && !file)) return res.status(400).json({ error: 'Invalid request' });

  let reply;
  if (SELF_HARM.test(message)) {
    reply = 'You deserve support right now. Please call Tele-MANAS on 14416. If you are in immediate danger, call 108 and stay with someone you trust.';
  } else if (EMERGENCY.test(message)) {
    reply = 'This may be an emergency. Call 108 now or go to the nearest hospital.';
  } else if (file?.mimetype === 'application/pdf') {
    reply = 'I cannot read PDF files yet. Please type your question or attach a photo.';
  } else {
    const parts = [{ text: message || 'Explain what is in this image in simple words.' }];
    if (file) parts.push({ inlineData: { mimeType: file.mimetype, data: file.buffer.toString('base64') } });
    reply = await askGemma(parts, language, city, member);
  }

  let chat = member.chats.find((c) => c.id === chatId);
  if (!chat) {
    const date = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    chat = { id: crypto.randomUUID(), date, title: (message || file.originalname).slice(0, 30), messages: [] };
    member.chats.unshift(chat);
  }
  chat.messages.push({ sender: 'user', text: message || file.originalname }, { sender: 'bot', text: reply });
  save();
  res.json({ reply, chatId: chat.id });
});

app.use((error, req, res, next) => {
  console.error(error.message);
  res.status(error.status || 500).json({ error: 'Something went wrong' });
});

app.listen(PORT, () => console.log(`Open http://localhost:${PORT}/login.html`));