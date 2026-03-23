// =============================================
//  BUENARDO — Carrito + Mercado Pago
// =============================================

// ---- Estado del carrito ----
let carrito = [];

// ---- Configuración Yape / WhatsApp ----
const YAPE_NUMERO   = '921837558';
const WA_NUMERO     = '51921837558'; // Perú + número

// ---- Elementos del DOM ----
const panelCarrito   = document.getElementById('panel-carrito');
const overlayCarrito = document.getElementById('overlay-carrito');
const itemsCarritoEl = document.getElementById('carrito-items');
const totalEl        = document.getElementById('carrito-total-monto');
const badgeEl        = document.getElementById('carrito-badge');
const btnPagar       = document.getElementById('btn-pagar');
const btnWhatsapp    = document.getElementById('btn-whatsapp');
const inputEmail     = document.getElementById('carrito-email');
const inputNombre    = document.getElementById('carrito-nombre');
const yapeMontoEl    = document.getElementById('yape-monto');
const yapeQrImg      = document.getElementById('yape-qr-img');

// =============================================
//  AGREGAR AL CARRITO
// =============================================
document.querySelectorAll('.btn-agregar').forEach(btn => {
     btn.addEventListener('click', function () {
          const card   = this.closest('.burger-card');
          const nombre = card.querySelector('h3').textContent.trim();
          const precio = parseFloat(
               card.querySelector('.precio').textContent.replace('S/ ', '')
          );
          agregarItem(nombre, precio);
     });
});

function agregarItem(nombre, precio) {
     const existente = carrito.find(i => i.nombre === nombre);
     if (existente) {
          existente.cantidad++;
     } else {
          carrito.push({ nombre, precio, cantidad: 1 });
     }
     renderCarrito();
     abrirCarrito();
}

// =============================================
//  RENDERIZAR CARRITO
// =============================================
function renderCarrito() {
     const total    = getTotal();
     const cantidad = getCantidadTotal();

     // Badge del botón flotante
     badgeEl.textContent = cantidad;
     badgeEl.classList.toggle('hide', cantidad === 0);

     // Total
     totalEl.textContent = `S/ ${total.toFixed(2)}`;

     // Botones
     btnPagar.disabled = cantidad === 0;
     btnPagar.classList.toggle('btn-pagar-vacio', cantidad === 0);
     btnWhatsapp.disabled = cantidad === 0;
     btnWhatsapp.classList.toggle('btn-pagar-vacio', cantidad === 0);

     // Yape: actualizar monto y QR
     yapeMontoEl.textContent = `S/ ${total.toFixed(2)}`;
     yapeQrImg.src = cantidad > 0
          ? `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${YAPE_NUMERO}&bgcolor=ffffff&color=5b2d8e&margin=10`
          : '';

     // Lista de items
     if (carrito.length === 0) {
          itemsCarritoEl.innerHTML = `
               <div class="carrito-vacio">
                    <i class="fas fa-shopping-basket"></i>
                    Tu carrito está vacío
               </div>`;
          return;
     }

     itemsCarritoEl.innerHTML = carrito.map((item, i) => `
          <div class="carrito-item">
               <div class="carrito-item-top">
                    <span class="carrito-item-nombre">${item.nombre}</span>
                    <span class="carrito-item-precio-unit">S/ ${item.precio.toFixed(2)}</span>
               </div>
               <div class="carrito-item-controls">
                    <div class="carrito-item-qty">
                         <button class="btn-qty" onclick="cambiarCantidad(${i}, -1)">
                              <i class="fas fa-minus"></i>
                         </button>
                         <span class="qty-num">${item.cantidad}</span>
                         <button class="btn-qty" onclick="cambiarCantidad(${i}, 1)">
                              <i class="fas fa-plus"></i>
                         </button>
                    </div>
                    <span class="carrito-item-subtotal">S/ ${(item.precio * item.cantidad).toFixed(2)}</span>
                    <button class="btn-eliminar-item" onclick="eliminarItem(${i})" title="Eliminar">
                         <i class="fas fa-trash"></i>
                    </button>
               </div>
          </div>
     `).join('');
}

function cambiarCantidad(index, delta) {
     carrito[index].cantidad += delta;
     if (carrito[index].cantidad <= 0) carrito.splice(index, 1);
     renderCarrito();
}

function eliminarItem(index) {
     carrito.splice(index, 1);
     renderCarrito();
}

function getTotal() {
     return carrito.reduce((sum, i) => sum + i.precio * i.cantidad, 0);
}

function getCantidadTotal() {
     return carrito.reduce((sum, i) => sum + i.cantidad, 0);
}

// =============================================
//  ABRIR / CERRAR CARRITO
// =============================================
function abrirCarrito() {
     panelCarrito.classList.remove('hide');
     overlayCarrito.classList.remove('hide');
}

function cerrarCarrito() {
     panelCarrito.classList.add('hide');
     overlayCarrito.classList.add('hide');
}

document.getElementById('btn-carrito-flotante').addEventListener('click', abrirCarrito);
document.getElementById('btn-cerrar-carrito').addEventListener('click', cerrarCarrito);
overlayCarrito.addEventListener('click', cerrarCarrito);

// =============================================
//  PAGAR CON MERCADO PAGO
// =============================================
btnPagar.addEventListener('click', async () => {
     if (carrito.length === 0) return;

     const email  = inputEmail.value.trim();
     const nombre = inputNombre.value.trim();

     if (!email || !email.includes('@')) {
          inputEmail.focus();
          inputEmail.style.borderColor = 'var(--rojo)';
          setTimeout(() => inputEmail.style.borderColor = '', 2000);
          return;
     }

     // Loading
     btnPagar.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Procesando...';
     btnPagar.disabled  = true;

     try {
          const respuesta = await fetch('/api/crear-pago', {
               method:  'POST',
               headers: { 'Content-Type': 'application/json' },
               body: JSON.stringify({
                    items:  carrito,
                    email:  email,
                    nombre: nombre || 'Cliente'
               })
          });

          const data = await respuesta.json();

          if (data.checkout_url) {
               // Redirigir a Mercado Pago
               window.location.href = data.checkout_url;
          } else {
               throw new Error(data.error || 'No se pudo crear el pago');
          }

     } catch (err) {
          mostrarAlerta(document.getElementById('alerta-error'), 4000);
          document.getElementById('alerta-error').querySelector('span').textContent =
               'Error: ' + (err.message || 'No se pudo conectar con el servidor');
          btnPagar.innerHTML = 'Pagar ahora <i class="fas fa-credit-card"></i>';
          btnPagar.disabled  = false;
     }
});

// =============================================
//  MANEJAR RETORNO DE MERCADO PAGO
// =============================================
(function manejarRetornoMP() {
     const params = new URLSearchParams(window.location.search);
     const estado = params.get('pago');

     if (!estado) return;

     // Limpiar URL sin recargar la página
     window.history.replaceState({}, '', window.location.pathname);

     if (estado === 'exitoso') {
          carrito = [];
          renderCarrito();
          document.getElementById('alerta-msg').textContent =
               '¡Pago exitoso! Tu pedido está en camino. 🍔';
          mostrarAlerta(document.getElementById('alerta'), 6000);

     } else if (estado === 'error') {
          mostrarAlerta(document.getElementById('alerta-error'), 5000);
          document.getElementById('alerta-error').querySelector('span').textContent =
               'El pago no se pudo completar. Inténtalo de nuevo.';

     } else if (estado === 'pendiente') {
          document.getElementById('alerta-msg').textContent =
               'Tu pago está pendiente. Te avisaremos cuando se confirme.';
          mostrarAlerta(document.getElementById('alerta'), 6000);
     }
})();

// =============================================
//  TABS — Mercado Pago / Yape
// =============================================
document.querySelectorAll('.pago-tab').forEach(tab => {
     tab.addEventListener('click', function () {
          document.querySelectorAll('.pago-tab').forEach(t => t.classList.remove('active'));
          document.querySelectorAll('.tab-content').forEach(c => c.classList.add('hide'));
          this.classList.add('active');
          document.getElementById(`tab-${this.dataset.tab}`).classList.remove('hide');
     });
});

// =============================================
//  WHATSAPP — Enviar comprobante Yape
// =============================================
btnWhatsapp.addEventListener('click', async () => {
     if (carrito.length === 0) return;

     // Guardar pedido en el servidor antes de abrir WhatsApp
     try {
          await fetch('/api/pedido-yape', {
               method:  'POST',
               headers: { 'Content-Type': 'application/json' },
               body:    JSON.stringify({
                    items:  carrito,
                    nombre: inputNombre?.value?.trim() || 'Cliente'
               })
          });
     } catch {}

     const total   = getTotal();
     const resumen = carrito.map(i => `• ${i.cantidad}x ${i.nombre} — S/ ${(i.precio * i.cantidad).toFixed(2)}`).join('\n');

     const mensaje = encodeURIComponent(
          `🍔 *PEDIDO BUENARDO*\n\n` +
          `${resumen}\n\n` +
          `*Total: S/ ${total.toFixed(2)}*\n\n` +
          `_Adjunto mi comprobante de pago por Yape_ ✅`
     );

     window.open(`https://wa.me/${WA_NUMERO}?text=${mensaje}`, '_blank');
});

// Render inicial
renderCarrito();
