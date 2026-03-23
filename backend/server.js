

const express = require('express');
const cors    = require('cors');
const axios   = require('axios');
const path    = require('path');
const fs      = require('fs');
require('dotenv').config();

const app        = express();
const PEDIDOS_DB = path.join(__dirname, 'pedidos.json');

// ---- Middlewares ----
app.use(cors());
app.use(express.json());

const frontendPath = path.resolve(__dirname, '..');
console.log('📁 Sirviendo archivos desde:', frontendPath);
app.use(express.static(frontendPath));
app.get('/', (_req, res) => res.sendFile(path.resolve(frontendPath, 'index.html')));


function cargarPedidos() {
     if (!fs.existsSync(PEDIDOS_DB)) return [];
     try { return JSON.parse(fs.readFileSync(PEDIDOS_DB, 'utf8')); }
     catch { return []; }
}

function guardarPedidos(pedidos) {
     fs.writeFileSync(PEDIDOS_DB, JSON.stringify(pedidos, null, 2));
}

function crearPedido(datos) {
     const pedidos = cargarPedidos();
     const pedido  = {
          id:          `BUN-${Date.now().toString(36).toUpperCase()}`,
          fecha:       new Date().toISOString(),
          estado:      'nuevo',
          ...datos
     };
     pedidos.unshift(pedido);
     guardarPedidos(pedidos);
     notificarSSE({ tipo: 'nuevo_pedido', pedido });
     return pedido;
}

function actualizarEstado(id, estado) {
     const pedidos = cargarPedidos();
     const idx     = pedidos.findIndex(p => p.id === id);
     if (idx === -1) return null;
     pedidos[idx].estado         = estado;
     pedidos[idx].ultimaActualizacion = new Date().toISOString();
     guardarPedidos(pedidos);
     notificarSSE({ tipo: 'actualizar_pedido', pedido: pedidos[idx] });
     return pedidos[idx];
}


const sseClients = new Map();

function notificarSSE(datos) {
     sseClients.forEach(res => {
          res.write(`data: ${JSON.stringify(datos)}\n\n`);
     });
}

app.get('/api/admin/eventos', requireAdmin, (req, res) => {
     res.setHeader('Content-Type',  'text/event-stream');
     res.setHeader('Cache-Control', 'no-cache');
     res.setHeader('Connection',    'keep-alive');
     res.flushHeaders();
     res.write(': conectado\n\n');

     const clientId = Date.now();
     sseClients.set(clientId, res);

     req.on('close', () => sseClients.delete(clientId));
});


function requireAdmin(req, res, next) {
     const token = req.headers['authorization']?.replace('Bearer ', '') || req.query.token;
     if (token && token === process.env.ADMIN_PASSWORD) return next();
     res.status(401).json({ error: 'No autorizado' });
}

app.post('/api/admin/login', (req, res) => {
     const { password } = req.body;
     if (password === process.env.ADMIN_PASSWORD) {
          res.json({ ok: true, token: process.env.ADMIN_PASSWORD });
     } else {
          res.status(401).json({ error: 'Contraseña incorrecta' });
     }
});


app.get('/api/admin/pedidos', requireAdmin, (_req, res) => {
     res.json(cargarPedidos());
});

app.put('/api/admin/pedidos/:id/estado', requireAdmin, (req, res) => {
     const { estado } = req.body;
     const estados    = ['nuevo', 'preparando', 'listo', 'entregado', 'cancelado'];
     if (!estados.includes(estado)) return res.status(400).json({ error: 'Estado inválido' });

     const pedido = actualizarEstado(req.params.id, estado);
     if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado' });
     res.json(pedido);
});

app.delete('/api/admin/pedidos/:id', requireAdmin, (req, res) => {
     const pedidos  = cargarPedidos();
     const filtrado = pedidos.filter(p => p.id !== req.params.id);
     if (filtrado.length === pedidos.length) return res.status(404).json({ error: 'Pedido no encontrado' });
     guardarPedidos(filtrado);
     notificarSSE({ tipo: 'eliminar_pedido', id: req.params.id });
     res.json({ ok: true });
});


app.post('/api/crear-pago', async (req, res) => {
     const { items, email, nombre } = req.body;
     if (!items?.length || !email) return res.status(400).json({ error: 'Faltan datos' });

     // Crear pedido en estado pendiente
     const pedido = crearPedido({
          cliente:     { nombre: nombre || 'Cliente', email },
          items,
          total:       items.reduce((s, i) => s + i.precio * i.cantidad, 0),
          metodoPago:  'mercadopago',
          estado:      'pendiente_pago'
     });

     try {
          const baseUrl    = process.env.BASE_URL || 'http://localhost:4000';
          const preferencia = {
               items: items.map(i => ({
                    title:       i.nombre,
                    quantity:    i.cantidad,
                    unit_price:  i.precio,
                    currency_id: 'PEN'
               })),
               payer:                { name: nombre || 'Cliente', email },
               back_urls: {
                    success: `${baseUrl}/index.html?pago=exitoso&pedido=${pedido.id}`,
                    failure: `${baseUrl}/index.html?pago=error&pedido=${pedido.id}`,
                    pending: `${baseUrl}/index.html?pago=pendiente&pedido=${pedido.id}`
               },
               statement_descriptor: 'BUENARDO BURGERS',
               external_reference:   pedido.id
          };

          const { data } = await axios.post(
               'https://api.mercadopago.com/checkout/preferences',
               preferencia,
               { headers: { 'Authorization': `Bearer ${process.env.MP_ACCESS_TOKEN}`, 'Content-Type': 'application/json' } }
          );

          const esTest      = process.env.MP_ACCESS_TOKEN.startsWith('TEST-');
          const checkoutUrl = esTest ? data.sandbox_init_point : data.init_point;

          console.log(`✅ Pedido ${pedido.id} | MP | S/ ${pedido.total.toFixed(2)}`);
          res.json({ checkout_url: checkoutUrl, pedido_id: pedido.id });

     } catch (error) {
          actualizarEstado(pedido.id, 'cancelado');
          const mpError = error.response?.data;
          console.error('❌ Error MP:', mpError || error.message);
          res.status(400).json({ error: mpError?.message || 'Error al crear el pago' });
     }
});

app.post('/api/confirmar-pago', (req, res) => {
     const { pedido_id } = req.body;
     if (!pedido_id) return res.status(400).json({ error: 'Falta pedido_id' });
     const pedido = actualizarEstado(pedido_id, 'nuevo');
     if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado' });
     console.log(`💳 Pago confirmado: ${pedido_id}`);
     res.json({ ok: true, pedido });
});


app.post('/api/pedido-yape', (req, res) => {
     const { items, nombre } = req.body;
     if (!items?.length) return res.status(400).json({ error: 'Faltan items' });

     const pedido = crearPedido({
          cliente:    { nombre: nombre || 'Cliente', email: '-' },
          items,
          total:      items.reduce((s, i) => s + i.precio * i.cantidad, 0),
          metodoPago: 'yape',
          estado:     'nuevo'
     });

     console.log(`📱 Pedido Yape ${pedido.id} | S/ ${pedido.total.toFixed(2)}`);
     res.json({ ok: true, pedido_id: pedido.id });
});


app.get('/api/status', (_req, res) => res.json({ status: 'ok', mensaje: '🍔 Buenardo activo' }));
app.get('/ping',       (_req, res) => res.send('OK'));

// ---- Iniciar servidor ----
const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
     console.log(`\n🍔 Buenardo Backend → http://localhost:${PORT}`);
     console.log(`🔐 Admin panel    → http://localhost:${PORT}/admin.html\n`);
});
