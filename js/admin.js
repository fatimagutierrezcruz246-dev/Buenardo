// =============================================
//  BUENARDO — Admin Panel JS
//  Charts + Exports + Real-time
// =============================================

let token        = localStorage.getItem('admin_token') || '';
let pedidos      = [];
let filtroActivo = 'todos';
let vistaActual  = 'cards';
let sseSource    = null;
let charts       = {};

const ESTADOS = {
     nuevo:          { label:'Nuevo',       clase:'badge-nuevo',       btnNext:'preparando' },
     preparando:     { label:'Preparando',  clase:'badge-preparando',  btnNext:'listo' },
     listo:          { label:'Listo',        clase:'badge-listo',       btnNext:'entregado' },
     entregado:      { label:'Entregado',    clase:'badge-entregado',   btnNext:null },
     cancelado:      { label:'Cancelado',    clase:'badge-cancelado',   btnNext:null },
     pendiente_pago: { label:'Pend. pago',  clase:'badge-pendiente_pago', btnNext:'preparando' }
};

// =============================================
//  INICIO
// =============================================
document.addEventListener('DOMContentLoaded', () => {
     actualizarFecha();
     setInterval(actualizarFecha, 60000);
     if (token) mostrarDashboard();
});

function actualizarFecha() {
     document.getElementById('header-fecha').textContent =
          new Date().toLocaleDateString('es-PE', { weekday:'long', day:'numeric', month:'long' });
}

// =============================================
//  LOGIN / LOGOUT
// =============================================
document.getElementById('btn-ver-pass').addEventListener('click', () => {
     const inp  = document.getElementById('login-pass');
     const ico  = document.getElementById('icon-ojo');
     inp.type   = inp.type === 'password' ? 'text' : 'password';
     ico.classList.toggle('fa-eye');
     ico.classList.toggle('fa-eye-slash');
});

document.getElementById('login-form').addEventListener('submit', async (e) => {
     e.preventDefault();
     const pass = document.getElementById('login-pass').value;
     const errEl = document.getElementById('login-error');
     errEl.classList.add('hide');

     try {
          const res  = await fetch('/api/admin/login', {
               method:'POST', headers:{'Content-Type':'application/json'},
               body: JSON.stringify({ password: pass })
          });
          const data = await res.json();
          if (data.ok) {
               token = data.token;
               localStorage.setItem('admin_token', token);
               mostrarDashboard();
          } else {
               errEl.classList.remove('hide');
          }
     } catch {
          errEl.classList.remove('hide');
     }
});

document.getElementById('btn-logout').addEventListener('click', () => {
     localStorage.removeItem('admin_token');
     token = '';
     if (sseSource) sseSource.close();
     Object.values(charts).forEach(c => c?.destroy());
     charts = {};
     document.getElementById('dashboard').classList.add('hide');
     document.getElementById('login-screen').classList.remove('hide');
     document.getElementById('login-pass').value = '';
});

// =============================================
//  DASHBOARD
// =============================================
function mostrarDashboard() {
     document.getElementById('login-screen').classList.add('hide');
     document.getElementById('dashboard').classList.remove('hide');
     cargarPedidos();
     iniciarSSE();
}

// =============================================
//  PEDIDOS — Carga y render
// =============================================
async function cargarPedidos() {
     try {
          const res = await fetch('/api/admin/pedidos', {
               headers: { 'Authorization': `Bearer ${token}` }
          });
          if (res.status === 401) { localStorage.removeItem('admin_token'); location.reload(); return; }
          pedidos = await res.json();
          renderTodo();
     } catch (err) { console.error('Error:', err); }
}

function renderTodo() {
     renderPedidos();
     actualizarStats();
     actualizarContadores();
     renderCharts();
}

function pedidosDeHoy() {
     const hoy = new Date().toDateString();
     return pedidos.filter(p => new Date(p.fecha).toDateString() === hoy);
}

function pedidosFiltrados() {
     const hoy = pedidosDeHoy();
     if (filtroActivo === 'todos') return hoy;
     return hoy.filter(p => p.estado === filtroActivo);
}

// =============================================
//  RENDER TARJETAS
// =============================================
function renderPedidos() {
     const lista     = document.getElementById('pedidos-lista');
     const filtrados = pedidosFiltrados();

     if (filtrados.length === 0) {
          lista.innerHTML = `<div class="empty-state"><i class="fas fa-receipt"></i><p>No hay pedidos${filtroActivo !== 'todos' ? ' con ese estado' : ' hoy'}</p></div>`;
     } else {
          lista.innerHTML = filtrados.map((p, i) => tarjetaPedido(p, i)).join('');
     }
     renderTabla();
}

function tarjetaPedido(p, i) {
     const hora   = new Date(p.fecha).toLocaleTimeString('es-PE', { hour:'2-digit', minute:'2-digit' });
     const estado = ESTADOS[p.estado] || { label: p.estado, clase: '' };
     const esMP   = p.metodoPago === 'mercadopago';
     const items  = p.items.map(it =>
          `<span class="pedido-item-chip"><strong>${it.cantidad}x</strong> ${it.nombre}</span>`
     ).join('');

     return `
     <div class="pedido-card" data-estado="${p.estado}" id="card-${p.id}" style="animation-delay:${i * 0.04}s">
          <div class="pedido-head">
               <div class="pedido-id-wrap">
                    <span class="pedido-id">${p.id}</span>
                    <span class="pedido-hora"><i class="fas fa-clock"></i> ${hora}</span>
               </div>
               <div class="pedido-head-right">
                    <span class="badge ${esMP ? 'badge-mp' : 'badge-yape'}">
                         <i class="fas ${esMP ? 'fa-credit-card' : 'fa-mobile-alt'}"></i>
                         ${esMP ? 'Mercado Pago' : 'Yape'}
                    </span>
                    <span class="badge ${estado.clase}">${estado.label}</span>
               </div>
          </div>
          <div class="pedido-body">
               <div class="pedido-cliente">
                    <i class="fas fa-user"></i>
                    <span>${p.cliente?.nombre || 'Cliente'}</span>
                    ${p.cliente?.email && p.cliente.email !== '-' ? `<span style="color:var(--gris)">· ${p.cliente.email}</span>` : ''}
               </div>
               <div class="pedido-items">${items}</div>
               <div class="pedido-total">S/ ${Number(p.total).toFixed(2)}</div>
          </div>
          <div class="pedido-acciones">${generarAcciones(p)}</div>
     </div>`;
}

function generarAcciones(p) {
     const { estado } = p;
     let btns = '';
     const iconos = { preparando:'fa-fire', listo:'fa-check', entregado:'fa-motorcycle' };
     const labels  = { preparando:'Preparando', listo:'Listo', entregado:'Entregado' };

     if (!['entregado','cancelado'].includes(estado)) {
          const sig = ESTADOS[estado]?.btnNext;
          if (sig) {
               btns += `<button class="btn-accion btn-${sig}" onclick="cambiarEstado('${p.id}','${sig}')">
                             <i class="fas ${iconos[sig]}"></i> ${labels[sig]}
                        </button>`;
          }
     }
     if (!['entregado','cancelado'].includes(estado)) {
          btns += `<button class="btn-accion btn-cancelar" onclick="cambiarEstado('${p.id}','cancelado')">
                        <i class="fas fa-times"></i> Cancelar
                   </button>`;
     }
     return btns || `<span style="color:var(--gris);font-size:12px">Sin acciones disponibles</span>`;
}

// =============================================
//  RENDER TABLA
// =============================================
function renderTabla() {
     const body      = document.getElementById('tabla-body');
     const filtrados = pedidosFiltrados();

     if (filtrados.length === 0) {
          body.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:40px;color:var(--gris)">Sin pedidos</td></tr>`;
          return;
     }

     body.innerHTML = filtrados.map((p, i) => {
          const hora    = new Date(p.fecha).toLocaleTimeString('es-PE', { hour:'2-digit', minute:'2-digit' });
          const estado  = ESTADOS[p.estado] || { label: p.estado, clase: '' };
          const esMP    = p.metodoPago === 'mercadopago';
          const itemStr = p.items.map(it => `${it.cantidad}x ${it.nombre}`).join(', ');
          const sig     = ESTADOS[p.estado]?.btnNext;
          const iconos  = { preparando:'fa-fire', listo:'fa-check', entregado:'fa-motorcycle' };
          const labels  = { preparando:'Preparar', listo:'Listo', entregado:'Entregar' };

          return `
          <tr>
               <td style="color:var(--gris)">${i + 1}</td>
               <td class="tabla-id">${p.id}</td>
               <td>${hora}</td>
               <td>${p.cliente?.nombre || '-'}</td>
               <td style="max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${itemStr}">${itemStr}</td>
               <td class="tabla-total">S/ ${Number(p.total).toFixed(2)}</td>
               <td>
                    <span class="badge ${esMP ? 'badge-mp' : 'badge-yape'}">
                         ${esMP ? 'MP' : 'Yape'}
                    </span>
               </td>
               <td><span class="badge ${estado.clase}">${estado.label}</span></td>
               <td>
                    <div class="tabla-acciones">
                         ${sig ? `<button class="btn-accion btn-${sig}" onclick="cambiarEstado('${p.id}','${sig}')"><i class="fas ${iconos[sig]}"></i> ${labels[sig]}</button>` : ''}
                         ${!['entregado','cancelado'].includes(p.estado) ? `<button class="btn-accion btn-cancelar" onclick="cambiarEstado('${p.id}','cancelado')"><i class="fas fa-times"></i></button>` : ''}
                    </div>
               </td>
          </tr>`;
     }).join('');
}

// =============================================
//  STATS ANIMADOS
// =============================================
function actualizarStats() {
     const hoy      = pedidosDeHoy();
     const activos  = hoy.filter(p => !['cancelado','pendiente_pago'].includes(p.estado));
     const ingresos = activos.reduce((s, p) => s + Number(p.total), 0);

     animarContador('stat-total',      hoy.length);
     animarContador('stat-nuevos',     hoy.filter(p => p.estado === 'nuevo').length);
     animarContador('stat-preparando', hoy.filter(p => p.estado === 'preparando').length);
     animarContador('stat-entregados', hoy.filter(p => p.estado === 'entregado').length);
     document.getElementById('stat-ingresos').textContent = `S/ ${ingresos.toFixed(2)}`;
}

function animarContador(id, target) {
     const el  = document.getElementById(id);
     const ini = parseInt(el.textContent) || 0;
     if (ini === target) return;
     let cur = ini;
     const paso = target > ini ? 1 : -1;
     const timer = setInterval(() => {
          cur += paso;
          el.textContent = cur;
          if (cur === target) clearInterval(timer);
     }, 30);
}

function actualizarContadores() {
     const hoy = pedidosDeHoy();
     document.getElementById('f-todos').textContent      = hoy.length;
     document.getElementById('f-nuevo').textContent      = hoy.filter(p => p.estado === 'nuevo').length;
     document.getElementById('f-preparando').textContent = hoy.filter(p => p.estado === 'preparando').length;
     document.getElementById('f-listo').textContent      = hoy.filter(p => p.estado === 'listo').length;
     document.getElementById('f-entregado').textContent  = hoy.filter(p => p.estado === 'entregado').length;
     document.getElementById('f-cancelado').textContent  = hoy.filter(p => p.estado === 'cancelado').length;
}

// =============================================
//  GRÁFICOS — Chart.js
// =============================================
function renderCharts() {
     const hoy = pedidosDeHoy();
     Chart.defaults.color = '#777';
     Chart.defaults.font.family = "'Open Sans', sans-serif";

     // ---- 1. Pedidos por hora ----
     const horas = Array(24).fill(0);
     hoy.forEach(p => { const h = new Date(p.fecha).getHours(); horas[h]++; });
     const horasLabels = horas.map((_, i) => `${i}:00`).filter((_, i) => horas[i] > 0 || (i >= 8 && i <= 23));
     const horasData   = horas.filter((_, i) => horas[i] > 0 || (i >= 8 && i <= 23));

     destruirChart('chart-horas');
     const ctxH = document.getElementById('chart-horas').getContext('2d');
     const gradH = ctxH.createLinearGradient(0, 0, 0, 160);
     gradH.addColorStop(0, 'rgba(245,197,24,0.8)');
     gradH.addColorStop(1, 'rgba(249,115,22,0.3)');
     charts['chart-horas'] = new Chart(ctxH, {
          type: 'bar',
          data: {
               labels: horasLabels,
               datasets: [{ label: 'Pedidos', data: horasData, backgroundColor: gradH, borderRadius: 6, borderSkipped: false }]
          },
          options: {
               responsive: true, maintainAspectRatio: false,
               plugins: { legend: { display: false } },
               scales: {
                    x: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#555' } },
                    y: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#555', stepSize: 1 } }
               },
               animation: { duration: 800, easing: 'easeOutQuart' }
          }
     });

     // ---- 2. Método de pago ----
     const mp   = hoy.filter(p => p.metodoPago === 'mercadopago').length;
     const yape = hoy.filter(p => p.metodoPago === 'yape').length;
     destruirChart('chart-metodos');
     const ctxM = document.getElementById('chart-metodos').getContext('2d');
     charts['chart-metodos'] = new Chart(ctxM, {
          type: 'doughnut',
          data: {
               labels: ['Mercado Pago', 'Yape'],
               datasets: [{
                    data: [mp, yape],
                    backgroundColor: ['rgba(41,181,232,0.85)', 'rgba(168,85,247,0.85)'],
                    borderColor:     ['#29b5e8', '#a855f7'],
                    borderWidth: 2,
                    hoverOffset: 8
               }]
          },
          options: {
               responsive: true, maintainAspectRatio: false,
               cutout: '65%',
               plugins: {
                    legend: { position: 'bottom', labels: { padding: 16, usePointStyle: true, pointStyleWidth: 10 } }
               },
               animation: { animateRotate: true, duration: 900 }
          }
     });

     // ---- 3. Ingresos por estado ----
     const estadosKeys  = ['nuevo','preparando','listo','entregado','cancelado'];
     const estadosLabel = ['Nuevos','Preparando','Listos','Entregados','Cancelados'];
     const ingresosPorEstado = estadosKeys.map(e =>
          hoy.filter(p => p.estado === e).reduce((s, p) => s + Number(p.total), 0)
     );
     destruirChart('chart-estados');
     const ctxE = document.getElementById('chart-estados').getContext('2d');
     const gradE = ctxE.createLinearGradient(0, 0, 0, 160);
     gradE.addColorStop(0, 'rgba(34,197,94,0.8)');
     gradE.addColorStop(1, 'rgba(59,130,246,0.2)');
     charts['chart-estados'] = new Chart(ctxE, {
          type: 'bar',
          data: {
               labels: estadosLabel,
               datasets: [{
                    label: 'S/',
                    data: ingresosPorEstado,
                    backgroundColor: ['rgba(245,197,24,0.7)','rgba(59,130,246,0.7)','rgba(34,197,94,0.7)','rgba(168,85,247,0.7)','rgba(214,40,40,0.5)'],
                    borderRadius: 6,
                    borderSkipped: false
               }]
          },
          options: {
               responsive: true, maintainAspectRatio: false,
               plugins: { legend: { display: false } },
               scales: {
                    x: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#555' } },
                    y: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#555', callback: v => `S/${v}` } }
               },
               animation: { duration: 800, easing: 'easeOutQuart' }
          }
     });
}

function destruirChart(id) {
     if (charts[id]) { charts[id].destroy(); delete charts[id]; }
}

// =============================================
//  CAMBIAR ESTADO
// =============================================
async function cambiarEstado(id, estado) {
     try {
          await fetch(`/api/admin/pedidos/${id}/estado`, {
               method: 'PUT',
               headers: { 'Content-Type':'application/json', 'Authorization':`Bearer ${token}` },
               body: JSON.stringify({ estado })
          });
     } catch (err) { console.error('Error:', err); }
}

// =============================================
//  FILTROS
// =============================================
document.querySelectorAll('.filtro-admin').forEach(btn => {
     btn.addEventListener('click', function () {
          document.querySelectorAll('.filtro-admin').forEach(b => b.classList.remove('active'));
          this.classList.add('active');
          filtroActivo = this.dataset.filtro;
          renderPedidos();
     });
});

// =============================================
//  VISTA: CARDS / TABLA
// =============================================
document.getElementById('btn-view-cards').addEventListener('click', () => {
     vistaActual = 'cards';
     document.getElementById('view-cards').classList.remove('hide');
     document.getElementById('view-tabla').classList.add('hide');
     document.getElementById('btn-view-cards').classList.add('active');
     document.getElementById('btn-view-tabla').classList.remove('active');
});

document.getElementById('btn-view-tabla').addEventListener('click', () => {
     vistaActual = 'tabla';
     document.getElementById('view-cards').classList.add('hide');
     document.getElementById('view-tabla').classList.remove('hide');
     document.getElementById('btn-view-tabla').classList.add('active');
     document.getElementById('btn-view-cards').classList.remove('active');
     renderTabla();
});

// =============================================
//  EXPORTAR — EXCEL
// =============================================
document.getElementById('btn-excel').addEventListener('click', () => {
     const hoy  = pedidosDeHoy();
     const data  = hoy.map((p, i) => ({
          '#':             i + 1,
          'ID':            p.id,
          'Fecha':         new Date(p.fecha).toLocaleString('es-PE'),
          'Cliente':       p.cliente?.nombre || '-',
          'Email':         p.cliente?.email  || '-',
          'Pedido':        p.items.map(it => `${it.cantidad}x ${it.nombre}`).join(', '),
          'Total (S/)':    Number(p.total).toFixed(2),
          'Método':        p.metodoPago === 'mercadopago' ? 'Mercado Pago' : 'Yape',
          'Estado':        ESTADOS[p.estado]?.label || p.estado
     }));

     const ws  = XLSX.utils.json_to_sheet(data);
     const wb  = XLSX.utils.book_new();
     XLSX.utils.book_append_sheet(wb, ws, 'Pedidos');

     // Ancho de columnas
     ws['!cols'] = [{ wch:4 },{ wch:14 },{ wch:20 },{ wch:18 },{ wch:24 },{ wch:40 },{ wch:10 },{ wch:14 },{ wch:12 }];

     const fecha = new Date().toLocaleDateString('es-PE').replace(/\//g,'-');
     XLSX.writeFile(wb, `Buenardo_Pedidos_${fecha}.xlsx`);
});

// =============================================
//  EXPORTAR — PDF
// =============================================
document.getElementById('btn-pdf').addEventListener('click', () => {
     const { jsPDF } = window.jspdf;
     const doc  = new jsPDF({ orientation: 'landscape' });
     const hoy  = pedidosDeHoy();
     const fecha = new Date().toLocaleDateString('es-PE');

     // Encabezado
     doc.setFillColor(17, 17, 17);
     doc.rect(0, 0, 300, 30, 'F');
     doc.setTextColor(245, 197, 24);
     doc.setFont('helvetica', 'bold');
     doc.setFontSize(22);
     doc.text('BUENARDO', 14, 18);
     doc.setTextColor(255, 255, 255);
     doc.setFontSize(11);
     doc.text('Panel de Administrador — Reporte de Pedidos', 60, 18);
     doc.setTextColor(150, 150, 150);
     doc.setFontSize(9);
     doc.text(`Generado: ${fecha}`, 14, 26);
     doc.text(`Total pedidos hoy: ${hoy.length}`, 80, 26);
     const ingresos = hoy.filter(p => !['cancelado','pendiente_pago'].includes(p.estado)).reduce((s, p) => s + Number(p.total), 0);
     doc.text(`Ingresos: S/ ${ingresos.toFixed(2)}`, 160, 26);

     // Tabla
     doc.autoTable({
          startY: 34,
          head: [['#','ID','Hora','Cliente','Pedido','Total','Método','Estado']],
          body: hoy.map((p, i) => [
               i + 1,
               p.id,
               new Date(p.fecha).toLocaleTimeString('es-PE', { hour:'2-digit', minute:'2-digit' }),
               p.cliente?.nombre || '-',
               p.items.map(it => `${it.cantidad}x ${it.nombre}`).join(', '),
               `S/ ${Number(p.total).toFixed(2)}`,
               p.metodoPago === 'mercadopago' ? 'Mercado Pago' : 'Yape',
               ESTADOS[p.estado]?.label || p.estado
          ]),
          styles:     { fillColor:[20,20,20], textColor:[200,200,200], fontSize:9, lineColor:[40,40,40] },
          headStyles: { fillColor:[30,30,30], textColor:[245,197,24], fontStyle:'bold', fontSize:9 },
          alternateRowStyles: { fillColor:[25,25,25] },
          columnStyles: { 4:{ cellWidth:70 }, 5:{ textColor:[245,197,24], fontStyle:'bold' } },
          margin: { left:14, right:14 }
     });

     // Footer
     const pageCount = doc.internal.getNumberOfPages();
     for (let i = 1; i <= pageCount; i++) {
          doc.setPage(i);
          doc.setTextColor(80,80,80);
          doc.setFontSize(8);
          doc.text(`Buenardo Burgers © ${new Date().getFullYear()} — Página ${i} de ${pageCount}`, 14, doc.internal.pageSize.height - 8);
     }

     doc.save(`Buenardo_Pedidos_${fecha.replace(/\//g,'-')}.pdf`);
});

// =============================================
//  SSE — TIEMPO REAL
// =============================================
function iniciarSSE() {
     if (sseSource) sseSource.close();
     sseSource = new EventSource(`/api/admin/eventos?token=${token}`);

     sseSource.onopen = () => document.getElementById('conexion-dot').classList.add('activo');

     sseSource.onmessage = (e) => {
          const d = JSON.parse(e.data);
          if (d.tipo === 'nuevo_pedido') {
               pedidos.unshift(d.pedido);
               reproducirSonido();
               mostrarToast(d.pedido);
          } else if (d.tipo === 'actualizar_pedido') {
               const idx = pedidos.findIndex(p => p.id === d.pedido.id);
               if (idx !== -1) pedidos[idx] = d.pedido;
          } else if (d.tipo === 'eliminar_pedido') {
               pedidos = pedidos.filter(p => p.id !== d.id);
          }
          renderTodo();
     };

     sseSource.onerror = () => {
          document.getElementById('conexion-dot').classList.remove('activo');
          setTimeout(iniciarSSE, 5000);
     };
}

// =============================================
//  NOTIFICACIÓN SONIDO + TOAST
// =============================================
function reproducirSonido() {
     try {
          const ctx  = new (window.AudioContext || window.webkitAudioContext)();
          [880, 1100, 660].forEach((freq, i) => {
               const osc  = ctx.createOscillator();
               const gain = ctx.createGain();
               osc.connect(gain); gain.connect(ctx.destination);
               osc.frequency.value = freq;
               osc.type = 'sine';
               gain.gain.setValueAtTime(0, ctx.currentTime + i * 0.12);
               gain.gain.linearRampToValueAtTime(0.25, ctx.currentTime + i * 0.12 + 0.02);
               gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.12 + 0.25);
               osc.start(ctx.currentTime + i * 0.12);
               osc.stop(ctx.currentTime + i * 0.12 + 0.3);
          });
     } catch {}
}

let toastTimer;
function mostrarToast(pedido) {
     const viejo = document.getElementById('toast-notif');
     if (viejo) viejo.remove();
     clearTimeout(toastTimer);

     const total  = Number(pedido.total).toFixed(2);
     const metodo = pedido.metodoPago === 'yape' ? '📱 Yape' : '💳 Mercado Pago';
     const toast  = document.createElement('div');
     toast.id        = 'toast-notif';
     toast.className = 'toast';
     toast.innerHTML = `
          <span class="toast-icon">🍔</span>
          <div class="toast-texto">
               <strong>¡Nuevo pedido! ${pedido.id}</strong>
               <span>S/ ${total} · ${metodo} · ${pedido.cliente?.nombre || 'Cliente'}</span>
          </div>`;
     document.body.appendChild(toast);
     requestAnimationFrame(() => toast.classList.add('show'));
     toastTimer = setTimeout(() => {
          toast.classList.remove('show');
          setTimeout(() => toast.remove(), 400);
     }, 5000);
}
